import { Router, type IRouter } from "express";
import { visitForReview } from '../lib/parcel-confirmation';
import { captureCampaign } from "../lib/field-capture";
import { and, desc, eq, exists, isNull, or, sql, type SQL } from "drizzle-orm";
import {
  db,
  homeTasksTable,
  homeVisitsTable,
  homesTable,
  neighborhoodAssignmentsTable,
  neighborhoodsTable,
  blitzCampaignsTable,
} from "@workspace/db";
import { canSeeAllReps } from "../middlewares/local-auth";
import { campaignBelongsToTeam, campaignIdsForTeam, campaignScopeCondition, legacyDataVisibleToTeam } from "../lib/team-scoping";
import { requireReadableCampaign } from "../lib/blitz-campaign-territory";
import { normalizeTerritoryVisibilityMode } from "../lib/blitz-campaigns";

const router: IRouter = Router();

function campaignContextFromRequest(req: import("express").Request) {
  if (!req.workspaceId || !req.teamId || !req.userId || !req.teamMembershipId || !req.teamMembershipRole) return null;
  return {
    workspaceId: req.workspaceId,
    teamId: req.teamId,
    userId: req.userId,
    teamMembershipId: req.teamMembershipId,
    teamMembershipRole: req.teamMembershipRole,
  };
}

const STATUS_ORDER: Record<string, number> = {
  callback_due: 0,
  booked: 1,
  retry_not_home: 2,
  unreviewed: 3,
  to_knock: 4,
  not_interested: 5,
};

/**
 * Slice 2 campaign-specific zone predicate. Shared Pool retains unsliced
 * assigned homes; Exclusive Zones permits only homes in the rep's owned active
 * campaign zones. The no-campaign branch preserves legacy behavior.
 */
function repZoneVisibility(userId: number, campaignId: number | undefined, mode: "shared_pool" | "exclusive_zones"): SQL {
  const owned = campaignId === undefined
    ? sql`EXISTS (
        SELECT 1 FROM zone_homes zh_owned
        JOIN zones z_owned ON z_owned.id = zh_owned.zone_id
        WHERE zh_owned.home_id = ${homesTable.id}
          AND zh_owned.revoked_at IS NULL
          AND z_owned.status = 'active'
          AND z_owned.owner_rep_user_id = ${userId}
      )`
    : sql`EXISTS (
        SELECT 1 FROM zone_homes zh_owned
        JOIN zones z_owned ON z_owned.id = zh_owned.zone_id
        WHERE zh_owned.home_id = ${homesTable.id}
          AND zh_owned.blitz_campaign_id = ${campaignId}
          AND zh_owned.revoked_at IS NULL
          AND z_owned.status = 'active'
          AND z_owned.owner_rep_user_id = ${userId}
      )`;
  if (mode === "exclusive_zones") return owned;
  const sliced = campaignId === undefined
    ? sql`EXISTS (
        SELECT 1 FROM zone_homes zh_slicing
        JOIN zones z_slicing ON z_slicing.id = zh_slicing.zone_id
        WHERE zh_slicing.home_id = ${homesTable.id}
          AND zh_slicing.revoked_at IS NULL
          AND z_slicing.status = 'active'
      )`
    : sql`EXISTS (
        SELECT 1 FROM zone_homes zh_slicing
        JOIN zones z_slicing ON z_slicing.id = zh_slicing.zone_id
        WHERE zh_slicing.home_id = ${homesTable.id}
          AND zh_slicing.blitz_campaign_id = ${campaignId}
          AND zh_slicing.revoked_at IS NULL
          AND z_slicing.status = 'active'
      )`;
  return sql`(NOT ${sliced} OR ${owned})`;
}

