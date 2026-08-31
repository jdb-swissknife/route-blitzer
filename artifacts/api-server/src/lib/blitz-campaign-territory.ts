import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  blitzCampaignMembersTable,
  blitzCampaignTargetsTable,
  blitzCampaignsTable,
  db,
  homesTable,
  neighborhoodsTable,
  teamMembershipsTable,
  usersTable,
} from "@workspace/db";
import { zoneNeighborhoodsTable, zonesTable } from "../../../../lib/db/src/schema/zones";
import { getNeighborhoodHulls } from "./parcel-hulls";
import { parseEstimatedKnocksFromScoreBreakdown, syncZonePrimaryAssignments } from "./zones";
import { CampaignError, type CampaignContext } from "./blitz-campaigns";

const ACTIVE_TARGET_STATUSES = ["eligible", "selected", "completed"] as const;

type DbLike = Pick<typeof db, "select" | "update" | "insert" | "delete">;

export type CampaignTerritoryRow = {
  id: number;
  name: string;
  city: string;
  zip: string;
  county: string | null;
  latitude: number | null;
  longitude: number | null;
  scoreTier: string | null;
  combinedScore: number | null;
  targetStatus: string;
  estimatedKnocks: number;
  hull: number[][] | null;
};

export type CampaignZoneSummary = {
  id: number;
  blitzCampaignId: number;
  name: string;
  color: string;
  planningScopeKey: string;
  status: string;
  sortOrder: number;
  ownerRep: {
    userId: number;
    name: string;
    teamMembershipId: number | null;
  } | null;
  neighborhoodCount: number;
  estimatedKnocks: number;
  neighborhoods: Array<CampaignTerritoryRow & { zoneMembershipId: number }>;
  hullPolygon: number[][] | null;
};

function getCampaignPlanningScopeKey(campaignId: number): string {
  return `blitz-campaign-${campaignId}`;
}

function getZoneOwnerName(username: string): string {
  return username.trim();
}

async function requireCampaignInContext(campaignId: number, context: CampaignContext) {
  const [campaign] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(
      and(
        eq(blitzCampaignsTable.id, campaignId),
        eq(blitzCampaignsTable.workspaceId, context.workspaceId),
        eq(blitzCampaignsTable.teamId, context.teamId),
      ),
    )
    .limit(1);

  if (!campaign) {
    throw new CampaignError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  }
  return campaign;
}

export async function requireReadableCampaign(context: CampaignContext, campaignId: number) {
  const campaign = await requireCampaignInContext(campaignId, context);
  if (context.teamMembershipRole !== "rep") return campaign;

  const [membership] = await db
    .select({ id: blitzCampaignMembersTable.id })
    .from(blitzCampaignMembersTable)
    .innerJoin(teamMembershipsTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
    .where(
      and(
        eq(blitzCampaignMembersTable.blitzCampaignId, campaignId),
        eq(blitzCampaignMembersTable.teamMembershipId, context.teamMembershipId),
        eq(blitzCampaignMembersTable.participationStatus, "selected"),
        eq(teamMembershipsTable.teamId, context.teamId),
        eq(teamMembershipsTable.status, "active"),
      ),
    )
    .limit(1);

  if (!membership) {
    throw new CampaignError("Campaign not found", 404, "CAMPAIGN_NOT_FOUND");
  }
  return campaign;
}

function targetStatusFilter() {
  return inArray(blitzCampaignTargetsTable.status, [...ACTIVE_TARGET_STATUSES]);
}

function buildTerritoryRows(rows: Array<{
  id: number;
  name: string;
  city: string;
  zip: string;
  county: string | null;
  latitude: number | null;
  longitude: number | null;
  scoreTier: string | null;
  combinedScore: number | null;
  targetStatus: string;
  neighborhoodScoreBreakdown: string | null;
  zoneMembershipId?: number;
}>, scoresHidden = false): CampaignTerritoryRow[] {
  const hullMap = getNeighborhoodHulls(rows.map((row) => ({ id: row.id, name: row.name })));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    city: row.city,
    zip: row.zip,
    county: row.county,
    latitude: row.latitude,
    longitude: row.longitude,
    scoreTier: scoresHidden ? null : row.scoreTier,
    combinedScore: scoresHidden ? null : row.combinedScore,
    targetStatus: row.targetStatus,
    estimatedKnocks: parseEstimatedKnocksFromScoreBreakdown(row.neighborhoodScoreBreakdown),
    hull: hullMap.get(row.id) ?? null,
  }));
}

