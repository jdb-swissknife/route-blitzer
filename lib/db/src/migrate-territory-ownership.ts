/**
 * Add territory ownership coverage override columns to neighborhoods.
 *
 * Run with:
 *   cd /root/projects/route-blitzer/lib/db && pnpm tsx ./src/migrate-territory-ownership.ts
 */

import { pool } from "./index.js";

async function main() {
  console.log("=== Route Blitzer territory ownership migration ===\n");

  await pool.query(`
    ALTER TABLE neighborhoods
    ADD COLUMN IF NOT EXISTS coverage_override_status text,
    ADD COLUMN IF NOT EXISTS coverage_override_at timestamptz,
    ADD COLUMN IF NOT EXISTS coverage_override_by_user_id integer REFERENCES users(id) ON DELETE SET NULL;
  `);

  console.log("Added coverage override columns to neighborhoods (if they were missing).");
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