router.get("/homes", async (req, res): Promise<void> => {
  const neighborhoodId = req.query.neighborhoodId
    ? parseInt(req.query.neighborhoodId as string)
    : undefined;
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const repName = typeof req.query.repName === "string" ? req.query.repName : undefined;
  const campaignId = req.query.campaignId ? Number(req.query.campaignId) : undefined;
  if (campaignId !== undefined && (!Number.isInteger(campaignId) || campaignId <= 0)) {
    res.status(400).json({ error: "campaignId must be a positive integer" });
    return;
  }

  let territoryVisibilityMode: "shared_pool" | "exclusive_zones" = "shared_pool";
  if (campaignId !== undefined) {
    // Validate campaign context before using either the requested campaign or
    // its mode in the rep predicate. Foreign campaigns remain a plain 404.
    const context = campaignContextFromRequest(req);
    if (!context) {
      res.status(403).json({ error: "Canonical campaign context is required" });
      return;
    }
    try {
      const campaign = await requireReadableCampaign(context, campaignId);
      territoryVisibilityMode = normalizeTerritoryVisibilityMode(campaign.settings?.territoryVisibilityMode);
    } catch {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }
  }

  const capture = campaignId ? await captureCampaign(req, campaignId) : null;
  let homeScopeCondition: SQL | undefined;
  if (canSeeAllReps(req.userRole)) {
    homeScopeCondition = repName ? eq(homesTable.lastRepName, repName) : undefined;
  } else if (req.userId) {
    const assigned = exists(
      db
        .select({ id: neighborhoodAssignmentsTable.id })
        .from(neighborhoodAssignmentsTable)
        .where(
          and(
            eq(neighborhoodAssignmentsTable.neighborhoodId, homesTable.neighborhoodId),
            eq(neighborhoodAssignmentsTable.repUserId, req.userId),
            isNull(neighborhoodAssignmentsTable.revokedAt),
          ),
        ),
    );
    homeScopeCondition = and(capture ? or(assigned, eq(homesTable.neighborhoodId, capture.containerId)) : assigned, repZoneVisibility(req.userId, campaignId, territoryVisibilityMode));
  }

  const conditions = [];

  // Managers with canonical teams see only their campaigns; legacy homes are
  // retained exclusively for Route Erica during the controlled transition.
  if (canSeeAllReps(req.userRole) && req.teamId) {
    const teamCampaignIds = await campaignIdsForTeam(req.teamId);
    const scopeCondition = campaignScopeCondition(
      homesTable.blitzCampaignId,
      teamCampaignIds,
      true,
      await legacyDataVisibleToTeam(req.teamId),
    );
    if (scopeCondition) conditions.push(scopeCondition);
  }

  if (neighborhoodId != null) conditions.push(eq(homesTable.neighborhoodId, neighborhoodId));
  if (status) conditions.push(sql`coalesce(${homesTable.statusOverride}, ${homesTable.currentStatus}) = ${status}`);
  if (homeScopeCondition) conditions.push(homeScopeCondition);
  if (campaignId !== undefined) {
    conditions.push(or(
      eq(homesTable.blitzCampaignId, campaignId),
      exists(
        db
          .select({ id: homeVisitsTable.id })
          .from(homeVisitsTable)
          .innerJoin(blitzCampaignsTable, eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id))
          .where(and(
            eq(homeVisitsTable.homeId, homesTable.id),
            eq(homeVisitsTable.blitzCampaignId, campaignId),
            eq(blitzCampaignsTable.teamId, req.teamId ?? -1),
          )),
      ),
    ));
  }

  const homes = await db
    .select({
      id: homesTable.id,
      neighborhoodId: homesTable.neighborhoodId,
      blitzCampaignId: homesTable.blitzCampaignId,
      displayAddress: homesTable.displayAddress,
      fullAddress: sql<string>`concat_ws(', ', ${homesTable.displayAddress}, nullif(${neighborhoodsTable.city}, ''), nullif(concat_ws(' ', (SELECT state_code FROM blitz_campaign_regions WHERE blitz_campaign_id = ${homesTable.blitzCampaignId} AND region_value = ${neighborhoodsTable.zip} LIMIT 1), nullif(${neighborhoodsTable.zip}, '')), ''))`,
      normalizedAddress: homesTable.normalizedAddress,
      currentStatus: sql<string>`coalesce(${homesTable.statusOverride}, ${homesTable.currentStatus})`,
      derivedStatus: homesTable.currentStatus,
      statusOverride: homesTable.statusOverride,
      statusOverrideAt: homesTable.statusOverrideAt,
      statusOverrideByUserId: homesTable.statusOverrideByUserId,
      statusOverrideReason: homesTable.statusOverrideReason,
      currentStatusUpdatedAt: homesTable.currentStatusUpdatedAt,
      lastVisitedAt: homesTable.lastVisitedAt,
      lastOutcome: homesTable.lastOutcome,
      bookedForAt: homesTable.bookedForAt,
      lastRepName: homesTable.lastRepName,
      lastRepUserId: homesTable.lastRepUserId,
      contactName: homesTable.contactName,
      contactPhone: homesTable.contactPhone,
      heareEligible: homesTable.heareEligible,
      hasGas: homesTable.hasGas,
      hvacAge: homesTable.hvacAge,
      productContext: homesTable.productContext,
      solarDisposition: homesTable.solarDisposition,
      doorContactObservation: homesTable.doorContactObservation,
      solarPitchStatus: homesTable.solarPitchStatus,
      homeownerStatus: homesTable.homeownerStatus,
      hoaStatus: homesTable.hoaStatus,
      financingReadiness: homesTable.financingReadiness,
      shadeConcern: homesTable.shadeConcern,
      propertyType: homesTable.propertyType,
      latitude: homesTable.latitude,
      longitude: homesTable.longitude,
      parcelId: homesTable.parcelId,
      parcelBoundary: homesTable.parcelBoundary,
      buildingBoundary: homesTable.buildingBoundary,
      buildingSourceLabel: homesTable.buildingSourceLabel,
      buildingSourceVersion: homesTable.buildingSourceVersion,
      buildingMatchMethod: homesTable.buildingMatchMethod,
      buildingMatchDistanceMeters: homesTable.buildingMatchDistanceMeters,
      buildingMatchConfidence: homesTable.buildingMatchConfidence,
      buildingMatchStatus: homesTable.buildingMatchStatus,
      ownerName: homesTable.ownerName,
      notesSummary: homesTable.notesSummary,
      neighborhoodName: neighborhoodsTable.name,
    })
    .from(homesTable)
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined);

  const openTasks = await db
    .select({
      id: homeTasksTable.id,
      homeId: homeTasksTable.homeId,
      taskType: homeTasksTable.taskType,
      status: homeTasksTable.status,
      title: homeTasksTable.title,
      details: homeTasksTable.details,
      dueAt: homeTasksTable.dueAt,
      createdAt: homeTasksTable.createdAt,
    })
    .from(homeTasksTable)
    .where(and(
      eq(homeTasksTable.status, "open"),
      campaignId === undefined
        ? sql`true`
        : exists(
            db
              .select({ id: homeVisitsTable.id })
              .from(homeVisitsTable)
              .innerJoin(blitzCampaignsTable, eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id))
              .where(and(
                eq(homeVisitsTable.id, homeTasksTable.sourceVisitId),
                eq(homeVisitsTable.blitzCampaignId, campaignId),
                eq(blitzCampaignsTable.teamId, req.teamId ?? -1),
              )),
          ),
    ))
    .orderBy(homeTasksTable.dueAt, desc(homeTasksTable.createdAt));

  const taskMap = new Map<number, (typeof openTasks)[number][]>();
  for (const task of openTasks) {
    const list = taskMap.get(task.homeId) ?? [];
    list.push(task);
    taskMap.set(task.homeId, list);
  }

  const rows = homes
    .map((home) => ({
      ...home,
      openTask: taskMap.get(home.id)?.[0] ?? null,
      openTaskCount: taskMap.get(home.id)?.length ?? 0,
    }))
    .sort((a, b) => {
      const statusDelta = (STATUS_ORDER[a.currentStatus] ?? 99) - (STATUS_ORDER[b.currentStatus] ?? 99);
      if (statusDelta !== 0) return statusDelta;

      const aDue = a.openTask?.dueAt ? new Date(a.openTask.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      const bDue = b.openTask?.dueAt ? new Date(b.openTask.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      if (aDue !== bDue) return aDue - bDue;

      const aVisited = a.lastVisitedAt ? new Date(a.lastVisitedAt).getTime() : 0;
      const bVisited = b.lastVisitedAt ? new Date(b.lastVisitedAt).getTime() : 0;
      return bVisited - aVisited;
    });

  res.json(rows);
});