export async function buildCampaignTerritory(context: CampaignContext, campaignId: number) {
  const campaign = await requireReadableCampaign(context, campaignId);
  const scoresHidden = campaign.settings?.hideScores === true;
  const rows = await db
    .select({
      id: neighborhoodsTable.id,
      name: neighborhoodsTable.name,
      city: neighborhoodsTable.city,
      zip: neighborhoodsTable.zip,
      county: neighborhoodsTable.county,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      scoreTier: blitzCampaignTargetsTable.scoreTier,
      combinedScore: blitzCampaignTargetsTable.combinedScore,
      targetStatus: blitzCampaignTargetsTable.status,
      scoreBreakdown: blitzCampaignTargetsTable.scoreBreakdown,
      sourceReadiness: blitzCampaignTargetsTable.sourceReadiness,
      neighborhoodScoreBreakdown: neighborhoodsTable.scoreBreakdown,
    })
    .from(blitzCampaignTargetsTable)
    .innerJoin(neighborhoodsTable, eq(blitzCampaignTargetsTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId), targetStatusFilter()))
    .orderBy(desc(blitzCampaignTargetsTable.combinedScore), neighborhoodsTable.name);

  // Campaign imports can have parcel/home coordinates even when the legacy
  // neighborhood centroid is missing. Supply a lightweight representative
  // coordinate so location-based entry does not need to download every home.
  const homeCoordinateRows = rows.length === 0
    ? []
    : await db
        .select({
          neighborhoodId: homesTable.neighborhoodId,
          latitude: sql<number | null>`avg(${homesTable.latitude})`,
          longitude: sql<number | null>`avg(${homesTable.longitude})`,
        })
        .from(homesTable)
        .where(and(
          eq(homesTable.blitzCampaignId, campaignId),
          inArray(homesTable.neighborhoodId, rows.map((row) => row.id)),
        ))
        .groupBy(homesTable.neighborhoodId);
  const homeCoordinatesByNeighborhood = new Map(
    homeCoordinateRows.map((row) => [row.neighborhoodId, { latitude: row.latitude, longitude: row.longitude }]),
  );
  const rowsWithFallbackCoordinates = rows.map((row) => {
    const fallback = homeCoordinatesByNeighborhood.get(row.id);
    return {
      ...row,
      latitude: row.latitude ?? fallback?.latitude ?? null,
      longitude: row.longitude ?? fallback?.longitude ?? null,
    };
  });

  const territorySourceState = rows.length === 0
    ? "territory_not_loaded"
    : rows.some((row) => row.sourceReadiness?.territorySourceState === "synthetic")
      ? "synthetic"
      : "verified";
  return {
    campaignId,
    readiness: rows.length > 0 ? "ready" : "territory_not_loaded",
    territorySourceState,
    scoresHidden,
    neighborhoods: buildTerritoryRows(rowsWithFallbackCoordinates, scoresHidden),
  };
}

