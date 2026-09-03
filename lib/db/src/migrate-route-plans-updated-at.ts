/**
 * S69 migration: heal route_plans schema drift.
 *
 * The drizzle schema has carried route_plans.updated_at ($onUpdate) since the
 * campaign route-generation feature shipped, but the column was never applied
 * to the production database. Every SELECT * on route_plans referenced it and
 * failed with "column does not exist" — campaign route generation 500'd
 * (CAMPAIGN_OPERATION_FAILED), same failure family as the S68b appointments
 * handoff_* drift.
 *
 * Additive + idempotent. Existing rows backfill to now() at migration time.
 */
import { pool } from "./index";

export async function migrateRoutePlansUpdatedAt(): Promise<void> {
  await pool.query(`ALTER TABLE route_plans ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`);
}

// Direct execution support: `tsx lib/db/src/migrate-route-plans-updated-at.ts`
if (process.argv[1]?.includes("migrate-route-plans-updated-at")) {
  migrateRoutePlansUpdatedAt()
    .then(() => {
      console.log("route_plans.updated_at: OK");
      return pool.end();
    })
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("route_plans migration FAILED:", error);
      process.exit(1);
    });
}