router.get("/homes/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  const campaignId = req.query.campaignId ? Number(req.query.campaignId) : undefined;
  if (campaignId !== undefined && (!Number.isInteger(campaignId) || campaignId <= 0)) {
    res.status(400).json({ error: "campaignId must be a positive integer" });
    return;
  }
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  let territoryVisibilityMode: "shared_pool" | "exclusive_zones" = "shared_pool";
  if (campaignId !== undefined) {
    const context = campaignContextFromRequest(req);
    if (!context) {
      res.status(403).json({ error: "Canonical campaign context is required" });
      return;
    }
    try {
      const campaign = await requireReadableCampaign(context, campaignId);
      territoryVisibilityMode = normalizeTerritoryVisibilityMode(campaign.settings?.territoryVisibilityMode);
    } catch {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }
  }

  const [home] = await db
    .select({
      id: homesTable.id,
      neighborhoodId: homesTable.neighborhoodId,
      blitzCampaignId: homesTable.blitzCampaignId,
      displayAddress: homesTable.displayAddress,
      fullAddress: sql<string>`concat_ws(', ', ${homesTable.displayAddress}, nullif(${neighborhoodsTable.city}, ''), nullif(concat_ws(' ', (SELECT state_code FROM blitz_campaign_regions WHERE blitz_campaign_id = ${homesTable.blitzCampaignId} AND region_value = ${neighborhoodsTable.zip} LIMIT 1), nullif(${neighborhoodsTable.zip}, '')), ''))`,
      normalizedAddress: homesTable.normalizedAddress,
      currentStatus: sql<string>`coalesce(${homesTable.statusOverride}, ${homesTable.currentStatus})`,
      derivedStatus: homesTable.currentStatus,
      statusOverride: homesTable.statusOverride,
      statusOverrideAt: homesTable.statusOverrideAt,
      statusOverrideByUserId: homesTable.statusOverrideByUserId,
      statusOverrideReason: homesTable.statusOverrideReason,
      currentStatusUpdatedAt: homesTable.currentStatusUpdatedAt,
      lastVisitedAt: homesTable.lastVisitedAt,
      lastOutcome: homesTable.lastOutcome,
      bookedForAt: homesTable.bookedForAt,
      lastRepName: homesTable.lastRepName,
      lastRepUserId: homesTable.lastRepUserId,
      contactName: homesTable.contactName,
      contactPhone: homesTable.contactPhone,
      heareEligible: homesTable.heareEligible,
      hasGas: homesTable.hasGas,
      hvacAge: homesTable.hvacAge,
      productContext: homesTable.productContext,
      solarDisposition: homesTable.solarDisposition,
      doorContactObservation: homesTable.doorContactObservation,
      solarPitchStatus: homesTable.solarPitchStatus,
      homeownerStatus: homesTable.homeownerStatus,
      hoaStatus: homesTable.hoaStatus,
      financingReadiness: homesTable.financingReadiness,
      shadeConcern: homesTable.shadeConcern,
      propertyType: homesTable.propertyType,
      latitude: homesTable.latitude,
      longitude: homesTable.longitude,
      parcelId: homesTable.parcelId,
      parcelBoundary: homesTable.parcelBoundary,
      buildingBoundary: homesTable.buildingBoundary,
      buildingSourceLabel: homesTable.buildingSourceLabel,
      buildingSourceVersion: homesTable.buildingSourceVersion,
      buildingMatchMethod: homesTable.buildingMatchMethod,
      buildingMatchDistanceMeters: homesTable.buildingMatchDistanceMeters,
      buildingMatchConfidence: homesTable.buildingMatchConfidence,
      buildingMatchStatus: homesTable.buildingMatchStatus,
      ownerName: homesTable.ownerName,
      notesSummary: homesTable.notesSummary,
      neighborhoodName: neighborhoodsTable.name,
    })
    .from(homesTable)
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(eq(homesTable.id, id))
    .limit(1);

  if (!home) {
    res.status(404).json({ error: "Home not found" });
    return;
  }

  // Multi-team scoping (S66): a home linked to a campaign belongs to that
  // campaign's team; managers outside the team get a plain 404.
  if (home.blitzCampaignId != null && req.teamId) {
    if (!(await campaignBelongsToTeam(home.blitzCampaignId, req.teamId))) {
      res.status(404).json({ error: "Home not found" });
      return;
    }
  }

  if (campaignId !== undefined && home.blitzCampaignId !== campaignId) {
    const [campaignVisit] = await db
      .select({ id: homeVisitsTable.id })
      .from(homeVisitsTable)
      .innerJoin(blitzCampaignsTable, eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id))
      .where(and(
        eq(homeVisitsTable.homeId, id),
        eq(homeVisitsTable.blitzCampaignId, campaignId),
        eq(blitzCampaignsTable.teamId, req.teamId ?? -1),
      ))
      .limit(1);
    if (!campaignVisit) {
      res.status(404).json({ error: "Home not found in this campaign" });
      return;
    }
  }

  // A rep may view a home when assigned to its neighborhood. Do not use
  // lastRepUserId here: it is visit history, not territory authorization.
  if (!canSeeAllReps(req.userRole)) {
    const [assignment] = await db
      .select({ id: neighborhoodAssignmentsTable.id })
      .from(neighborhoodAssignmentsTable)
      .where(
        and(
          eq(neighborhoodAssignmentsTable.neighborhoodId, home.neighborhoodId),
          eq(neighborhoodAssignmentsTable.repUserId, req.userId!),
          isNull(neighborhoodAssignmentsTable.revokedAt),
        ),
      )
      .limit(1);

    if (!assignment) {
      res.status(404).json({ error: "Home not found" });
      return;
    }

    // Keep direct deep links consistent with the campaign field list: an
    // assigned neighborhood alone does not expose a different rep's zone in
    // either mode, and Exclusive Zones excludes unsliced homes.
    if (campaignId !== undefined && req.userId) {
      const [visibleHome] = await db
        .select({ id: homesTable.id })
        .from(homesTable)
        .where(and(eq(homesTable.id, id), repZoneVisibility(req.userId, campaignId, territoryVisibilityMode)))
        .limit(1);
      if (!visibleHome) {
        res.status(404).json({ error: "Home not found" });
        return;
      }
    }
  }

  // Build per-rep scoping conditions
  const visitRepCondition = canSeeAllReps(req.userRole)
    ? undefined
    : req.userId
      ? eq(homeVisitsTable.repUserId, req.userId)
      : sql`false`;
  const taskRepCondition = canSeeAllReps(req.userRole)
    ? undefined
    : req.userId
      ? eq(homeTasksTable.repUserId, req.userId)
      : sql`false`;

  const [tasks, visits] = await Promise.all([
    db
      .select()
      .from(homeTasksTable)
      .where(and(
        eq(homeTasksTable.homeId, id),
        taskRepCondition ?? sql`true`,
        campaignId === undefined
          ? sql`true`
          : exists(
              db
                .select({ id: homeVisitsTable.id })
                .from(homeVisitsTable)
                .innerJoin(blitzCampaignsTable, eq(homeVisitsTable.blitzCampaignId, blitzCampaignsTable.id))
                .where(and(
                  eq(homeVisitsTable.id, homeTasksTable.sourceVisitId),
                  eq(homeVisitsTable.blitzCampaignId, campaignId),
                  eq(blitzCampaignsTable.teamId, req.teamId ?? -1),
                )),
            ),
      ))
      .orderBy(homeTasksTable.dueAt, desc(homeTasksTable.createdAt)),
    db
      .select()
      .from(homeVisitsTable)
      .where(and(
        eq(homeVisitsTable.homeId, id),
        visitRepCondition ?? sql`true`,
        campaignId === undefined ? sql`true` : eq(homeVisitsTable.blitzCampaignId, campaignId),
      ))
      .orderBy(desc(homeVisitsTable.visitedAt)),
  ]);

  res.json({ ...home, tasks, visits: visits.map(visit => visitForReview(visit, req.userId!)) });
});

export default router;
