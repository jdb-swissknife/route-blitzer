import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("campaign-scoped territory and zones", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;
  let teamId = 0;
  let managerUserId = 0;
  let repUserId = 0;
  let pausedRepUserId = 0;
  let managerMembershipId = 0;
  let repMembershipId = 0;
  let pausedMembershipId = 0;
  let foreignUserId = 0;
  let foreignTeamId = 0;
  let foreignMembershipId = 0;
  let campaignId = 0;
  let secondCampaignId = 0;
  let unrelatedCampaignId = 0;
  let neighborhoodId = 0;
  let secondNeighborhoodId = 0;
  let zoneId = 0;
  const TAG = `S3-${Date.now()}`;
  const password = "TestPassword123!";

  const scoreBreakdown = JSON.stringify({
    model: "parcel-tract-8factor",
    rows: [
      { key: "ownerOcc", value: 20, max: 20, source: "parcel" },
      { key: "homeValue", value: 15, max: 15, source: "parcel" },
      { key: "doorVolume", value: 10, max: 10, source: "parcel", detail: "75 parcels in subdivision" },
      { key: "hvacAge", value: 20, max: 20, source: "tract" },
      { key: "gas", value: 10, max: 10, source: "tract" },
      { key: "hear", value: 8, max: 10, source: "tract" },
      { key: "tenure", value: 5, max: 10, source: "tract" },
      { key: "condition", value: 0, max: 5, source: "door" },
    ],
  });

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

  function campaignBody(name: string, teamMembershipIds: number[]) {
    return {
      name,
      objective: "Slice 3 territory test",
      startDate: "2026-08-20",
      endDate: "2026-08-29",
      regions: [{ type: "zip", value: "30903", stateCode: "GA" }],
      products: [{ code: "hvac", role: "targeting", weight: 100 }],
      teamMembershipIds,
    };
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
       VALUES ($1, 'Slice', $2, 'manager', $3, false),
              ($4, 'Slice', $5, 'rep', $3, false),
              ($6, 'Paused', $7, 'rep', $3, false)
       RETURNING id, username`,
      [`Manager ${TAG}`, TAG, hashPassword(password), `Rep ${TAG}`, TAG, `Paused ${TAG}`, TAG],
    );
    managerUserId = Number(users.rows.find((row) => row.username === `Manager ${TAG}`).id);
    repUserId = Number(users.rows.find((row) => row.username === `Rep ${TAG}`).id);
    pausedRepUserId = Number(users.rows.find((row) => row.username === `Paused ${TAG}`).id);

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active'), ($1, $4, 'rep', 'paused')
       RETURNING id, user_id`,
      [teamId, managerUserId, repUserId, pausedRepUserId],
    );
    const byUser = new Map(memberships.rows.map((row) => [Number(row.user_id), Number(row.id)]));
    managerMembershipId = byUser.get(managerUserId)!;
    repMembershipId = byUser.get(repUserId)!;
    pausedMembershipId = byUser.get(pausedRepUserId)!;

    const foreignUser = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'Foreign', $2, 'rep', $3, false) RETURNING id`,
      [`Foreign ${TAG}`, TAG, hashPassword(password)],
    );
    foreignUserId = Number(foreignUser.rows[0].id);
    const foreignTeam = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, status)
       SELECT workspace_id, $2, $3, 'active' FROM teams WHERE id = $1 RETURNING id`,
      [teamId, `Foreign Team ${TAG}`, `foreign-${TAG.toLowerCase()}`],
    );
    foreignTeamId = Number(foreignTeam.rows[0].id);
    const foreignMembership = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES ($1, $2, 'rep', 'active') RETURNING id`,
      [foreignTeamId, foreignUserId],
    );
    foreignMembershipId = Number(foreignMembership.rows[0].id);

    const neighborhoods = await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
       VALUES ($1, 'Augusta', '30903', 'Richmond', 33.45, -82.05, 90, 'priority', $3),
              ($2, 'Augusta', '30903', 'Richmond', 33.46, -82.04, 75, 'strong', $3)
       RETURNING id, name`,
      [`Slice 3 North ${TAG}`, `Slice 3 South ${TAG}`, scoreBreakdown],
    );
    neighborhoodId = Number(neighborhoods.rows[0].id);
    secondNeighborhoodId = Number(neighborhoods.rows[1].id);

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    const campaignIds = [campaignId, secondCampaignId, unrelatedCampaignId].filter(Boolean);
    if (campaignIds.length) {
      await pool.query(`DELETE FROM zones WHERE blitz_campaign_id = ANY($1::int[])`, [campaignIds]).catch(() => {});
      await pool.query(`DELETE FROM blitz_campaigns WHERE id = ANY($1::int[])`, [campaignIds]).catch(() => {});
    }
    await pool.query(`DELETE FROM neighborhoods WHERE id = ANY($1::int[])`, [[neighborhoodId, secondNeighborhoodId].filter(Boolean)]).catch(() => {});
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])`, [[managerMembershipId, repMembershipId, pausedMembershipId, foreignMembershipId].filter(Boolean)]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE id = ANY($1::int[])`, [[managerMembershipId, repMembershipId, pausedMembershipId, foreignMembershipId].filter(Boolean)]).catch(() => {});
    if (foreignTeamId) await pool.query(`DELETE FROM teams WHERE id = $1`, [foreignTeamId]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [[managerUserId, repUserId, pausedRepUserId, foreignUserId].filter(Boolean)]).catch(() => {});
  });

  it("scopes territory and allows the same neighborhood in separate campaigns", async () => {
    const indexes = await pool.query(
      `SELECT indexname FROM pg_indexes
       WHERE tablename IN ('zones', 'zone_neighborhoods')
         AND indexname = ANY($1::text[])`,
      [[
        "zones_campaign_status_idx",
        "zone_neighborhoods_campaign_neighborhood_uq",
        "zone_neighborhoods_campaign_idx",
      ]],
    );
    assert.ok(Number(indexes.rows.length) >= 3, "named campaign zone indexes must exist after schema push");

    const manager = await login(`Manager ${TAG}`);
    const rep = await login(`Rep ${TAG}`);
    assert.equal(manager.status, 200);
    assert.equal(rep.status, 200);
    assert.ok(manager.cookie);
    assert.ok(rep.cookie);

    const first = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody(`Slice 3 First ${TAG}`, [managerMembershipId, repMembershipId]));
    const second = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody(`Slice 3 Second ${TAG}`, [managerMembershipId, repMembershipId]));
    const unrelatedCampaign = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody(`Slice 3 Unrelated ${TAG}`, [managerMembershipId]));
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.equal(unrelatedCampaign.status, 201);
    campaignId = Number(first.body?.campaign?.campaign?.id ?? first.body?.campaign?.id);
    secondCampaignId = Number(second.body?.campaign?.campaign?.id ?? second.body?.campaign?.id);
    unrelatedCampaignId = Number(unrelatedCampaign.body?.campaign?.campaign?.id ?? unrelatedCampaign.body?.campaign?.id);

    for (const id of [campaignId, secondCampaignId, unrelatedCampaignId]) {
      const built = await requestJson(`/api/blitz-campaigns/${id}/build-targets`, "POST", manager.cookie!);
      assert.equal(built.status, 200);
    }

    const firstZone = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: "Campaign Zone A",
      color: "#2563eb",
      sortOrder: 1,
      ownerRepUserId: repUserId,
      neighborhoodIds: [neighborhoodId],
    });
    assert.equal(firstZone.status, 201, JSON.stringify(firstZone.body));
    zoneId = Number(firstZone.body?.zone?.id);
    assert.equal(firstZone.body?.zone?.blitzCampaignId, campaignId);

    const duplicate = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: "Campaign Zone Duplicate",
      color: "#dc2626",
      sortOrder: 2,
      neighborhoodIds: [neighborhoodId],
    });
    assert.equal(duplicate.status, 409);

    const historical = await requestJson(`/api/blitz-campaigns/${secondCampaignId}/zones`, "POST", manager.cookie!, {
      name: "Campaign Zone Historical",
      color: "#16a34a",
      sortOrder: 1,
      neighborhoodIds: [neighborhoodId],
    });
    assert.equal(historical.status, 201, JSON.stringify(historical.body));

    const territory = await requestJson(`/api/blitz-campaigns/${campaignId}/territory`, "GET", manager.cookie!);
    assert.equal(territory.status, 200);
    assert.equal(territory.body?.territory?.readiness, "ready");
    assert.deepEqual(territory.body?.territory?.neighborhoods.map((row: { id: number }) => row.id), [neighborhoodId, secondNeighborhoodId]);

    const zones = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "GET", rep.cookie!);
    assert.equal(zones.status, 200);
    assert.equal(zones.body?.zones.length, 1);
    assert.equal(zones.body?.zones[0]?.blitzCampaignId, campaignId);

    const unrelated = await requestJson(`/api/blitz-campaigns/${unrelatedCampaignId}/zones`, "GET", rep.cookie!);
    assert.equal(unrelated.status, 404);
  });

  it("enforces canonical owner eligibility, manager-only writes, and history-preserving membership replacement", async () => {
    const manager = await login(`Manager ${TAG}`);
    const rep = await login(`Rep ${TAG}`);
    assert.ok(manager.cookie);
    assert.ok(rep.cookie);

    const repWrite = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", rep.cookie!, {
      name: "Rep Cannot Create",
      color: "#000000",
      sortOrder: 99,
      neighborhoodIds: [],
    });
    assert.equal(repWrite.status, 403);

    const legacyWrite = await requestJson(`/api/manager/zones/${zoneId}/owner`, "PATCH", manager.cookie!, { ownerRepUserId: repUserId });
    assert.equal(legacyWrite.status, 409);
    assert.equal(legacyWrite.body?.code, "CAMPAIGN_ZONE_SCOPE_REQUIRED");

    const foreignOwner = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneId}/owner`, "PATCH", manager.cookie!, { ownerRepUserId: foreignUserId });
    assert.equal(foreignOwner.status, 409);

    const pausedOwner = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneId}/owner`, "PATCH", manager.cookie!, { ownerRepUserId: pausedRepUserId });
    assert.equal(pausedOwner.status, 409);

    const cleared = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneId}/owner`, "PATCH", manager.cookie!, { ownerRepUserId: null });
    assert.equal(cleared.status, 200);

    const replaced = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneId}/neighborhoods`, "PUT", manager.cookie!, { neighborhoodIds: [] });
    assert.equal(replaced.status, 200);
    const history = await pool.query(`SELECT revoked_at FROM zone_neighborhoods WHERE zone_id = $1 ORDER BY id`, [zoneId]);
    assert.equal(history.rows.length, 1);
    assert.ok(history.rows[0].revoked_at);

    const readded = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneId}/neighborhoods`, "PUT", manager.cookie!, { neighborhoodIds: [secondNeighborhoodId] });
    assert.equal(readded.status, 200);
    const activeMemberships = await pool.query(`SELECT count(*)::int AS count FROM zone_neighborhoods WHERE zone_id = $1 AND revoked_at IS NULL`, [zoneId]);
    assert.equal(Number(activeMemberships.rows[0].count), 1);
  });
});
