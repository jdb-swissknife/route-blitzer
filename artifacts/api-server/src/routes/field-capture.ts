import { Router } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, blitzCampaignsTable, blitzCampaignMembersTable, blitzCampaignProductsTable, blitzCampaignTargetsTable, neighborhoodsTable, productsTable, teamMembershipsTable } from "@workspace/db";
import { requireTeamManager } from "../middlewares/local-auth";
import { captureEnabled, captureCampaign, captureContext } from "../lib/field-capture";

export const fieldCaptureRouter = Router();
fieldCaptureRouter.get("/field-capture", async (req, res) => {
  const capture = await captureCampaign(req, Number(req.query.campaignId));
  if (!capture) { res.json({ enabled: false }); return; }
  const [neighborhood] = await db.select().from(neighborhoodsTable).where(eq(neighborhoodsTable.id, capture.containerId));
  res.json({ enabled: true, campaignId: capture.campaign.id, neighborhood, stateCode: "GA", timezone: "America/New_York", mediaEnabled: true });
});

const setupSchema = z.object({
  name: z.string().trim().min(3).max(100), startDate: z.iso.date(), endDate: z.iso.date(),
  teamMembershipIds: z.array(z.number().int().positive()).min(1),
  acknowledge: z.literal("Georgia GPS capture; no imported homes; team-shared pins"),
}).strict();
// Explicit manager workflow, not a seed or a direct-DB privilege shortcut.
// No external data/provider calls. One honest administrative container per team.
fieldCaptureRouter.post("/field-capture/setup", requireTeamManager, async (req, res) => {
  if (!captureEnabled() || !captureContext(req)) { res.status(404).end(); return; }
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.endDate < parsed.data.startDate) { res.status(400).json({ error: "Explicit dates, selected memberships and capture acknowledgement required" }); return; }
  const input = parsed.data;
  const ids = [...new Set(input.teamMembershipIds)];
  const members = await db.select().from(teamMembershipsTable).where(and(inArray(teamMembershipsTable.id, ids), eq(teamMembershipsTable.teamId, req.teamId!), eq(teamMembershipsTable.status, "active")));
  if (members.length !== ids.length || !ids.includes(req.teamMembershipId!)) { res.status(403).json({ error: "Select active members of your team, including yourself" }); return; }
  const [solar] = await db.select().from(productsTable).where(and(eq(productsTable.code, "solar"), eq(productsTable.status, "active")));
  if (!solar) { res.status(409).json({ error: "Active Solar catalog entry required" }); return; }
  const result = await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${req.teamId!}, 9212026)`);
    const slug = `georgia-field-capture-team-${req.teamId}`;
    const [existing] = await tx.select().from(blitzCampaignsTable).where(and(eq(blitzCampaignsTable.workspaceId, req.workspaceId!), eq(blitzCampaignsTable.slug, slug)));
    if (existing) return { campaignId: existing.id, existing: true };
    const [container] = await tx.insert(neighborhoodsTable).values({ name: "Georgia field capture (administrative container)", city: "", zip: "", county: null, latitude: null, longitude: null, knockScore: null, notes: "No imported properties or geographic neighborhood implied. Each door requires rep-confirmed complete address and pin." }).returning();
    const [campaign] = await tx.insert(blitzCampaignsTable).values({ workspaceId: req.workspaceId!, teamId: req.teamId!, marketSlug: "georgia-statewide", name: input.name, slug, objective: "Separate Regrid reference app; Pulsia confirmed GPS/manual pins and visits", status: "active", timezone: "America/New_York", startDate: input.startDate, endDate: input.endDate, createdByUserId: req.userId!, activatedAt: new Date(), settings: { fieldCaptureMode: "georgia_gps_v1", fieldCaptureNeighborhoodId: container.id, marketStateCode: "GA", hideScores: true, scoreVisibility: "hidden", routeOrdering: "neutral", targetingMode: "unscored", territoryVisibilityMode: "shared_pool", salesOfferingPolicy: "solar_first_v1", captureAcknowledgement: input.acknowledge } }).returning();
    await tx.insert(blitzCampaignTargetsTable).values({ blitzCampaignId: campaign.id, neighborhoodId: container.id, status: "selected", combinedScore: null, sourceReadiness: { source: "rep_confirmed_field_capture", importedHomes: false } });
    await tx.insert(blitzCampaignMembersTable).values(members.map(m => ({ blitzCampaignId: campaign.id, teamMembershipId: m.id, campaignRole: m.role === "rep" ? "rep" : "manager", participationStatus: "selected" })));
    await tx.insert(blitzCampaignProductsTable).values({ blitzCampaignId: campaign.id, productId: solar.id, role: "offer_only", weight: 0 });
    return { campaignId: campaign.id, existing: false };
  });
  res.status(result.existing ? 200 : 201).json(result);
});
