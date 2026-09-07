import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createServer } from "node:net";
import { spawn, type ChildProcess } from "node:child_process";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("S70 explicit second-team safety", () => {
  const TAG = `S70-${Date.now()}`;
  const password = "TestPassword123!";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> };
  let hashPassword: (value: string) => string;
  let onboardExplicitTeam: (input: {
    workspace: { name: string; slug: string; stateCode?: string | null; timezone?: string };
    team: { name: string; slug: string };
    members: Array<{ userId: number; role: "leader" | "manager" | "rep"; status?: "active" | "paused" | "deactivated" }>;
  }) => Promise<{ workspaceId: number; teamId: number; membershipsCreated: number }>;
  let server: Server;
  let baseUrl = "";
  let firstManagerId = 0;
  let firstRepId = 0;
  let secondManagerId = 0;
  let secondRepId = 0;
  let firstWorkspaceId = 0;
  let secondWorkspaceId = 0;
  let firstTeamId = 0;
  let secondTeamId = 0;
  let firstCampaignId = 0;
  let firstNeighborhoodId = 0;
  let firstHomeId = 0;
  let firstVisitId = 0;
  let firstAppointmentId = 0;
  let firstZoneId = 0;
  let firstInviteId = 0;
  let firstSuggestionId = 0;
  let firstRoutePlanId = 0;

  async function login(username: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(res.status, 200, `login must succeed for synthetic user`);
    const cookie = res.headers.get("set-cookie");
    assert.ok(cookie);
    return cookie;
  }

  async function request(path: string, method: string, cookie: string, body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = response.headers.get("content-type")?.includes("json")
      ? await response.json().catch(() => null)
      : null;
    return { status: response.status, body: json };
  }

  async function freePort(): Promise<number> {
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
    const port = (probe.address() as AddressInfo).port;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    return port;
  }

  async function waitForHealth(url: string): Promise<void> {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      try {
        if ((await fetch(`${url}/api/healthz`)).ok) return;
      } catch {
        // The real startup process has not opened its listener yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("actual startup process did not become healthy");
  }

  async function stop(child: ChildProcess): Promise<void> {
    if (child.exitCode !== null) return;
    child.kill("SIGTERM");
    await Promise.race([
      new Promise<void>((resolve) => child.once("exit", () => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, 1_000)),
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
  }

  before(async () => {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";
    const [dbm, appMod, passwordMod, onboardingMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
      import("../src/lib/team-onboarding"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;
    onboardExplicitTeam = onboardingMod.onboardExplicitTeam;

    const users = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'First', $5, 'manager', $6, false),
              ($2, 'First', $5, 'rep', $6, false),
              ($3, 'Second', $5, 'manager', $6, false),
              ($4, 'Second', $5, 'rep', $6, false)
       RETURNING id, username`,
      [`First Manager ${TAG}`, `First Rep ${TAG}`, `Second Manager ${TAG}`, `Second Rep ${TAG}`, TAG, hashPassword(password)],
    );
    const byUsername = new Map(users.rows.map((row) => [String(row.username), Number(row.id)]));
    firstManagerId = byUsername.get(`First Manager ${TAG}`)!;
    firstRepId = byUsername.get(`First Rep ${TAG}`)!;
    secondManagerId = byUsername.get(`Second Manager ${TAG}`)!;
    secondRepId = byUsername.get(`Second Rep ${TAG}`)!;

    const first = await onboardExplicitTeam({
      workspace: { name: `First Client ${TAG}`, slug: `s70-first-${TAG.toLowerCase()}`, stateCode: "GA" },
      team: { name: "First Field", slug: "first-field" },
      members: [{ userId: firstManagerId, role: "leader" }, { userId: firstRepId, role: "rep" }],
    });
    firstWorkspaceId = first.workspaceId;
    firstTeamId = first.teamId;
    const second = await onboardExplicitTeam({
      workspace: { name: `Second Client ${TAG}`, slug: `s70-second-${TAG.toLowerCase()}`, stateCode: "GA" },
      team: { name: "Second Field", slug: "second-field" },
      members: [{ userId: secondManagerId, role: "leader" }, { userId: secondRepId, role: "rep" }],
    });
    secondWorkspaceId = second.workspaceId;
    secondTeamId = second.teamId;
    const repeated = await onboardExplicitTeam({
      workspace: { name: `Second Client ${TAG}`, slug: `s70-second-${TAG.toLowerCase()}`, stateCode: "GA" },
      team: { name: "Second Field", slug: "second-field" },
      members: [{ userId: secondManagerId, role: "leader" }, { userId: secondRepId, role: "rep" }],
    });
    assert.equal(repeated.workspaceId, secondWorkspaceId);
    assert.equal(repeated.teamId, secondTeamId);
    assert.equal(repeated.membershipsCreated, 0, "repeat onboarding must not mutate memberships");

    const firstMemberships = await pool.query(`SELECT id, user_id FROM team_memberships WHERE team_id = $1`, [firstTeamId]);
    const firstManagerMembershipId = Number(firstMemberships.rows.find((row) => Number(row.user_id) === firstManagerId)?.id);
    const campaign = await pool.query(
      `INSERT INTO blitz_campaigns (workspace_id, team_id, market_slug, name, slug, status, start_date, end_date, created_by_user_id)
       VALUES ($1, $2, $3, $4, $3, 'active', '2026-09-01', '2026-09-30', $5) RETURNING id`,
      [firstWorkspaceId, firstTeamId, `s70-first-campaign-${TAG.toLowerCase()}`, `First Campaign ${TAG}`, firstManagerId],
    );
    firstCampaignId = Number(campaign.rows[0].id);
    await pool.query(
      `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
       VALUES ($1, $2, 'manager', 'selected')`,
      [firstCampaignId, firstManagerMembershipId],
    );
    const neighborhood = await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
       VALUES ($1, 'Atlanta', '55501', 'Fulton', 33.8, -84.1, 80, 'priority', $2::jsonb) RETURNING id`,
      [`First Territory ${TAG}`, JSON.stringify({ synthetic: true, parcelCount: 3 })],
    );
    firstNeighborhoodId = Number(neighborhood.rows[0].id);
    await pool.query(
      `INSERT INTO blitz_campaign_targets (blitz_campaign_id, neighborhood_id, status, score_tier, source_readiness)
       VALUES ($1, $2, 'selected', 'priority', '{"state":"synthetic"}'::jsonb)`,
      [firstCampaignId, firstNeighborhoodId],
    );
    const home = await pool.query(
      `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude)
       VALUES ($1, $2, '100 First St', '100 first st', 33.8, -84.1) RETURNING id`,
      [firstNeighborhoodId, firstCampaignId],
    );
    firstHomeId = Number(home.rows[0].id);
    const visit = await pool.query(
      `INSERT INTO home_visits (neighborhood_id, home_id, rep_user_id, rep_name, blitz_campaign_id, street_address, outcome)
       VALUES ($1, $2, $3, $4, $5, '100 First St', 'book') RETURNING id`,
      [firstNeighborhoodId, firstHomeId, firstRepId, `First Rep ${TAG}`, firstCampaignId],
    );
    firstVisitId = Number(visit.rows[0].id);
    const appointment = await pool.query(
      `INSERT INTO appointments (home_visit_id, home_id, scheduled_at, status, created_by_user_id)
       VALUES ($1, $2, now() + interval '1 day', 'scheduled', $3) RETURNING id`,
      [firstVisitId, firstHomeId, firstManagerId],
    );
    firstAppointmentId = Number(appointment.rows[0].id);
    const zone = await pool.query(
      `INSERT INTO zones (name, color, planning_scope_key, sort_order, blitz_campaign_id, created_by_user_id)
       VALUES ($1, '#2563eb', $2, 1, $3, $4) RETURNING id`,
      [`First Zone ${TAG}`, `s70-first-zone-${TAG}`, firstCampaignId, firstManagerId],
    );
    firstZoneId = Number(zone.rows[0].id);
    await pool.query(`INSERT INTO zone_neighborhoods (zone_id, neighborhood_id, blitz_campaign_id) VALUES ($1, $2, $3)`, [firstZoneId, firstNeighborhoodId, firstCampaignId]);
    const invite = await pool.query(
      `INSERT INTO invites (token, short_code, first_name, last_name, email, role, team_id, created_by, expires_at)
       VALUES ($1, $2, 'First', 'Invite', $3, 'rep', $4, $5, now() + interval '1 day') RETURNING id`,
      [`s70-token-${TAG}`, `S7${String(Date.now()).slice(-4)}`, `first-invite-${TAG}@example.test`, firstTeamId, firstManagerId],
    );
    firstInviteId = Number(invite.rows[0].id);
    const suggestion = await pool.query(
      `INSERT INTO agent_suggestions (type, title, body, rep_name, dedupe_key, source)
       VALUES ('calendar_alert', 'First alert', 'First only', $1, $2, 'agent') RETURNING id`,
      [`First Manager ${TAG}`, `s70-suggestion-${TAG}`],
    );
    firstSuggestionId = Number(suggestion.rows[0].id);
    const routePlan = await pool.query(
      `INSERT INTO route_plans (rep_name, route_date, status, blitz_campaign_id, team_membership_id, rep_user_id)
       VALUES ($1, '2026-09-10', 'planned', $2, $3, $4) RETURNING id`,
      [`First Rep ${TAG}`, firstCampaignId, firstManagerMembershipId, firstRepId],
    );
    firstRoutePlanId = Number(routePlan.rows[0].id);

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  it("does not expose first-client users, territory, records, invites, alerts, appointments, or previews to the second team", async () => {
    const secondCookie = await login(`Second Manager ${TAG}`);
    const users = await request("/api/manager/users", "GET", secondCookie);
    assert.equal(users.status, 200);
    assert.equal((users.body?.users ?? []).some((row: { id: number }) => row.id === firstManagerId), false);
    assert.equal((users.body?.pendingInvites ?? []).some((row: { id: number }) => row.id === firstInviteId), false);

    const campaign = await request(`/api/blitz-campaigns/${firstCampaignId}`, "GET", secondCookie);
    assert.equal(campaign.status, 404);
    const homes = await request("/api/homes", "GET", secondCookie);
    assert.equal(homes.status, 200);
    assert.equal((homes.body ?? []).some((row: { id: number }) => row.id === firstHomeId), false);
    const visits = await request("/api/visits", "GET", secondCookie);
    assert.equal(visits.status, 200);
    assert.equal((visits.body ?? []).some((row: { id: number }) => row.id === firstVisitId), false);
    assert.equal((await request(`/api/visits/${firstVisitId}`, "GET", secondCookie)).status, 404);
    const zones = await request("/api/manager/zones", "GET", secondCookie);
    assert.equal(zones.status, 200);
    assert.equal((zones.body?.zones ?? []).some((row: { id: number }) => row.id === firstZoneId), false);
    const territory = await request("/api/manager/territory", "GET", secondCookie);
    assert.equal(territory.status, 200);
    assert.equal((territory.body?.neighborhoods ?? []).some((row: { id: number }) => row.id === firstNeighborhoodId), false);

    const ring = [[-84.11, 33.79], [-84.09, 33.79], [-84.09, 33.81], [-84.11, 33.81]];
    const preview = await request("/api/manager/zones/boundary-preview", "POST", secondCookie, { boundary: ring });
    assert.equal(preview.status, 200);
    assert.deepEqual(preview.body?.neighborhoodIds, []);
    assert.equal(preview.body?.counts?.estimatedDoors, 0);

    const appointments = await request("/api/appointments", "GET", secondCookie);
    assert.equal(appointments.status, 200);
    assert.equal((appointments.body ?? []).some((row: { id: number }) => row.id === firstAppointmentId), false);
    assert.equal((await request(`/api/appointments/${firstAppointmentId}`, "GET", secondCookie)).status, 404);
    assert.equal((await request(`/api/appointments/${firstAppointmentId}`, "PATCH", secondCookie, { notes: "cross-team" })).status, 404);
    assert.equal((await request("/api/appointments", "POST", secondCookie, { homeVisitId: firstVisitId, scheduledAt: "2026-09-11T16:00:00.000Z" })).status, 404);

    const suggestions = await request("/api/suggestions", "GET", secondCookie);
    assert.equal(suggestions.status, 200);
    assert.equal((suggestions.body ?? []).some((row: { id: number }) => row.id === firstSuggestionId), false);
    assert.equal((await request(`/api/suggestions/${firstSuggestionId}`, "PATCH", secondCookie, { status: "read" })).status, 404);
    assert.equal((await request(`/api/manager/invites/${firstInviteId}/resend`, "POST", secondCookie)).status, 404);
    assert.equal((await request(`/api/blitz-campaigns/${firstCampaignId}/routes/${firstRoutePlanId}`, "GET", secondCookie)).status, 404);
  });

  it("actual index startup leaves the second team's membership, role, and first-team invite untouched", async () => {
    const before = await pool.query(
      `SELECT team_id, user_id, role, status FROM team_memberships WHERE team_id IN ($1, $2) ORDER BY team_id, user_id`,
      [firstTeamId, secondTeamId],
    );
    const port = await freePort();
    const child = spawn("pnpm", ["--filter", "@workspace/api-server", "exec", "tsx", "src/index.ts"], {
      cwd: new URL("../../..", import.meta.url).pathname,
      env: { ...process.env, PORT: String(port), SESSION_SECRET: "s70-test-session" },
      stdio: "ignore",
    });
    try {
      await waitForHealth(`http://127.0.0.1:${port}`);
    } finally {
      await stop(child);
    }
    const afterRows = await pool.query(
      `SELECT team_id, user_id, role, status FROM team_memberships WHERE team_id IN ($1, $2) ORDER BY team_id, user_id`,
      [firstTeamId, secondTeamId],
    );
    assert.deepEqual(afterRows.rows, before.rows, "startup must not create or mutate memberships");
    const [invite] = (await pool.query(`SELECT team_id FROM invites WHERE id = $1`, [firstInviteId])).rows;
    assert.equal(Number(invite.team_id), firstTeamId, "startup must not reassign invites");
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    await pool.query(`DELETE FROM agent_suggestions WHERE id = $1`, [firstSuggestionId]).catch(() => {});
    await pool.query(`DELETE FROM appointments WHERE id = $1`, [firstAppointmentId]).catch(() => {});
    await pool.query(`DELETE FROM home_visits WHERE id = $1`, [firstVisitId]).catch(() => {});
    await pool.query(`DELETE FROM homes WHERE id = $1`, [firstHomeId]).catch(() => {});
    await pool.query(`DELETE FROM zone_neighborhoods WHERE zone_id = $1`, [firstZoneId]).catch(() => {});
    await pool.query(`DELETE FROM zones WHERE id = $1`, [firstZoneId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1`, [firstCampaignId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaign_targets WHERE blitz_campaign_id = $1`, [firstCampaignId]).catch(() => {});
    await pool.query(`DELETE FROM route_plans WHERE id = $1`, [firstRoutePlanId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [firstCampaignId]).catch(() => {});
    await pool.query(`DELETE FROM invites WHERE id = $1`, [firstInviteId]).catch(() => {});
    await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [firstNeighborhoodId]).catch(() => {});
    const userIds = [firstManagerId, firstRepId, secondManagerId, secondRepId];
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [userIds]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE user_id = ANY($1::int[])`, [userIds]).catch(() => {});
    await pool.query(`DELETE FROM teams WHERE id IN ($1, $2)`, [firstTeamId, secondTeamId]).catch(() => {});
    await pool.query(`DELETE FROM workspaces WHERE id IN ($1, $2)`, [firstWorkspaceId, secondWorkspaceId]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [userIds]).catch(() => {});
    const residue = await pool.query(
      `SELECT
        (SELECT count(*) FROM users WHERE id = ANY($1::int[])) AS users,
        (SELECT count(*) FROM teams WHERE id IN ($2, $3)) AS teams,
        (SELECT count(*) FROM workspaces WHERE id IN ($4, $5)) AS workspaces,
        (SELECT count(*) FROM blitz_campaigns WHERE id = $6) AS campaigns,
        (SELECT count(*) FROM neighborhoods WHERE id = $7) AS neighborhoods,
        (SELECT count(*) FROM homes WHERE id = $8) AS homes,
        (SELECT count(*) FROM home_visits WHERE id = $9) AS visits,
        (SELECT count(*) FROM appointments WHERE id = $10) AS appointments,
        (SELECT count(*) FROM zones WHERE id = $11) AS zones,
        (SELECT count(*) FROM invites WHERE id = $12) AS invites,
        (SELECT count(*) FROM agent_suggestions WHERE id = $13) AS alerts`,
      [userIds, firstTeamId, secondTeamId, firstWorkspaceId, secondWorkspaceId, firstCampaignId, firstNeighborhoodId, firstHomeId, firstVisitId, firstAppointmentId, firstZoneId, firstInviteId, firstSuggestionId],
    );
    assert.deepEqual(Object.values(residue.rows[0]).map(Number), Array(11).fill(0), "synthetic cleanup must leave zero residue");
  });
});
