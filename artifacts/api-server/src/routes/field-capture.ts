import { Router } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, blitzCampaignsTable, blitzCampaignMembersTable, blitzCampaignProductsTable, blitzCampaignTargetsTable, neighborhoodsTable, productsTable, teamMembershipsTable, usersTable } from "@workspace/db";
import { requireTeamManager } from "../middlewares/local-auth";
import { captureEnabled, captureCampaign, captureContext } from "../lib/field-capture";
import { pilotSetupWindow, pilotWritePaused, pilotPreflightUser } from "../lib/pilot-setup-window";
import { logger } from '../lib/logger';
import { readSignedParcel, parcelFeatureEnabled, countyTesterAllowed } from '../lib/parcel-confirmation';
import { hasCompleteAddress, parcelKey } from '../../../../lib/parcel-prefill';
import { fieldPresenceStore, PresenceConflict } from '../lib/field-presence-store';
import { fieldPropertyKey } from '../../../../lib/field-presence';
import { fieldNotesRouter } from './field-notes';
import { fieldAddressRouter } from './field-address-location';

export const fieldCaptureRouter = Router();
fieldCaptureRouter.use(fieldNotesRouter);
fieldCaptureRouter.use(fieldAddressRouter(captureCampaign));
const presenceSchema=z.object({campaignId:z.number().int().positive(),lat:z.number().finite().min(30.3).max(35.1),lng:z.number().finite().min(-85.7).max(-80.7),confirmationToken:z.string().min(1).max(16000),operationId:z.uuid().optional()}).strict();
const leaseSchema=z.object({campaignId:z.number().int().positive(),id:z.uuid()}).strict();
fieldCaptureRouter.get('/field-capture/presence',async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  const campaignId=Number(req.query.campaignId);
  if(!parcelFeatureEnabled()||!await captureCampaign(req,campaignId)){res.status(404).end();return;}
  res.json({presence:fieldPresenceStore.list(req.teamId!,campaignId).filter(p=>countyTesterAllowed(JSON.parse(p.parcelKey)[0],req.userId!)),observedAt:Date.now()});
});
fieldCaptureRouter.post('/field-capture/presence',async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  const parsed=presenceSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'A signed Georgia roof selection is required.'});return;}
  const {campaignId,lat,lng,confirmationToken}=parsed.data;
  if(!parcelFeatureEnabled()||!await captureCampaign(req,campaignId)){res.status(404).end();return;}
  try{
    const p=readSignedParcel(confirmationToken,{userId:req.userId!,teamId:req.teamId!,campaignId,point:{lat,lon:lng}});
    if(p.lookupMode!=='tap'||!hasCompleteAddress(p.completeAddress))throw new Error('Choose a verified roof with a complete address before marking at door.');
    const presence=fieldPresenceStore.claim({teamId:req.teamId!,campaignId,userId:req.userId!,repName:req.repName||'Team member',parcelKey:fieldPropertyKey(p),lat,lng,address:p.completeAddress},parsed.data.operationId);
    res.status(201).json({presence});
  }catch(error){res.status(error instanceof PresenceConflict?409:400).json({error:error instanceof Error?error.message:'Activity could not be shared.'});}
});
fieldCaptureRouter.patch('/field-capture/presence',async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');const parsed=leaseSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).end();return;}
  const {campaignId,id}=parsed.data;
  if(!parcelFeatureEnabled()||!await captureCampaign(req,campaignId)){res.status(404).end();return;}
  const existing=fieldPresenceStore.list(req.teamId!,campaignId).find(p=>p.id===id&&p.userId===req.userId);
  if(existing&&!countyTesterAllowed(JSON.parse(existing.parcelKey)[0],req.userId!)){res.status(404).end();return;}
  const presence=fieldPresenceStore.renew(req.teamId!,campaignId,req.userId!,id);
  if(!presence){res.status(410).json({error:'At-door indicator expired. Resume explicitly when ready.'});return;}
  res.json({presence});
});
fieldCaptureRouter.delete('/field-capture/presence',async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');const parsed=leaseSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).end();return;}
  const {campaignId,id}=parsed.data;
  if(!parcelFeatureEnabled()||!await captureCampaign(req,campaignId)){res.status(404).end();return;}
  fieldPresenceStore.leave(req.teamId!,campaignId,req.userId!,id);res.status(204).end();
});
const locateLogger=logger.child({component:'field_locate'},{level:'info'});
const locateSchema=z.object({campaignId:z.number().int().positive(),buildId:z.string().min(1).max(180),buildVersion:z.string().min(1).max(60),buildTimestamp:z.iso.datetime(),attemptId:z.string().min(1).max(80),reason:z.enum(['open','recenter']),phase:z.enum(['attempt','fix','error','timeout']),accuracy:z.number().finite().nonnegative().max(10000000).nullable(),timestamp:z.iso.datetime(),code:z.number().int().min(1).max(3).optional()}).strict();
const locateRates=new Map<number,{at:number;count:number}>();
// Narrow, authorized diagnostics. No raw GPS coordinates, address, owner or client-error payloads.
fieldCaptureRouter.post('/field-capture/locate-diagnostics',async(req,res)=>{
  const parsed=locateSchema.safeParse(req.body);
  if(!parsed.success){res.status(400).json({error:'Valid build and locate diagnostics required'});return;}
  if(!req.userId || !await captureCampaign(req,parsed.data.campaignId)){res.status(404).end();return;}
  const now=Date.now(),prior=locateRates.get(req.userId);
  if(prior && now-prior.at<60000 && prior.count>=180){res.status(429).end();return;}
  locateRates.set(req.userId,prior && now-prior.at<60000?{...prior,count:prior.count+1}:{at:now,count:1});
  if(locateRates.size>1000)for(const [id,r] of locateRates)if(now-r.at>=60000)locateRates.delete(id);
  locateLogger.info({locate:parsed.data,userId:req.userId,teamId:req.teamId,receivedAt:new Date(now).toISOString()},'Georgia Field locate');
  res.setHeader('Cache-Control','no-store');res.status(202).json({accepted:true,attemptId:parsed.data.attemptId});
});
fieldCaptureRouter.get("/field-capture/readiness", async (req, res) => {
  if (!captureEnabled() || !req.teamId) { res.status(404).end(); return; }
  const [campaign] = await db.select().from(blitzCampaignsTable).where(and(eq(blitzCampaignsTable.teamId, req.teamId), eq(blitzCampaignsTable.slug, `georgia-field-capture-team-${req.teamId}`)));
  const members = await db.select({ id: teamMembershipsTable.id, userId: usersTable.id, name: usersTable.username, role: teamMembershipsTable.role, status: teamMembershipsTable.status }).from(teamMembershipsTable).innerJoin(usersTable, eq(usersTable.id, teamMembershipsTable.userId)).where(eq(teamMembershipsTable.teamId, req.teamId));
  const selected = campaign ? await db.select({ id: blitzCampaignMembersTable.teamMembershipId }).from(blitzCampaignMembersTable).where(and(eq(blitzCampaignMembersTable.blitzCampaignId, campaign.id), eq(blitzCampaignMembersTable.participationStatus, "selected"))) : [];
  res.json({ writePaused: pilotWritePaused(), preflightAllowed: pilotPreflightUser("POST", "/api/visits", req.userId), setupWindow: pilotSetupWindow(), campaignId: campaign?.id ?? null, campaignName: campaign?.name ?? "Georgia Statewide Pilot", startDate: campaign?.startDate ?? "2026-09-19", endDate: campaign?.endDate ?? "2026-10-05", members: members.map(m => ({ ...m, selected: selected.some(s => s.id === m.id) })) });
});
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
  const [hvac] = await db.select().from(productsTable).where(and(eq(productsTable.code, "hvac"), eq(productsTable.status, "active")));
  if (!solar || !hvac) { res.status(409).json({ error: "Active Solar and HVAC catalog entries required" }); return; }
  const result = await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${req.teamId!}, 9212026)`);
    const lockedMembers = await tx.select().from(teamMembershipsTable).where(and(inArray(teamMembershipsTable.id, ids), eq(teamMembershipsTable.teamId, req.teamId!), eq(teamMembershipsTable.status, "active"))).for("update");
    if (lockedMembers.length !== ids.length) return { error: "Membership changed during setup; no state was changed" };
    const slug = `georgia-field-capture-team-${req.teamId}`;
    const [existing] = await tx.select().from(blitzCampaignsTable).where(and(eq(blitzCampaignsTable.workspaceId, req.workspaceId!), eq(blitzCampaignsTable.slug, slug)));
    if (existing) {
      if (existing.teamId !== req.teamId || existing.status !== "active" || existing.settings?.fieldCaptureMode !== "georgia_gps_v1" || existing.name !== input.name || existing.startDate !== input.startDate || existing.endDate !== input.endDate) return { error: "Existing campaign differs; no state was changed" };
      // The generic draft editor correctly rejects active campaigns. This scoped
      // manager operation adds explicitly selected active members, never removes
      // existing participation or rewrites the campaign, targets, visits or dates.
      for (const member of members) {
        await tx.insert(blitzCampaignMembersTable).values({ blitzCampaignId: existing.id, teamMembershipId: member.id, campaignRole: member.role === "rep" ? "rep" : "manager", participationStatus: "selected" }).onConflictDoUpdate({ target: [blitzCampaignMembersTable.blitzCampaignId, blitzCampaignMembersTable.teamMembershipId], set: { participationStatus: "selected", campaignRole: member.role === "rep" ? "rep" : "manager" } });
      }
      // Add availability without changing existing scoring roles or saved work.
      await tx.insert(productsTable).values([{ code: "roof", name: "Roof" }, { code: "water_filtration", name: "Water Filtration" }]).onConflictDoNothing();
      await tx.insert(blitzCampaignProductsTable).values([solar, hvac].map(product => ({ blitzCampaignId: existing.id, productId: product.id, role: "offer_only" as const, weight: 0 }))).onConflictDoNothing();
      return { campaignId: existing.id, existing: true };
    }
    const [container] = await tx.insert(neighborhoodsTable).values({ name: "Georgia field capture (administrative container)", city: "", zip: "", county: null, latitude: null, longitude: null, knockScore: null, notes: "No imported properties or geographic neighborhood implied. Each door requires rep-confirmed complete address and pin." }).returning();
    await tx.insert(productsTable).values([{ code: "roof", name: "Roof" }, { code: "water_filtration", name: "Water Filtration" }]).onConflictDoNothing();
    const [campaign] = await tx.insert(blitzCampaignsTable).values({ workspaceId: req.workspaceId!, teamId: req.teamId!, marketSlug: "georgia-statewide", name: input.name, slug, objective: "Separate Regrid reference app; Pulsia confirmed GPS/manual pins and visits", status: "active", timezone: "America/New_York", startDate: input.startDate, endDate: input.endDate, createdByUserId: req.userId!, activatedAt: new Date(), settings: { fieldCaptureMode: "georgia_gps_v1", fieldCaptureNeighborhoodId: container.id, marketStateCode: "GA", hideScores: true, scoreVisibility: "hidden", routeOrdering: "neutral", targetingMode: "unscored", territoryVisibilityMode: "shared_pool", salesOfferingPolicy: "solar_first_v1", captureAcknowledgement: input.acknowledge } }).returning();
    await tx.insert(blitzCampaignTargetsTable).values({ blitzCampaignId: campaign.id, neighborhoodId: container.id, status: "selected", combinedScore: null, sourceReadiness: { source: "rep_confirmed_field_capture", importedHomes: false } });
    await tx.insert(blitzCampaignMembersTable).values(members.map(m => ({ blitzCampaignId: campaign.id, teamMembershipId: m.id, campaignRole: m.role === "rep" ? "rep" : "manager", participationStatus: "selected" })));
    await tx.insert(blitzCampaignProductsTable).values([solar, hvac].map(product => ({ blitzCampaignId: campaign.id, productId: product.id, role: "offer_only" as const, weight: 0 })));
    return { campaignId: campaign.id, existing: false };
  });
  if ("error" in result) { res.status(409).json(result); return; }
  res.status(result.existing ? 200 : 201).json(result);
});
