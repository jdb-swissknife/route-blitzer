import { Router, type IRouter, type Request, type Response } from "express";
import { z } from "zod/v4";
import { productsTable, db } from "@workspace/db";
import { asc, eq } from "drizzle-orm";
import { requireTeamManager, requireTeamMember } from "../middlewares/local-auth";
import {
  activateCampaign,
  buildCampaignTargets,
  CampaignError,
  createCampaign,
  getCampaignDetail,
  getCampaignTerritoryMode,
  listCampaignClaims,
  listCampaigns,
  listNeighborhoodClaims,
  previewCampaign,
  releasePilotCampaign,
  transitionCampaignStatus,
  updateCampaign,
  updateCampaignTerritoryMode,
  type CampaignContext,
} from "../lib/blitz-campaigns";
import {
  applyCampaignZoneBoundary,
  buildCampaignTerritory,
  buildCampaignZones,
  changeCampaignZoneOwner,
  createCampaignZone,
  deleteCampaignZone,
  getCampaignHomePoints,
  getRepZoneTint,
  previewCampaignZoneBoundary,
  replaceCampaignZoneNeighborhoods,
  requireReadableCampaign,
} from "../lib/blitz-campaign-territory";
import {
  generateCampaignRoute,
  getCampaignRoute,
  listCampaignRoutes,
  updateCampaignRouteStatus,
} from "../lib/blitz-campaign-routes";
import { getCampaignSummary } from "../lib/blitz-campaign-summary";

const router: IRouter = Router();

const RegionSchema = z.object({
  type: z.literal("zip"),
  value: z.string(),
  stateCode: z.string().nullable().optional(),
  countryCode: z.string().nullable().optional(),
});
const ProductSchema = z.object({
  code: z.enum(["hvac", "solar", "battery"]),
  role: z.enum(["targeting", "offer_only"]),
  weight: z.number().int(),
});
const CreateBody = z.object({
  name: z.string(),
  objective: z.string().nullable().optional(),
  startDate: z.string(),
  endDate: z.string().optional(),
  timezone: z.string().optional(),
  regions: z.array(RegionSchema),
  products: z.array(ProductSchema).optional(),
  teamMembershipIds: z.array(z.number().int()),
  targetDoorsPerRepDay: z.number().int().nullable().optional(),
  qualificationProfile: z.enum(["all_residential", "detached_residential"]).optional(),
  marketCity: z.string().nullable().optional(),
  marketStateCode: z.string().nullable().optional(),
  pilotMode: z.boolean().optional(),
  targetingMode: z.enum(["scored", "unscored_neutral"]).optional(),
  teamId: z.number().int().optional(),
});
const PatchBody = CreateBody.partial().omit({ teamId: true });
const IdParams = z.object({ id: z.coerce.number().int().positive() });
const ActivationBody = z.object({ acknowledgedWarningKeys: z.array(z.string()).default([]) });
const PilotReleaseBody = z.object({
  acknowledgement: z.object({
    kind: z.literal("pilot_release"),
    accepted: z.literal(true),
    reason: z.string().min(10).max(1000),
  }),
});
const ZoneParams = z.object({ id: z.coerce.number().int().positive(), zoneId: z.coerce.number().int().positive() });
const ZoneCreateBody = z.object({
  name: z.string(),
  color: z.string(),
  sortOrder: z.number().int().nonnegative(),
  ownerRepUserId: z.number().int().positive().nullable().optional(),
  neighborhoodIds: z.array(z.number().int().positive()).default([]),
  // S67 draw-driven create: optional polygon ring; derives zone_homes.
  boundary: z.array(z.array(z.number())).nullable().optional(),
});
const ZoneOwnerBody = z.object({ ownerRepUserId: z.number().int().positive().nullable() });
const ZoneNeighborhoodsBody = z.object({ neighborhoodIds: z.array(z.number().int().positive()) });
const ZoneBoundaryBody = z.object({ boundary: z.array(z.array(z.number())).nullable() });
const CampaignRouteParams = z.object({ id: z.coerce.number().int().positive() });
const CampaignRouteDetailParams = z.object({ id: z.coerce.number().int().positive(), routePlanId: z.coerce.number().int().positive() });
const GenerateRouteBody = z.object({
  teamMembershipId: z.number().int().positive(),
  routeDate: z.string(),
  maxStops: z.number().int().positive().optional(),
  startLat: z.number().finite().optional(),
  startLng: z.number().finite().optional(),
});
const RouteStatusBody = z.object({ status: z.enum(["planned", "active", "completed"]) });
const TerritoryModeBody = z.object({ mode: z.enum(["shared_pool", "exclusive_zones"]) });