function computeHull(rows: Array<{ latitude: number | null; longitude: number | null }>): number[][] | null {
  const points = rows
    .filter((row) => row.latitude != null && row.longitude != null)
    .map((row) => [row.longitude!, row.latitude!]);
  if (points.length < 3) return null;
  const sorted = [...points].sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: number[][] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: number[][] = [];
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const point = sorted[index]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export async function buildCampaignZones(context: CampaignContext, campaignId: number): Promise<CampaignZoneSummary[]> {
  const campaign = await requireReadableCampaign(context, campaignId);
  const scoresHidden = campaign.settings?.hideScores === true;
  const rows = await db
    .select({
      zoneId: zonesTable.id,
      campaignId: zonesTable.blitzCampaignId,
      zoneName: zonesTable.name,
      zoneColor: zonesTable.color,
      planningScopeKey: zonesTable.planningScopeKey,
      zoneStatus: zonesTable.status,
      sortOrder: zonesTable.sortOrder,
      ownerUserId: usersTable.id,
      ownerUsername: usersTable.username,
      ownerMembershipId: teamMembershipsTable.id,
      membershipId: zoneNeighborhoodsTable.id,
      neighborhoodId: neighborhoodsTable.id,
      neighborhoodName: neighborhoodsTable.name,
      city: neighborhoodsTable.city,
      zip: neighborhoodsTable.zip,
      county: neighborhoodsTable.county,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      scoreTier: blitzCampaignTargetsTable.scoreTier,
      combinedScore: blitzCampaignTargetsTable.combinedScore,
      targetStatus: blitzCampaignTargetsTable.status,
      neighborhoodScoreBreakdown: neighborhoodsTable.scoreBreakdown,
    })
    .from(zonesTable)
    .leftJoin(usersTable, eq(zonesTable.ownerRepUserId, usersTable.id))
    .leftJoin(
      teamMembershipsTable,
      and(eq(teamMembershipsTable.userId, usersTable.id), eq(teamMembershipsTable.teamId, campaign.teamId)),
    )
    .leftJoin(
      zoneNeighborhoodsTable,
      and(
        eq(zoneNeighborhoodsTable.zoneId, zonesTable.id),
        eq(zoneNeighborhoodsTable.blitzCampaignId, campaignId),
        isNull(zoneNeighborhoodsTable.revokedAt),
      ),
    )
    .leftJoin(
      blitzCampaignTargetsTable,
      and(
        eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId),
        eq(blitzCampaignTargetsTable.neighborhoodId, zoneNeighborhoodsTable.neighborhoodId),
        targetStatusFilter(),
      ),
    )
    .leftJoin(neighborhoodsTable, eq(zoneNeighborhoodsTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(eq(zonesTable.blitzCampaignId, campaignId), ne(zonesTable.status, "archived")))
    .orderBy(asc(zonesTable.sortOrder), desc(blitzCampaignTargetsTable.combinedScore), neighborhoodsTable.name);

  const zones = new Map<number, CampaignZoneSummary>();
  for (const row of rows) {
    const zone = zones.get(row.zoneId) ?? {
      id: row.zoneId,
      blitzCampaignId: row.campaignId!,
      name: row.zoneName,
      color: row.zoneColor,
      planningScopeKey: row.planningScopeKey,
      status: row.zoneStatus,
      sortOrder: row.sortOrder,
      ownerRep: row.ownerUserId && row.ownerUsername
        ? {
            userId: row.ownerUserId,
            name: getZoneOwnerName(row.ownerUsername),
            teamMembershipId: row.ownerMembershipId,
          }
        : null,
      neighborhoodCount: 0,
      estimatedKnocks: 0,
      neighborhoods: [],
      hullPolygon: null,
    };

    if (row.membershipId && row.neighborhoodId && row.neighborhoodName && row.targetStatus) {
      const territory = buildTerritoryRows([{
        id: row.neighborhoodId,
        name: row.neighborhoodName,
        city: row.city!,
        zip: row.zip!,
        county: row.county,
        latitude: row.latitude,
        longitude: row.longitude,
        scoreTier: row.scoreTier,
        combinedScore: row.combinedScore,
        targetStatus: row.targetStatus,
        neighborhoodScoreBreakdown: row.neighborhoodScoreBreakdown,
      }], scoresHidden)[0]!;
      zone.neighborhoods.push({ ...territory, zoneMembershipId: row.membershipId });
      zone.neighborhoodCount += 1;
      zone.estimatedKnocks += territory.estimatedKnocks;
    }
    zones.set(row.zoneId, zone);
  }

  for (const zone of zones.values()) {
    zone.hullPolygon = computeHull(zone.neighborhoods);
  }
  return [...zones.values()];
}

async function resolveEligibleOwner(teamId: number, ownerRepUserId: number | null) {
  if (ownerRepUserId === null) return null;
  const [owner] = await db
    .select({ userId: usersTable.id, username: usersTable.username, membershipId: teamMembershipsTable.id, role: teamMembershipsTable.role })
    .from(teamMembershipsTable)
    .innerJoin(usersTable, eq(teamMembershipsTable.userId, usersTable.id))
    .where(
      and(
        eq(teamMembershipsTable.teamId, teamId),
        eq(teamMembershipsTable.userId, ownerRepUserId),
        eq(teamMembershipsTable.status, "active"),
        eq(teamMembershipsTable.role, "rep"),
        isNull(usersTable.deactivatedAt),
      ),
    )
    .limit(1);
  if (!owner) {
    throw new CampaignError("Zone owner must be an active rep on the campaign team", 409, "ZONE_OWNER_NOT_ELIGIBLE");
  }
  return owner;
}

async function requireCampaignZone(context: CampaignContext, campaignId: number, zoneId: number) {
  const campaign = await requireCampaignInContext(campaignId, context);
  const [zone] = await db
    .select()
    .from(zonesTable)
    .where(and(eq(zonesTable.id, zoneId), eq(zonesTable.blitzCampaignId, campaignId)))
    .limit(1);
  if (!zone) throw new CampaignError("Zone not found", 404, "ZONE_NOT_FOUND");
  return { campaign, zone };
}

async function validateCampaignTargetIds(campaignId: number, neighborhoodIds: number[]) {
  const uniqueIds = [...new Set(neighborhoodIds)];
  if (uniqueIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new CampaignError("neighborhoodIds must contain positive integers");
  }
  if (uniqueIds.length === 0) return uniqueIds;
  const targets = await db
    .select({ neighborhoodId: blitzCampaignTargetsTable.neighborhoodId, status: blitzCampaignTargetsTable.status })
    .from(blitzCampaignTargetsTable)
    .where(and(eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId), inArray(blitzCampaignTargetsTable.neighborhoodId, uniqueIds)));
  const byId = new Map(targets.map((target) => [target.neighborhoodId, target.status]));
  for (const neighborhoodId of uniqueIds) {
    const status = byId.get(neighborhoodId);
    if (!status) throw new CampaignError(`Neighborhood ${neighborhoodId} is not a target of this campaign`, 409, "CAMPAIGN_TARGET_REQUIRED");
    if (!(ACTIVE_TARGET_STATUSES as readonly string[]).includes(status)) {
      throw new CampaignError(`Neighborhood ${neighborhoodId} is stale or excluded from active campaign territory`, 409, "CAMPAIGN_TARGET_NOT_ELIGIBLE");
    }
  }
  return uniqueIds;
}

