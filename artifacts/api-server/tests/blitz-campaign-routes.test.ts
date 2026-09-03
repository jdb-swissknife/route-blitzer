import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("campaign-scoped route generation", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, any>> }> };
  let hashPassword: (password: string) => string;
  let campaignId = 0;
  let managerUserId = 0;
  let repUserId = 0;
  let repMembershipId = 0;
  let pausedMembershipId = 0;
  let neighborhoodIds: number[] = [];
  let campaignRouteId = 0;
  let legacyRouteId = 0;
  const tag = `S4-${Date.now()}`;
  const managerUsername = `Slice 4 Manager ${tag}`;
  const repUsername = `Slice 4 Rep ${tag}`;
  const pausedUsername = `Slice 4 Paused ${tag}`;
  const workspaceSlug = `slice-4-${tag.toLowerCase()}`;
  const teamSlug = `slice-4-team-${tag.toLowerCase()}`;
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
    const [dbm, appMod, passwordMod, routeMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
      import("../src/lib/blitz-campaign-routes"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;

    const ordered = routeMod.orderCampaignCandidates([
      { id: 2, targetId: 2, name: "B", latitude: 33.5, longitude: -82, combinedScore: 80, scoreTier: "strong", scoreBreakdown: null },
      { id: 1, targetId: 1, name: "A", latitude: 33.45, longitude: -82.05, combinedScore: 90, scoreTier: "priority", scoreBreakdown: null },
    ], { latitude: 33.46, longitude: -82.04 });
    assert.deepEqual(ordered.map((candidate) => candidate.id), [1, 2], "route ordering must be deterministic");
    const neutral = routeMod.orderCampaignCandidates([
      { id: 2, targetId: 2, name: "Beta", latitude: 33.5, longitude: -82, combinedScore: 99, scoreTier: "priority", scoreBreakdown: null },
      { id: 1, targetId: 1, name: "Alpha", latitude: 33.45, longitude: -82.05, combinedScore: 1, scoreTier: "skip", scoreBreakdown: null },
    ], undefined, false);
    assert.deepEqual(neutral.map((candidate) => candidate.id), [1, 2], "hidden-score campaigns must use neutral ordering");

    const workspace = await pool.query(
      `INSERT INTO workspaces (name, slug, country_code, timezone) VALUES ($1, $2, 'US', 'America/New_York') RETURNING id`,
      [`Slice 4 Workspace ${tag}`, workspaceSlug],
    );
    const workspaceId = Number(workspace.rows[0].id);
    const users = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'Slice', $2, 'manager', $4, false),
              ($3, 'Slice', $5, 'rep', $4, false),
              ($6, 'Slice', $7, 'rep', $4, false)
       RETURNING id, username`,
      [managerUsername, tag, repUsername, hashPassword(password), tag, pausedUsername, tag],
    );
    managerUserId = Number(users.rows.find((row) => row.username === managerUsername)!.id);
    repUserId = Number(users.rows.find((row) => row.username === repUsername)!.id);
    const pausedUserId = Number(users.rows.find((row) => row.username === pausedUsername)!.id);
    const team = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, leader_user_id) VALUES ($1, $2, $3, $4) RETURNING id`,
      [workspaceId, `Slice 4 Team ${tag}`, teamSlug, managerUserId],
    );
    const teamId = Number(team.rows[0].id);
    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active'), ($1, $4, 'rep', 'paused')
       RETURNING id, user_id`,
      [teamId, managerUserId, repUserId, pausedUserId],
    );
    const membershipByUser = new Map(memberships.rows.map((row) => [Number(row.user_id), Number(row.id)]));
    repMembershipId = membershipByUser.get(repUserId)!;
    pausedMembershipId = membershipByUser.get(pausedUserId)!;

    const neighborhoods = await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
       VALUES ($1, 'Augusta', '30903', 'Richmond', 33.45, -82.05, 90, 'priority', $3),
              ($2, 'Augusta', '30903', 'Richmond', 33.46, -82.04, 80, 'strong', $3),
              ($4, 'Augusta', '30903', 'Richmond', 70, -70, 99, 'priority', $3)
       RETURNING id, name`,
      [
        `Slice 4 Eligible A ${tag}`,
        `Slice 4 Eligible B ${tag}`,
        JSON.stringify({ rows: [{ key: "doorVolume", detail: "45 parcels in subdivision" }] }),
        `Slice 4 Excluded ${tag}`,
      ],
    );
    neighborhoodIds = neighborhoods.rows.map((row) => Number(row.id));

    const campaign = await pool.query(
      `INSERT INTO blitz_campaigns (workspace_id, team_id, market_slug, name, slug, status, timezone, start_date, end_date)
       VALUES ($1, $2, 'slice-4', $3, $4, 'active', 'America/New_York', '2026-08-20', '2026-08-29') RETURNING id`,
      [workspaceId, teamId, `Slice 4 Campaign ${tag}`, `slice-4-campaign-${tag.toLowerCase()}`],
    );
    campaignId = Number(campaign.rows[0].id);
    await pool.query(
      `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
       VALUES ($1, $2, 'rep', 'selected'), ($1, $3, 'rep', 'selected')`,
      [campaignId, repMembershipId, pausedMembershipId],
    );
    await pool.query(
      `INSERT INTO blitz_campaign_targets (blitz_campaign_id, neighborhood_id, status, combined_score, score_tier)
       VALUES ($1, $2, 'eligible', 90, 'priority'), ($1, $3, 'eligible', 80, 'strong'), ($1, $4, 'excluded', 99, 'priority')`,
      [campaignId, neighborhoodIds[0], neighborhoodIds[1], neighborhoodIds[2]],
    );

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    if (campaignId) {
      await pool.query(`DELETE FROM route_plans WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
      // blitz_campaign_members rows reference the memberships deleted below —
      // clear them first or the FK blocks the membership/user deletes (which
      // .catch silently swallowed, leaking fixture users into prod).
      await pool.query(`DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
      await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [campaignId]).catch(() => {});
    }
    if (legacyRouteId) await pool.query(`DELETE FROM route_plans WHERE id = $1`, [legacyRouteId]).catch(() => {});
    if (neighborhoodIds.length) await pool.query(`DELETE FROM neighborhoods WHERE id = ANY($1::int[])`, [neighborhoodIds]).catch(() => {});
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id IN ($1, $2, (SELECT id FROM users WHERE username = $3)))`, [managerUserId, repUserId, pausedUsername]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE user_id IN ($1, $2, (SELECT id FROM users WHERE username = $3))`, [managerUserId, repUserId, pausedUsername]).catch(() => {});
    await pool.query(`DELETE FROM teams WHERE slug = $1`, [teamSlug]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE username IN ($1, $2, $3)`, [managerUsername, repUsername, pausedUsername]).catch(() => {});
    await pool.query(`DELETE FROM workspaces WHERE slug = $1`, [workspaceSlug]).catch(() => {});
  });

  it("generates only built eligible targets, is idempotent, and exposes canonical stop data", async () => {
    const indexes = await pool.query(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'route_plans' AND indexname = ANY($1::text[])`,
      [["route_plans_campaign_date_idx", "route_plans_campaign_member_date_idx", "route_plans_status_idx", "route_plans_campaign_member_date_active_uq"]],
    );
    assert.equal(indexes.rows.length, 4, "named campaign route indexes must exist after schema push");

    const legacy = await pool.query(
      `INSERT INTO route_plans (rep_name, route_date, status) VALUES ($1, '2026-08-20', 'planned') RETURNING id`,
      [managerUsername],
    );
    legacyRouteId = Number(legacy.rows[0].id);
    const manager = await login(managerUsername);
    const rep = await login(repUsername);
    assert.equal(manager.status, 200);
    assert.equal(rep.status, 200);
    assert.ok(manager.cookie);
    assert.ok(rep.cookie);

    const generated = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/generate`, "POST", manager.cookie!, {
      teamMembershipId: repMembershipId,
      routeDate: "2026-08-20",
      maxStops: 10,
      startLat: 33.44,
      startLng: -82.06,
    });
    assert.equal(generated.status, 201, JSON.stringify(generated.body));
    campaignRouteId = Number(generated.body?.routePlanId);
    assert.equal(generated.body?.stopCount, 2);
    assert.deepEqual(generated.body?.route?.stops.map((stop: { neighborhoodId: number }) => stop.neighborhoodId).sort((a: number, b: number) => a - b), neighborhoodIds.slice(0, 2).sort((a, b) => a - b));
    assert.equal(generated.body?.route?.stops[0]?.targetScoreTier, "priority");
    assert.equal(generated.body?.route?.stops[0]?.estimatedKnocks, 45);

    const repeated = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/generate`, "POST", manager.cookie!, {
      teamMembershipId: repMembershipId,
      routeDate: "2026-08-20",
      maxStops: 1,
    });
    assert.equal(repeated.status, 200);
    assert.equal(repeated.body?.routePlanId, campaignRouteId);
    const counts = await pool.query(
      `SELECT (SELECT count(*) FROM route_plans WHERE id = $1) AS plans,
              (SELECT count(*) FROM route_plan_neighborhoods WHERE route_plan_id = $1) AS stops,
              (SELECT count(*) FROM route_plan_neighborhoods WHERE route_plan_id = $1 AND neighborhood_id = $2) AS excluded`,
      [campaignRouteId, neighborhoodIds[2]],
    );
    assert.equal(Number(counts.rows[0].plans), 1);
    assert.equal(Number(counts.rows[0].stops), 2);
    assert.equal(Number(counts.rows[0].excluded), 0);

    const list = await requestJson(`/api/blitz-campaigns/${campaignId}/routes`, "GET", rep.cookie!);
    assert.equal(list.status, 200);
    assert.equal(list.body?.routes.length, 1);
    const detail = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/${campaignRouteId}`, "GET", rep.cookie!);
    assert.equal(detail.status, 200);
    assert.equal(detail.body?.route?.campaignId, campaignId);
    const legacyRead = await requestJson("/api/routes?startDate=2026-08-20&endDate=2026-08-20", "GET", manager.cookie!);
    assert.equal(legacyRead.status, 200);
    assert.ok(legacyRead.body?.some((route: { id: number }) => route.id === legacyRouteId));
    const legacyMutation = await requestJson(`/api/routes/${campaignRouteId}/status`, "PUT", manager.cookie!, { status: "completed" });
    assert.equal(legacyMutation.status, 404);
  });

  it("keeps generation and mutation manager-only and rejects paused members", async () => {
    const manager = await login(managerUsername);
    const rep = await login(repUsername);
    assert.ok(manager.cookie);
    assert.ok(rep.cookie);

    const repGenerate = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/generate`, "POST", rep.cookie!, {
      teamMembershipId: repMembershipId,
      routeDate: "2026-08-21",
    });
    assert.equal(repGenerate.status, 403);

    const pausedGenerate = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/generate`, "POST", manager.cookie!, {
      teamMembershipId: pausedMembershipId,
      routeDate: "2026-08-21",
    });
    assert.equal(pausedGenerate.status, 409);
    assert.equal(pausedGenerate.body?.code, "MEMBER_NOT_ELIGIBLE");

    const repStatus = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/${campaignRouteId}/status`, "PATCH", rep.cookie!, { status: "active" });
    assert.equal(repStatus.status, 403);
    const activated = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/${campaignRouteId}/status`, "PATCH", manager.cookie!, { status: "active" });
    assert.equal(activated.status, 200);
    const invalid = await requestJson(`/api/blitz-campaigns/${campaignId}/routes/${campaignRouteId}/status`, "PATCH", manager.cookie!, { status: "planned" });
    assert.equal(invalid.status, 409);
  });
});
