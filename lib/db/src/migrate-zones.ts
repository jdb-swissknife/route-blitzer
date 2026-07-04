/**
 * Add manager planning zones tables.
 *
 * Run with:
 *   cd /root/projects/route-blitzer-pr-territory/lib/db && DATABASE_URL='postgresql://root@/route_blitzer?host=/var/run/postgresql' pnpm tsx ./src/migrate-zones.ts
 */

import { pool } from "./index.js";

async function main() {
  console.log("=== Route Blitzer zones migration ===\n");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS zones (
      id serial PRIMARY KEY,
      name text NOT NULL,
      color text NOT NULL,
      owner_rep_user_id integer REFERENCES users(id) ON DELETE SET NULL,
      planning_scope_key text NOT NULL,
      status text NOT NULL DEFAULT 'active',
      sort_order integer NOT NULL,
      created_by_user_id integer REFERENCES users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS zones_scope_sort_order_uq
    ON zones (planning_scope_key, sort_order);
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS zones_scope_name_uq
    ON zones (planning_scope_key, name);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS zones_owner_rep_idx
    ON zones (owner_rep_user_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS zone_neighborhoods (
      id serial PRIMARY KEY,
      zone_id integer NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
      neighborhood_id integer NOT NULL REFERENCES neighborhoods(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS zone_neighborhoods_zone_membership_uq
    ON zone_neighborhoods (zone_id, neighborhood_id);
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS zone_neighborhoods_neighborhood_uq
    ON zone_neighborhoods (neighborhood_id);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS zone_neighborhoods_neighborhood_idx
    ON zone_neighborhoods (neighborhood_id);
  `);

  console.log("Ensured zones and zone_neighborhoods tables + indexes exist.");
  console.log("Done.");
}

main()
  .catch((error) => {
    console.error("Migration failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
