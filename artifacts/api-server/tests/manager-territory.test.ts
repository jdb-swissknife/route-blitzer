import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("manager territory", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;

  const TAG = `TERRITORY-${Date.now()}`;
  const password = "TestPassword123!";

  let managerUserId = 0;
  let ownerUserId = 0;
  let approvedUserId = 0;
  let neighborhoodId = 0;
  const homeIds: number[] = [];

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

  async function getJson(path: string, cookie: string) {
    const res = await fetch(`${baseUrl}${path}`, { headers: { cookie } });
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
      ALTER TABLE neighborhoods
      ADD COLUMN IF NOT EXISTS coverage_override_status text,
      ADD COLUMN IF NOT EXISTS coverage_override_at timestamptz,
      ADD COLUMN IF NOT EXISTS coverage_override_by_user_id integer REFERENCES users(id) ON DELETE SET NULL;
    `);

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

    const managerInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Manager', $2, 'manager', $3, false)
        RETURNING id
      `,
      [`Manager ${TAG}`, TAG, hashPassword(password)],
    );
    managerUserId = Number(managerInsert.rows[0].id);

    const ownerInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Owner', $2, 'rep', $3, false)
        RETURNING id
      `,
      [`Owner ${TAG}`, TAG, hashPassword(password)],
    );
    ownerUserId = Number(ownerInsert.rows[0].id);

    const approvedInsert = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Approved', $2, 'rep', $3, false)
        RETURNING id
      `,
      [`Approved ${TAG}`, TAG, hashPassword(password)],
    );
    approvedUserId = Number(approvedInsert.rows[0].id);

    const neighborhoodInsert = await pool.query(
      `
        INSERT INTO neighborhoods (name, city, zip, latitude, longitude, knock_score, score_tier)
        VALUES ($1, 'Atlanta', '30301', 33.75, -84.39, 81, 'priority')
        RETURNING id
      `,
      [`Territory ${TAG}`],
    );
    neighborhoodId = Number(neighborhoodInsert.rows[0].id);

    const homesInsert = await pool.query(
      `
        INSERT INTO homes (neighborhood_id, display_address, normalized_address, current_status, last_visited_at, last_rep_name, last_rep_user_id)
        VALUES
          ($1, '101 Test St', '101 test st', 'not_interested', now(), $2, $3),
          ($1, '102 Test St', '102 test st', 'to_knock', null, null, null),
          ($1, '103 Test St', '103 test st', 'to_knock', null, null, null),
          ($1, '104 Test St', '104 test st', 'to_knock', null, null, null)
        RETURNING id
      `,
      [neighborhoodId, `Owner ${TAG}`, ownerUserId],
    );
    homeIds.push(...homesInsert.rows.map((row) => Number(row.id)));

    await pool.query(
      `
        INSERT INTO home_visits (neighborhood_id, home_id, rep_name, rep_user_id, street_address, outcome, notes)
        VALUES ($1, $2, $3, $4, '101 Test St', 'not_interested', 'Visited already')
      `,
      [neighborhoodId, homeIds[0], `Owner ${TAG}`, ownerUserId],
    );

    await pool.query(
      `
        INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
        VALUES
          ($1, $2, 'primary', $4),
          ($1, $3, 'shared', $4)
      `,
      [neighborhoodId, ownerUserId, approvedUserId, managerUserId],
    );

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (pool) {
      if (neighborhoodId) {
        await pool.query(`DELETE FROM home_visits WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
        await pool.query(`DELETE FROM homes WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
        await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
        await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]).catch(() => {});
      }

      const userIds = [managerUserId, ownerUserId, approvedUserId].filter(Boolean);
      if (userIds.length > 0) {
        // Clear membership-dependent rows first or FKs silently block the
        // user deletes (the activation sweep adds blitz_campaign_members for
        // any active team-1 membership).
        await pool.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [userIds]).catch(() => {});
        await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [userIds]).catch(() => {});
        await pool.query(`DELETE FROM team_memberships WHERE user_id = ANY($1::int[])`, [userIds]).catch(() => {});
        await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [userIds]).catch(() => {});
      }
    }

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("returns manager territory ownership with computed coverage and supports manager override", async () => {
    const managerCookie = await login(`Manager ${TAG}`);

    const before = await fetch(`${baseUrl}/api/manager/territory`, {
      headers: { cookie: managerCookie },
    });
    assert.equal(before.status, 200);
    const beforeBody = await before.json();

    const territory = beforeBody.neighborhoods.find((row: { id: number }) => row.id === neighborhoodId);
    assert.ok(territory, "expected neighborhood in manager territory response");
    assert.equal(territory.ownerRep?.name, `Owner ${TAG}`);
    assert.equal(territory.approvedReps.length, 1);
    assert.equal(territory.approvedReps[0].name, `Approved ${TAG}`);
    assert.equal(territory.coverage.totalHomes, 4);
    assert.equal(territory.coverage.visitedHomes, 1);
    assert.equal(territory.coverage.remainingHomes, 3);
    assert.equal(territory.coverage.suggestedStatus, "active");
    assert.equal(territory.coverage.effectiveStatus, "active");
    assert.equal(territory.coverage.overrideStatus, null);

    // Territory assignment, not lastRepUserId, controls which doors a rep can
    // see. Both reps must receive all four homes, including the three that
    // have never been visited and therefore have no last rep.
    const ownerCookie = await login(`Owner ${TAG}`);
    const ownerHomes = await getJson(`/api/homes?neighborhoodId=${neighborhoodId}`, ownerCookie);
    assert.equal(ownerHomes.status, 200);
    assert.equal(ownerHomes.body?.length, 4);

    const approvedCookie = await login(`Approved ${TAG}`);
    const approvedHomes = await getJson(`/api/homes?neighborhoodId=${neighborhoodId}`, approvedCookie);
    assert.equal(approvedHomes.status, 200);
    assert.equal(approvedHomes.body?.length, 4);
    assert.ok(approvedHomes.body?.some((home: { id: number }) => home.id === homeIds[1]));

    const override = await postJson(
      `/api/manager/neighborhoods/${neighborhoodId}/coverage-override`,
      managerCookie,
      { status: "completed" },
    );
    assert.equal(override.status, 200);
    assert.equal(override.body?.coverage?.overrideStatus, "completed");
    assert.equal(override.body?.coverage?.effectiveStatus, "completed");
    assert.equal(override.body?.coverage?.suggestedStatus, "active");

    const cleared = await postJson(
      `/api/manager/neighborhoods/${neighborhoodId}/coverage-override`,
      managerCookie,
      { status: null },
    );
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body?.coverage?.overrideStatus, null);
    assert.equal(cleared.body?.coverage?.effectiveStatus, "active");
  });
});