function contextFromRequest(req: Request): CampaignContext {
  if (!req.workspaceId || !req.teamId || !req.userId || !req.teamMembershipId || !req.teamMembershipRole) {
    throw new CampaignError("Canonical team context is required", 403, "TEAM_CONTEXT_REQUIRED");
  }
  return {
    workspaceId: req.workspaceId,
    teamId: req.teamId,
    userId: req.userId,
    teamMembershipId: req.teamMembershipId,
    teamMembershipRole: req.teamMembershipRole,
  };
}

function sendError(res: Response, error: unknown): void {
  if (error instanceof CampaignError) {
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  res.status(500).json({ error: "Campaign operation failed", code: "CAMPAIGN_OPERATION_FAILED" });
}

async function requireRepReadableCampaign(context: CampaignContext, campaignId: number): Promise<void> {
  if (context.teamMembershipRole !== "rep") return;
  const visible = await listCampaigns(context, { repVisibleOnly: true });
  if (!visible.some((campaign) => campaign.id === campaignId)) {
    throw new CampaignError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  }
}

router.get("/blitz-campaigns/:id/routes", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const params = CampaignRouteParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_ROUTE_VALIDATION_FAILED" });
    return;
  }
  try {
    res.json({ routes: await listCampaignRoutes(contextFromRequest(req), params.data.id) });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/routes/generate", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = CampaignRouteParams.safeParse(req.params);
  const body = GenerateRouteBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: body.success ? "Valid campaign id is required" : body.error.message, code: "CAMPAIGN_ROUTE_VALIDATION_FAILED" });
    return;
  }
  try {
    const result = await generateCampaignRoute(contextFromRequest(req), params.data.id, body.data);
    res.status(result.idempotent || result.routePlanId === null ? 200 : 201).json(result);
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/blitz-campaigns/:id/routes/:routePlanId", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const params = CampaignRouteDetailParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Valid campaign and route plan ids are required", code: "CAMPAIGN_ROUTE_VALIDATION_FAILED" });
    return;
  }
  try {
    res.json({ route: await getCampaignRoute(contextFromRequest(req), params.data.id, params.data.routePlanId) });
  } catch (error) {
    sendError(res, error);
  }
});

router.patch("/blitz-campaigns/:id/routes/:routePlanId/status", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = CampaignRouteDetailParams.safeParse(req.params);
  const body = RouteStatusBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: body.success ? "Valid campaign and route plan ids are required" : body.error.message, code: "CAMPAIGN_ROUTE_VALIDATION_FAILED" });
    return;
  }
  try {
    res.json({ route: await updateCampaignRouteStatus(contextFromRequest(req), params.data.id, params.data.routePlanId, body.data.status) });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/blitz-campaigns/:id/territory", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    const territory = await buildCampaignTerritory(contextFromRequest(req), parsed.data.id);
    res.json({ territory });
  } catch (error) {
    sendError(res, error);
  }
});

// Slice 1 configuration surface. This stores the policy for Slice 2 and
// deliberately does not change visibility, zones, homes, or assignments.
router.get("/blitz-campaigns/:id/territory-mode", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "TERRITORY_VISIBILITY_MODE_INVALID" });
    return;
  }
  try {
    res.json(await getCampaignTerritoryMode(contextFromRequest(req), parsed.data.id));
  } catch (error) {
    sendError(res, error);
  }
});

router.patch("/blitz-campaigns/:id/territory-mode", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = IdParams.safeParse(req.params);
  const body = TerritoryModeBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "mode must be shared_pool or exclusive_zones", code: "TERRITORY_VISIBILITY_MODE_INVALID" });
    return;
  }
  try {
    res.json(await updateCampaignTerritoryMode(contextFromRequest(req), params.data.id, body.data.mode));
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/blitz-campaigns/:id/zones", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    const zones = await buildCampaignZones(contextFromRequest(req), parsed.data.id);
    res.json({ zones });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/zones", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = IdParams.safeParse(req.params);
  const body = ZoneCreateBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Invalid campaign zone payload", code: "ZONE_VALIDATION_FAILED" });
    return;
  }
  try {
    const zone = await createCampaignZone(contextFromRequest(req), params.data.id, {
      ...body.data,
      ownerRepUserId: body.data.ownerRepUserId ?? null,
    });
    res.status(201).json({ zone });
  } catch (error) {
    sendError(res, error);
  }
});