export async function createCampaignZone(
  context: CampaignContext,
  campaignId: number,
  input: { name: string; color: string; sortOrder: number; ownerRepUserId: number | null; neighborhoodIds: number[] },
) {
  const campaign = await requireCampaignInContext(campaignId, context);
  const name = input.name.trim();
  const color = input.color.trim();
  if (!name || name.length > 120) throw new CampaignError("Zone name must be non-empty and no longer than 120 characters");
  if (!color || color.length > 32) throw new CampaignError("Zone color must be non-empty and no longer than 32 characters");
  if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0) throw new CampaignError("sortOrder must be a non-negative integer");
  const neighborhoodIds = await validateCampaignTargetIds(campaignId, input.neighborhoodIds);
  const owner = await resolveEligibleOwner(campaign.teamId, input.ownerRepUserId);

  try {
    const [zone] = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(zonesTable)
        .values({
          name,
          color,
          ownerRepUserId: owner?.userId ?? null,
          blitzCampaignId: campaignId,
          planningScopeKey: getCampaignPlanningScopeKey(campaignId),
          status: "active",
          sortOrder: input.sortOrder,
          createdByUserId: context.userId,
        })
        .returning();
      const created = inserted[0]!;
      if (neighborhoodIds.length > 0) {
        await tx.insert(zoneNeighborhoodsTable).values(neighborhoodIds.map((neighborhoodId) => ({
          zoneId: created.id,
          neighborhoodId,
          blitzCampaignId: campaignId,
        })));
      }
      if (owner) {
        await syncZonePrimaryAssignments(tx as unknown as DbLike, created.id, owner.userId, context.userId);
      }
      return [created];
    });
    return (await buildCampaignZones(context, campaignId)).find((row) => row.id === zone.id) ?? null;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new CampaignError("Zone name, sort order, or neighborhood membership already exists in this campaign", 409, "ZONE_CONFLICT");
    }
    throw error;
  }
}

