import { Router, type IRouter } from "express";
import { eq, sql, and, gte, lte, desc, isNotNull, inArray, isNull } from "drizzle-orm";
import {
  db,
  neighborhoodsTable,
  neighborhoodAssignmentsTable,
  homeVisitsTable,
  blitzCampaignTargetsTable,
  blitzCampaignParcelsTable,
  type Neighborhood,
} from "@workspace/db";
import { zonesTable, zoneNeighborhoodsTable } from "../../../../lib/db/src/schema/zones";
import { buildCompatibleManagerZoneRows, type ManagerZoneSummary } from "../lib/zones";
import { getNeighborhoodHull } from "../lib/parcel-hulls";
import { requireReadableCampaign } from "../lib/blitz-campaign-territory";
import { visibleNeighborhoodIdsForTeam } from "../lib/team-scoping";
import { requireAuth, requireManager } from "../middlewares/local-auth";

const router: IRouter = Router();

// List neighborhoods with optional filters.
// Reps only see neighborhoods where they have an active assignment.
// Managers see everything.
router.get("/neighborhoods", async (req, res): Promise<void> => {
  const zip = req.query.zip as string | undefined;
  const minScore = req.query.minScore ? parseInt(req.query.minScore as string) : undefined;
  const tier = req.query.tier as string | undefined;

  const conditions = [];
  if (zip) conditions.push(eq(neighborhoodsTable.zip, zip));
  if (minScore != null) conditions.push(gte(neighborhoodsTable.knockScore, minScore));
  if (tier) conditions.push(eq(neighborhoodsTable.scoreTier, tier));

  // Reps are scoped to their active assignments
  if (req.userRole === "rep" && req.userId) {
    const assignments = await db
      .select({ neighborhoodId: neighborhoodAssignmentsTable.neighborhoodId })
      .from(neighborhoodAssignmentsTable)
      .where(
        and(
          eq(neighborhoodAssignmentsTable.repUserId, req.userId),
          isNull(neighborhoodAssignmentsTable.revokedAt),
        ),
      );
    const assignedIds = assignments.map((a) => a.neighborhoodId);
    if (assignedIds.length === 0) {
      res.json([]);
      return;
    }
    conditions.push(inArray(neighborhoodsTable.id, assignedIds));
  } else if (req.userRole === "manager" && req.teamId) {
    // Multi-team scoping (S66): managers no longer see neighborhoods claimed
    // exclusively by another team's campaign. Team targets + untargeted
    // legacy pool stay visible.
    const scope = await visibleNeighborhoodIdsForTeam(req.teamId);
    if (scope.scoped && scope.excludeIds?.length) {
      conditions.push(sql`${neighborhoodsTable.id} <> ALL(${sql.raw(`ARRAY[${scope.excludeIds.join(",")}]::int[]`)})`);
    }
  }

  const neighborhoods = await db
    .select({
      id: neighborhoodsTable.id,
      name: neighborhoodsTable.name,
      city: neighborhoodsTable.city,
      zip: neighborhoodsTable.zip,
      county: neighborhoodsTable.county,
      startAddress: neighborhoodsTable.startAddress,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      knockScore: neighborhoodsTable.knockScore,
      scoreTier: neighborhoodsTable.scoreTier,
      yearBuiltAvg: neighborhoodsTable.yearBuiltAvg,
      isGas: neighborhoodsTable.isGas,
      ownerOccupancyPct: neighborhoodsTable.ownerOccupancyPct,
      medianIncome: neighborhoodsTable.medianIncome,
      medianHomeValue: neighborhoodsTable.medianHomeValue,
      longOwnershipPct: neighborhoodsTable.longOwnershipPct,
      roofScore: neighborhoodsTable.roofScore,
      englishSpeakingPct: neighborhoodsTable.englishSpeakingPct,
      scoreBreakdown: neighborhoodsTable.scoreBreakdown,
      lastKnockedAt: neighborhoodsTable.lastKnockedAt,
      doorsKnocked: neighborhoodsTable.doorsKnocked,
      notes: neighborhoodsTable.notes,
    })
    .from(neighborhoodsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(neighborhoodsTable.knockScore));

  res.json(neighborhoods);
});

