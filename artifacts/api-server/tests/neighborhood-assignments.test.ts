import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("neighborhood assignments", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;

  const TAG = `NB-ASSIGN-${Date.now()}`;
  const passwords = {
    manager: "TestPassword123!",
    rep: "TestPassword123!",
  };

  let neighborhoodId = 0;
  let managerUserId = 0;
  let repUserId = 0;

  async function login(username: string, password: string): Promise<string> {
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

  async function postJson(path: string, cookie: string, body: unknown) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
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
      CREATE TABLE IF NOT EXISTS neighborhood_assignments (
        id serial PRIMARY KEY,
        neighborhood_id integer NOT NULL REFERENCES neighborhoods(id) ON DELETE CASCADE,
        rep_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        assignment_type text NOT NULL,
        assigned_by_user_id integer REFERENCES users(id) ON DELETE SET NULL,
        assigned_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz
      );
    `);

    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS neighborhood_assignments_active_rep_uq
      ON neighborhood_assignments (neighborhood_id, rep_user_id)
      WHERE revoked_at IS NULL;
    `);

    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS neighborhood_assignments_active_primary_uq
      ON neighborhood_assignments (neighborhood_id)
      WHERE assignment_type = 'primary' AND revoked_at IS NULL;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS neighborhood_access_requests (
        id serial PRIMARY KEY,
        neighborhood_id integer NOT NULL REFERENCES neighborhoods(id) ON DELETE CASCADE,
        requested_by_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status text NOT NULL DEFAULT 'pending',
        note text,
        requested_at timestamptz NOT NULL DEFAULT now(),
        reviewed_at timestamptz,
        reviewed_by_user_id integer REFERENCES users(id) ON DELETE SET NULL
      );
    `);

    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS neighborhood_access_requests_pending_uq
      ON neighborhood_access_requests (neighborhood_id, requested_by_user_id)
      WHERE status = 'pending';
    `);

    const managerUsername = `Manager ${TAG}`;
    const repUsername = `Rep ${TAG}`;

    const managerInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Manager', $2, 'manager', $3, false)
        RETURNING id
      `,
      [managerUsername, TAG, hashPassword(passwords.manager)],
    );
    managerUserId = Number(managerInsert.rows[0].id);

    const repInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Rep', $2, 'rep', $3, false)
        RETURNING id
      `,
      [repUsername, TAG, hashPassword(passwords.rep)],
    );
    repUserId = Number(repInsert.rows[0].id);

    const neighborhoodInsert = await pool.query(
      `
        INSERT INTO neighborhoods (name, city, zip, knock_score, score_tier)
        VALUES ($1, 'Atlanta', '30301', 77, 'priority')
        RETURNING id
      `,
      [`Neighborhood ${TAG}`],
    );
    neighborhoodId = Number(neighborhoodInsert.rows[0].id);

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (pool) {
      if (neighborhoodId) {
        await pool.query(`DELETE FROM neighborhood_access_requests WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
        await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
        await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]).catch(() => {});
      }

      if (managerUserId || repUserId) {
        await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[managerUserId, repUserId].filter(Boolean)]).catch(() => {});
      }
    }

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("blocks an unassigned rep, then allows access after manager approval", async () => {
    const repCookie = await login(`Rep ${TAG}`, passwords.rep);

    const beforeSummary = await fetch(`${baseUrl}/api/neighborhoods/${neighborhoodId}/assignments`, {
      headers: { cookie: repCookie },
    });
    assert.equal(beforeSummary.status, 200);
    const beforeBody = await beforeSummary.json();
    assert.equal(beforeBody.currentUserCanLogDoors, false);
    assert.equal(beforeBody.currentUserHasPendingRequest, false);

    const blocked = await postJson("/api/visits", repCookie, {
      neighborhoodId,
      streetAddress: "123 Knock St",
      outcome: "not_home",
    });
    assert.equal(blocked.status, 403);
    assert.match(
      blocked.body?.error ?? "",
      /leave this neighborhood or request manager approval to knock/i,
    );

    const request = await postJson(`/api/neighborhoods/${neighborhoodId}/access-requests`, repCookie, {
      note: "Need to help canvas this area",
    });
    assert.equal(request.status, 201);
    assert.ok(Number.isInteger(request.body?.requestId));

    const managerCookie = await login(`Manager ${TAG}`, passwords.manager);
    const approved = await postJson(
      `/api/manager/neighborhood-requests/${request.body.requestId}/approve`,
      managerCookie,
      { assignmentType: "shared" },
    );
    assert.equal(approved.status, 200);

    const afterSummary = await fetch(`${baseUrl}/api/neighborhoods/${neighborhoodId}/assignments`, {
      headers: { cookie: repCookie },
    });
    assert.equal(afterSummary.status, 200);
    const afterBody = await afterSummary.json();
    assert.equal(afterBody.currentUserCanLogDoors, true);
    assert.equal(afterBody.currentUserIsAssigned, true);

    const allowed = await postJson("/api/visits", repCookie, {
      neighborhoodId,
      streetAddress: "123 Knock St",
      outcome: "not_home",
    });
    assert.equal(allowed.status, 201);
    assert.equal(allowed.body?.neighborhoodId, neighborhoodId);
  });
});