export async function changeCampaignZoneOwner(
  context: CampaignContext,
  campaignId: number,
  zoneId: number,
  ownerRepUserId: number | null,
) {
  const { campaign } = await requireCampaignZone(context, campaignId, zoneId);
  const owner = await resolveEligibleOwner(campaign.teamId, ownerRepUserId);
  await db.transaction(async (tx) => {
    await tx.update(zonesTable).set({ ownerRepUserId: owner?.userId ?? null, updatedAt: new Date() }).where(eq(zonesTable.id, zoneId));
    await syncZonePrimaryAssignments(tx as unknown as DbLike, zoneId, owner?.userId ?? null, context.userId);
  });
  return (await buildCampaignZones(context, campaignId)).find((row) => row.id === zoneId) ?? null;
}

export async function replaceCampaignZoneNeighborhoods(
  context: CampaignContext,
  campaignId: number,
  zoneId: number,
  neighborhoodIds: number[],
) {
  const { campaign } = await requireCampaignZone(context, campaignId, zoneId);
  const targetIds = await validateCampaignTargetIds(campaignId, neighborhoodIds);
  try {
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(zoneNeighborhoodsTable)
        .set({ revokedAt: now })
        .where(and(eq(zoneNeighborhoodsTable.zoneId, zoneId), isNull(zoneNeighborhoodsTable.revokedAt)));
      if (targetIds.length > 0) {
        await tx.insert(zoneNeighborhoodsTable).values(targetIds.map((neighborhoodId) => ({
          zoneId,
          neighborhoodId,
          blitzCampaignId: campaignId,
        })));
      }
      const [zone] = await tx.select({ ownerRepUserId: zonesTable.ownerRepUserId }).from(zonesTable).where(eq(zonesTable.id, zoneId)).limit(1);
      if (zone?.ownerRepUserId != null) {
        await syncZonePrimaryAssignments(tx as unknown as DbLike, zoneId, zone.ownerRepUserId, context.userId);
      }
      await tx.update(zonesTable).set({ updatedAt: now }).where(eq(zonesTable.id, zoneId));
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new CampaignError("A neighborhood can belong to only one active zone in this campaign", 409, "ZONE_NEIGHBORHOOD_CONFLICT");
    }
    throw error;
  }
  return (await buildCampaignZones(context, campaignId)).find((row) => row.id === zoneId) ?? null;
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; constraint?: string; cause?: unknown };
  const cause = candidate.cause as { code?: string; constraint?: string } | undefined;
  return candidate.code === "23505" || cause?.code === "23505";
}

export { getCampaignPlanningScopeKey };
