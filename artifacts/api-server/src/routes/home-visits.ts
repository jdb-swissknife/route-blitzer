import { Router, type IRouter, type Request } from "express";
import { captureCampaign, confirmedGeorgiaDoor } from "../lib/field-capture";
import { confirmParcelSelection, visitForReview, parcelForReview } from "../lib/parcel-confirmation";
import { fieldPresenceStore } from '../lib/field-presence-store';
import { fieldPropertyKey } from '../../../../lib/field-presence';
import { parcelKey } from '../../../../lib/parcel-prefill';
import type { SavedParcelPrefill } from "../../../../lib/parcel-prefill";
import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  homeVisitsTable,
  homeTasksTable,
  homesTable,
  neighborhoodsTable,
  notesTable,
  mediaTable,
  homeVisitProductsTable,
  productsTable,
  appointmentsTable,
  visitRevisionsTable,
} from "@workspace/db";
import { deriveVisitWorkflow, normalizeAddress, type VisitOutcome, rederiveHomeState, type VisitRowForRederive, type ReturnVisitOutcome } from "../lib/home-state";
import { computeConditionScore, calcTier } from "../lib/scoring";
import { matchParcel } from "../lib/parcel-match";
import { forwardGeocode } from "../lib/geocode";
import { canSeeAllReps } from "../middlewares/local-auth";
import { campaignIdsForTeam, legacyDataVisibleToTeam, visibleNeighborhoodIdsForTeam } from "../lib/team-scoping";
import { ensureNeighborhoodAccess } from "./neighborhood-assignments";
import { runCoachingForVisit } from "../lib/coaching-runner";
import { getCampaignTerritoryMode, resolveActiveCampaignForVisit, resolveCampaignForVisit, type CampaignContext } from "../lib/blitz-campaigns";
import { requireReadableCampaign, isHomeZoneSliced, repOwnsHomeZone } from "../lib/blitz-campaign-territory";
import { canAccessVisit } from "../lib/visit-access";
import { canAccessAppointment } from "../lib/appointment-access";
import { createJobStageForAppointment, defaultStageScheduledAt } from "./job-stages";
import { ensureDealForClosedWon } from "../lib/deal-attribution";
import { normalizeVisitEmail } from '../../../../lib/visit-email';

const router: IRouter = Router();

function parseOptionalDate(value: unknown): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const ProductInterestSchema = z.object({
  productId: z.number().int().positive(),
  interestLevel: z.enum(["high", "medium", "low", "unknown"]).nullable().optional(),
  result: z.enum(["interested", "not_interested", "callback", "booked"]).nullable().optional(),
});
type ProductInterestWrite = z.infer<typeof ProductInterestSchema>;

class VisitPayloadError extends Error {}

async function normalizeProductInterests(value: unknown): Promise<ProductInterestWrite[] | undefined> {
  if (value === undefined) return undefined;
  const parsed = z.array(ProductInterestSchema).safeParse(value);
  if (!parsed.success) throw new VisitPayloadError(parsed.error.message);
  const seen = new Set<number>();
  for (const product of parsed.data) {
    if (seen.has(product.productId)) throw new VisitPayloadError("A product may be selected only once per visit");
    seen.add(product.productId);
  }
  if (parsed.data.length === 0) return [];
  const activeProducts = await db
    .select({ id: productsTable.id })
    .from(productsTable)
    .where(and(inArray(productsTable.id, parsed.data.map((product) => product.productId)), eq(productsTable.status, "active")));
  if (activeProducts.length !== parsed.data.length) {
    throw new VisitPayloadError("Product interest must reference active catalog products");
  }
  return parsed.data;
}

function campaignContextFromRequest(req: Request): CampaignContext | null {
  if (!req.workspaceId || !req.teamId || !req.userId || !req.teamMembershipId || !req.teamMembershipRole) return null;
  return {
    workspaceId: req.workspaceId,
    teamId: req.teamId,
    userId: req.userId,
    teamMembershipId: req.teamMembershipId,
    teamMembershipRole: req.teamMembershipRole,
  };
}

// List home visits, optionally filtered by neighborhood or home
router.get("/visits", async (req, res): Promise<void> => {
  const neighborhoodId = req.query.neighborhoodId
    ? parseInt(req.query.neighborhoodId as string)
    : undefined;
  const homeId = req.query.homeId ? parseInt(req.query.homeId as string) : undefined;
  const repName = typeof req.query.repName === "string" ? req.query.repName : undefined;
  const requestedCampaignId = req.query.campaignId == null ? undefined : Number(req.query.campaignId);
  if (requestedCampaignId !== undefined && (!Number.isInteger(requestedCampaignId) || requestedCampaignId <= 0)) {
    res.status(400).json({ error: "campaignId must be a positive integer" });
    return;
  }
  if (requestedCampaignId !== undefined) {
    const context = campaignContextFromRequest(req);
    if (!context) {
      res.status(403).json({ error: "Canonical campaign context is required" });
      return;
    }
    try {
      await requireReadableCampaign(context, requestedCampaignId);
    } catch {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }
  }

  // Multi-team scoping overlay (S66): managers with a canonical team no
  // longer see ALL visits. They see visits attributed to their own team's
  // campaigns, plus legacy (campaign-null) visits whose neighborhood is not
  // claimed exclusively by another team's campaign. Explicit campaignId
  // filtering above is untouched. Legacy-auth managers (no team) are
  // unchanged.
  let teamScopeCondition: SQL | undefined;
  if (canSeeAllReps(req.userRole) && req.teamId && requestedCampaignId === undefined) {
    const teamCampaignIds = await campaignIdsForTeam(req.teamId);
    const neighborhoodScope = await visibleNeighborhoodIdsForTeam(req.teamId);
    const campaignPart = teamCampaignIds.length
      ? inArray(homeVisitsTable.blitzCampaignId, teamCampaignIds)
      : sql`false`;
    if (await legacyDataVisibleToTeam(req.teamId)) {
      const legacyParts: SQL[] = [isNull(homeVisitsTable.blitzCampaignId)];
      if (neighborhoodScope.scoped && neighborhoodScope.excludeIds?.length) {
        legacyParts.push(sql`${homeVisitsTable.neighborhoodId} <> ALL(${sql.raw(`ARRAY[${neighborhoodScope.excludeIds.join(",")}]::int[]`)})`);
      }
      teamScopeCondition = or(campaignPart, and(...legacyParts)) as SQL;
    } else {
      teamScopeCondition = campaignPart;
    }
  }

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      neighborhoodId: homeVisitsTable.neighborhoodId,
      homeId: homeVisitsTable.homeId,
      appointmentId: homeVisitsTable.appointmentId,
      blitzCampaignId: homeVisitsTable.blitzCampaignId,
      neighborhoodName: neighborhoodsTable.name,
      repName: homeVisitsTable.repName,
      repUserId: homeVisitsTable.repUserId,
      streetAddress: homeVisitsTable.streetAddress,
      visitedAt: homeVisitsTable.visitedAt,
      noAdvertisingMail: homeVisitsTable.noAdvertisingMail,
      outcome: homeVisitsTable.outcome,
      contactName: homeVisitsTable.contactName,
      contactPhone: homeVisitsTable.contactPhone,
      hvacAge: homeVisitsTable.hvacAge,
      hvacBrand: homeVisitsTable.hvacBrand,
      hvacCondition: homeVisitsTable.hvacCondition,
      roofCondition: homeVisitsTable.roofCondition,
      hasGas: homeVisitsTable.hasGas,
      heareEligible: homeVisitsTable.heareEligible,
      financingStatus: homeVisitsTable.financingStatus,
      productContext: homeVisitsTable.productContext,
      solarDisposition: homeVisitsTable.solarDisposition,
      doorContactObservation: homeVisitsTable.doorContactObservation,
      solarPitchStatus: homeVisitsTable.solarPitchStatus,
      homeownerStatus: homeVisitsTable.homeownerStatus,
      hoaStatus: homeVisitsTable.hoaStatus,
      financingReadiness: homeVisitsTable.financingReadiness,
      shadeConcern: homeVisitsTable.shadeConcern,
      propertyType: homeVisitsTable.propertyType,
      nextActionDate: homeVisitsTable.nextActionDate,
      notes: homeVisitsTable.notes,
      productInterestCount: sql<number>`(SELECT COUNT(*) FROM home_visit_products WHERE home_visit_products.home_visit_id = ${homeVisitsTable.id})::int`,
      noteCount: sql<number>`(SELECT COUNT(*) FROM notes WHERE notes.home_visit_id = ${homeVisitsTable.id})::int`,
    })
    .from(homeVisitsTable)
    .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
    .where(
      and(
        // Reps are hard-scoped to their own rows via userId
        canSeeAllReps(req.userRole)
          ? undefined
          : req.userId
            ? eq(homeVisitsTable.repUserId, req.userId)
            : eq(homeVisitsTable.repName, req.repName ?? ""),
        // Overlay optional filters on top of the scope
        neighborhoodId
          ? eq(homeVisitsTable.neighborhoodId, neighborhoodId)
          : homeId
            ? eq(homeVisitsTable.homeId, homeId)
            : repName
              ? eq(homeVisitsTable.repName, repName)
              : undefined,
        // Multi-team overlay (S66): restrict managers to their team's
        // campaign visits + unclaimed legacy visits (see above).
        teamScopeCondition,
        requestedCampaignId !== undefined
          ? eq(homeVisitsTable.blitzCampaignId, requestedCampaignId)
          : undefined,
      ),
    )
    .orderBy(desc(homeVisitsTable.visitedAt));

  res.json(visits);
});

