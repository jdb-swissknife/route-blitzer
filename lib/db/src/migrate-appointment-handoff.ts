/**
 * S68 migration: add the closer-handoff columns the appointments schema has
 * carried since the return-visit feature, but which were never applied to
 * the production database. Every drizzle select on appointments (SELECT *)
 * referenced handoff_acceptance_state / handoff_preparation_state and failed
 * with "column does not exist" — which is why prod had ZERO appointments:
 * every booking 500'd silently and the unassigned-closer alert never had a
 * chance to fire.
 *
 * Additive, idempotent (IF NOT EXISTS). Run against the live DB; existing
 * rows (none in prod) keep NULL = legacy/unavailable semantics.
 */
import { sql } from "drizzle-orm";
import { pool } from "./index";

export async function migrateAppointmentHandoffColumns(): Promise<void> {
  await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS handoff_acceptance_state text`);
  await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS handoff_preparation_state text`);
}

// Direct execution support: `tsx lib/db/src/migrate-appointment-handoff.ts`
if (process.argv[1]?.includes("migrate-appointment-handoff")) {
  migrateAppointmentHandoffColumns()
    .then(() => {
      console.log("appointments handoff columns: OK");
      return pool.end();
    })
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("appointments handoff columns FAILED:", error);
      process.exit(1);
    });
}
