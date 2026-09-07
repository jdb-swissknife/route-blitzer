import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  db,
  neighborhoodAssignmentsTable,
  neighborhoodsTable,
  usersTable,
} from "@workspace/db";
import { zoneNeighborhoodsTable, zonesTable } from "../../../../lib/db/src/schema/zones";
import { campaignIdsForTeam, campaignScopeCondition, legacyDataVisibleToTeam } from "./team-scoping";
import { getNeighborhoodHulls } from "./parcel-hulls";

export interface ZoneOwnerSummary {
  userId: number;
  name: string;
  initials: string | null;
}

export interface ZoneNeighborhoodSummary {
  id: number;
  name: string;
  zip: string;
  latitude: number | null;
  longitude: number | null;
  scoreTier: string;
  knockScore: number | null;
  estimatedKnocks: number;
  hull: number[][] | null; // [lng, lat][] polygon ring from parcel data
}

export interface ManagerZoneSummary {
  id: number;
  blitzCampaignId: number | null;
  name: string;
  color: string;
  planningScopeKey: string;
  status: string;
  sortOrder: number;
  ownerRep: ZoneOwnerSummary | null;
  neighborhoodCount: number;
  estimatedKnocks: number;
  neighborhoods: ZoneNeighborhoodSummary[];
  hullPolygon: number[][] | null;
  /** Drawn boundary ring [lng, lat][] (unclosed); null when not drawn. */
  boundary: number[][] | null;
}

function postgresErrorCode(error: unknown): unknown {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error) return (error as { code?: unknown }).code;
  if ("cause" in error) return postgresErrorCode((error as { cause?: unknown }).cause);
  return undefined;
}

function isMissingZoneSchemaCapability(error: unknown): boolean {
  const code = postgresErrorCode(error);
  return code === "42703" || code === "42P01";
}

type DbLike = Pick<typeof db, "select" | "update" | "insert" | "delete">;