// Get single visit with notes and media
router.get("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);

  const [visit] = await db
    .select()
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, id));

  if (!visit) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  if (!(await canAccessVisit(req, id))) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  const notes = await db
    .select()
    .from(notesTable)
    .where(eq(notesTable.homeVisitId, id))
    .orderBy(notesTable.createdAt);

  const media = await db
    .select()
    .from(mediaTable)
    .where(eq(mediaTable.homeVisitId, id))
    .orderBy(mediaTable.createdAt);

  const productInterests = await db
    .select({
      id: homeVisitProductsTable.id,
      homeVisitId: homeVisitProductsTable.homeVisitId,
      productId: homeVisitProductsTable.productId,
      productCode: productsTable.code,
      productName: productsTable.name,
      interestLevel: homeVisitProductsTable.interestLevel,
      result: homeVisitProductsTable.result,
      createdAt: homeVisitProductsTable.createdAt,
      updatedAt: homeVisitProductsTable.updatedAt,
    })
    .from(homeVisitProductsTable)
    .innerJoin(productsTable, eq(homeVisitProductsTable.productId, productsTable.id))
    .where(eq(homeVisitProductsTable.homeVisitId, id))
    .orderBy(productsTable.code);

  res.json({ ...visitForReview(visit, req.userId!), notes, media, productInterests });
});

const VisitRevisionSchema = z.object({
  outcome: z.enum(["not_home", "callback", "book", "not_interested"]).optional(),
  contactName: z.string().trim().max(200).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  contactEmail: z.string().nullable().optional().transform((value, ctx) => {
    if (value === undefined) return undefined;
    try { return normalizeVisitEmail(value); }
    catch { ctx.addIssue({ code: 'custom', message: 'Enter a valid homeowner email address, or leave it blank.' }); return z.NEVER; }
  }),
  productContext: z.string().trim().max(80).nullable().optional(),
  solarDisposition: z.string().trim().max(80).nullable().optional(),
  doorContactObservation: z.string().trim().max(80).nullable().optional(),
  solarPitchStatus: z.string().trim().max(80).nullable().optional(),
  hoaStatus: z.string().trim().max(80).nullable().optional(),
  financingReadiness: z.string().trim().max(80).nullable().optional(),
  shadeConcern: z.string().trim().max(80).nullable().optional(),
  propertyType: z.string().trim().max(80).nullable().optional(),
  hvacAge: z.string().trim().max(80).nullable().optional(),
  hvacCondition: z.string().trim().max(80).nullable().optional(),
  roofCondition: z.string().trim().max(80).nullable().optional(),
  hasGas: z.boolean().nullable().optional(),
  heareEligible: z.string().trim().max(80).nullable().optional(),
  nextActionDate: z.iso.datetime().nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  reason: z.string().trim().max(500).nullable().optional(),
});