router.patch("/blitz-campaigns/:id/zones/:zoneId/owner", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = ZoneParams.safeParse(req.params);
  const body = ZoneOwnerBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "ownerRepUserId must be a positive integer or null", code: "ZONE_VALIDATION_FAILED" });
    return;
  }
  try {
    const zone = await changeCampaignZoneOwner(contextFromRequest(req), params.data.id, params.data.zoneId, body.data.ownerRepUserId);
    res.json({ zone });
  } catch (error) {
    sendError(res, error);
  }
});

router.put("/blitz-campaigns/:id/zones/:zoneId/neighborhoods", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = ZoneParams.safeParse(req.params);
  const body = ZoneNeighborhoodsBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "neighborhoodIds must be an array of positive integers", code: "ZONE_VALIDATION_FAILED" });
    return;
  }
  try {
    const zone = await replaceCampaignZoneNeighborhoods(contextFromRequest(req), params.data.id, params.data.zoneId, body.data.neighborhoodIds);
    res.json({ zone });
  } catch (error) {
    sendError(res, error);
  }
});

// S68: rep zone tint payload — the rep's owned zones (color + boundary +
// sliced home coords) plus unsliced-assigned home coords, one fetch for the
// field map. requireReadableCampaign enforces BOTH scoping axes: campaign
// belongs to the caller's team, and reps must be selected campaign members
// (managers of the owning team pass through; a manager's own tint is their
// owned zones, usually none — harmless).
router.get("/blitz-campaigns/:id/my-zone-homes", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    const context = contextFromRequest(req);
    await requireReadableCampaign(context, parsed.data.id);
    res.json(await getRepZoneTint(context, parsed.data.id));
  } catch (error) {
    sendError(res, error);
  }
});

// S67: draw/redraw a campaign zone boundary; derives zone_homes membership in
// the same transaction. Null boundary clears the drawing + sliced membership.
router.post("/blitz-campaigns/:id/zones/:zoneId/boundary", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = ZoneParams.safeParse(req.params);
  const body = ZoneBoundaryBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "boundary must be null or a ring of [lng, lat] pairs", code: "ZONE_VALIDATION_FAILED" });
    return;
  }
  try {
    const zone = await applyCampaignZoneBoundary(contextFromRequest(req), params.data.id, params.data.zoneId, body.data.boundary);
    res.json({ zone });
  } catch (error) {
    sendError(res, error);
  }
});

// S69: hard-delete a campaign zone (zone_homes cascade; neighborhood
// assignments intentionally retained — they are access grants the manager
// controls separately). Returns the updated zone list. Manager-only,
// team-scoped via requireCampaignZone inside.
router.delete("/blitz-campaigns/:id/zones/:zoneId", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = ZoneParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Valid campaign and zone ids are required", code: "ZONE_VALIDATION_FAILED" });
    return;
  }
  try {
    const zones = await deleteCampaignZone(contextFromRequest(req), params.data.id, params.data.zoneId);
    res.json({ zones });
  } catch (error) {
    sendError(res, error);
  }
});

// S67: campaign-scoped boundary preview (team-scoped from day one — closes the
// S66 legacy boundary-preview cross-team leak for the campaign surface).
router.post("/blitz-campaigns/:id/zones/boundary-preview", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = IdParams.safeParse(req.params);
  const body = z.object({ boundary: z.array(z.array(z.number())) }).safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "boundary must be a ring of [lng, lat] pairs", code: "ZONE_VALIDATION_FAILED" });
    return;
  }
  try {
    const preview = await previewCampaignZoneBoundary(contextFromRequest(req), params.data.id, body.data.boundary);
    res.json({ preview });
  } catch (error) {
    sendError(res, error);
  }
});

// S67 fix: compact home coordinates for the draw planner — a single giant
// neighborhood renders as one centroid circle, so the planner map needs the
// actual home dots to carve around. Managers only (planning surface).
router.get("/blitz-campaigns/:id/homes-points", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = IdParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    const points = await getCampaignHomePoints(contextFromRequest(req), params.data.id);
    res.json({ points });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/products", requireTeamMember, async (_req: Request, res: Response): Promise<void> => {
  const products = await db
    .select({
      id: productsTable.id,
      code: productsTable.code,
      name: productsTable.name,
      category: productsTable.category,
      status: productsTable.status,
      metadata: productsTable.metadata,
    })
    .from(productsTable)
    .where(eq(productsTable.status, "active"))
    .orderBy(asc(productsTable.code));
  res.json({ products });
});