// Andrew's monotone chain convex hull.
// Points are [lng, lat] pairs. Returns ordered hull ring (closed).
function convexHull(points: number[][]): number[][] {
  if (points.length < 3) return points;
  const pts = [...points].sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (o: number[], a: number[], b: number[]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: number[][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: number[][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function computeZoneHull(neighborhoods: ZoneNeighborhoodSummary[]): number[][] | null {
  const pts = neighborhoods
    .filter((nb) => nb.latitude != null && nb.longitude != null)
    .map((nb) => [nb.longitude!, nb.latitude!]);
  if (pts.length < 3) return null;
  return convexHull(pts);
}

function getRepInitials(name: string | null | undefined): string | null {
  if (!name) return null;
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function parseEstimatedKnocksFromScoreBreakdown(scoreBreakdown: string | null | undefined): number {
  if (!scoreBreakdown) return 0;

  try {
    const parsed = JSON.parse(scoreBreakdown) as {
      rows?: Array<{ key?: string; detail?: string }>;
      parcelCount?: number;
    };
    // Legacy synthetic format: rows[] with a doorVolume "N parcels" detail.
    const detail = parsed.rows?.find((row) => row.key === "doorVolume")?.detail ?? "";
    const match = detail.match(/(\d+)\s+parcels/i);
    if (match) return Number(match[1]);
    // Real GIS imports (e.g. Hennepin County): top-level parcelCount.
    if (typeof parsed.parcelCount === "number" && parsed.parcelCount > 0) return parsed.parcelCount;
    return 0;
  } catch {
    return 0;
  }
}

export async function buildManagerZoneRows(options?: {
  zoneIds?: number[];
  planningScopeKey?: string;
  /** Session team: campaign zones outside this team are filtered out. */
  teamId?: number;
}): Promise<ManagerZoneSummary[]> {
  const filters = [eq(zonesTable.status, "active")];

  if (options?.zoneIds?.length) {
    filters.push(inArray(zonesTable.id, options.zoneIds));
  }
  if (options?.planningScopeKey) {
    filters.push(eq(zonesTable.planningScopeKey, options.planningScopeKey));
  }
  // Campaign zones are team-bound. Legacy zones remain available only to the
  // explicit Route Erica owner team; no new team inherits them.
  if (options?.teamId) {
    const teamCampaignIds = await campaignIdsForTeam(options.teamId);
    const scopeCondition = campaignScopeCondition(
      zonesTable.blitzCampaignId,
      teamCampaignIds,
      true,
      await legacyDataVisibleToTeam(options.teamId),
    );
    if (scopeCondition) filters.push(scopeCondition);
  }

  const rows = await db
    .select({
      zoneId: zonesTable.id,
      blitzCampaignId: zonesTable.blitzCampaignId,
      zoneName: zonesTable.name,
      zoneColor: zonesTable.color,
      planningScopeKey: zonesTable.planningScopeKey,
      zoneStatus: zonesTable.status,
      sortOrder: zonesTable.sortOrder,
      zoneBoundary: zonesTable.boundary,
      ownerUserId: usersTable.id,
      ownerUsername: usersTable.username,
      neighborhoodId: neighborhoodsTable.id,
      neighborhoodName: neighborhoodsTable.name,
      zip: neighborhoodsTable.zip,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      scoreTier: neighborhoodsTable.scoreTier,
      knockScore: neighborhoodsTable.knockScore,
      scoreBreakdown: neighborhoodsTable.scoreBreakdown,
    })
    .from(zonesTable)
    .leftJoin(usersTable, eq(zonesTable.ownerRepUserId, usersTable.id))
    .leftJoin(
      zoneNeighborhoodsTable,
      and(eq(zoneNeighborhoodsTable.zoneId, zonesTable.id), isNull(zoneNeighborhoodsTable.revokedAt)),
    )
    .leftJoin(neighborhoodsTable, eq(zoneNeighborhoodsTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(...filters))
    .orderBy(zonesTable.sortOrder, desc(neighborhoodsTable.knockScore), neighborhoodsTable.name);

  const zones = new Map<number, ManagerZoneSummary>();
  for (const row of rows) {
    const existing: ManagerZoneSummary = zones.get(row.zoneId) ?? {
      id: row.zoneId,
      name: row.zoneName,
      color: row.zoneColor,
      planningScopeKey: row.planningScopeKey,
      blitzCampaignId: row.blitzCampaignId,
      status: row.zoneStatus,
      sortOrder: row.sortOrder,
      ownerRep: row.ownerUserId && row.ownerUsername
        ? {
            userId: row.ownerUserId,
            name: row.ownerUsername,
            initials: getRepInitials(row.ownerUsername),
          }
        : null,
      neighborhoodCount: 0,
      estimatedKnocks: 0,
      neighborhoods: [],
      hullPolygon: null,
      boundary: row.zoneBoundary ?? null,
    };

    if (row.neighborhoodId && row.neighborhoodName) {
      const estimatedKnocks = parseEstimatedKnocksFromScoreBreakdown(row.scoreBreakdown);
      existing.neighborhoods.push({
        id: row.neighborhoodId,
        name: row.neighborhoodName,
        zip: row.zip ?? "",
        latitude: row.latitude,
        longitude: row.longitude,
        scoreTier: row.scoreTier ?? "skip",
        knockScore: row.knockScore,
        estimatedKnocks,
        hull: null, // populated after all zones are built
      });
      existing.neighborhoodCount += 1;
      existing.estimatedKnocks += estimatedKnocks;
    }

    zones.set(row.zoneId, existing);
  }

  // Collect all unique neighborhood IDs and names for hull lookup
  const allNeighborhoods: Array<{ id: number; name: string }> = [];
  for (const zone of zones.values()) {
    for (const nb of zone.neighborhoods) {
      allNeighborhoods.push({ id: nb.id, name: nb.name });
    }
  }

  // Batch load parcel hulls for all neighborhoods
  const hullMap = getNeighborhoodHulls(allNeighborhoods);

  // Attach hulls + compute zone-level hull from neighborhood centroids
  for (const zone of zones.values()) {
    for (const nb of zone.neighborhoods) {
      nb.hull = hullMap.get(nb.id) ?? null;
    }
    zone.hullPolygon = computeZoneHull(zone.neighborhoods);
  }

  return [...zones.values()];
}

/**
 * Compatibility reader for the pre-campaign zone schema.
 *
 * The supervised legacy database has zones and zone_neighborhoods, but does
 * not yet have the newer campaign columns or zone membership history column.
 * Keep this query limited to columns shared by both schemas so reps can still
 * see their assigned neighborhoods while the database migration is staged.
 */
export async function buildLegacyCompatibleZoneRows(options?: {
  zoneIds?: number[];
  ownerRepUserId?: number;
}): Promise<ManagerZoneSummary[]> {
  const filters = [eq(zonesTable.status, "active")];
  if (options?.zoneIds?.length) filters.push(inArray(zonesTable.id, options.zoneIds));
  if (options?.ownerRepUserId != null) filters.push(eq(zonesTable.ownerRepUserId, options.ownerRepUserId));

  const rows = await db
    .select({
      zoneId: zonesTable.id,
      zoneName: zonesTable.name,
      zoneColor: zonesTable.color,
      planningScopeKey: zonesTable.planningScopeKey,
      zoneStatus: zonesTable.status,
      sortOrder: zonesTable.sortOrder,
      ownerUserId: usersTable.id,
      ownerUsername: usersTable.username,
      neighborhoodId: neighborhoodsTable.id,
      neighborhoodName: neighborhoodsTable.name,
      zip: neighborhoodsTable.zip,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      scoreTier: neighborhoodsTable.scoreTier,
      knockScore: neighborhoodsTable.knockScore,
      scoreBreakdown: neighborhoodsTable.scoreBreakdown,
    })
    .from(zonesTable)
    .leftJoin(usersTable, eq(zonesTable.ownerRepUserId, usersTable.id))
    .leftJoin(zoneNeighborhoodsTable, eq(zoneNeighborhoodsTable.zoneId, zonesTable.id))
    .leftJoin(neighborhoodsTable, eq(zoneNeighborhoodsTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(...filters))
    .orderBy(asc(zonesTable.sortOrder), desc(neighborhoodsTable.knockScore), neighborhoodsTable.name);

  const zones = new Map<number, ManagerZoneSummary>();
  for (const row of rows) {
    const zone = zones.get(row.zoneId) ?? {
      id: row.zoneId,
      blitzCampaignId: null,
      name: row.zoneName,
      color: row.zoneColor,
      planningScopeKey: row.planningScopeKey,
      status: row.zoneStatus,
      sortOrder: row.sortOrder,
      ownerRep: row.ownerUserId && row.ownerUsername
        ? { userId: row.ownerUserId, name: row.ownerUsername, initials: getRepInitials(row.ownerUsername) }
        : null,
      neighborhoodCount: 0,
      estimatedKnocks: 0,
      neighborhoods: [],
      hullPolygon: null,
      boundary: null, // legacy-compatible reader: boundary column not guaranteed
    };

    if (row.neighborhoodId && row.neighborhoodName) {
      zone.neighborhoods.push({
        id: row.neighborhoodId,
        name: row.neighborhoodName,
        zip: row.zip ?? "",
        latitude: row.latitude,
        longitude: row.longitude,
        scoreTier: row.scoreTier ?? "skip",
        knockScore: row.knockScore,
        estimatedKnocks: parseEstimatedKnocksFromScoreBreakdown(row.scoreBreakdown),
        hull: null,
      });
      zone.neighborhoodCount += 1;
      zone.estimatedKnocks += zone.neighborhoods.at(-1)?.estimatedKnocks ?? 0;
    }
    zones.set(row.zoneId, zone);
  }

  const allNeighborhoods = [...zones.values()].flatMap((zone) => zone.neighborhoods.map((nb) => ({ id: nb.id, name: nb.name })));
  const hullMap = getNeighborhoodHulls(allNeighborhoods);
  for (const zone of zones.values()) {
    for (const neighborhood of zone.neighborhoods) neighborhood.hull = hullMap.get(neighborhood.id) ?? null;
    zone.hullPolygon = computeZoneHull(zone.neighborhoods);
  }
  return [...zones.values()];
}

/**
 * Read zones using the newest shape when available, while keeping the legacy
 * reader as an explicit compatibility path for supervised databases that have
 * not received campaign or membership-history columns yet.
 */
export async function buildCompatibleManagerZoneRows(options?: {
  zoneIds?: number[];
  planningScopeKey?: string;
  ownerRepUserId?: number;
  teamId?: number;
}): Promise<ManagerZoneSummary[]> {
  try {
    return await buildManagerZoneRows(options);
  } catch (error) {
    if (!isMissingZoneSchemaCapability(error)) throw error;
    // Legacy-schema fallback: a database without campaign columns has no
    // campaign-scoped zones, so team filtering has nothing to exclude.
    return buildLegacyCompatibleZoneRows(options);
  }
}

export async function syncZonePrimaryAssignments(
  tx: DbLike,
  zoneId: number,
  ownerRepUserId: number | null,
  assignedByUserId: number | null,
): Promise<number[]> {
  const memberships = await tx
    .select({ neighborhoodId: zoneNeighborhoodsTable.neighborhoodId })
    .from(zoneNeighborhoodsTable)
    .where(and(eq(zoneNeighborhoodsTable.zoneId, zoneId), isNull(zoneNeighborhoodsTable.revokedAt)));

  const neighborhoodIds = memberships.map((row) => row.neighborhoodId);
  if (neighborhoodIds.length === 0) {
    return [];
  }

  const revokedAt = new Date();

  await tx
    .update(neighborhoodAssignmentsTable)
    .set({ revokedAt })
    .where(
      and(
        inArray(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodIds),
        eq(neighborhoodAssignmentsTable.assignmentType, "primary"),
        isNull(neighborhoodAssignmentsTable.revokedAt),
      ),
    );

  if (ownerRepUserId != null) {
    await tx
      .update(neighborhoodAssignmentsTable)
      .set({ revokedAt })
      .where(
        and(
          inArray(neighborhoodAssignmentsTable.neighborhoodId, neighborhoodIds),
          eq(neighborhoodAssignmentsTable.repUserId, ownerRepUserId),
          isNull(neighborhoodAssignmentsTable.revokedAt),
        ),
      );

    await tx.insert(neighborhoodAssignmentsTable).values(
      neighborhoodIds.map((neighborhoodId) => ({
        neighborhoodId,
        repUserId: ownerRepUserId,
        assignmentType: "primary",
        assignedByUserId,
      })),
    );
  }

  return neighborhoodIds;
}