router.patch("/visits/:id", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid visit id" });
    return;
  }
  const parsed = VisitRevisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [visit] = await db
    .select()
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, id))
    .limit(1);
  if (!visit || !(await canAccessVisit(req, id))) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  if (!canSeeAllReps(req.userRole) && visit.repUserId !== req.userId) {
    res.status(403).json({ error: "Only the setter who logged this visit can revise it" });
    return;
  }

  const data = parsed.data;
  const nextActionDate = data.nextActionDate === undefined
    ? visit.nextActionDate
    : data.nextActionDate === null
      ? null
      : new Date(data.nextActionDate);
  if (data.outcome === "book" && !nextActionDate) {
    res.status(400).json({ error: "Book requires an appointment date and time" });
    return;
  }

  if (!canSeeAllReps(req.userRole) && data.outcome && data.outcome !== visit.outcome) {
    const [home] = visit.homeId
      ? await db.select({ currentStatus: homesTable.currentStatus }).from(homesTable).where(eq(homesTable.id, visit.homeId)).limit(1)
      : [];
    if (home?.currentStatus === "booked") {
      res.status(409).json({ error: "Booked visit outcomes are protected; revise notes or contact details instead" });
      return;
    }
  }

  const fieldMap: Record<string, unknown> = {
    outcome: data.outcome,
    contactName: (visit.parcelPrefill as SavedParcelPrefill | null)?.ownerContact ? undefined : data.contactName,
    contactPhone: data.contactPhone,
    contactEmail: data.contactEmail,
    productContext: data.productContext,
    solarDisposition: data.solarDisposition,
    doorContactObservation: data.doorContactObservation,
    solarPitchStatus: data.solarPitchStatus,
    hoaStatus: data.hoaStatus,
    financingReadiness: data.financingReadiness,
    shadeConcern: data.shadeConcern,
    propertyType: data.propertyType,
    hvacAge: data.hvacAge,
    hvacCondition: data.hvacCondition,
    roofCondition: data.roofCondition,
    hasGas: data.hasGas,
    heareEligible: data.heareEligible,
    nextActionDate,
    notes: data.notes,
  };
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  const previousValues: Record<string, unknown> = {};
  const changedFields: Record<string, unknown> = {};
  const restricted = visit.parcelPrefill as SavedParcelPrefill | null;
  if (restricted?.ownerContact && data.contactName !== undefined && data.contactName !== restricted.ownerContact.visitContactName) {
    if (!parcelForReview(restricted, req.userId!)) { res.status(403).json({ error: 'Parcel pilot access is not enabled' }); return; }
    previousValues.parcelOwnerContactNameEdited = restricted.ownerContact.nameEdited;
    changedFields.parcelOwnerContactNameEdited = true;
    updates.parcelPrefill = { ...restricted, ownerContact: { ...restricted.ownerContact, visitContactName: data.contactName,
      nameEdited: true, restrictions: { noAdvertisingMail: true } }, restrictions: { noAdvertisingMail: true } };
    updates.contactName = null;
    updates.noAdvertisingMail = true;
  }
  for (const [field, requestedValue] of Object.entries(fieldMap)) {
    if (requestedValue === undefined) continue;
    const previousValue = (visit as Record<string, unknown>)[field];
    const previousComparable = previousValue instanceof Date ? previousValue.toISOString() : previousValue;
    const nextComparable = requestedValue instanceof Date ? requestedValue.toISOString() : requestedValue;
    if (JSON.stringify(previousComparable) === JSON.stringify(nextComparable)) continue;
    previousValues[field] = previousValue;
    changedFields[field] = requestedValue;
    updates[field] = requestedValue;
  }
  if (Object.keys(changedFields).length === 0) {
    res.status(400).json({ error: "No visit changes supplied" });
    return;
  }

  const updated = await db.transaction(async (tx) => {
    await tx.insert(visitRevisionsTable).values({
      homeVisitId: id,
      revisedByUserId: req.userId!,
      reason: data.reason ?? null,
      previousValues,
      changedFields,
    });
    const [nextVisit] = await tx.update(homeVisitsTable).set(updates).where(eq(homeVisitsTable.id, id)).returning();

    if (nextVisit?.homeId) {
      const homeVisits = await tx.select().from(homeVisitsTable).where(eq(homeVisitsTable.homeId, nextVisit.homeId));
      const state = rederiveHomeState(homeVisits as VisitRowForRederive[]);
      await tx.update(homesTable).set({
        currentStatus: state.currentStatus,
        currentStatusUpdatedAt: new Date(),
        lastVisitedAt: state.lastVisitedAt,
        lastOutcome: state.lastOutcome,
        bookedForAt: state.bookedForAt,
        lastRepName: state.lastRepName,
        contactName: state.contactName,
        contactPhone: state.contactPhone,
        notesSummary: state.notesSummary,
        hvacAge: state.hvacAge,
        hasGas: state.hasGas,
        heareEligible: state.heareEligible,
        productContext: state.productContext,
        solarDisposition: state.solarDisposition,
        doorContactObservation: state.doorContactObservation,
        solarPitchStatus: state.solarPitchStatus,
        homeownerStatus: state.homeownerStatus,
        hoaStatus: state.hoaStatus,
        financingReadiness: state.financingReadiness,
        shadeConcern: state.shadeConcern,
        propertyType: state.propertyType,
        updatedAt: new Date(),
      }).where(eq(homesTable.id, nextVisit.homeId));
    }
    return nextVisit;
  });

  res.json({ visit: visitForReview(updated, req.userId!), revised: true, changedFields: Object.keys(changedFields) });
});