router.get("/blitz-campaigns/active", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  try {
    const context = contextFromRequest(req);
    const campaigns = await listCampaigns(context, {
      activeOnly: true,
      repVisibleOnly: context.teamMembershipRole === "rep",
    });
    res.json({ campaigns, campaign: campaigns[0] ?? null });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/blitz-campaigns", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  try {
    const context = contextFromRequest(req);
    const campaigns = await listCampaigns(context, { repVisibleOnly: context.teamMembershipRole === "rep" });
    res.json({ campaigns });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const parsed = CreateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message, code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    const context = contextFromRequest(req);
    if (parsed.data.teamId !== undefined && parsed.data.teamId !== context.teamId) {
      throw new CampaignError("teamId must match the authenticated session team", 403, "TEAM_SCOPE_VIOLATION");
    }
    const campaign = await createCampaign(context, parsed.data);
    res.status(campaign.idempotent ? 200 : 201).json({ campaign, idempotent: campaign.idempotent });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/blitz-campaigns/:id", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required" });
    return;
  }
  try {
    const context = contextFromRequest(req);
    await requireRepReadableCampaign(context, parsed.data.id);
    res.json({ campaign: await getCampaignDetail(context, parsed.data.id) });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/blitz-campaigns/:id/summary", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    const context = contextFromRequest(req);
    await requireRepReadableCampaign(context, parsed.data.id);
    res.json({ summary: await getCampaignSummary(context, parsed.data.id) });
  } catch (error) {
    sendError(res, error);
  }
});

router.patch("/blitz-campaigns/:id", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = IdParams.safeParse(req.params);
  const body = PatchBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  if (!body.success) {
    res.status(400).json({ error: body.error.message, code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    res.json({ campaign: await updateCampaign(contextFromRequest(req), params.data.id, body.data) });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/preview", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required" });
    return;
  }
  try {
    res.json({ preview: await previewCampaign(contextFromRequest(req), parsed.data.id) });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/build-targets", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required" });
    return;
  }
  try {
    res.json({ result: await buildCampaignTargets(contextFromRequest(req), parsed.data.id) });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/blitz-campaigns/:id/claims", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required" });
    return;
  }
  try {
    const claims = await listCampaignClaims(contextFromRequest(req), parsed.data.id);
    res.json({ claims });
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/territory-claims", requireTeamMember, async (req: Request, res: Response): Promise<void> => {
  const query = z.object({ neighborhoodId: z.coerce.number().int().positive() }).safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "neighborhoodId must be a positive integer" });
    return;
  }
  try {
    const claims = await listNeighborhoodClaims(contextFromRequest(req), query.data.neighborhoodId);
    res.json({ claims });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/activate", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = IdParams.safeParse(req.params);
  const body = ActivationBody.safeParse(req.body ?? {});
  if (!params.success) {
    res.status(400).json({ error: "Valid campaign id is required", code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  if (!body.success) {
    res.status(400).json({ error: body.error.message, code: "CAMPAIGN_VALIDATION_FAILED" });
    return;
  }
  try {
    res.json({ campaign: await activateCampaign(contextFromRequest(req), params.data.id, body.data.acknowledgedWarningKeys) });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/release-pilot", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const params = IdParams.safeParse(req.params);
  const body = PilotReleaseBody.safeParse(req.body ?? {});
  if (!params.success || !body.success) {
    res.status(400).json({ error: body.success ? "Valid campaign id is required" : body.error.message, code: "PILOT_RELEASE_VALIDATION_FAILED" });
    return;
  }
  try {
    res.json({ campaign: await releasePilotCampaign(contextFromRequest(req), params.data.id, body.data.acknowledgement) });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/pause", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required" });
    return;
  }
  try {
    res.json({ campaign: await transitionCampaignStatus(contextFromRequest(req), parsed.data.id, "paused") });
  } catch (error) {
    sendError(res, error);
  }
});

router.post("/blitz-campaigns/:id/complete", requireTeamManager, async (req: Request, res: Response): Promise<void> => {
  const parsed = IdParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid campaign id is required" });
    return;
  }
  try {
    res.json({ campaign: await transitionCampaignStatus(contextFromRequest(req), parsed.data.id, "completed") });
  } catch (error) {
    sendError(res, error);
  }
});

export default router;