// Get single neighborhood with visit history, hull polygon, and zone color
router.get("/neighborhoods/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const requestedCampaignId = req.query.campaignId == null ? undefined : Number(req.query.campaignId);
  if (requestedCampaignId !== undefined && (!Number.isInteger(requestedCampaignId) || requestedCampaignId <= 0)) {
    res.status(400).json({ error: "campaignId must be a positive integer" });
    return;
  }
  if (requestedCampaignId !== undefined) {
    if (!req.workspaceId || !req.teamId || !req.userId || !req.teamMembershipId || !req.teamMembershipRole) {
      res.status(403).json({ error: "Canonical campaign context is required" });
      return;
    }
    try {
      await requireReadableCampaign(
        {
          workspaceId: req.workspaceId,
          teamId: req.teamId,
          userId: req.userId,
          teamMembershipId: req.teamMembershipId,
          teamMembershipRole: req.teamMembershipRole,
        },
        requestedCampaignId,
      );
    } catch {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }
    const [target] = await db
      .select({ id: blitzCampaignTargetsTable.id })
      .from(blitzCampaignTargetsTable)
      .where(and(eq(blitzCampaignTargetsTable.blitzCampaignId, requestedCampaignId), eq(blitzCampaignTargetsTable.neighborhoodId, id)))
      .limit(1);
    if (!target) {
      res.status(404).json({ error: "Neighborhood is not part of this campaign" });
      return;
    }
  }

  const [neighborhood] = await db
    .select()
    .from(neighborhoodsTable)
    .where(eq(neighborhoodsTable.id, id));

  if (!neighborhood) {
    res.status(404).json({ error: "Neighborhood not found" });
    return;
  }

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      streetAddress: homeVisitsTable.streetAddress,
      visitedAt: homeVisitsTable.visitedAt,
      outcome: homeVisitsTable.outcome,
      contactName: homeVisitsTable.contactName,
      contactPhone: homeVisitsTable.contactPhone,
      hvacAge: homeVisitsTable.hvacAge,
      hasGas: homeVisitsTable.hasGas,
      heareEligible: homeVisitsTable.heareEligible,
      notes: homeVisitsTable.notes,
    })
    .from(homeVisitsTable)
    .where(
      requestedCampaignId === undefined
        ? eq(homeVisitsTable.neighborhoodId, id)
        : and(eq(homeVisitsTable.neighborhoodId, id), eq(homeVisitsTable.blitzCampaignId, requestedCampaignId)),
    )
    .orderBy(desc(homeVisitsTable.visitedAt));

  const parcelContext = requestedCampaignId === undefined
    ? []
    : await db
        .select({
          id: blitzCampaignParcelsTable.id,
          parcelId: blitzCampaignParcelsTable.parcelId,
          propertyType: blitzCampaignParcelsTable.propertyType,
          landUseCode: blitzCampaignParcelsTable.landUseCode,
          situsAddress: blitzCampaignParcelsTable.situsAddress,
          latitude: blitzCampaignParcelsTable.latitude,
          longitude: blitzCampaignParcelsTable.longitude,
          boundary: blitzCampaignParcelsTable.boundary,
          isQualified: blitzCampaignParcelsTable.isQualified,
          sourceLabel: blitzCampaignParcelsTable.sourceLabel,
        })
        .from(blitzCampaignParcelsTable)
        .where(and(
          eq(blitzCampaignParcelsTable.blitzCampaignId, requestedCampaignId),
          eq(blitzCampaignParcelsTable.neighborhoodId, id),
        ))
        .orderBy(blitzCampaignParcelsTable.parcelId);

  // Look up zone color for this neighborhood
  const [zoneLink] = await db
    .select({
      zoneId: zoneNeighborhoodsTable.zoneId,
      zoneColor: zonesTable.color,
      zoneName: zonesTable.name,
    })
    .from(zoneNeighborhoodsTable)
    .innerJoin(zonesTable, eq(zoneNeighborhoodsTable.zoneId, zonesTable.id))
    .where(
      requestedCampaignId === undefined
        ? eq(zoneNeighborhoodsTable.neighborhoodId, id)
        : and(
            eq(zoneNeighborhoodsTable.neighborhoodId, id),
            eq(zoneNeighborhoodsTable.blitzCampaignId, requestedCampaignId),
            eq(zonesTable.blitzCampaignId, requestedCampaignId),
          ),
    );

  // Look up parcel hull for this neighborhood
  const hull = getNeighborhoodHull(neighborhood.name);

  res.json({
    ...neighborhood,
    visits,
    parcelContext,
    hull: hull,
    zoneColor: zoneLink?.zoneColor ?? null,
    zoneName: zoneLink?.zoneName ?? null,
  });
});

