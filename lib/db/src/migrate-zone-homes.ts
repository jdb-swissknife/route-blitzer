/**
 * S67 zone_homes migration (campaign zone home slicing, Design B).
 *
 * Creates the zone_homes table: per-home operational membership for drawn
 * campaign zones. Additive only — no existing rows change. Legacy zones and
 * whole-neighborhood campaign zones have no zone_homes rows and keep their
 * current behavior.
 *
 * Run with:
 *   cd /root/projects/route-blitzer/lib/db && DATABASE_URL='postgresql://root@localhost/route_blitzer_blitz_test?host=/var/run/postgresql' pnpm tsx ./src/migrate-zone-homes.ts
 */

import { pool } from "./index.js";

async function main() {
  console.log("=== zone_homes migration (S67 campaign home slicing) ===\n");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS zone_homes (
      id serial PRIMARY KEY,
      zone_id integer NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
      home_id integer NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
      blitz_campaign_id integer NOT NULL REFERENCES blitz_campaigns(id) ON DELETE RESTRICT,
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS zone_homes_zone_home_uq
      ON zone_homes (zone_id, home_id)
      WHERE revoked_at IS NULL
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS zone_homes_home_active_idx
      ON zone_homes (home_id)
      WHERE revoked_at IS NULL
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS zone_homes_campaign_idx
      ON zone_homes (blitz_campaign_id, revoked_at)
  `);

  const { rows } = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM zone_homes`,
  );
  console.log(`zone_homes rows: ${rows[0]?.count ?? "0"}`);
  console.log("\nDone.");
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error("Migration failed:", error);
    await pool.end().catch(() => undefined);
    process.exit(1);
  });
