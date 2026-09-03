import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

/**
 * S68 manager alert for unassigned closers.
 *
 * The owner booked a visit as rep, chose "manager assigns", signed in as
 * manager and saw no alert. Root causes fixed here:
 *  1. alert targeted ONE arbitrary manager from the whole users table
 *     (test-fixture pollution in prod) — now every active manager of the
 *     booker's TEAM is alerted;
 *  2. alert never resolved when a closer was assigned — now PATCH
 *     /appointments/:id marks it acted;
 *  3. no persistent flag — GET /appointments/unassigned-count powers a nav
 *     badge on every page.
 */
d("manager alert for unassigned closers (S68)", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;
  let teamId = 0;
  let managerUserId = 0;
  let repUserId = 0;
  let managerMembershipId = 0;
  let repMembershipId = 0;
  let foreignManagerUserId = 0;
  let foreignTeamId = 0;
  let foreignManagerMembershipId = 0;
  let campaignId = 0;
  let neighborhoodId = 0;
  let homeId = 0;
  let visitId = 0;
  let appointmentId = 0;
  const TAG = `S68A-${Date.now()}`;
  const password = "TestPassword123!";

  async function login(username: string) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    return { status: response.status, cookie: response.headers.get("set-cookie") };
  }

  async function requestJson(path: string, method: string, cookie: string, body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = response.headers.get("content-type")?.includes("json")
      ? await response.json().catch(() => null)
      : null;
    return { status: response.status, body: json as Record<string, any> | null };
  }

  before(async () => {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";
    const [dbm, appMod, passwordMod, campaignMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
      import("../src/lib/blitz-campaigns"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;
    teamId = (await campaignMod.backfillRouteEricaCampaignFoundation()).teamId;

    const users = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'S68A', $2, 'manager', $3, false),
              ($4, 'S68A', $5, 'rep', $3, false)
       RETURNING id, username`,
      [`S68A Manager ${TAG}`, TAG, hashPassword(password), `S68A Rep ${TAG}`, TAG],
    );
    managerUserId = Number(users.rows.find((row: any) => row.username === `S68A Manager ${TAG}`).id);
    repUserId = Number(users.rows.find((row: any) => row.username === `S68A Rep ${TAG}`).id);

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active') RETURNING id, user_id`,
      [teamId, managerUserId, repUserId],
    );
    const byUser = new Map(memberships.rows.map((row: any) => [Number(row.user_id), Number(row.id)]));
    managerMembershipId = byUser.get(managerUserId)!;
    repMembershipId = byUser.get(repUserId)!;

    // Foreign-team manager: must NOT be alerted for this team's booking.
    const foreignUser = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'S68A', $2, 'manager', $3, false) RETURNING id`,
      [`S68A ForeignMgr ${TAG}`, TAG, hashPassword(password)],
    );
    foreignManagerUserId = Number(foreignUser.rows[0].id);
    const foreignTeam = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, status)
       SELECT workspace_id, $2, $3, 'active' FROM teams WHERE id = $1 RETURNING id`,
      [teamId, `S68A Foreign Team ${TAG}`, `s68a-foreign-${TAG.toLowerCase()}`],
    );
    foreignTeamId = Number(foreignTeam.rows[0].id);
    const foreignMembership = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES ($1, $2, 'manager', 'active') RETURNING id`,
      [foreignTeamId, foreignManagerUserId],
    );
    foreignManagerMembershipId = Number(foreignMembership.rows[0].id);

    const scoreBreakdown = JSON.stringify({
      model: "parcel-tract-8factor",
      rows: [
        { key: "ownerOcc", value: 20, max: 20, source: "parcel" },
        { key: "homeValue", value: 15, max: 15, source: "parcel" },
        { key: "doorVolume", value: 10, max: 10, source: "parcel", detail: "1 parcel" },
        { key: "hvacAge", value: 20, max: 20, source: "tract" },
        { key: "gas", value: 10, max: 10, source: "tract" },
        { key: "hear", value: 8, max: 10, source: "tract" },
        { key: "tenure", value: 5, max: 10, source: "tract" },
        { key: "condition", value: 0, max: 5, source: "door" },
      ],
    });
    const neighborhood = await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
       VALUES ($1, 'Augusta', '30903', 'Richmond', 33.45, -82.05, 80, 'strong', $2) RETURNING id`,
      [`S68A Alert Neighborhood ${TAG}`, scoreBreakdown],
    );
    neighborhoodId = Number(neighborhood.rows[0].id);

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    if (appointmentId) await pool.query(`DELETE FROM appointments WHERE id = $1`, [appointmentId]).catch(() => {});
    if (visitId) await pool.query(`DELETE FROM home_visits WHERE id = $1`, [visitId]).catch(() => {});
    if (homeId) await pool.query(`DELETE FROM homes WHERE id = $1`, [homeId]).catch(() => {});
    await pool.query(
      `DELETE FROM agent_suggestions WHERE dedupe_key LIKE $1`,
      [`calendar-unassigned:${appointmentId}:%`],
    ).catch(() => {});
    if (campaignId) {
      await pool.query(`DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
      await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [campaignId]).catch(() => {});
    }
    await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
    await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]).catch(() => {});
    await pool.query(
      `DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])`,
      [[managerMembershipId, repMembershipId, foreignManagerMembershipId].filter(Boolean)],
    ).catch(() => {});
    await pool.query(
      `DELETE FROM team_memberships WHERE id = ANY($1::int[])`,
      [[managerMembershipId, repMembershipId, foreignManagerMembershipId].filter(Boolean)],
    ).catch(() => {});
    if (foreignTeamId) await pool.query(`DELETE FROM teams WHERE id = $1`, [foreignTeamId]).catch(() => {});
    await pool.query(
      `DELETE FROM users WHERE id = ANY($1::int[])`,
      [[managerUserId, repUserId, foreignManagerUserId].filter(Boolean)],
    ).catch(() => {});
  });

  it("rep books a visit with 'manager assigns' -> every team manager alerted, foreign manager not", async () => {
    const manager = await login(`S68A Manager ${TAG}`);
    const rep = await login(`S68A Rep ${TAG}`);
    assert.ok(manager.cookie);
    assert.ok(rep.cookie);

    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      name: `S68A Alert Campaign ${TAG}`,
      objective: "S68 alert test",
      startDate: "2026-09-01",
      endDate: "2026-12-31",
      regions: [{ type: "zip", value: "30903", stateCode: "GA" }],
      products: [{ code: "hvac", role: "targeting", weight: 100 }],
      teamMembershipIds: [managerMembershipId, repMembershipId],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    campaignId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);
    await requestJson(`/api/blitz-campaigns/${campaignId}/build-targets`, "POST", manager.cookie!);
    const activated = await requestJson(`/api/blitz-campaigns/${campaignId}/activate`, "POST", manager.cookie!, { acknowledgedWarningKeys: [] });
    assert.equal(activated.status, 200);

    const home = await pool.query(
      `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, current_status)
       VALUES ($1, $2, '7 Alert St', '7 alert st', 33.45, -82.05, 'to_knock') RETURNING id`,
      [neighborhoodId, campaignId],
    );
    homeId = Number(home.rows[0].id);
    // Reps may only knock assigned neighborhoods (ensureNeighborhoodAccess).
    await pool.query(
      `INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
       VALUES ($1, $2, 'primary', $3)`,
      [neighborhoodId, repUserId, managerUserId],
    );

    // Rep logs the booked visit (manager will assign closer).
    const visit = await requestJson("/api/visits", "POST", rep.cookie!, {
      neighborhoodId,
      campaignId,
      homeId,
      streetAddress: "7 Alert St, Augusta, GA 30903",
      outcome: "book",
      nextActionDate: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    });
    assert.ok([200, 201].includes(visit.status), JSON.stringify(visit.body));
    visitId = Number(visit.body?.visit?.id ?? visit.body?.visit?.visitId ?? visit.body?.id);

    // Create the appointment WITHOUT a closer — "manager assigns" path.
    const scheduledAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const appt = await requestJson("/api/appointments", "POST", rep.cookie!, {
      homeVisitId: visitId,
      scheduledAt,
    });
    assert.ok([200, 201].includes(appt.status), JSON.stringify(appt.body));
    appointmentId = Number(appt.body?.appointment?.id ?? appt.body?.id);
    assert.ok(appointmentId > 0);
    // The create path must leave the closer null (booker is a rep; callback
    // default only applies to callbacks).
    const [row] = (await pool.query(`SELECT closer_user_id FROM appointments WHERE id = $1`, [appointmentId])).rows;
    assert.equal(row.closer_user_id, null);

    // Every ACTIVE MANAGER OF THE BOOKER'S TEAM got a high-priority alert.
    const alerts = await pool.query(
      `SELECT rep_name, status FROM agent_suggestions
       WHERE type = 'calendar_alert'
         AND data ->> 'appointmentId' = $1
         AND data ->> 'alertType' = 'unassigned_booking'`,
      [String(appointmentId)],
    );
    const names = alerts.rows.map((r: any) => r.rep_name);
    assert.ok(names.includes(`S68A Manager ${TAG}`), `team manager must be alerted, got: ${names.join(", ")}`);
    assert.ok(!names.includes(`S68A ForeignMgr ${TAG}`), "foreign-team manager must NOT be alerted");
    for (const r of alerts.rows) assert.equal(r.status, "unread", "alert starts unread (persistent)");
  });

  it("unassigned-count endpoint: manager sees 1, rep gets 403", async () => {
    const manager = await login(`S68A Manager ${TAG}`);
    const rep = await login(`S68A Rep ${TAG}`);

    const count = await requestJson("/api/appointments/unassigned-count", "GET", manager.cookie!);
    assert.equal(count.status, 200, JSON.stringify(count.body));
    assert.ok((count.body?.count ?? 0) >= 1, `count must include our unassigned booking, saw ${count.body?.count}`);

    const repCount = await requestJson("/api/appointments/unassigned-count", "GET", rep.cookie!);
    assert.equal(repCount.status, 403);
  });

  it("manager assigns closer -> alert resolves and count drops", async () => {
    const manager = await login(`S68A Manager ${TAG}`);
    assert.ok(manager.cookie);

    const assigned = await requestJson(`/api/appointments/${appointmentId}`, "PATCH", manager.cookie!, {
      closerUserId: repUserId,
      assignmentReason: "manager_assigned_test",
    });
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body));

    const alerts = await pool.query(
      `SELECT status FROM agent_suggestions
       WHERE type = 'calendar_alert' AND data ->> 'appointmentId' = $1`,
      [String(appointmentId)],
    );
    assert.ok(alerts.rows.length > 0);
    for (const r of alerts.rows) {
      assert.equal(r.status, "acted", `alert must resolve on assignment, saw ${r.status}`);
    }

    const count = await requestJson("/api/appointments/unassigned-count", "GET", manager.cookie!);
    assert.equal(count.status, 200);
    assert.equal(count.body?.count, 0, `our booking must no longer count, saw ${count.body?.count}`);
  });
});
