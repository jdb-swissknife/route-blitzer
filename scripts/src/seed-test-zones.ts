import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "@workspace/db";
import {
  partitionNeighborhoodsIntoZones,
  type SeedNeighborhoodInput,
} from "./seed-test-zones-lib";

const OWNER_COLORS = [
  "#0f766e",
  "#2563eb",
  "#7c3aed",
  "#ea580c",
  "#be123c",
  "#0891b2",
  "#65a30d",
  "#4f46e5",
];

interface PlanningScopeFile {
  planningScopeKey: string;
  neighborhoods: Array<{
    id: number;
    name: string;
    latitude: number | null;
    longitude: number | null;
    estimatedKnocks: number;
  }>;
}

function resolvePlanningFilePath(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(__dirname, "../../data/planning/test-region-2026-07-04.json");
}

function loadPlanningScope(): PlanningScopeFile {
  const filePath = resolvePlanningFilePath();
  return JSON.parse(readFileSync(filePath, "utf8")) as PlanningScopeFile;
}

async function main() {
  const scope = loadPlanningScope();
  const zoneCount = 8;
  const neighborhoods: SeedNeighborhoodInput[] = scope.neighborhoods.map((row) => ({
    id: row.id,
    name: row.name,
    latitude: row.latitude,
    longitude: row.longitude,
    estimatedKnocks: row.estimatedKnocks,
  }));

  const plans = partitionNeighborhoodsIntoZones(neighborhoods, zoneCount);
  const neighborhoodIds = neighborhoods.map((row) => row.id);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(`DELETE FROM zone_neighborhoods WHERE neighborhood_id = ANY($1::int[])`, [neighborhoodIds]);
    await client.query(`DELETE FROM zones WHERE planning_scope_key = $1`, [scope.planningScopeKey]);

    const zoneIdBySortOrder = new Map<number, number>();
    for (const [index, plan] of plans.entries()) {
      const inserted = await client.query(
        `
          INSERT INTO zones (name, color, owner_rep_user_id, planning_scope_key, status, sort_order, created_by_user_id)
          VALUES ($1, $2, NULL, $3, 'active', $4, NULL)
          RETURNING id
        `,
        [`Zone ${index + 1}`, OWNER_COLORS[index] ?? OWNER_COLORS[0], scope.planningScopeKey, plan.sortOrder],
      );
      zoneIdBySortOrder.set(plan.sortOrder, Number(inserted.rows[0].id));
    }

    for (const plan of plans) {
      const zoneId = zoneIdBySortOrder.get(plan.sortOrder);
      if (!zoneId) {
        throw new Error(`Missing inserted zone for sort order ${plan.sortOrder}`);
      }
      for (const neighborhood of plan.neighborhoods) {
        await client.query(
          `INSERT INTO zone_neighborhoods (zone_id, neighborhood_id) VALUES ($1, $2)`,
          [zoneId, neighborhood.id],
        );
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  const totalKnocks = plans.reduce((sum, plan) => sum + plan.estimatedKnocks, 0);
  console.log(`Seeded ${plans.length} zones for ${scope.planningScopeKey} (${totalKnocks} estimated knocks total)`);
  for (const plan of plans) {
    const names = plan.neighborhoods.map((row) => row.name).join(", ");
    console.log(
      `Zone ${plan.sortOrder}: ${plan.neighborhoods.length} neighborhoods, ${plan.estimatedKnocks} estimated knocks -> ${names}`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
