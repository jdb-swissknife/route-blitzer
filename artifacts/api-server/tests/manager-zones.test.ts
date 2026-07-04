import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("manager zones", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;

  const TAG = `ZONES-${Date.now()}`;
  const password = "TestPassword123!";
  const planningScopeKey = `test-scope-${TAG}`;

  let managerUserId = 0;
  let oldOwnerUserId = 0;
  let newOwnerUserId = 0;
  let helperUserId = 0;
  let repOnlyUserId = 0;
  let zoneId = 0;
  const neighborhoodIds: number[] = [];

  async function login(username: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });

    assert.equal(res.status, 200, `expected login success for ${username}`);
    const cookie = res.headers.get("set-cookie");
    assert.ok(cookie, "login should set a session cookie");
    return cookie;
  }

  async function patchJson(path: string, cookie: string, body: unknown) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        cookie,
      },
      body: JSON.stringify(body),
    });

    const json = res.headers.get("content-type")?.includes("json")
      ? await res.json().catch(() => null)
      : null;

    return { status: res.status, body: json };
  }

  before(async () => {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";

    const dbm = await import("@workspace/db");
    const appMod = await import("../src/app");
    const passwordMod = await import("../src/lib/password");

    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;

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

    const managerInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Manager', $2, 'manager', $3, false)
        RETURNING id
      `,
      [`Manager ${TAG}`, TAG, hashPassword(password)],
    );
    managerUserId = Number(managerInsert.rows[0].id);

    const oldOwnerInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'OldOwner', $2, 'rep', $3, false)
        RETURNING id
      `,
      [`OldOwner ${TAG}`, TAG, hashPassword(password)],
    );
    oldOwnerUserId = Number(oldOwnerInsert.rows[0].id);

    const newOwnerInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'NewOwner', $2, 'rep', $3, false)
        RETURNING id
      `,
      [`NewOwner ${TAG}`, TAG, hashPassword(password)],
    );
    newOwnerUserId = Number(newOwnerInsert.rows[0].id);

    const helperInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Helper', $2, 'rep', $3, false)
        RETURNING id
      `,
      [`Helper ${TAG}`, TAG, hashPassword(password)],
    );
    helperUserId = Number(helperInsert.rows[0].id);

    const repOnlyInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'RepOnly', $2, 'rep', $3, false)
        RETURNING id
      `,
      [`RepOnly ${TAG}`, TAG, hashPassword(password)],
    );
    repOnlyUserId = Number(repOnlyInsert.rows[0].id);

    const firstNeighborhoodInsert = await pool.query(
      `
        INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
        VALUES ($1, 'Atlanta', '30087', 'DeKalb', 33.76, -84.12, 80, 'priority', $2)
        RETURNING id
      `,
      [
        `Zone Alpha ${TAG}`,
        JSON.stringify({ rows: [{ key: 'doorVolume', detail: '80 parcels in subdivision' }] }),
      ],
    );
    neighborhoodIds.push(Number(firstNeighborhoodInsert.rows[0].id));

    const secondNeighborhoodInsert = await pool.query(
      `
        INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
        VALUES ($1, 'Atlanta', '30087', 'DeKalb', 33.77, -84.11, 72, 'strong', $2)
        RETURNING id
      `,
      [
        `Zone Beta ${TAG}`,
        JSON.stringify({ rows: [{ key: 'doorVolume', detail: '120 parcels in subdivision' }] }),
      ],
    );
    neighborhoodIds.push(Number(secondNeighborhoodInsert.rows[0].id));

    const zoneInsert = await pool.query(
      `
        INSERT INTO zones (name, color, owner_rep_user_id, planning_scope_key, sort_order, created_by_user_id)
        VALUES ('Zone 1', '#2563eb', $1, $2, 1, $3)
        RETURNING id
      `,
      [oldOwnerUserId, planningScopeKey, managerUserId],
    );
    zoneId = Number(zoneInsert.rows[0].id);

    await pool.query(
      `
        INSERT INTO zone_neighborhoods (zone_id, neighborhood_id)
        VALUES ($1, $2), ($1, $3)
      `,
      [zoneId, neighborhoodIds[0], neighborhoodIds[1]],
    );

    await pool.query(
      `
        INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
        VALUES
          ($1, $3, 'primary', $5),
          ($1, $4, 'shared', $5),
          ($2, $3, 'primary', $5),
          ($2, $4, 'shared', $5)
      `,
      [neighborhoodIds[0], neighborhoodIds[1], oldOwnerUserId, helperUserId, managerUserId],
    );

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (pool) {
      if (zoneId) {
        await pool.query(`DELETE FROM zone_neighborhoods WHERE zone_id = $1`, [zoneId]).catch(() => {});
        await pool.query(`DELETE FROM zones WHERE id = $1`, [zoneId]).catch(() => {});
      }

      if (neighborhoodIds.length > 0) {
        await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = ANY($1::int[])`, [neighborhoodIds]).catch(() => {});
        await pool.query(`DELETE FROM neighborhoods WHERE id = ANY($1::int[])`, [neighborhoodIds]).catch(() => {});
      }

      const userIds = [managerUserId, oldOwnerUserId, newOwnerUserId, helperUserId, repOnlyUserId].filter(Boolean);
      if (userIds.length > 0) {
        await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [userIds]).catch(() => {});
      }
    }

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("returns manager zone summaries with estimated knocks rolled up from member neighborhoods", async () => {
    const managerCookie = await login(`Manager ${TAG}`);

    const res = await fetch(
      `${baseUrl}/api/manager/zones?planningScopeKey=${encodeURIComponent(planningScopeKey)}`,
      {
        headers: { cookie: managerCookie },
      },
    );

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.zones.length, 1);
    assert.equal(body.zones[0].id, zoneId);
    assert.equal(body.zones[0].planningScopeKey, planningScopeKey);
    assert.equal(body.zones[0].ownerRep?.userId, oldOwnerUserId);
    assert.equal(body.zones[0].neighborhoodCount, 2);
    assert.equal(body.zones[0].estimatedKnocks, 200);
    assert.deepEqual(
      body.zones[0].neighborhoods.map((row: { id: number }) => row.id).sort((a: number, b: number) => a - b),
      [...neighborhoodIds].sort((a, b) => a - b),
    );
  });

  it("patches a zone owner and syncs underlying primary neighborhood assignments without revoking shared reps", async () => {
    const managerCookie = await login(`Manager ${TAG}`);

    const update = await patchJson(`/api/manager/zones/${zoneId}/owner`, managerCookie, {
      ownerRepUserId: newOwnerUserId,
    });

    assert.equal(update.status, 200);
    assert.equal(update.body?.zone?.ownerRep?.userId, newOwnerUserId);
    assert.equal(update.body?.zone?.estimatedKnocks, 200);

    const assignments = await pool.query(
      `
        SELECT neighborhood_id, rep_user_id, assignment_type, revoked_at
        FROM neighborhood_assignments
        WHERE neighborhood_id = ANY($1::int[])
        ORDER BY neighborhood_id, assignment_type, rep_user_id
      `,
      [neighborhoodIds],
    );

    const activePrimaries = assignments.rows.filter(
      (row) => row.assignment_type === "primary" && row.revoked_at === null,
    );
    assert.equal(activePrimaries.length, 2);
    assert.deepEqual(
      activePrimaries.map((row) => Number(row.rep_user_id)),
      [newOwnerUserId, newOwnerUserId],
    );

    const revokedOldPrimaries = assignments.rows.filter(
      (row) => row.assignment_type === "primary" && Number(row.rep_user_id) === oldOwnerUserId && row.revoked_at !== null,
    );
    assert.equal(revokedOldPrimaries.length, 2);

    const activeShared = assignments.rows.filter(
      (row) => row.assignment_type === "shared" && row.revoked_at === null,
    );
    assert.equal(activeShared.length, 2);
    assert.deepEqual(
      activeShared.map((row) => Number(row.rep_user_id)),
      [helperUserId, helperUserId],
    );
  });

  it("rejects rep access to manager zones endpoints", async () => {
    const repCookie = await login(`RepOnly ${TAG}`);

    const res = await fetch(`${baseUrl}/api/manager/zones`, {
      headers: { cookie: repCookie },
    });
    assert.equal(res.status, 403);

    const update = await patchJson(`/api/manager/zones/${zoneId}/owner`, repCookie, {
      ownerRepUserId: newOwnerUserId,
    });
    assert.equal(update.status, 403);
  });
});
