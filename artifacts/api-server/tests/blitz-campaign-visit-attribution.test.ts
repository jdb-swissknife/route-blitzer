import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("campaign visit attribution and summary", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, any>> }> };
  let hashPassword: (password: string) => string;
  let workspaceId = 0;
  let teamId = 0;
  let repUserId = 0;
  let managerUserId = 0;
  let repMembershipId = 0;
  let campaignId = 0;
  let targetNeighborhoodId = 0;
  let legacyNeighborhoodId = 0;
  let targetVisitId = 0;
  let noInterestVisitId = 0;
  let productIds: Record<string, number> = {};
  const tag = `S6-${Date.now()}`;
  const password = "TestPassword123!";
  const managerUsername = `Slice 6 Manager ${tag}`;
  const repUsername = `Slice 6 Rep ${tag}`;
  const workspaceSlug = `slice-6-${tag.toLowerCase()}`;
  const teamSlug = `slice-6-team-${tag.toLowerCase()}`;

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
    process.env.NODE_ENV = "test";
    const [dbm, appMod, passwordMod, campaignMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
      import("../src/lib/blitz-campaigns"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;
    const catalog = await campaignMod.ensureCampaignProductCatalog();
    productIds = Object.fromEntries(catalog.map((product) => [product.code, product.id]));

    const workspace = await pool.query(
      `INSERT INTO workspaces (name, slug, country_code, timezone) VALUES ($1, $2, 'US', 'America/New_York') RETURNING id`,
      [`Slice 6 Workspace ${tag}`, workspaceSlug],
    );
    workspaceId = Number(workspace.rows[0].id);
    const users = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'Slice', $2, 'manager', $4, false), ($3, 'Slice', $5, 'rep', $4, false)
       RETURNING id, username`,
      [managerUsername, tag, repUsername, hashPassword(password), tag],
    );
    managerUserId = Number(users.rows.find((row) => row.username === managerUsername)!.id);
    repUserId = Number(users.rows.find((row) => row.username === repUsername)!.id);
    const team = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, leader_user_id) VALUES ($1, $2, $3, $4) RETURNING id`,
      [workspaceId, `Slice 6 Team ${tag}`, teamSlug, managerUserId],
    );
    teamId = Number(team.rows[0].id);
    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active')
       RETURNING id, user_id`,
      [teamId, managerUserId, repUserId],
    );
    repMembershipId = Number(memberships.rows.find((row) => Number(row.user_id) === repUserId)!.id);

    const neighborhoods = await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier)
       VALUES ($1, 'Atlanta', '30084', 'DeKalb', 33.85, -84.2, 80, 'strong'),
              ($2, 'Atlanta', '30087', 'DeKalb', 33.86, -84.19, 70, 'backup')
       RETURNING id, name`,
      [`Slice 6 Target ${tag}`, `Slice 6 Legacy ${tag}`],
    );
    targetNeighborhoodId = Number(neighborhoods.rows.find((row) => row.name.includes("Target"))!.id);
    legacyNeighborhoodId = Number(neighborhoods.rows.find((row) => row.name.includes("Legacy"))!.id);
    await pool.query(
      `INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
       VALUES ($1, $3, 'primary', $2), ($4, $3, 'primary', $2)`,
      [targetNeighborhoodId, managerUserId, repUserId, legacyNeighborhoodId],
    );
    const campaign = await pool.query(
      `INSERT INTO blitz_campaigns (workspace_id, team_id, market_slug, name, slug, status, timezone, start_date, end_date, created_by_user_id)
       VALUES ($1, $2, 'slice-6', $3, $4, 'active', 'America/New_York', '2020-01-01', '2035-12-31', $5)
       RETURNING id`,
      [workspaceId, teamId, `Slice 6 Campaign ${tag}`, `slice-6-campaign-${tag.toLowerCase()}`, managerUserId],
    );
    campaignId = Number(campaign.rows[0].id);
    await pool.query(
      `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
       VALUES ($1, $2, 'rep', 'selected')`,
      [campaignId, repMembershipId],
    );
    await pool.query(
      `INSERT INTO blitz_campaign_products (blitz_campaign_id, product_id, role, weight)
       VALUES ($1, $2, 'targeting', 100), ($1, $3, 'offer_only', 0)`,
      [campaignId, productIds.hvac, productIds.solar],
    );
    await pool.query(
      `INSERT INTO blitz_campaign_targets (blitz_campaign_id, neighborhood_id, status, combined_score, score_tier)
       VALUES ($1, $2, 'eligible', 80, 'strong')`,
      [campaignId, targetNeighborhoodId],
    );

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    await pool.query(`DELETE FROM appointments WHERE home_visit_id IN ($1, $2)`, [targetVisitId, noInterestVisitId]).catch(() => {});
    await pool.query(`DELETE FROM home_visits WHERE id IN ($1, $2)`, [targetVisitId, noInterestVisitId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM neighborhoods WHERE id IN ($1, $2)`, [targetNeighborhoodId, legacyNeighborhoodId]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE team_id = $1`, [teamId]).catch(() => {});
    await pool.query(`DELETE FROM teams WHERE id = $1`, [teamId]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE username IN ($1, $2)`, [managerUsername, repUsername]).catch(() => {});
    await pool.query(`DELETE FROM workspaces WHERE id = $1`, [workspaceId]).catch(() => {});
  });

  it("attributes only defensible visits and persists explicit product rows idempotently", async () => {
    const rep = await login(repUsername);
    assert.equal(rep.status, 200);
    assert.ok(rep.cookie);

    const retrySafePayload = {
      clientRequestId: crypto.randomUUID(),
      neighborhoodId: targetNeighborhoodId,
      outcome: "callback",
      streetAddress: "100 Slice 6 Main St",
      latitude: 33.85,
      longitude: -84.2,
      nextActionDate: "2030-08-20T15:00:00.000Z",
      blitzCampaignId: 999999,
      productInterests: [
        { productId: productIds.hvac, interestLevel: "high", result: "callback" },
        { productId: productIds.solar, interestLevel: "medium", result: "interested" },
      ],
    };
    const created = await requestJson("/api/visits", "POST", rep.cookie!, retrySafePayload);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    targetVisitId = Number(created.body?.id);
    assert.ok(targetVisitId > 0);
    const visitRow = await pool.query(`SELECT blitz_campaign_id FROM home_visits WHERE id = $1`, [targetVisitId]);
    assert.equal(Number(visitRow.rows[0].blitz_campaign_id), campaignId, "server context must override/ignore client campaign ids");
    const interests = await pool.query(`SELECT product_id FROM home_visit_products WHERE home_visit_id = $1 ORDER BY product_id`, [targetVisitId]);
    assert.deepEqual(interests.rows.map((row) => Number(row.product_id)), [productIds.hvac, productIds.solar].sort((a, b) => a - b));
    const retry = await requestJson("/api/visits", "POST", rep.cookie!, retrySafePayload);
    assert.equal(retry.status, 200, JSON.stringify(retry.body));
    assert.equal(retry.body?.idempotent, true);
    assert.equal(Number(retry.body?.id), targetVisitId);
    const retryCount = await pool.query(`SELECT count(*) AS visits FROM home_visits WHERE client_request_id = $1`, [retrySafePayload.clientRequestId]);
    assert.equal(Number(retryCount.rows[0].visits), 1);

    const edited = await requestJson(`/api/visits/${targetVisitId}`, "PUT", rep.cookie!, {
      productInterests: [{ productId: productIds.hvac, interestLevel: "low", result: "interested" }],
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const editedCount = await pool.query(`SELECT count(*) AS count, min(product_id) AS product_id FROM home_visit_products WHERE home_visit_id = $1`, [targetVisitId]);
    assert.equal(Number(editedCount.rows[0].count), 1);
    assert.equal(Number(editedCount.rows[0].product_id), productIds.hvac);

    const noInterest = await requestJson("/api/visits", "POST", rep.cookie!, {
      neighborhoodId: targetNeighborhoodId,
      outcome: "not_home",
      streetAddress: "101 Slice 6 Main St",
      latitude: 33.85,
      longitude: -84.2,
      productInterests: [],
    });
    assert.equal(noInterest.status, 201, JSON.stringify(noInterest.body));
    noInterestVisitId = Number(noInterest.body?.id);
    const noInterestCount = await pool.query(`SELECT count(*) AS count FROM home_visit_products WHERE home_visit_id = $1`, [noInterestVisitId]);
    assert.equal(Number(noInterestCount.rows[0].count), 0);

    const legacy = await requestJson("/api/visits", "POST", rep.cookie!, {
      neighborhoodId: legacyNeighborhoodId,
      outcome: "not_home",
      streetAddress: "200 Slice 6 Legacy St",
      latitude: 33.86,
      longitude: -84.19,
    });
    assert.equal(legacy.status, 201, JSON.stringify(legacy.body));
    const legacyRow = await pool.query(`SELECT blitz_campaign_id FROM home_visits WHERE id = $1`, [Number(legacy.body?.id)]);
    assert.equal(legacyRow.rows[0].blitz_campaign_id, null, "non-target visits must preserve null attribution");
  });

  it("returns a scoped summary without inferring product interest", async () => {
    const manager = await login(managerUsername);
    assert.equal(manager.status, 200);
    assert.ok(manager.cookie);
    const appointment = await pool.query(
      `INSERT INTO appointments (home_visit_id, home_id, scheduled_at, status, location_address, created_by_user_id, deal_value_cents)
       SELECT id, home_id, '2030-08-20T15:00:00.000Z', 'closed_won', street_address, $2, 1234500
       FROM home_visits WHERE id = $1 RETURNING id`,
      [targetVisitId, managerUserId],
    );
    assert.ok(appointment.rows.length > 0);

    const response = await requestJson(`/api/blitz-campaigns/${campaignId}/summary`, "GET", manager.cookie!);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    const summary = response.body?.summary;
    assert.equal(summary?.context?.workspaceId, workspaceId);
    assert.equal(summary?.progress?.attributedVisits, 2);
    assert.equal(summary?.progress?.callbacks, 1);
    assert.equal(summary?.progress?.appointmentsBooked, 1);
    assert.equal(summary?.progress?.closedWonCount, 1);
    assert.equal(summary?.progress?.soldValueCents, 1234500);
    assert.equal(summary?.productInterest?.capturedVisitCount, 1);
    assert.equal(summary?.productInterest?.notCapturedVisitCount, 1);
    assert.equal(summary?.byProduct?.find((product: { code: string }) => product.code === "hvac")?.visits, 1);
    assert.equal(summary?.byProduct?.find((product: { code: string }) => product.code === "solar")?.visits, 0, "offer-only availability must not imply solar interest");
  });
});
