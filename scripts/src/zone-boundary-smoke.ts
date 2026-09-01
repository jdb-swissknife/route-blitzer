/**
 * Live smoke test for zone boundary endpoints (Slice 2a).
 * Boots nothing; expects api-server on :8123 with route_blitzer_blitz_test.
 * Disposable manager + zone, cleaned up on exit.
 */
import { randomUUID } from "node:crypto";
import { randomBytes, scryptSync } from "node:crypto";

const BASE = process.env.SMOKE_BASE ?? "http://127.0.0.1:8123";
const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const TAG = `B2${Date.now()}`;

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

async function main() {
  process.env.DATABASE_URL = `postgres://root@localhost/${EXPECTED_DATABASE}?host=/var/run/postgresql`;
  const { pool } = await import("@workspace/db");

  const username = `Boundary Manager ${TAG}`;
  const password = "TestPassword123!";
  const { rows: userRows } = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'Boundary', $2, 'manager', $3, false) RETURNING id`,
    [username, TAG, hashPassword(password)],
  );
  const userId = userRows[0].id as number;

  const { rows: zoneRows } = await pool.query(
    `INSERT INTO zones (name, color, planning_scope_key, status, sort_order, created_by_user_id)
     VALUES ($1, '#336699', $2, 'active', 990, $3) RETURNING id`,
    [`Boundary Zone ${TAG}`, `smoke-${TAG}`, userId],
  );
  const zoneId = zoneRows[0].id as number;

  // Two neighborhoods: one inside the square, one far outside.
  const inside = `Boundary In ${TAG}`;
  const outside = `Boundary Out ${TAG}`;
  const { rows: nbRows } = await pool.query(
    `INSERT INTO neighborhoods (name, city, zip, latitude, longitude, score_tier)
     VALUES
       ($1, 'Atlanta', '30001', 0.5, 0.5, 'backup'),
       ($2, 'Atlanta', '30002', 40.0, 40.0, 'backup')
     RETURNING id, name`,
    [inside, outside],
  );
  const insideId = nbRows.find((r: { name: string }) => r.name === inside).id as number;

  const boundary = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];

  const cleanup = async () => {
    await pool.query(`DELETE FROM zones WHERE id = $1`, [zoneId]);
    await pool.query(`DELETE FROM neighborhoods WHERE name LIKE $1`, [`Boundary % ${TAG}`]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
    await pool.end().catch(() => undefined);
  };

  try {
    const login = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
    if (login.status !== 200 || !cookie) throw new Error(`login failed: ${login.status}`);

    const json = async (res: Response): Promise<{ status: number; body: Record<string, any> | null }> => {
      const body = (await res.json().catch(() => null)) as Record<string, any> | null;
      return { status: res.status, body };
    };

    // 1. invalid ring rejected
    let res = await fetch(`${BASE}/api/manager/zones/${zoneId}/boundary`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ boundary: [[0, 0], [1, 1]] }),
    });
    let out = await json(res);
    if (out.status !== 400) throw new Error(`expected 400 for invalid ring, got ${out.status}`);

    // 2. valid ring saved and echoed back through manager zones reader
    res = await fetch(`${BASE}/api/manager/zones/${zoneId}/boundary`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ boundary }),
    });
    out = await json(res);
    if (out.status !== 200) throw new Error(`save failed: ${out.status} ${JSON.stringify(out.body)}`);
    const saved = out.body?.zone?.boundary;
    if (JSON.stringify(saved) !== JSON.stringify(boundary)) {
      throw new Error(`boundary not echoed: ${JSON.stringify(saved)}`);
    }

    // 3. boundary-preview derives membership: inside nb yes, outside no
    res = await fetch(`${BASE}/api/manager/zones/boundary-preview`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ boundary }),
    });
    out = await json(res);
    if (out.status !== 200) throw new Error(`preview failed: ${out.status} ${JSON.stringify(out.body)}`);
    const ids: number[] = out.body?.neighborhoodIds ?? [];
    if (!ids.includes(insideId)) throw new Error(`inside neighborhood ${insideId} not derived`);
    if (ids.includes(nbRows[1].id)) throw new Error(`outside neighborhood derived incorrectly`);

    // 4. clearing with null works
    res = await fetch(`${BASE}/api/manager/zones/${zoneId}/boundary`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ boundary: null }),
    });
    out = await json(res);
    if (out.status !== 200 || out.body?.zone?.boundary !== null) {
      throw new Error(`clear failed: ${out.status} ${JSON.stringify(out.body?.zone?.boundary)}`);
    }

    // 5. rep cannot manage boundaries
    const repName = `Boundary Rep ${TAG}`;
    await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'Rep', $2, 'rep', $3, false)`,
      [repName, TAG, hashPassword(password)],
    );
    const repLogin = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: repName, password }),
    });
    const repCookie = repLogin.headers.get("set-cookie")?.split(";")[0] ?? "";
    res = await fetch(`${BASE}/api/manager/zones/${zoneId}/boundary`, {
      method: "PATCH",
      headers: { cookie: repCookie, "content-type": "application/json" },
      body: JSON.stringify({ boundary }),
    });
    if (res.status !== 403) throw new Error(`expected 403 for rep, got ${res.status}`);
    await pool.query(`DELETE FROM users WHERE username = $1`, [repName]);

    console.log("BOUNDARY SMOKE: ALL CHECKS PASSED");
  } finally {
    await cleanup();
  }
}

main().catch((error) => {
  console.error("BOUNDARY SMOKE FAILED:", error);
  process.exit(1);
});
