import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { db, homesTable, homeVisitsTable } from "@workspace/db";
import { captureCampaign } from "./field-capture";
import {
  countyTesterAllowed,
  parcelFeatureEnabled,
} from "./parcel-confirmation";
import { canSeeAllReps } from "../middlewares/local-auth";
import { normalizeTerritoryVisibilityMode } from "./blitz-campaigns";
import { repZoneVisibility } from "./home-visibility";
export async function fieldNoteHome(
  req: Request,
  campaignId: number,
  homeId: number,
) {
  if (
    !Number.isSafeInteger(campaignId) ||
    campaignId <= 0 ||
    !Number.isSafeInteger(homeId) ||
    homeId <= 0
  )
    return null;
  const scope = await captureCampaign(req, campaignId);
  if (!scope || !Number.isSafeInteger(homeId) || homeId <= 0) return null;
  const [h] = await db
    .select({ id: homesTable.id, parcelIdentity: homesTable.parcelIdentity })
    .from(homesTable)
    .where(
      and(
        eq(homesTable.id, homeId),
        eq(homesTable.blitzCampaignId, campaignId),
        eq(homesTable.neighborhoodId, scope.containerId),
        canSeeAllReps(req.userRole)
          ? undefined
          : repZoneVisibility(
              req.userId!,
              campaignId,
              normalizeTerritoryVisibilityMode(
                scope.campaign.settings?.territoryVisibilityMode,
              ),
            ),
      ),
    )
    .limit(1);
  if (!h || !h.parcelIdentity || !parcelFeatureEnabled()) return null;
  if (h.parcelIdentity) {
    try {
      if (!countyTesterAllowed(JSON.parse(h.parcelIdentity)[0], req.userId!))
        return null;
    } catch {
      return null;
    }
  }
  return h;
}
export async function fieldNoteVisit(
  req: Request,
  visitId: number,
  campaignId?: number,
) {
  if (
    !Number.isSafeInteger(visitId) ||
    visitId <= 0 ||
    (campaignId !== undefined &&
      (!Number.isSafeInteger(campaignId) || campaignId <= 0))
  )
    return null;
  const [v] = await db
    .select({
      id: homeVisitsTable.id,
      homeId: homeVisitsTable.homeId,
      campaignId: homeVisitsTable.blitzCampaignId,
    })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, visitId))
    .limit(1);
  if (
    !v?.homeId ||
    !v.campaignId ||
    (campaignId !== undefined && v.campaignId !== campaignId) ||
    !(await fieldNoteHome(req, v.campaignId, v.homeId))
  )
    return null;
  return v;
}