// Field allowlist for neighborhood writes (S66): prevents mass-assignment of
// arbitrary body fields (e.g. coverageOverrideByUserId, doorsKnocked) through
// the legacy create/update endpoints.
const NEIGHBORHOOD_WRITABLE_FIELDS = new Set([
  "name",
  "city",
  "zip",
  "county",
  "startAddress",
  "notes",
  "latitude",
  "longitude",
  "knockScore",
  "scoreTier",
  "scoreBreakdown",
]);

function pickNeighborhoodWritableFields(body: Record<string, unknown>): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const field of NEIGHBORHOOD_WRITABLE_FIELDS) {
    if (body[field] !== undefined) picked[field] = body[field];
  }
  return picked;
}

// Create neighborhood (manager-only, allowlisted fields)
router.post("/neighborhoods", requireManager, requireAuth, async (req, res): Promise<void> => {
  const values = pickNeighborhoodWritableFields((req.body ?? {}) as Record<string, unknown>);
  if (!values.name || !values.city || !values.zip) {
    res.status(400).json({ error: "name, city, and zip are required" });
    return;
  }
  const [created] = await db
    .insert(neighborhoodsTable)
    .values(values as typeof neighborhoodsTable.$inferInsert)
    .returning();
  res.status(201).json(created);
});

// Update neighborhood (manager-only, allowlisted fields)
router.put("/neighborhoods/:id", requireManager, requireAuth, async (req, res): Promise<void> => {
  const id = Number.parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const values = pickNeighborhoodWritableFields((req.body ?? {}) as Record<string, unknown>);
  if (Object.keys(values).length === 0) {
    res.status(400).json({ error: "No writable fields supplied" });
    return;
  }
  const [updated] = await db
    .update(neighborhoodsTable)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(neighborhoodsTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Neighborhood not found" });
    return;
  }
  res.json(updated);
});

// Get all distinct zips (for filter dropdowns)
router.get("/neighborhoods/meta/zips", async (_req, res): Promise<void> => {
  const result = await db
    .selectDistinct({ zip: neighborhoodsTable.zip })
    .from(neighborhoodsTable)
    .orderBy(neighborhoodsTable.zip);
  res.json(result.map((r: { zip: string }) => r.zip));
});

// GET /my-zones — zones owned by the current rep (for rep map coloring)
router.get("/my-zones", async (req, res): Promise<void> => {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  // Find zones where this rep is the owner
  const ownedZones = await db
    .select({ id: zonesTable.id })
    .from(zonesTable)
    .where(and(eq(zonesTable.ownerRepUserId, req.userId), eq(zonesTable.status, "active")));

  if (ownedZones.length === 0) {
    res.json({ zones: [] });
    return;
  }

  const zoneIds = ownedZones.map((z) => z.id);
  const zones: ManagerZoneSummary[] = await buildCompatibleManagerZoneRows({
    zoneIds,
    ownerRepUserId: req.userId,
    teamId: req.teamId,
  });
  res.json({ zones });
});

export default router;
