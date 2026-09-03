import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("return visit authorization and setter/closer attribution", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, any>> }> };
  let hashPassword: (password: string) => string;
  let managerUserId = 0;
  let setterUserId = 0;
  let closerUserId = 0;
  let alternateCloserUserId = 0;
  let unrelatedRepUserId = 0;
  let unrelatedWorkspaceId = 0;
  let unrelatedTeamId = 0;
  let neighborhoodId = 0;
  let firstVisitId = 0;
  let appointmentId = 0;
  let returnVisitId = 0;
  const tag = `RETURN-AUTH-${Date.now()}`;
  const password = "TestPassword123!";
  const managerUsername = `Return Manager ${tag}`;
  const setterUsername = `Return Setter ${tag}`;
  const closerUsername = `Return Closer ${tag}`;
  const alternateCloserUsername = `Return Alternate Closer ${tag}`;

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
      headers: {
        cookie,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = response.headers.get("content-type")?.includes("json")
      ? await response.json().catch(() => null)
      : null;
    return { status: response.status, body: json as Record<string, any> | null };
  }

  before(async () => {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";
    process.env.NODE_ENV = "test";
    const [dbm, appMod, passwordMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;

    const users = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES
          ($1, 'Return', 'Manager', 'manager', $4, false),
          ($2, 'Return', 'Setter', 'rep', $4, false),
          ($3, 'Return', 'Closer', 'rep', $4, false),
          ($5, 'Return', 'Alternate Closer', 'rep', $4, false)
        RETURNING id, username
      `,
      [managerUsername, setterUsername, closerUsername, hashPassword(password), alternateCloserUsername],
    );
    managerUserId = Number(users.rows.find((row) => row.username === managerUsername)!.id);
    setterUserId = Number(users.rows.find((row) => row.username === setterUsername)!.id);
    closerUserId = Number(users.rows.find((row) => row.username === closerUsername)!.id);
    alternateCloserUserId = Number(users.rows.find((row) => row.username === alternateCloserUsername)!.id);

    const unrelatedUser = await pool.query(
      `
        INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
        VALUES ($1, 'Unrelated', 'Rep', 'rep', $2, false)
        RETURNING id
      `,
      [`Unrelated Rep ${tag}`, hashPassword(password)],
    );
    unrelatedRepUserId = Number(unrelatedUser.rows[0].id);

    const unrelatedWorkspace = await pool.query(
      `
        INSERT INTO workspaces (name, slug, vertical_label, country_code, state_code, timezone)
        VALUES ($1, $2, 'Field Sales', 'US', 'GA', 'America/New_York')
        RETURNING id
      `,
      [`Unrelated Workspace ${tag}`, `unrelated-${tag.toLowerCase()}`],
    );
    unrelatedWorkspaceId = Number(unrelatedWorkspace.rows[0].id);
    const unrelatedTeam = await pool.query(
      `
        INSERT INTO teams (workspace_id, name, slug, status)
        VALUES ($1, $2, $3, 'active')
        RETURNING id
      `,
      [unrelatedWorkspaceId, `Unrelated Team ${tag}`, `unrelated-team-${tag.toLowerCase()}`],
    );
    unrelatedTeamId = Number(unrelatedTeam.rows[0].id);
    await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES ($1, $2, 'rep', 'active')`,
      [unrelatedTeamId, unrelatedRepUserId],
    );

    const neighborhood = await pool.query(
      `
        INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier)
        VALUES ($1, 'Atlanta', '30084', 'DeKalb', 33.85, -84.2, 80, 'strong')
        RETURNING id
      `,
      [`Return Auth Neighborhood ${tag}`],
    );
    neighborhoodId = Number(neighborhood.rows[0].id);

    await pool.query(
      `
        INSERT INTO neighborhood_assignments
          (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
        VALUES ($1, $2, 'primary', $3)
      `,
      [neighborhoodId, setterUserId, managerUserId],
    );

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;

    await pool.query(`DELETE FROM agent_suggestions WHERE data->>'visitId' IN ($1, $2)`, [String(firstVisitId), String(returnVisitId)]).catch(() => {});
    await pool.query(`DELETE FROM agent_runs WHERE event_id LIKE $1 OR event_id LIKE $2`, [`%${firstVisitId}%`, `%${returnVisitId}%`]).catch(() => {});
    await pool.query(`DELETE FROM home_tasks WHERE home_id IN (SELECT home_id FROM home_visits WHERE id IN ($1, $2))`, [firstVisitId, returnVisitId]).catch(() => {});
    await pool.query(`DELETE FROM appointments WHERE id = $1`, [appointmentId]).catch(() => {});
    await pool.query(`DELETE FROM home_visits WHERE id IN ($1, $2)`, [firstVisitId, returnVisitId]).catch(() => {});
    await pool.query(`DELETE FROM homes WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
    await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
    await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]).catch(() => {});
    // Memberships for our fixture users may exist on team 1 (created by the
    // campaign activation sweep) — the FK on blitz_campaign_members blocks
    // user deletion if we only remove the unrelated team's rows.
    const fixtureUserIds = [managerUserId, setterUserId, closerUserId, alternateCloserUserId, unrelatedRepUserId].filter(Boolean);
    await pool.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [fixtureUserIds]).catch(() => {});
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [fixtureUserIds]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE user_id = ANY($1::int[])`, [fixtureUserIds]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE team_id = $1`, [unrelatedTeamId]).catch(() => {});
    await pool.query(`DELETE FROM teams WHERE id = $1`, [unrelatedTeamId]).catch(() => {});
    await pool.query(`DELETE FROM workspaces WHERE id = $1`, [unrelatedWorkspaceId]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [fixtureUserIds]).catch(() => {});
  });

  it("allows the assigned closer to create a return visit without neighborhood assignment", async () => {
    const manager = await login(managerUsername);
    const setter = await login(setterUsername);
    const closer = await login(closerUsername);
    assert.equal(manager.status, 200);
    assert.equal(setter.status, 200);
    assert.equal(closer.status, 200);
    assert.ok(manager.cookie && setter.cookie && closer.cookie);

    const first = await requestJson("/api/visits", "POST", setter.cookie, {
      neighborhoodId,
      outcome: "book",
      streetAddress: `900 Return Auth Lane ${tag}`,
      contactName: "Synthetic Homeowner",
      nextActionDate: "2030-08-20T15:00:00.000Z",
      latitude: 33.85,
      longitude: -84.2,
      notes: "Setter booked a synthetic appointment for closer handoff.",
    });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    firstVisitId = Number(first.body?.id);
    assert.ok(firstVisitId > 0);
    assert.equal(Number(first.body?.repUserId), setterUserId);

    const appointment = await requestJson("/api/appointments", "POST", manager.cookie, {
      homeVisitId: firstVisitId,
      closerUserId,
      scheduledAt: "2030-08-20T15:00:00.000Z",
      notes: "Synthetic setter plus closer appointment.",
    });
    assert.equal(appointment.status, 201, JSON.stringify(appointment.body));
    appointmentId = Number(appointment.body?.appointment?.id);
    assert.ok(appointmentId > 0);
    assert.equal(Number(appointment.body?.appointment?.closerUserId), closerUserId);

    const reassigned = await requestJson(`/api/appointments/${appointmentId}`, "PATCH", manager.cookie, {
      closerUserId: alternateCloserUserId,
      assignmentReason: "Synthetic manager reassignment for tracking verification.",
    });
    assert.equal(reassigned.status, 200, JSON.stringify(reassigned.body));
    const restored = await requestJson(`/api/appointments/${appointmentId}`, "PATCH", manager.cookie, {
      closerUserId,
      assignmentReason: "Synthetic closer restored for return-visit verification.",
    });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));

    const brief = await requestJson(`/api/appointments/${appointmentId}/brief`, "GET", closer.cookie);
    assert.equal(brief.status, 200, JSON.stringify(brief.body));
    assert.equal(brief.body?.visits?.length, 1);

    const unauthorizedOutcome = await requestJson(`/api/appointments/${appointmentId}`, "PATCH", setter.cookie, {
      outcomeNotes: "Setter must not overwrite closer outcome.",
      dealValueCents: 123400,
    });
    assert.equal(unauthorizedOutcome.status, 403);

    const returned = await requestJson("/api/visits", "POST", closer.cookie, {
      appointmentId,
      outcome: "follow_up_required",
      notes: "Closer captured a synthetic financing follow-up.",
      outcomeNotes: "Closer owns the follow-up outcome.",
      nextActionDate: "2030-08-21T15:00:00.000Z",
      visitedAt: "2030-08-20T16:30:00.000Z",
    });
    assert.equal(returned.status, 201, JSON.stringify(returned.body));
    returnVisitId = Number(returned.body?.id);
    assert.ok(returnVisitId > 0);
    assert.equal(Number(returned.body?.appointmentId), appointmentId);
    assert.equal(Number(returned.body?.repUserId), closerUserId);

    const attribution = await pool.query(
      `
        SELECT
          source.rep_user_id AS setter_user_id,
          appt.closer_user_id,
          return_visit.rep_user_id AS return_closer_user_id,
          appt.status
        FROM home_visits source
        JOIN appointments appt ON appt.id = $1
        JOIN home_visits return_visit ON return_visit.id = $2
        WHERE source.id = $3
      `,
      [appointmentId, returnVisitId, firstVisitId],
    );
    assert.equal(Number(attribution.rows[0].setter_user_id), setterUserId);
    assert.equal(Number(attribution.rows[0].closer_user_id), closerUserId);
    assert.equal(Number(attribution.rows[0].return_closer_user_id), closerUserId);
    assert.equal(attribution.rows[0].status, "completed");

    const tasks = await pool.query(
      `SELECT task_type, source_visit_id, status FROM home_tasks WHERE source_visit_id = $1`,
      [returnVisitId],
    );
    assert.ok(tasks.rows.some((row) => row.task_type === "callback" && Number(row.source_visit_id) === returnVisitId && row.status === "open"));

    // The manager takes over the close while the appointment still preserves
    // the assigned closer. Deal attribution must record the authenticated
    // closing actor, not simply copy appointments.closer_user_id.
    const closed = await requestJson(`/api/appointments/${appointmentId}`, "PATCH", manager.cookie, {
      status: "closed_won",
      outcomeNotes: "Synthetic close after the return-visit tracking check.",
      dealValueCents: 425000,
    });
    assert.equal(closed.status, 200, JSON.stringify(closed.body));

    const firstDealCounts = await pool.query(
      `
        SELECT
          (SELECT count(*) FROM deals WHERE originating_appointment_id = $1) AS deals,
          (SELECT count(*) FROM deal_participants dp JOIN deals d ON d.id = dp.deal_id WHERE d.originating_appointment_id = $1) AS participants,
          (SELECT count(*) FROM job_stages WHERE appointment_id = $1 AND stage_type = 'site_survey') AS surveys
      `,
      [appointmentId],
    );
    assert.equal(Number(firstDealCounts.rows[0].deals), 1);
    assert.equal(Number(firstDealCounts.rows[0].participants), 2);
    assert.equal(Number(firstDealCounts.rows[0].surveys), 1);

    const repeatedClose = await requestJson(`/api/appointments/${appointmentId}`, "PATCH", manager.cookie, {
      status: "closed_won",
      outcomeNotes: "Repeated synthetic closed-won processing.",
      dealValueCents: 425000,
    });
    assert.equal(repeatedClose.status, 200, JSON.stringify(repeatedClose.body));
    const repeatedDealCounts = await pool.query(
      `
        SELECT
          (SELECT count(*) FROM deals WHERE originating_appointment_id = $1) AS deals,
          (SELECT count(*) FROM deal_participants dp JOIN deals d ON d.id = dp.deal_id WHERE d.originating_appointment_id = $1) AS participants,
          (SELECT count(*) FROM job_stages WHERE appointment_id = $1 AND stage_type = 'site_survey') AS surveys
      `,
      [appointmentId],
    );
    assert.equal(Number(repeatedDealCounts.rows[0].deals), 1);
    assert.equal(Number(repeatedDealCounts.rows[0].participants), 2);
    assert.equal(Number(repeatedDealCounts.rows[0].surveys), 1);

    const attributionResponse = await requestJson(`/api/appointments/${appointmentId}/attribution`, "GET", setter.cookie);
    assert.equal(attributionResponse.status, 200, JSON.stringify(attributionResponse.body));
    assert.equal(attributionResponse.body?.setter?.id, setterUserId);
    assert.equal(attributionResponse.body?.deal?.status, "closed_won");
    assert.equal(attributionResponse.body?.deal?.grossValueCents, 425000);
    assert.equal(attributionResponse.body?.assignmentEvents?.length, 3);
    assert.equal(attributionResponse.body?.assignmentEvents?.[1]?.toCloserUserId, alternateCloserUserId);
    assert.equal(attributionResponse.body?.assignmentEvents?.[2]?.toCloserUserId, closerUserId);
    assert.ok(attributionResponse.body?.participants?.some((participant: { userId: number; role: string }) => participant.userId === setterUserId && participant.role === "setter"));
    assert.ok(attributionResponse.body?.participants?.some((participant: { userId: number; role: string }) => participant.userId === managerUserId && participant.role === "closer"));

    const unrelated = await login(`Unrelated Rep ${tag}`);
    assert.equal(unrelated.status, 200);
    assert.ok(unrelated.cookie);
    const unrelatedAttribution = await requestJson(`/api/appointments/${appointmentId}/attribution`, "GET", unrelated.cookie!);
    assert.equal(unrelatedAttribution.status, 404);
  });
});
