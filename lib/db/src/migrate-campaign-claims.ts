/**
 * Campaign territory claims — attribution ledger migration.
 *
 * Replaces the one-active-campaign-per-workspace constraint
 * (blitz_campaigns_workspace_active_uq) with scoped non-overlap: multiple
 * campaigns may be active concurrently, but exactly one live PRIMARY claim per
 * (workspace, neighborhood) is enforced by partial unique index.
 *
 * Backfill: every workspace's currently-active campaign receives claims for
 * its non-stale targets so the non-overlap rule starts from a true state.
 *
 * Run with:
 *   cd /root/projects/route-blitzer/lib/db && DATABASE_URL='postgresql://root@/route_blitzer_blitz_test?host=/var/run/postgresql' pnpm tsx ./src/migrate-campaign-claims.ts
 */

import { pool } from "./index.js";

async function main() {
  console.log("=== Campaign territory claims migration ===\n");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS campaign_territory_claims (
      id serial PRIMARY KEY,
      workspace_id integer NOT NULL,
      campaign_id integer NOT NULL REFERENCES blitz_campaigns(id) ON DELETE CASCADE,
      neighborhood_id integer NOT NULL REFERENCES neighborhoods(id) ON DELETE CASCADE,
      claim_type text NOT NULL DEFAULT 'primary',
      experiment_label text,
      claimed_at timestamptz NOT NULL DEFAULT now(),
      released_at timestamptz,
      release_reason text
    );
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS campaign_territory_claims_campaign_neighborhood_uq
    ON campaign_territory_claims (campaign_id, neighborhood_id);
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS campaign_territory_claims_live_primary_uq
    ON campaign_territory_claims (workspace_id, neighborhood_id)
    WHERE released_at IS NULL AND claim_type = 'primary';
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS campaign_territory_claims_neighborhood_idx
    ON campaign_territory_claims (neighborhood_id);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS campaign_territory_claims_campaign_idx
    ON campaign_territory_claims (campaign_id);
  `);

  // Backfill: active campaigns claim their non-stale targets.
  const backfill = await pool.query(`
    INSERT INTO campaign_territory_claims (workspace_id, campaign_id, neighborhood_id, claim_type)
    SELECT c.workspace_id, c.id, t.neighborhood_id, 'primary'
    FROM blitz_campaigns c
    JOIN blitz_campaign_targets t ON t.blitz_campaign_id = c.id AND t.status <> 'stale'
    WHERE c.status = 'active'
    ON CONFLICT (campaign_id, neighborhood_id) DO NOTHING
    RETURNING id;
  `);
  console.log(`Backfilled ${backfill.rowCount ?? 0} live claims from active campaigns.`);

  // Conflict check before dropping the old constraint: a workspace cannot have
  // two active campaigns (old rule), so backfilled claims cannot collide. If
  // the invariant somehow broke, fail loudly rather than dropping the guard.
  const collisions = await pool.query(`
    SELECT workspace_id, neighborhood_id, count(*) AS n
    FROM campaign_territory_claims
    WHERE released_at IS NULL AND claim_type = 'primary'
    GROUP BY workspace_id, neighborhood_id
    HAVING count(*) > 1;
  `);
  if ((collisions.rows ?? []).length > 0) {
    throw new Error(`Live primary claim collisions detected (${collisions.rows.length}); refusing to drop the single-active index.`);
  }

  await pool.query(`
    DROP INDEX IF EXISTS blitz_campaigns_workspace_active_uq;
  `);
  console.log("Dropped blitz_campaigns_workspace_active_uq (one-active-campaign-per-workspace rule).");

  console.log("\nDone.");
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error("Migration failed:", error);
    await pool.end();
    process.exit(1);
  });
