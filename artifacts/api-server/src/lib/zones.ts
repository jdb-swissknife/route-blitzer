import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  db,
  neighborhoodAssignmentsTable,
  neighborhoodsTable,
  usersTable,
} from "@workspace/db";
import { zoneNeighborhoodsTable, zonesTable } from "../../../../lib/db/src/schema/zones";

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
}

export interface ManagerZoneSummary {
  id: number;
  name: string;
  color: string;
  planningScopeKey: string;
  status: string;
  sortOrder: number;
  ownerRep: ZoneOwnerSummary | null;
  neighborhoodCount: number;
  estimatedKnocks: number;
  neighborhoods: ZoneNeighborhoodSummary[];
}

type DbLike = Pick<typeof db, "select" | "update" | "insert" | "delete">;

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
    };
    const detail = parsed.rows?.find((row) => row.key === "doorVolume")?.detail ?? "";
    const match = detail.match(/(\d+)\s+parcels/i);
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

export async function buildManagerZoneRows(options?: {
  zoneIds?: number[];
  planningScopeKey?: string;
}): Promise<ManagerZoneSummary[]> {
  const filters = [eq(zonesTable.status, "active")];

  if (options?.zoneIds?.length) {
    filters.push(inArray(zonesTable.id, options.zoneIds));
  }
  if (options?.planningScopeKey) {
    filters.push(eq(zonesTable.planningScopeKey, options.planningScopeKey));
  }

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
    .orderBy(zonesTable.sortOrder, desc(neighborhoodsTable.knockScore), neighborhoodsTable.name);

  const zones = new Map<number, ManagerZoneSummary>();
  for (const row of rows) {
    const existing: ManagerZoneSummary = zones.get(row.zoneId) ?? {
      id: row.zoneId,
      name: row.zoneName,
      color: row.zoneColor,
      planningScopeKey: row.planningScopeKey,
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
      });
      existing.neighborhoodCount += 1;
      existing.estimatedKnocks += estimatedKnocks;
    }

    zones.set(row.zoneId, existing);
  }

  return [...zones.values()];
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
    .where(eq(zoneNeighborhoodsTable.zoneId, zoneId));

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