// Log a door knock and update home/task state
router.post("/visits", async (req, res): Promise<void> => {
  const clientRequestId = req.body.clientRequestId == null
    ? null
    : z.string().uuid().safeParse(req.body.clientRequestId);
  if (clientRequestId !== null && !clientRequestId.success) {
    res.status(400).json({ error: "clientRequestId must be a UUID" });
    return;
  }
  const retryKey = clientRequestId?.data ?? null;
  let contactEmail: string | null;
  try { contactEmail = normalizeVisitEmail(req.body.contactEmail); }
  catch { res.status(400).json({ error: 'Enter a valid homeowner email address, or leave it blank.' }); return; }
  const requestedAppointmentId = req.body.appointmentId == null ? null : Number(req.body.appointmentId);
  if (requestedAppointmentId !== null && (!Number.isInteger(requestedAppointmentId) || requestedAppointmentId <= 0)) {
    res.status(400).json({ error: "appointmentId must be a positive integer" });
    return;
  }
  const requestedCampaignId = req.body.campaignId == null ? null : Number(req.body.campaignId);
  if (requestedCampaignId !== null && (!Number.isInteger(requestedCampaignId) || requestedCampaignId <= 0)) {
    res.status(400).json({ error: "campaignId must be a positive integer" });
    return;
  }
  const requestedHomeId = req.body.homeId == null ? null : Number(req.body.homeId);
  if (requestedHomeId !== null && (!Number.isInteger(requestedHomeId) || requestedHomeId <= 0)) {
    res.status(400).json({ error: "homeId must be a positive integer" });
    return;
  }
  if (requestedHomeId !== null && requestedCampaignId === null) {
    res.status(400).json({ error: "campaignId is required when logging an existing campaign home" });
    return;
  }

  let returnAppointment: {
    id: number;
    homeId: number | null;
    homeVisitId: number | null;
    neighborhoodId: number | null;
    streetAddress: string | null;
    scheduledAt: Date;
    closerUserId: number | null;
    durationMinutes: number;
  } | null = null;
  if (requestedAppointmentId !== null) {
    const [appointment] = await db
      .select({
        id: appointmentsTable.id,
        homeId: appointmentsTable.homeId,
        homeVisitId: appointmentsTable.homeVisitId,
        sourceNeighborhoodId: homeVisitsTable.neighborhoodId,
        streetAddress: appointmentsTable.locationAddress,
        sourceStreetAddress: homeVisitsTable.streetAddress,
        scheduledAt: appointmentsTable.scheduledAt,
        closerUserId: appointmentsTable.closerUserId,
        durationMinutes: appointmentsTable.durationMinutes,
      })
      .from(appointmentsTable)
      .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .where(eq(appointmentsTable.id, requestedAppointmentId))
      .limit(1);
    if (!appointment) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }
    if (!(await canAccessAppointment(req, requestedAppointmentId))) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }
    if (!canSeeAllReps(req.userRole) && appointment.closerUserId !== req.userId) {
      res.status(403).json({ error: "Only the assigned closer or a manager can log this return visit" });
      return;
    }
    returnAppointment = {
      ...appointment,
      neighborhoodId: appointment.sourceNeighborhoodId,
      streetAddress: appointment.sourceStreetAddress ?? appointment.streetAddress,
    };
  }

  const neighborhoodId = returnAppointment?.neighborhoodId ?? Number(req.body.neighborhoodId);
  if (!Number.isInteger(neighborhoodId) || neighborhoodId <= 0) {
    res.status(400).json({ error: "Valid neighborhoodId is required" });
    return;
  }

  const isReturnVisit = returnAppointment !== null;
  const returnOutcomes = new Set<ReturnVisitOutcome>([
    "closed_won",
    "closed_lost",
    "follow_up_required",
    "rescheduled",
    "no_show",
    "customer_not_ready",
    "not_interested",
  ]);
  if (isReturnVisit && !returnOutcomes.has(req.body.outcome as ReturnVisitOutcome)) {
    res.status(400).json({ error: "A return visit requires a normalized closing/follow-up outcome" });
    return;
  }

  const visitedAt = parseOptionalDate(req.body.visitedAt) ?? new Date();
  const nextActionDate = parseOptionalDate(req.body.nextActionDate);
  if (req.body.nextActionDate && !nextActionDate) {
    res.status(400).json({ error: "nextActionDate must be a valid date" });
    return;
  }
  const rescheduleTo = parseOptionalDate(req.body.rescheduleTo);
  if (isReturnVisit && req.body.rescheduleTo && !rescheduleTo) {
    res.status(400).json({ error: "rescheduleTo must be a valid date" });
    return;
  }
  const dealValueCents = req.body.dealValueCents == null ? undefined : Number(req.body.dealValueCents);
  if (isReturnVisit && dealValueCents !== undefined && (!Number.isInteger(dealValueCents) || dealValueCents < 0)) {
    res.status(400).json({ error: "dealValueCents must be a non-negative integer" });
    return;
  }

  // A return visit already passed the appointment-level authorization above:
  // the assigned closer is allowed to complete that handoff even when the
  // closer is not independently assigned to the neighborhood. Door-knock
  // visits still require the normal neighborhood assignment check.
  const capture = requestedCampaignId ? await captureCampaign(req, requestedCampaignId) : null;
  const captureDoor = capture?.containerId === neighborhoodId;
  if (process.env.PULSIA_GEORGIA_PILOT === "true" && !isReturnVisit && (!captureDoor || !retryKey)) {
    res.status(403).json({ error: "An active authorized Georgia capture campaign and retry-safe request ID are required" });
    return;
  }
  if (captureDoor) {
    req.body.productContext ??= "solar";
    req.body.propertyType ??= "detached_residential";
  }
  if (captureDoor && !isReturnVisit && !confirmedGeorgiaDoor(req.body)) {
    res.status(400).json({ error: "Confirm the Georgia door pin and complete address before saving" });
    return;
  }
  let parcelPrefill: SavedParcelPrefill | null = null;
  try {
    if (req.body.parcelSelection != null && (!captureDoor || isReturnVisit)) throw new Error("Parcel pre-fill requires an authorized Georgia door visit");
    parcelPrefill = confirmParcelSelection(req.body.parcelSelection, {
      userId: req.userId!, teamId: req.teamId!, campaignId: requestedCampaignId!,
      point: { lat: req.body.latitude, lon: req.body.longitude },
    }, String(req.body.streetAddress ?? ""), req.body.contactName, !!captureDoor && !isReturnVisit);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Invalid parcel confirmation" }); return;
  }
  if (!isReturnVisit && !captureDoor) {
    const access = await ensureNeighborhoodAccess(neighborhoodId, req.userId, req.userRole);
    if (!access.allowed) {
      res.status(403).json({ error: access.message });
      return;
    }
  }

  let productInterests: ProductInterestWrite[] | undefined;
  let attributedCampaignId: number | null = null;
  let territoryVisibilityMode: "shared_pool" | "exclusive_zones" = "shared_pool";
  try {
    productInterests = await normalizeProductInterests(req.body.productInterests);
    const context = campaignContextFromRequest(req);
    if (context) {
      const campaign = requestedCampaignId !== null
        ? await resolveCampaignForVisit(context, requestedCampaignId, neighborhoodId)
        : await resolveActiveCampaignForVisit(context, neighborhoodId);
      attributedCampaignId = campaign?.id ?? null;
      if (campaign) {
        territoryVisibilityMode = (await getCampaignTerritoryMode(context, campaign.id)).territoryVisibilityMode;
      }
    } else if (requestedCampaignId !== null) {
      throw new Error("Canonical campaign context is required");
    }
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Invalid visit payload" });
    return;
  }

  let selectedHome: {
    id: number;
    neighborhoodId: number;
    blitzCampaignId: number | null;
    displayAddress: string;
    normalizedAddress: string;
    fullAddress: string;
    latitude: number | null;
    longitude: number | null;
    parcelId: string | null;
    parcelBoundary: number[][][] | null;
  } | null = null;
  if (requestedHomeId !== null) {
    [selectedHome] = await db
      .select({
        id: homesTable.id,
        neighborhoodId: homesTable.neighborhoodId,
        blitzCampaignId: homesTable.blitzCampaignId,
        displayAddress: homesTable.displayAddress,
        normalizedAddress: homesTable.normalizedAddress,
        fullAddress: sql<string>`concat_ws(', ', ${homesTable.displayAddress}, nullif(${neighborhoodsTable.city}, ''), nullif(concat_ws(' ', (SELECT state_code FROM blitz_campaign_regions WHERE blitz_campaign_id = ${homesTable.blitzCampaignId} AND region_value = ${neighborhoodsTable.zip} LIMIT 1), nullif(${neighborhoodsTable.zip}, '')), ''))`,
        latitude: homesTable.latitude,
        longitude: homesTable.longitude,
        parcelId: homesTable.parcelId,
        parcelBoundary: homesTable.parcelBoundary,
      })
      .from(homesTable)
      .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
      .where(and(eq(homesTable.id, requestedHomeId), eq(homesTable.neighborhoodId, neighborhoodId)))
      .limit(1);
    if (!selectedHome) {
      res.status(404).json({ error: "Selected home not found in this neighborhood" });
      return;
    }
    if (selectedHome.blitzCampaignId !== attributedCampaignId) {
      res.status(409).json({ error: "Selected home is not part of the requested campaign" });
      return;
    }
    const requestedAddress = String(req.body.streetAddress ?? "").trim();
    if (requestedAddress && normalizeAddress(requestedAddress) !== selectedHome.normalizedAddress && normalizeAddress(requestedAddress) !== normalizeAddress(selectedHome.fullAddress)) {
      res.status(409).json({ error: "Selected home identity and address do not match" });
      return;
    }
    // Campaign visibility is enforced on the write path too. Shared Pool keeps
    // unzoned assigned-neighborhood doors available; Exclusive Zones accepts
    // only the rep's owned active campaign zone.
    if (!canSeeAllReps(req.userRole) && req.userId && attributedCampaignId !== null) {
      const ownsZone = await repOwnsHomeZone(selectedHome.id, req.userId, attributedCampaignId);
      if (territoryVisibilityMode === "exclusive_zones" && !ownsZone) {
        res.status(403).json({ error: "This home is not in one of your assigned campaign zones." });
        return;
      }
      if (territoryVisibilityMode === "shared_pool" && await isHomeZoneSliced(selectedHome.id, attributedCampaignId) && !ownsZone) {
        res.status(403).json({ error: "This home is assigned to another rep's zone." });
        return;
      }
    }
  }

  // repName comes from the authenticated Clerk session, not the request body.
  // Falls back to body.repName for backwards compatibility during transition.
  const repName = req.repName ?? (req.body.repName as string | undefined) ?? null;
  const streetAddress = String(returnAppointment?.streetAddress ?? selectedHome?.fullAddress ?? req.body.streetAddress ?? "").trim();
  if (!streetAddress) {
    res.status(400).json({ error: "A street address is required to log this visit" });
    return;
  }
  // Units remain separate doors. Namespace literal parcel IDs with county and
  // provider so equal PINs never collapse across counties or source layers.
  const parcelIdentity = parcelPrefill ? JSON.stringify([parcelPrefill.countyId, parcelPrefill.source, parcelPrefill.parcelId,
    streetAddress.match(/(?:\b(?:APT|UNIT|SUITE)\s*|#\s*)([A-Z0-9-]+)/i)?.[1]?.toUpperCase() ?? ""]) : null;

  // Authorization and current home/campaign/zone checks above still apply to
  // retries. A completed booking must return its saved ID before the protected
  // booked-state guard rejects NEW setter writes; never recreate its effects.
  if (retryKey) {
    const [saved] = await db.select().from(homeVisitsTable)
      .where(and(eq(homeVisitsTable.clientRequestId, retryKey), eq(homeVisitsTable.repUserId, req.userId!))).limit(1);
    if (saved) {
      if (saved.neighborhoodId !== neighborhoodId || saved.blitzCampaignId !== attributedCampaignId ||
          (returnAppointment && saved.appointmentId !== returnAppointment.id) ||
          (selectedHome && saved.homeId !== selectedHome.id) || saved.outcome !== req.body.outcome ||
          saved.notes !== (req.body.notes ?? null) ||
          (captureDoor && normalizeAddress(saved.streetAddress ?? "") !== normalizeAddress(streetAddress))) {
        res.status(409).json({ error: "clientRequestId belongs to a different visit request" });
        return;
      }
      if(captureDoor && parcelPrefill)fieldPresenceStore.saved(req.teamId!,requestedCampaignId!,req.userId!,fieldPropertyKey(parcelPrefill));
      res.status(200).json({ ...visitForReview(saved, req.userId!), idempotent: true });
      return;
    }
  }

  // Booked is a protected current state for setters/reps. They may inspect the
  // home, but must not downgrade or overwrite a booked appointment by logging
  // another door outcome. Managers retain the existing override capability.
  if (!isReturnVisit && !canSeeAllReps(req.userRole)) {
    const [protectedHome] = await db
      .select({ currentStatus: homesTable.currentStatus })
      .from(homesTable)
      .where(
        selectedHome
          ? eq(homesTable.id, selectedHome.id)
          : and(
              eq(homesTable.neighborhoodId, neighborhoodId),
              parcelIdentity ? or(eq(homesTable.parcelIdentity, parcelIdentity), and(isNull(homesTable.parcelIdentity), eq(homesTable.normalizedAddress, normalizeAddress(streetAddress)))) : eq(homesTable.normalizedAddress, normalizeAddress(streetAddress)),
            ),
      )
      .limit(1);
    if (protectedHome?.currentStatus === "booked") {
      res.status(409).json({ error: "This home is already booked. Review the appointment instead of logging a new setter outcome." });
      return;
    }
  }

  let workflow;
  try {
    workflow = isReturnVisit
      ? {
          normalizedAddress: normalizeAddress(streetAddress),
          currentStatus: "booked" as const,
          bookedForAt: returnAppointment?.scheduledAt ?? null,
          taskToCreate: null,
        }
      : deriveVisitWorkflow({
          outcome: req.body.outcome as VisitOutcome,
          streetAddress,
          nextActionDate,
          userId: req.userId,
          username: req.repName,
        });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Invalid visit payload" });
    return;
  }

  let idempotent = false;
  const result = await db.transaction(async (tx) => {
    if (retryKey) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${retryKey}, 0))`);
      const [existingVisit] = await tx
        .select()
        .from(homeVisitsTable)
        .where(and(eq(homeVisitsTable.clientRequestId, retryKey), eq(homeVisitsTable.repUserId, req.userId!)))
        .limit(1);
      if (existingVisit) {
        idempotent = true;
        return existingVisit;
      }
    }
    // Serialize creation by confirmed address, including across devices.
    if (parcelIdentity) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${neighborhoodId}:parcel:${parcelIdentity}`}, 0))`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${neighborhoodId}:${workflow.normalizedAddress}`}, 0))`);
    const [existingHome] = await tx
      .select()
      .from(homesTable)
      .where(
        selectedHome
          ? eq(homesTable.id, selectedHome.id)
          : returnAppointment?.homeId
            ? eq(homesTable.id, returnAppointment.homeId)
            : and(
                eq(homesTable.neighborhoodId, neighborhoodId),
                parcelIdentity ? or(eq(homesTable.parcelIdentity, parcelIdentity), and(isNull(homesTable.parcelIdentity), eq(homesTable.normalizedAddress, workflow.normalizedAddress))) : eq(homesTable.normalizedAddress, workflow.normalizedAddress),
              ),
      )
      .limit(1);

    // Try parcel match for accurate centroid coordinates.
    // Parcel centroids are more accurate than GPS (phone) or Census geocoder
    // (street interpolation) for pin placement on the map.
    const parcelMatch = captureDoor || selectedHome || isReturnVisit ? null : matchParcel(streetAddress);
    const gpsLat = selectedHome?.latitude ?? (isReturnVisit ? existingHome?.latitude ?? null : typeof req.body.latitude === "number" ? req.body.latitude : null);
    const gpsLng = selectedHome?.longitude ?? (isReturnVisit ? existingHome?.longitude ?? null : typeof req.body.longitude === "number" ? req.body.longitude : null);

    // If no parcel match and no GPS coordinates (manual entry),
    // try server-side geocode (Census + Nominatim) so the home still gets a map pin.
    let finalLat: number | null = parcelMatch ? parcelMatch.latitude : gpsLat;
    let finalLng: number | null = parcelMatch ? parcelMatch.longitude : gpsLng;
    if (!isReturnVisit && finalLat === null && finalLng === null) {
      const geoResult = await forwardGeocode(streetAddress);
      if (geoResult) {
        finalLat = geoResult.latitude;
        finalLng = geoResult.longitude;
      }
    }

    const homeValues = {
      neighborhoodId,
      blitzCampaignId: attributedCampaignId ?? existingHome?.blitzCampaignId ?? null,
      parcelIdentity: parcelIdentity ?? existingHome?.parcelIdentity ?? null,
      displayAddress: selectedHome?.displayAddress ?? (isReturnVisit ? existingHome?.displayAddress ?? streetAddress : streetAddress),
      normalizedAddress: selectedHome?.normalizedAddress ?? (isReturnVisit ? existingHome?.normalizedAddress ?? workflow.normalizedAddress : workflow.normalizedAddress),
      latitude: finalLat,
      longitude: finalLng,
      parcelId: selectedHome?.parcelId ?? (parcelMatch ? parcelMatch.parcelId : existingHome?.parcelId ?? null),
      parcelBoundary: selectedHome?.parcelBoundary ?? existingHome?.parcelBoundary ?? null,
      ownerName: parcelMatch ? parcelMatch.ownerName : existingHome?.ownerName ?? null,
      contactName: parcelPrefill?.ownerContact ? null : req.body.contactName ?? null,
      contactPhone: req.body.contactPhone ?? null,
      currentStatus: workflow.currentStatus,
      currentStatusUpdatedAt: visitedAt,
      lastVisitedAt: visitedAt,
      lastOutcome: req.body.outcome as string,
      bookedForAt: isReturnVisit ? existingHome?.bookedForAt ?? workflow.bookedForAt : workflow.bookedForAt,
      lastRepName: repName,
      lastRepUserId: req.userId ?? null,
      heareEligible: req.body.heareEligible ?? "unknown",
      hasGas: req.body.hasGas ?? null,
      hvacAge: req.body.hvacAge ?? null,
      productContext: req.body.productContext ?? existingHome?.productContext ?? "solar",
      solarDisposition: req.body.solarDisposition ?? null,
      doorContactObservation: req.body.doorContactObservation ?? null,
      solarPitchStatus: req.body.solarPitchStatus ?? null,
      homeownerStatus: req.body.homeownerStatus ?? null,
      hoaStatus: req.body.hoaStatus ?? null,
      financingReadiness: req.body.financingReadiness ?? null,
      shadeConcern: req.body.shadeConcern ?? null,
      propertyType: req.body.propertyType ?? null,
      notesSummary: req.body.notes ?? null,
      updatedAt: new Date(),
    };

    const [home] = existingHome
      ? await tx
          .update(homesTable)
          .set(homeValues)
          .where(eq(homesTable.id, existingHome.id))
          .returning()
      : await tx
          .insert(homesTable)
          .values({
            ...homeValues,
            externalHomeKey: null,
            suppressedReason: null,
          })
          .returning();

    const [visit] = await tx
      .insert(homeVisitsTable)
      .values({
        neighborhoodId,
        homeId: home.id,
        appointmentId: returnAppointment?.id ?? null,
        blitzCampaignId: attributedCampaignId,
        clientRequestId: retryKey,
        repUserId: req.userId ?? null,
        parcelPrefill,
        noAdvertisingMail: parcelPrefill !== null,
        repName: repName,
        streetAddress,
        visitedAt,
        outcome: req.body.outcome as string,
        contactName: parcelPrefill?.ownerContact ? null : req.body.contactName ?? null,
        contactPhone: req.body.contactPhone ?? null,
        contactEmail,
        hvacAge: req.body.hvacAge ?? null,
        hvacBrand: req.body.hvacBrand ?? null,
        hvacCondition: req.body.hvacCondition ?? null,
        roofCondition: req.body.roofCondition ?? null,
        hasGas: req.body.hasGas ?? null,
        heareEligible: req.body.heareEligible ?? "unknown",
        financingStatus: req.body.financingStatus ?? null,
        productContext: req.body.productContext ?? null,
        solarDisposition: req.body.solarDisposition ?? null,
        doorContactObservation: req.body.doorContactObservation ?? null,
        solarPitchStatus: req.body.solarPitchStatus ?? null,
        homeownerStatus: req.body.homeownerStatus ?? null,
        hoaStatus: req.body.hoaStatus ?? null,
        financingReadiness: req.body.financingReadiness ?? null,
        shadeConcern: req.body.shadeConcern ?? null,
      propertyType: req.body.propertyType ?? null,
        nextActionDate,
        notes: req.body.notes ?? null,
      })
      .returning();

    if (productInterests !== undefined && productInterests.length > 0) {
      await tx.insert(homeVisitProductsTable).values(productInterests.map((product) => ({
        homeVisitId: visit.id,
        productId: product.productId,
        interestLevel: product.interestLevel ?? null,
        result: product.result ?? null,
      })));
    }

    if (!isReturnVisit) {
      await tx
        .update(homeTasksTable)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(homeTasksTable.homeId, home.id), eq(homeTasksTable.status, "open")));
    }

    if (workflow.taskToCreate) {
      await tx.insert(homeTasksTable).values({
        homeId: home.id,
        sourceVisitId: visit.id,
        repUserId: req.userId ?? null,
        repName: repName,
        taskType: workflow.taskToCreate.taskType,
        status: "open",
        title: workflow.taskToCreate.title,
        details: workflow.taskToCreate.details,
        dueAt: workflow.taskToCreate.dueAt,
        assignedBy: "system",
        taskData: null,
      });
    }

    if (isReturnVisit && returnAppointment) {
      const outcome = req.body.outcome as ReturnVisitOutcome;
      const appointmentStatus = outcome === "closed_won"
        ? "closed_won"
        : outcome === "closed_lost" || outcome === "not_interested"
          ? "lost"
          : outcome === "rescheduled"
            ? "rescheduled"
            : outcome === "no_show"
              ? "no_show"
              : "completed";
      await tx
        .update(appointmentsTable)
        .set({
          status: appointmentStatus,
          outcomeNotes: req.body.outcomeNotes ?? req.body.notes ?? null,
          ...(dealValueCents === undefined ? {} : { dealValueCents }),
          updatedAt: new Date(),
        })
        .where(eq(appointmentsTable.id, returnAppointment.id));

      if (outcome === "rescheduled" && rescheduleTo) {
        const [nextAppointment] = await tx
          .insert(appointmentsTable)
          .values({
            homeVisitId: returnAppointment.homeVisitId,
            homeId: returnAppointment.homeId ?? home.id,
            closerUserId: returnAppointment.closerUserId,
            scheduledAt: rescheduleTo,
            durationMinutes: returnAppointment.durationMinutes,
            status: "scheduled",
            locationAddress: streetAddress,
            notes: req.body.notes ?? null,
            createdByUserId: req.userId!,
          })
          .returning({ id: appointmentsTable.id });
        if (nextAppointment) {
          await tx
            .update(appointmentsTable)
            .set({ rescheduledToAppointmentId: nextAppointment.id, updatedAt: new Date() })
            .where(eq(appointmentsTable.id, returnAppointment.id));
        }
      }

      if ((outcome === "follow_up_required" || outcome === "customer_not_ready") && nextActionDate) {
        await tx.insert(homeTasksTable).values({
          homeId: home.id,
          sourceVisitId: visit.id,
          repUserId: req.userId ?? null,
          repName,
          taskType: "callback",
          status: "open",
          title: "Follow up after return visit",
          details: req.body.outcomeNotes ?? req.body.notes ?? null,
          dueAt: nextActionDate,
          assignedBy: "return_visit",
          taskData: { appointmentId: returnAppointment.id },
        });
      }
    }

    await tx
      .update(neighborhoodsTable)
      .set({
        lastKnockedAt: visitedAt,
        doorsKnocked: isReturnVisit ? neighborhoodsTable.doorsKnocked : sql`${neighborhoodsTable.doorsKnocked} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(neighborhoodsTable.id, neighborhoodId));

    // --- Door-confirmed condition scoring ---
    // When a rep logs HVAC/roof condition, update the neighborhood's
    // door-confirmed factor (max 5 pts) using the strongest signal across
    // all homes visited in this neighborhood.
    if (visit.hvacCondition || visit.roofCondition) {
      const conditionVisits = await tx
        .select({
          hvacCondition: homeVisitsTable.hvacCondition,
          roofCondition: homeVisitsTable.roofCondition,
        })
        .from(homeVisitsTable)
        .where(
          and(
            eq(homeVisitsTable.neighborhoodId, neighborhoodId),
            sql`${homeVisitsTable.hvacCondition} IS NOT NULL OR ${homeVisitsTable.roofCondition} IS NOT NULL`,
          ),
        );

      const maxCondition = conditionVisits.reduce(
        (max, v) => Math.max(max, computeConditionScore(v.hvacCondition, v.roofCondition)),
        0,
      );

      const [nb] = await tx
        .select({ scoreBreakdown: neighborhoodsTable.scoreBreakdown })
        .from(neighborhoodsTable)
        .where(eq(neighborhoodsTable.id, neighborhoodId))
        .limit(1);

      if (nb?.scoreBreakdown) {
        try {
          const breakdown = JSON.parse(nb.scoreBreakdown);
          if (breakdown.model === "parcel-tract-8factor" && Array.isArray(breakdown.rows)) {
            const rows = breakdown.rows.map((r: { key: string; value: number; detail?: string }) => {
              if (r.key === "condition") {
                return {
                  ...r,
                  value: maxCondition,
                  detail: maxCondition > 0
                    ? `Rep confirmed at door (${conditionVisits.length} home${conditionVisits.length !== 1 ? "s" : ""} checked)`
                    : "Not yet confirmed at door",
                };
              }
              return r;
            });

            const totalScore = rows.reduce((sum: number, r: { value: number }) => sum + r.value, 0);
            const tier = calcTier(totalScore);
            const newBreakdown = JSON.stringify({ ...breakdown, rows, totalScore, tier });

            await tx
              .update(neighborhoodsTable)
              .set({
                knockScore: Math.round(totalScore),
                scoreTier: tier,
                scoreBreakdown: newBreakdown,
                updatedAt: new Date(),
              })
              .where(eq(neighborhoodsTable.id, neighborhoodId));
          }
        } catch {
          // score_breakdown parse error: skip condition update
        }
      }
    }

    return visit;
  });

  // Keep the existing downstream handoff contract: a won return visit is
  // ready for a site-survey job stage, but it is not marked installed.
  if (!idempotent && isReturnVisit && req.body.outcome === "closed_won" && returnAppointment) {
    await createJobStageForAppointment({
      appointmentId: returnAppointment.id,
      stageType: "site_survey",
      scheduledAt: defaultStageScheduledAt("site_survey", new Date()),
      ownerUserId: returnAppointment.closerUserId ?? req.userId!,
      homeId: result.homeId,
      dealValueCents: dealValueCents ?? 0,
    });
    await ensureDealForClosedWon({
      appointmentId: returnAppointment.id,
      actualCloserUserId: req.userId,
    });
  }

  // --- Auto-run coaching (fire-and-forget) ---
  // Per-visit coaching runs automatically when a visit is logged. We do NOT
  // await it -- the LLM call takes several seconds and the rep doesn't need
  // to wait for it to get their "visit logged" confirmation. The coaching
  // card appears on the Coaching page (and the SSE stream) within seconds.
  // runCoachingForVisit never throws and is self-contained (own run row,
  // dedupeKey, error handling), so we can safely fire it and forget it.
  if (!idempotent && process.env.PULSIA_GEORGIA_PILOT !== "true") {
    void runCoachingForVisit(result.id).catch(() => {
      // Swallow -- the function already logs its own errors to agent_runs.
    });
  }

  if(captureDoor && parcelPrefill)fieldPresenceStore.saved(req.teamId!,requestedCampaignId!,req.userId!,fieldPropertyKey(parcelPrefill));
  res.status(idempotent ? 200 : 201).json({ ...visitForReview(result, req.userId!), idempotent });
});

