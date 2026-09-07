import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import {
  blitzCampaignMembersTable,
  blitzCampaignTargetsTable,
  blitzCampaignsTable,
  db,
  homesTable,
  neighborhoodAssignmentsTable,
  neighborhoodsTable,
  teamMembershipsTable,
  usersTable,
} from "@workspace/db";
import { zoneHomesTable, zoneNeighborhoodsTable, zonesTable } from "../../../../lib/db/src/schema/zones";
import { getNeighborhoodHulls } from "./parcel-hulls";
import { parseEstimatedKnocksFromScoreBreakdown, syncZonePrimaryAssignments } from "./zones";
import { CampaignError, normalizeTerritoryVisibilityMode, type CampaignContext } from "./blitz-campaigns";
import { isValidRing, pointInRing, ringArea, type Ring } from "./zone-boundary";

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
  /** Drawn boundary ring [lng, lat][] (unclosed); null when not drawn. */
  boundary: number[][] | null;
  /** Active zone_homes count — the zone's operational door count when sliced. */
  homeCount: number;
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

  // S67: per-zone drawn boundary + active zone_homes counts (sliced door
  // counts). One grouped query each; zones without slicing report 0/null.
  const [boundaryRows, homeCountRows] = await Promise.all([
    db
      .select({ zoneId: zonesTable.id, boundary: zonesTable.boundary })
      .from(zonesTable)
      .where(and(eq(zonesTable.blitzCampaignId, campaignId), ne(zonesTable.status, "archived"))),
    db
      .select({ zoneId: zoneHomesTable.zoneId, homeCount: sql<number>`count(*)::int` })
      .from(zoneHomesTable)
      .where(and(eq(zoneHomesTable.blitzCampaignId, campaignId), isNull(zoneHomesTable.revokedAt)))
      .groupBy(zoneHomesTable.zoneId),
  ]);
  const boundaryByZone = new Map(boundaryRows.map((row) => [row.zoneId, row.boundary ?? null]));
  const homeCountByZone = new Map(homeCountRows.map((row) => [row.zoneId, Number(row.homeCount)]));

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
      boundary: boundaryByZone.get(row.zoneId) ?? null,
      homeCount: homeCountByZone.get(row.zoneId) ?? 0,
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
  input: { name: string; color: string; sortOrder: number; ownerRepUserId: number | null; neighborhoodIds: number[]; boundary?: unknown },
) {
  const campaign = await requireCampaignInContext(campaignId, context);
  const name = input.name.trim();
  const color = input.color.trim();
  if (!name || name.length > 120) throw new CampaignError("Zone name must be non-empty and no longer than 120 characters");
  if (!color || color.length > 32) throw new CampaignError("Zone color must be non-empty and no longer than 32 characters");
  if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0) throw new CampaignError("sortOrder must be a non-negative integer");
  const neighborhoodIds = await validateCampaignTargetIds(campaignId, input.neighborhoodIds);
  const owner = await resolveEligibleOwner(campaign.teamId, input.ownerRepUserId);

  // S67 draw-driven create: derive sliced membership from the boundary up
  // front so the zone row + zone_homes land in one transaction.
  let ring: Ring | null = null;
  if (input.boundary != null) ring = validateCampaignBoundary(input.boundary);
  let homeIds: number[] = [];
  if (ring) {
    const homes = await getCampaignHomesForSlicing(campaignId);
    homeIds = homes
      .filter((home) => home.latitude != null && home.longitude != null && pointInRing(home.longitude, home.latitude, ring!))
      .map((home) => home.id);
    const overlap = await findZoneHomeOverlaps(campaignId, homeIds, null);
    if (overlap.homeCount > 0) {
      throw new CampaignError(
        `Boundary overlaps ${overlap.homeCount} home${overlap.homeCount === 1 ? "" : "s"} already sliced into ${overlap.zones.map((z) => z.zoneName).join(", ")}. Redraw the other zone first or adjust this boundary.`,
        409,
        "ZONE_HOME_OVERLAP",
      );
    }
  }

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
          boundary: ring,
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
      if (homeIds.length > 0) {
        await replaceZoneHomesInTransaction(tx as unknown as DbLike, campaignId, created.id, homeIds);
      }
      if (owner) {
        await syncZonePrimaryAssignments(tx as unknown as DbLike, created.id, owner.userId, context.userId);
        if (homeIds.length > 0) {
          await ensureSlicedZoneAssignments(tx as unknown as DbLike, campaignId, created.id, owner.userId, context.userId);
        }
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
    // S67: home-sliced zones need zone_homes-derived neighborhood access for
    // the new owner (syncZonePrimaryAssignments only covers zone_neighborhoods).
    await ensureSlicedZoneAssignments(tx as unknown as DbLike, campaignId, zoneId, owner?.userId ?? null, context.userId);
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

// ---------------------------------------------------------------------------
// S67: campaign zone home slicing (Design B — zone_homes)
// ---------------------------------------------------------------------------

/** Validate a drawn ring for a campaign zone boundary (shared by preview/apply). */
export function validateCampaignBoundary(boundary: unknown): Ring {
  if (!isValidRing(boundary)) {
    throw new CampaignError("boundary must be a ring of [lng, lat] pairs (3-2000 points)", 400, "ZONE_BOUNDARY_INVALID");
  }
  const ring = boundary as Ring;
  if (ringArea(ring) <= 0) {
    throw new CampaignError("boundary has no area — drag out a shape that covers real ground", 400, "ZONE_BOUNDARY_INVALID");
  }
  return ring;
}

/** All campaign homes with usable coordinates (imported homes carry lat/lng). */
async function getCampaignHomesForSlicing(campaignId: number) {
  return db
    .select({ id: homesTable.id, latitude: homesTable.latitude, longitude: homesTable.longitude })
    .from(homesTable)
    .where(eq(homesTable.blitzCampaignId, campaignId));
}

export type CampaignBoundaryPreview = {
  homesInRing: number;
  homesWithCoordinates: number;
  totalCampaignHomes: number;
  overlap: {
    homeCount: number;
    zones: Array<{ zoneId: number; zoneName: string; homeCount: number }>;
  };
};

/**
 * Campaign-scoped boundary preview (S66 audit residual #3: team-scoped from
 * day one — the caller has already resolved a readable campaign context).
 * Counts real in-ring campaign homes and reports overlap against OTHER
 * campaign zones' active zone_homes.
 */
export async function previewCampaignZoneBoundary(
  context: CampaignContext,
  campaignId: number,
  boundary: unknown,
): Promise<CampaignBoundaryPreview> {
  await requireReadableCampaign(context, campaignId);
  const ring = validateCampaignBoundary(boundary);

  const homes = await getCampaignHomesForSlicing(campaignId);
  const inRingIds: number[] = [];
  let withCoordinates = 0;
  for (const home of homes) {
    if (home.latitude == null || home.longitude == null) continue;
    withCoordinates += 1;
    if (pointInRing(home.longitude, home.latitude, ring)) inRingIds.push(home.id);
  }

  const overlap = inRingIds.length > 0
    ? await findZoneHomeOverlaps(campaignId, inRingIds, null)
    : { homeCount: 0, zones: [] };

  return {
    homesInRing: inRingIds.length,
    homesWithCoordinates: withCoordinates,
    totalCampaignHomes: homes.length,
    overlap,
  };
}

/** Active zone_homes rows in OTHER campaign zones for the given home ids. */
async function findZoneHomeOverlaps(
  campaignId: number,
  homeIds: number[],
  excludeZoneId: number | null,
) {
  if (homeIds.length === 0) return { homeCount: 0, zones: [] as Array<{ zoneId: number; zoneName: string; homeCount: number }> };
  const rows = await db
    .select({
      zoneId: zoneHomesTable.zoneId,
      zoneName: zonesTable.name,
      homeId: zoneHomesTable.homeId,
    })
    .from(zoneHomesTable)
    .innerJoin(zonesTable, eq(zoneHomesTable.zoneId, zonesTable.id))
    .where(and(
      eq(zoneHomesTable.blitzCampaignId, campaignId),
      isNull(zoneHomesTable.revokedAt),
      inArray(zoneHomesTable.homeId, homeIds),
      excludeZoneId != null ? ne(zoneHomesTable.zoneId, excludeZoneId) : undefined,
    ));
  if (rows.length === 0) return { homeCount: 0, zones: [] as Array<{ zoneId: number; zoneName: string; homeCount: number }> };
  const byZone = new Map<number, { zoneId: number; zoneName: string; homeCount: number }>();
  const distinctHomes = new Set<number>();
  for (const row of rows) {
    const entry = byZone.get(row.zoneId) ?? { zoneId: row.zoneId, zoneName: row.zoneName, homeCount: 0 };
    entry.homeCount += 1;
    byZone.set(row.zoneId, entry);
    distinctHomes.add(row.homeId);
  }
  return { homeCount: distinctHomes.size, zones: [...byZone.values()] };
}

async function replaceZoneHomesInTransaction(
  tx: DbLike,
  campaignId: number,
  zoneId: number,
  homeIds: number[],
) {
  const now = new Date();
  await tx
    .update(zoneHomesTable)
    .set({ revokedAt: now })
    .where(and(eq(zoneHomesTable.zoneId, zoneId), isNull(zoneHomesTable.revokedAt)));
  if (homeIds.length > 0) {
    // Chunked insert: Tampa-scale rings can slice thousands of homes and
    // node-postgres parameter limits bite around 65k bind values.
    const CHUNK = 1000;
    for (let i = 0; i < homeIds.length; i += CHUNK) {
      await tx.insert(zoneHomesTable).values(
        homeIds.slice(i, i + CHUNK).map((homeId) => ({
          zoneId,
          homeId,
          blitzCampaignId: campaignId,
        })),
      );
    }
  }
}

/**
 * Ensure a rep who OWNS a home-sliced campaign zone holds an active primary
 * neighborhood assignment for every neighborhood their sliced homes live in.
 * Drawn zones carry no zone_neighborhoods rows, so the legacy
 * syncZonePrimaryAssignments (zone_neighborhoods-driven) is a no-op for them;
 * this derives the same primary-assignment contract from zone_homes instead.
 * Idempotent: skips neighborhoods where the rep already holds an active
 * assignment of any type.
 */
export async function ensureSlicedZoneAssignments(
  tx: DbLike,
  campaignId: number,
  zoneId: number,
  ownerRepUserId: number | null,
  assignedByUserId: number | null,
): Promise<number[]> {
  if (ownerRepUserId == null) return [];
  const rows = await tx
    .select({ neighborhoodId: homesTable.neighborhoodId })
    .from(zoneHomesTable)
    .innerJoin(homesTable, eq(zoneHomesTable.homeId, homesTable.id))
    .where(and(
      eq(zoneHomesTable.zoneId, zoneId),
      eq(zoneHomesTable.blitzCampaignId, campaignId),
      isNull(zoneHomesTable.revokedAt),
    ))
    .groupBy(homesTable.neighborhoodId);

  const neighborhoodIds = rows.map((row) => row.neighborhoodId);
  if (neighborhoodIds.length === 0) return [];

  // Several sliced zones can share one neighborhood (the whole point of
  // slicing), but neighborhood_assignments allows a single active PRIMARY
  // per neighborhood. Reconcile per neighborhood: if the owner already holds
  // an active assignment, keep it; else take 'primary' when free, 'shared'
  // when another rep holds it. Assignments here grant neighborhood ACCESS —
  // per-home scoping is enforced by zone_homes ownership.
  const existing = await tx
    .select({
      neighborhoodId: neighborhoodAssignmentsTable.neighborhoodId,
      repUserId: neighborhoodAssignmentsTable.repUserId,
      assignmentType: neighborhoodAssignmentsTable.assignmentType,
    })
    .from(neighborhoodAssignmentsTable)
    .where(and(
      inArray(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodIds),
      isNull(neighborhoodAssignmentsTable.revokedAt),
    ));

  const toInsert: Array<{ neighborhoodId: number; repUserId: number; assignmentType: string; assignedByUserId: number | null }> = [];
  for (const neighborhoodId of neighborhoodIds) {
    const mine = existing.find((row) => row.neighborhoodId === neighborhoodId && row.repUserId === ownerRepUserId);
    if (mine) continue;
    const primaryTaken = existing.some((row) => row.neighborhoodId === neighborhoodId && row.assignmentType === "primary");
    toInsert.push({
      neighborhoodId,
      repUserId: ownerRepUserId,
      assignmentType: primaryTaken ? "shared" : "primary",
      assignedByUserId,
    });
  }
  if (toInsert.length > 0) {
    await tx.insert(neighborhoodAssignmentsTable).values(toInsert).onConflictDoNothing();
  }
  return neighborhoodIds;
}

/**
 * S69: hard-delete a campaign zone in one transaction. zone_homes and
 * zone_neighborhoods CASCADE at the DB level; neighborhood_assignments are
 * deliberately LEFT INTACT — they are neighborhood ACCESS grants the
 * manager controls separately (an owner-less assignment simply reverts the
 * rep to the whole-neighborhood visibility rule, same as clearing a
 * boundary). Returns the updated campaign zone list for cache replacement.
 */
export async function deleteCampaignZone(
  context: CampaignContext,
  campaignId: number,
  zoneId: number,
) {
  const { zone } = await requireCampaignZone(context, campaignId, zoneId);
  await db.transaction(async (tx) => {
    // zone_homes / zone_neighborhoods have ON DELETE CASCADE on zone_id.
    await tx.delete(zonesTable).where(eq(zonesTable.id, zone.id));
  });
  return buildCampaignZones(context, campaignId);
}

/**
 * Draw/redraw a campaign zone boundary and derive zone_homes membership in
 * the same transaction (mirrors the legacy PATCH boundary transaction).
 * A null boundary clears the drawing and revokes all sliced membership.
 */
export async function applyCampaignZoneBoundary(
  context: CampaignContext,
  campaignId: number,
  zoneId: number,
  boundary: unknown,
) {
  const { campaign } = await requireCampaignZone(context, campaignId, zoneId);

  let ring: Ring | null = null;
  if (boundary != null) ring = validateCampaignBoundary(boundary);

  let homeIds: number[] = [];
  if (ring) {
    const homes = await getCampaignHomesForSlicing(campaignId);
    homeIds = homes
      .filter((home) => home.latitude != null && home.longitude != null && pointInRing(home.longitude, home.latitude, ring!))
      .map((home) => home.id);
    const overlap = await findZoneHomeOverlaps(campaignId, homeIds, zoneId);
    if (overlap.homeCount > 0) {
      throw new CampaignError(
        `Boundary overlaps ${overlap.homeCount} home${overlap.homeCount === 1 ? "" : "s"} already sliced into ${overlap.zones.map((z) => z.zoneName).join(", ")}. Redraw the other zone first or adjust this boundary.`,
        409,
        "ZONE_HOME_OVERLAP",
      );
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(zonesTable)
      .set({ boundary: ring, updatedAt: new Date() })
      .where(eq(zonesTable.id, zoneId));
    await replaceZoneHomesInTransaction(tx as unknown as DbLike, campaignId, zoneId, homeIds);
    const [currentOwner] = await tx
      .select({ ownerRepUserId: zonesTable.ownerRepUserId })
      .from(zonesTable)
      .where(eq(zonesTable.id, zoneId))
      .limit(1);
    if (currentOwner?.ownerRepUserId != null) {
      await syncZonePrimaryAssignments(tx as unknown as DbLike, zoneId, currentOwner.ownerRepUserId, context.userId);
      // Drawn zones have no zone_neighborhoods rows — derive the owner's
      // neighborhood access from zone_homes instead (S67).
      await ensureSlicedZoneAssignments(tx as unknown as DbLike, campaignId, zoneId, currentOwner.ownerRepUserId, context.userId);
    }
  });

  return (await buildCampaignZones(context, campaignId)).find((row) => row.id === zoneId) ?? null;
}

/** Resolve which home ids a rep may operate on inside a sliced neighborhood (empty = not sliced). */
export async function getRepZoneHomeIds(campaignId: number, repUserId: number, neighborhoodId: number): Promise<number[]> {
  const rows = await db
    .select({ homeId: zoneHomesTable.homeId })
    .from(zoneHomesTable)
    .innerJoin(zonesTable, eq(zoneHomesTable.zoneId, zonesTable.id))
    .innerJoin(homesTable, eq(zoneHomesTable.homeId, homesTable.id))
    .where(and(
      eq(zoneHomesTable.blitzCampaignId, campaignId),
      isNull(zoneHomesTable.revokedAt),
      eq(zonesTable.status, "active"),
      eq(zonesTable.ownerRepUserId, repUserId),
      eq(homesTable.neighborhoodId, neighborhoodId),
    ));
  return rows.map((row) => row.homeId);
}

/** True when the home is actively sliced into a zone in the optional campaign. */
export async function isHomeZoneSliced(homeId: number, campaignId?: number): Promise<boolean> {
  const [row] = await db
    .select({ id: zoneHomesTable.id })
    .from(zoneHomesTable)
    .innerJoin(zonesTable, eq(zoneHomesTable.zoneId, zonesTable.id))
    .where(and(
      eq(zoneHomesTable.homeId, homeId),
      campaignId === undefined ? undefined : eq(zoneHomesTable.blitzCampaignId, campaignId),
      isNull(zoneHomesTable.revokedAt),
      eq(zonesTable.status, "active"),
    ))
    .limit(1);
  return row != null;
}

/** True when repUserId owns an active zone holding an active zone_homes row for the home. */
export async function repOwnsHomeZone(homeId: number, repUserId: number, campaignId?: number): Promise<boolean> {
  const [row] = await db
    .select({ id: zoneHomesTable.id })
    .from(zoneHomesTable)
    .innerJoin(zonesTable, eq(zoneHomesTable.zoneId, zonesTable.id))
    .where(and(
      eq(zoneHomesTable.homeId, homeId),
      campaignId === undefined ? undefined : eq(zoneHomesTable.blitzCampaignId, campaignId),
      isNull(zoneHomesTable.revokedAt),
      eq(zonesTable.status, "active"),
      eq(zonesTable.ownerRepUserId, repUserId),
    ))
    .limit(1);
  return row != null;
}

export type RepZoneTintZone = {
  zoneId: number;
  name: string;
  color: string;
  /** Drawn boundary ring [lng, lat][] (unclosed); null when the zone has no drawing. */
  boundary: number[][] | null;
  /** Owned home coordinates as compact [lng, lat][] (ordered to match homeIds). */
  points: Array<[number, number]>;
  /** Home ids matching `points` order — the client joins this onto its /api/homes rows. */
  homeIds: number[];
};

export type RepZoneTint = {
  campaignId: number;
  territoryVisibilityMode: "shared_pool" | "exclusive_zones";
  zones: RepZoneTintZone[];
  /** Zone ids with at least one active sliced home owned by the rep. */
  slicedZoneIds: number[];
  /**
   * Un-sliced visibility truth: coordinates of homes in the rep's assigned
   * neighborhoods that are NOT actively sliced into any zone. Today these are
   * exactly the homes /api/homes still shows the rep (whole-neighborhood
   * rule); the rep map renders them as neutral gray dots. A home in ANOTHER
   * rep's zone never appears here — the rep cannot knock it and must not see
   * it tinted as available.
   */
  unslicedPoints: Array<[number, number]>;
};

/**
 * S68 rep zone tint payload — everything the rep field map needs to shade
 * "my zone" homes in the zone color at street level, in one fetch.
 *
 * Visibility mirrors the campaign-aware /api/homes scoping rule:
 *   Shared Pool: owned-zone homes + unsliced assigned-neighborhood homes.
 *   Exclusive Zones: owned-zone homes only.
 * Team-scoped and rep-readable-campaign-guarded.
 *
 * Perf note: Tampa-scale ceiling is ~17.4k homes total; if a rep owns zones
 * covering the whole ZIP this payload approaches the homes-points size
 * (~236ms measured). No tiling needed at this scale.
 */
export async function getRepZoneTint(context: CampaignContext, campaignId: number): Promise<RepZoneTint> {
  const campaign = await requireCampaignInContext(campaignId, context);
  const territoryVisibilityMode = normalizeTerritoryVisibilityMode(campaign.settings?.territoryVisibilityMode);
  const repUserId = context.userId;

  // 1. The rep's active zones in this campaign (any owner-less zones are
  //    irrelevant — they slice no homes for this rep).
  const ownedZones = await db
    .select({
      id: zonesTable.id,
      name: zonesTable.name,
      color: zonesTable.color,
      boundary: zonesTable.boundary,
    })
    .from(zonesTable)
    .where(and(
      eq(zonesTable.blitzCampaignId, campaignId),
      eq(zonesTable.status, "active"),
      eq(zonesTable.ownerRepUserId, repUserId),
    ));

  // 2. Active sliced homes per owned zone (join homes for coordinates).
  const zoneHomeRows = ownedZones.length === 0 ? [] : await db
    .select({
      zoneId: zoneHomesTable.zoneId,
      homeId: zoneHomesTable.homeId,
      longitude: homesTable.longitude,
      latitude: homesTable.latitude,
    })
    .from(zoneHomesTable)
    .innerJoin(zonesTable, eq(zoneHomesTable.zoneId, zonesTable.id))
    .innerJoin(homesTable, eq(zoneHomesTable.homeId, homesTable.id))
    .where(and(
      eq(zoneHomesTable.blitzCampaignId, campaignId),
      isNull(zoneHomesTable.revokedAt),
      eq(zonesTable.status, "active"),
      eq(zonesTable.ownerRepUserId, repUserId),
      isNotNull(homesTable.latitude),
      isNotNull(homesTable.longitude),
    ));

  const pointsByZone = new Map<number, { points: Array<[number, number]>; homeIds: number[] }>();
  for (const row of zoneHomeRows) {
    const entry = pointsByZone.get(row.zoneId) ?? { points: [], homeIds: [] };
    entry.points.push([row.longitude!, row.latitude!]);
    entry.homeIds.push(row.homeId);
    pointsByZone.set(row.zoneId, entry);
  }

  const zones: RepZoneTintZone[] = ownedZones.map((zone) => {
    const entry = pointsByZone.get(zone.id) ?? { points: [], homeIds: [] };
    return {
      zoneId: zone.id,
      name: zone.name,
      color: zone.color,
      boundary: (zone.boundary as number[][] | null) ?? null,
      points: entry.points,
      homeIds: entry.homeIds,
    };
  });

  // 3. Un-sliced homes in the rep's actively-assigned neighborhoods (has
  //    coordinates). Any home actively sliced into a zone — even an ownerless
  //    or other-rep zone — is excluded: the rep cannot see it in /api/homes.
  const assignedRows = await db
    .select({ neighborhoodId: neighborhoodAssignmentsTable.neighborhoodId })
    .from(neighborhoodAssignmentsTable)
    .where(and(
      eq(neighborhoodAssignmentsTable.repUserId, repUserId),
      isNull(neighborhoodAssignmentsTable.revokedAt),
    ));
  const assignedNeighborhoodIds = [...new Set(assignedRows.map((row) => row.neighborhoodId))];

  let unslicedPoints: Array<[number, number]> = [];
  if (territoryVisibilityMode === "shared_pool" && assignedNeighborhoodIds.length > 0) {
    const unslicedRows = await db
      .select({ longitude: homesTable.longitude, latitude: homesTable.latitude })
      .from(homesTable)
      .where(and(
        eq(homesTable.blitzCampaignId, campaignId),
        inArray(homesTable.neighborhoodId, assignedNeighborhoodIds),
        isNotNull(homesTable.latitude),
        isNotNull(homesTable.longitude),
        sql`NOT EXISTS (
          SELECT 1 FROM zone_homes zh
          JOIN zones z ON z.id = zh.zone_id
          WHERE zh.home_id = ${homesTable.id}
            AND zh.revoked_at IS NULL
            AND z.status = 'active'
        )`,
      ));
    unslicedPoints = unslicedRows.map((row) => [row.longitude!, row.latitude!] as [number, number]);
  }

  return {
    campaignId,
    territoryVisibilityMode,
    zones,
    slicedZoneIds: zones.filter((zone) => zone.homeIds.length > 0).map((zone) => zone.zoneId),
    unslicedPoints,
  };
}

/**
 * Compact [lng, lat][] of every campaign home with coordinates — the draw
 * planner renders these as dots so a manager can carve around real home
 * clusters (a single giant neighborhood has only one centroid circle).
 * Team-scoped: the campaign must belong to the caller's context.
 */
export async function getCampaignHomePoints(context: CampaignContext, campaignId: number): Promise<number[][]> {
  await requireCampaignInContext(campaignId, context);
  const rows = await db
    .select({ longitude: homesTable.longitude, latitude: homesTable.latitude })
    .from(homesTable)
    .where(and(
      eq(homesTable.blitzCampaignId, campaignId),
      isNotNull(homesTable.latitude),
      isNotNull(homesTable.longitude),
    ));
  return rows.map((row) => [row.longitude!, row.latitude!]);
}
