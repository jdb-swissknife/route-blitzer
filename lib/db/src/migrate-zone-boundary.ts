/**
 * Zone boundary column migration.
 *
 * Adds zones.boundary jsonb (nullable polygon ring) for map-first campaign
 * building (Slice 2a of rb-territory-claims-plan.md). Additive only:
 * legacy and campaign-derived zones keep boundary NULL.
 *
 * Run with:
 *   cd /root/projects/route-blitzer/lib/db && DATABASE_URL='postgresql://root@/route_blitzer_blitz_test?host=/var/run/postgresql' pnpm tsx ./src/migrate-zone-boundary.ts
 */

import { pool } from "./index.js";

async function main() {
  console.log("=== Zone boundary migration ===\n");

  await pool.query(`
    ALTER TABLE zones
    ADD COLUMN IF NOT EXISTS boundary jsonb
  `);

  console.log("zones.boundary jsonb ensured.");

  const { rows } = await pool.query<{ count: string }>(`
    SELECT count(*)::text AS count FROM zones WHERE boundary IS NOT NULL
  `);
  console.log(`zones with boundary: ${rows[0]?.count ?? "0"}`);

  console.log("\nDone.");
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error("Migration failed:", error);
    await pool.end().catch(() => undefined);
    process.exit(1);
  });
