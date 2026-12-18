import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const isolated = process.env.DATABASE_URL?.includes("savannah_mindvault_test");
const dbTest = isolated ? test : test.skip;

dbTest("Savannah seed is idempotent and loads 47 leads across Z1-Z8", async () => {
  const env = {
    ...process.env,
    SEED_MARKET: "savannah",
    SEED_WORKSPACE: "mindvault-savannah",
  };
  const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const first = spawnSync("pnpm", ["exec", "tsx", "./src/seed-savannah.ts"], {
    cwd,
    env,
    encoding: "utf8",
  });
  assert.equal(first.status, 0, first.stderr || first.stdout);
  const second = spawnSync("pnpm", ["exec", "tsx", "./src/seed-savannah.ts"], {
    cwd,
    env,
    encoding: "utf8",
  });
  assert.equal(second.status, 0, second.stderr || second.stdout);

  const { pool } = await import("@workspace/db");
  try {
    const zones = await pool.query(
      `SELECT name FROM zones WHERE planning_scope_key = 'mindvault-savannah' ORDER BY sort_order`,
    );
    assert.equal(zones.rowCount, 8);
    const homes = await pool.query(
      `SELECT count(*)::int AS n FROM homes WHERE external_home_key LIKE 'mindvault-savannah:%'`,
    );
    assert.equal(homes.rows[0].n, 47);
    const byZone = await pool.query(
      `SELECT z.name, count(*)::int AS n
         FROM zone_homes zh
         JOIN zones z ON z.id = zh.zone_id
        WHERE z.planning_scope_key = 'mindvault-savannah' AND zh.revoked_at IS NULL
        GROUP BY z.name
        ORDER BY z.name`,
    );
    assert.equal(byZone.rowCount, 8);
    assert.equal(
      byZone.rows.reduce((sum, row) => sum + Number(row.n), 0),
      47,
    );
    const workspace = await pool.query(
      `SELECT slug, timezone FROM workspaces WHERE slug = 'mindvault-savannah'`,
    );
    assert.equal(workspace.rows[0].timezone, "America/New_York");
  } finally {
    await pool.end();
  }
});