// Update visit
router.put("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);

  // Load visit to check ownership before updating
  const [existing] = await db
    .select()
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  if (!(await canAccessVisit(req, id))) { res.status(404).json({ error: 'Visit not found' }); return; }
  // A closer may read the source visit for handoff context, but only the
  // creating actor or a manager can edit that historical interaction.
  if (!canSeeAllReps(req.userRole) && existing.repUserId !== req.userId) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  let productInterests: ProductInterestWrite[] | undefined;
  try {
    productInterests = await normalizeProductInterests(req.body.productInterests);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Invalid product interest" });
    return;
  }

  const updateData: Record<string, unknown> = {};

  const fields = [
    "streetAddress", "outcome", "contactName", "contactPhone",
    "hvacAge", "hvacBrand", "hvacCondition", "roofCondition", "hasGas", "heareEligible",
    "financingStatus", "notes", "repName", "homeId", "doorContactObservation", "solarPitchStatus",
  ];

  for (const f of fields) {
    if (req.body[f] !== undefined) updateData[f] = req.body[f];
  }
  const source = existing.parcelPrefill as SavedParcelPrefill | null;
  if (source?.ownerContact && req.body.contactName !== undefined) {
    if (!parcelForReview(source, req.userId!)) { res.status(403).json({ error: 'Parcel pilot access is not enabled' }); return; }
    const name = z.string().trim().max(200).nullable().safeParse(req.body.contactName);
    if (!name.success) { res.status(400).json({ error: 'Invalid contact name' }); return; }
    updateData.contactName = null;
    updateData.noAdvertisingMail = true;
    updateData.parcelPrefill = { ...source, ownerContact: { ...source.ownerContact, visitContactName: name.data,
      nameEdited: true, restrictions: { noAdvertisingMail: true } }, restrictions: { noAdvertisingMail: true } };
  }
  if (req.body.nextActionDate !== undefined) {
    updateData.nextActionDate = req.body.nextActionDate ? new Date(req.body.nextActionDate) : null;
  }

  const updated = await db.transaction(async (tx) => {
    const [row] = Object.keys(updateData).length > 0
      ? await tx.update(homeVisitsTable).set(updateData).where(eq(homeVisitsTable.id, id)).returning()
      : await tx.select().from(homeVisitsTable).where(eq(homeVisitsTable.id, id)).limit(1);

    if (productInterests !== undefined) {
      await tx.delete(homeVisitProductsTable).where(eq(homeVisitProductsTable.homeVisitId, id));
      if (productInterests.length > 0) {
        await tx.insert(homeVisitProductsTable).values(productInterests.map((product) => ({
          homeVisitId: id,
          productId: product.productId,
          interestLevel: product.interestLevel ?? null,
          result: product.result ?? null,
        })));
      }
    }
    return row;
  });

  res.json(visitForReview(updated, req.userId!));
});

