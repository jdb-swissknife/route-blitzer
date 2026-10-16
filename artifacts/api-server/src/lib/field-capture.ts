import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { db, blitzCampaignsTable } from "@workspace/db";
import { resolveCampaignForVisit, type CampaignContext } from "./blitz-campaigns";
import { hasCompleteAddress } from "../../../../lib/parcel-prefill";

export const captureEnabled = () => process.env.PULSIA_GEORGIA_PILOT === "true";
export function captureContext(req: Request): CampaignContext | null {
  if (!req.workspaceId || !req.teamId || !req.userId || !req.teamMembershipId || !req.teamMembershipRole || req.teamMembershipStatus !== "active") return null;
  return { workspaceId: req.workspaceId, teamId: req.teamId, userId: req.userId, teamMembershipId: req.teamMembershipId, teamMembershipRole: req.teamMembershipRole };
}
export async function captureCampaign(req: Request, campaignId: number) {
  const context = captureContext(req);
  if (!captureEnabled() || !context || !Number.isSafeInteger(campaignId) || campaignId <= 0) return null;
  const [campaign] = await db.select().from(blitzCampaignsTable).where(and(eq(blitzCampaignsTable.id, campaignId), eq(blitzCampaignsTable.workspaceId, context.workspaceId), eq(blitzCampaignsTable.teamId, context.teamId))).limit(1);
  const containerId = Number(campaign?.settings?.fieldCaptureNeighborhoodId);
  if (campaign?.settings?.fieldCaptureMode !== "georgia_gps_v1" || !Number.isSafeInteger(containerId) || containerId <= 0) return null;
  try { await resolveCampaignForVisit(context, campaignId, containerId); } catch { return null; }
  return { campaign, containerId };
}
export function confirmedGeorgiaDoor(body: Record<string, unknown>): boolean {
  // Coarse safety envelope, NOT a parcel or legal/state boundary determination.
  // Rep explicitly confirms Georgia and the door/address; no location inference.
  return body.locationConfirmed === true && body.stateCode === "GA" &&
    typeof body.latitude === "number" && Number.isFinite(body.latitude) && body.latitude >= 30.3 && body.latitude <= 35.1 &&
    typeof body.longitude === "number" && Number.isFinite(body.longitude) && body.longitude >= -85.7 && body.longitude <= -80.7 &&
    typeof body.streetAddress === "string" && hasCompleteAddress(body.streetAddress);
}