// Delete visit -- re-derives home state, cancels orphaned tasks, recomputes condition score
router.delete("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);

  const result = await db.transaction(async (tx) => {
    // 1. Find the visit before deleting (need homeId + neighborhoodId)
    const [visit] = await tx
      .select()
      .from(homeVisitsTable)
      .where(eq(homeVisitsTable.id, id));

    if (!visit) return null;

    // Reps can only delete their own visits
    if (!canSeeAllReps(req.userRole) && visit.repUserId !== req.userId) {
      return null; // treated as "not found" by the outer handler
    }

    const { homeId: rawHomeId, neighborhoodId: rawNeighborhoodId } = visit;

    if (!rawHomeId || !rawNeighborhoodId) {
      // Visit not linked to a home/neighborhood -- just delete it
      await tx.delete(homeVisitsTable).where(eq(homeVisitsTable.id, id));
      return { homeId: null, neighborhoodId: null };
    }
    const homeId = rawHomeId;
    const neighborhoodId = rawNeighborhoodId;

    // 2. Cancel any tasks that were created by this specific visit
    //    (must run BEFORE deleting the visit, because the FK has onDelete: set null)
    await tx
      .update(homeTasksTable)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(homeTasksTable.sourceVisitId, id));

    // 3. Delete the visit
    await tx.delete(homeVisitsTable).where(eq(homeVisitsTable.id, id));

    // 4. Re-derive home state from remaining visits
    const remainingVisits = await tx
      .select({
        outcome: homeVisitsTable.outcome,
        visitedAt: homeVisitsTable.visitedAt,
        nextActionDate: homeVisitsTable.nextActionDate,
        repName: homeVisitsTable.repName,
        contactName: homeVisitsTable.contactName,
        contactPhone: homeVisitsTable.contactPhone,
        notes: homeVisitsTable.notes,
        hvacAge: homeVisitsTable.hvacAge,
        hvacCondition: homeVisitsTable.hvacCondition,
        roofCondition: homeVisitsTable.roofCondition,
        hasGas: homeVisitsTable.hasGas,
        heareEligible: homeVisitsTable.heareEligible,
        productContext: homeVisitsTable.productContext,
        solarDisposition: homeVisitsTable.solarDisposition,
        doorContactObservation: homeVisitsTable.doorContactObservation,
        solarPitchStatus: homeVisitsTable.solarPitchStatus,
        homeownerStatus: homeVisitsTable.homeownerStatus,
        hoaStatus: homeVisitsTable.hoaStatus,
        financingReadiness: homeVisitsTable.financingReadiness,
        shadeConcern: homeVisitsTable.shadeConcern,
      propertyType: homeVisitsTable.propertyType,
      })
      .from(homeVisitsTable)
      .where(eq(homeVisitsTable.homeId, homeId));

    const newState = rederiveHomeState(remainingVisits as VisitRowForRederive[]);

    await tx
      .update(homesTable)
      .set({
        currentStatus: newState.currentStatus,
        currentStatusUpdatedAt: new Date(),
        lastVisitedAt: newState.lastVisitedAt,
        lastOutcome: newState.lastOutcome,
        bookedForAt: newState.bookedForAt,
        lastRepName: newState.lastRepName,
        contactName: newState.contactName,
        contactPhone: newState.contactPhone,
        notesSummary: newState.notesSummary,
        hvacAge: newState.hvacAge,
        hasGas: newState.hasGas,
        heareEligible: newState.heareEligible,
        productContext: newState.productContext,
        solarDisposition: newState.solarDisposition,
        doorContactObservation: newState.doorContactObservation,
        solarPitchStatus: newState.solarPitchStatus,
        homeownerStatus: newState.homeownerStatus,
        hoaStatus: newState.hoaStatus,
        financingReadiness: newState.financingReadiness,
        shadeConcern: newState.shadeConcern,
        propertyType: newState.propertyType,
        updatedAt: new Date(),
      })
      .where(eq(homesTable.id, homeId));

    // 5. Decrement neighborhood doorsKnocked (floor at 0)
    await tx
      .update(neighborhoodsTable)
      .set({
        doorsKnocked: sql`GREATEST(${neighborhoodsTable.doorsKnocked} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(neighborhoodsTable.id, neighborhoodId));

    // 6. Recompute condition score if the deleted visit had condition data
    if (visit.hvacCondition || visit.roofCondition) {
      const conditionVisits = await tx
        .select({
          hvacCondition: homeVisitsTable.hvacCondition,
          roofCondition: homeVisitsTable.roofCondition,
        })
        .from(homeVisitsTable)
        .where(
          and(
            eq(homeVisitsTable.neighborhoodId, neighborhoodId),
            sql`${homeVisitsTable.hvacCondition} IS NOT NULL OR ${homeVisitsTable.roofCondition} IS NOT NULL`,
          ),
        );

      const maxCondition = conditionVisits.reduce(
        (max, v) => Math.max(max, computeConditionScore(v.hvacCondition, v.roofCondition)),
        0,
      );

      const [nb] = await tx
        .select({ scoreBreakdown: neighborhoodsTable.scoreBreakdown })
        .from(neighborhoodsTable)
        .where(eq(neighborhoodsTable.id, neighborhoodId))
        .limit(1);

      if (nb?.scoreBreakdown) {
        try {
          const breakdown = JSON.parse(nb.scoreBreakdown);
          if (breakdown.model === "parcel-tract-8factor" && Array.isArray(breakdown.rows)) {
            const rows = breakdown.rows.map((r: { key: string; value: number; detail?: string }) => {
              if (r.key === "condition") {
                return {
                  ...r,
                  value: maxCondition,
                  detail: maxCondition > 0
                    ? `Rep confirmed at door (${conditionVisits.length} home${conditionVisits.length !== 1 ? "s" : ""} checked)`
                    : "Not yet confirmed at door",
                };
              }
              return r;
            });

            const totalScore = rows.reduce((sum: number, r: { value: number }) => sum + r.value, 0);
            const tier = calcTier(totalScore);
            const newBreakdown = JSON.stringify({ ...breakdown, rows, totalScore, tier });

            await tx
              .update(neighborhoodsTable)
              .set({
                knockScore: Math.round(totalScore),
                scoreTier: tier,
                scoreBreakdown: newBreakdown,
                updatedAt: new Date(),
              })
              .where(eq(neighborhoodsTable.id, neighborhoodId));
          }
        } catch {
          // score_breakdown parse error: skip condition update
        }
      }
    }

    return { homeId, neighborhoodId };
  });

  if (!result) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
