import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("campaign territory visibility mode (Slices 1–2)", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;
  let workspaceId = 0;
  let teamId = 0;
  let campaignId = 0;
  let neighborhoodId = 0;
  let homeId = 0;
  let zoneId = 0;
  let managerUserId = 0;
  let repUserId = 0;
  let repTwoUserId = 0;
  let foreignUserId = 0;
  let managerMembershipId = 0;
  let repMembershipId = 0;
  let repTwoMembershipId = 0;
  let foreignMembershipId = 0;
  let foreignTeamId = 0;
  const TAG = `S70-${Date.now()}`;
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
    const foundation = await campaignMod.backfillRouteEricaCampaignFoundation();
    workspaceId = foundation.workspaceId;
    teamId = foundation.teamId;

    const users = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'S70', $2, 'manager', $3, false),
              ($4, 'S70', $5, 'rep', $3, false),
              ($6, 'S70', $7, 'rep', $3, false),
              ($8, 'S70', $9, 'manager', $3, false)
       RETURNING id, username`,
      [
        `S70 Manager ${TAG}`, TAG, hashPassword(password),
        `S70 Rep A ${TAG}`, TAG,
        `S70 Rep B ${TAG}`, TAG,
        `S70 Foreign Manager ${TAG}`, TAG,
      ],
    );
    managerUserId = Number(users.rows.find((row: any) => row.username === `S70 Manager ${TAG}`).id);
    repUserId = Number(users.rows.find((row: any) => row.username === `S70 Rep A ${TAG}`).id);
    repTwoUserId = Number(users.rows.find((row: any) => row.username === `S70 Rep B ${TAG}`).id);
    foreignUserId = Number(users.rows.find((row: any) => row.username === `S70 Foreign Manager ${TAG}`).id);

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active'), ($1, $4, 'rep', 'active')
       RETURNING id, user_id`,
      [teamId, managerUserId, repUserId, repTwoUserId],
    );
    const membershipByUser = new Map(memberships.rows.map((row: any) => [Number(row.user_id), Number(row.id)]));
    managerMembershipId = membershipByUser.get(managerUserId)!;
    repMembershipId = membershipByUser.get(repUserId)!;
    repTwoMembershipId = membershipByUser.get(repTwoUserId)!;

    const foreignTeam = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, status)
       VALUES ($1, $2, $3, 'active') RETURNING id`,
      [workspaceId, `S70 Foreign ${TAG}`, `s70-foreign-${TAG.toLowerCase()}`],
    );
    foreignTeamId = Number(foreignTeam.rows[0].id);
    const foreignMembership = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active') RETURNING id`,
      [foreignTeamId, foreignUserId],
    );
    foreignMembershipId = Number(foreignMembership.rows[0].id);

    const neighborhood = await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier)
       VALUES ($1, 'Austin', '78701', 'Travis', 30.2672, -97.7431, 80, 'strong') RETURNING id`,
      [`S70 Neighborhood ${TAG}`],
    );
    neighborhoodId = Number(neighborhood.rows[0].id);

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    if (campaignId) {
      await pool.query(`DELETE FROM zone_homes WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
      await pool.query(`DELETE FROM zones WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
      await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
      await pool.query(`DELETE FROM homes WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
      await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [campaignId]).catch(() => {});
    }
    await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]).catch(() => {});
    const syntheticUserIds = [managerUserId, repUserId, repTwoUserId, foreignUserId].filter(Boolean);
    await pool.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id = ANY($1::int[])`, [
      (await pool.query(`SELECT id FROM team_memberships WHERE user_id = ANY($1::int[])`, [syntheticUserIds])).rows.map((row: any) => Number(row.id)),
    ]).catch(() => {});
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [syntheticUserIds]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE user_id = ANY($1::int[])`, [syntheticUserIds]).catch(() => {});
    if (foreignTeamId) await pool.query(`DELETE FROM teams WHERE id = $1`, [foreignTeamId]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [syntheticUserIds]).catch(() => {});
  });

  it("defaults, normalizes, authorizes, and persists territory mode without mutating territory", async () => {
    const manager = await login(`S70 Manager ${TAG}`);
    const rep = await login(`S70 Rep A ${TAG}`);
    const repTwo = await login(`S70 Rep B ${TAG}`);
    const foreign = await login(`S70 Foreign Manager ${TAG}`);
    assert.equal(manager.status, 200);
    assert.equal(rep.status, 200);
    assert.equal(repTwo.status, 200);
    assert.equal(foreign.status, 200);
    assert.ok(manager.cookie && rep.cookie && repTwo.cookie && foreign.cookie);

    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      name: `S70 Campaign ${TAG}`,
      objective: "Verify territory visibility mode configuration only",
      startDate: "2026-09-01",
      endDate: "2026-12-31",
      regions: [{ type: "zip", value: "78701", stateCode: "TX" }],
      products: [{ code: "hvac", role: "targeting", weight: 100 }],
      teamMembershipIds: [managerMembershipId, repMembershipId, repTwoMembershipId],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    campaignId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);
    assert.equal(created.body?.campaign?.campaign?.settings?.territoryVisibilityMode, "shared_pool");

    const homes = await pool.query(
      `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, current_status)
       VALUES ($1, $2, '70 A Slice St', '70 a slice st', 30.2672, -97.7431, 'to_knock'),
              ($1, $2, '70 B Slice St', '70 b slice st', 30.2673, -97.7432, 'to_knock'),
              ($1, $2, '70 Unzoned St', '70 unzoned st', 30.2674, -97.7433, 'to_knock')
       RETURNING id, display_address`,
      [neighborhoodId, campaignId],
    );
    const homeIdByAddress = new Map(homes.rows.map((row: any) => [String(row.display_address), Number(row.id)]));
    homeId = homeIdByAddress.get("70 A Slice St")!;
    const repTwoHomeId = homeIdByAddress.get("70 B Slice St")!;
    const unzonedHomeId = homeIdByAddress.get("70 Unzoned St")!;
    const zones = await pool.query(
      `INSERT INTO zones (name, color, owner_rep_user_id, blitz_campaign_id, planning_scope_key, status, sort_order, created_by_user_id)
       VALUES ($1, '#2563eb', $2, $3, $4, 'active', 70, $5),
              ($6, '#16a34a', $7, $3, $4, 'active', 71, $5)
       RETURNING id, owner_rep_user_id`,
      [`S70 Zone A ${TAG}`, repUserId, campaignId, `blitz-campaign-${campaignId}`, managerUserId, `S70 Zone B ${TAG}`, repTwoUserId],
    );
    zoneId = Number(zones.rows.find((row: any) => Number(row.owner_rep_user_id) === repUserId).id);
    const repTwoZoneId = Number(zones.rows.find((row: any) => Number(row.owner_rep_user_id) === repTwoUserId).id);
    await pool.query(
      `INSERT INTO zone_homes (zone_id, home_id, blitz_campaign_id) VALUES ($1, $2, $3), ($4, $5, $3)`,
      [zoneId, homeId, campaignId, repTwoZoneId, repTwoHomeId],
    );
    await pool.query(
      `INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
       VALUES ($1, $2, 'primary', $4), ($1, $3, 'shared', $4)`,
      [neighborhoodId, repUserId, repTwoUserId, managerUserId],
    );
    await pool.query(
      `UPDATE blitz_campaigns
       SET settings = (settings || $2::jsonb) - 'territoryVisibilityMode'
       WHERE id = $1`,
      [campaignId, JSON.stringify({ hideScores: true, targetingMode: "scored", marketCity: "Austin", marketStateCode: "TX", sourceReadiness: "verified", productConfiguration: { primary: "hvac" } })],
    );

    const normalizedRead = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "GET", manager.cookie!);
    assert.equal(normalizedRead.status, 200);
    assert.equal(normalizedRead.body?.territoryVisibilityMode, "shared_pool", "missing legacy key normalizes safely");
    assert.deepEqual(normalizedRead.body?.impact, {
      totalHomes: 3,
      zonedHomes: 2,
      unzonedHomes: 1,
      ownerlessZones: 0,
      ownerlessZoneHomes: 0,
    }, "manager impact uses full campaign data, not map coordinates");
    assert.equal(normalizedRead.body?.campaign?.id, campaignId);
    const normalizedDetail = await requestJson(`/api/blitz-campaigns/${campaignId}`, "GET", manager.cookie!);
    assert.equal(normalizedDetail.status, 200);
    assert.equal(normalizedDetail.body?.campaign?.campaign?.settings?.territoryVisibilityMode, "shared_pool", "campaign detail normalizes legacy settings too");

    const repHomesBefore = await requestJson(`/api/homes?campaignId=${campaignId}`, "GET", rep.cookie!);
    assert.equal(repHomesBefore.status, 200);
    assert.deepEqual((repHomesBefore.body ?? []).map((home: { id: number }) => home.id).sort((a: number, b: number) => a - b), [homeId, unzonedHomeId].sort((a, b) => a - b), "Shared Pool includes owned and unzoned homes, never another rep's zone");
    const repTwoHomesBefore = await requestJson(`/api/homes?campaignId=${campaignId}`, "GET", repTwo.cookie!);
    assert.equal(repTwoHomesBefore.status, 200);
    assert.deepEqual((repTwoHomesBefore.body ?? []).map((home: { id: number }) => home.id).sort((a: number, b: number) => a - b), [repTwoHomeId, unzonedHomeId].sort((a, b) => a - b));
    const sharedTint = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", rep.cookie!);
    assert.equal(sharedTint.status, 200);
    assert.equal(sharedTint.body?.territoryVisibilityMode, "shared_pool");
    assert.equal(sharedTint.body?.unslicedPoints?.length, 1);
    const zoneSnapshot = await pool.query(`SELECT id, name, boundary, owner_rep_user_id FROM zones WHERE id = $1`, [zoneId]);
    const zoneHomeSnapshot = await pool.query(`SELECT zone_id, home_id, revoked_at FROM zone_homes WHERE zone_id = $1`, [zoneId]);
    const settingsBefore = await pool.query(`SELECT settings FROM blitz_campaigns WHERE id = $1`, [campaignId]);

    const shared = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "PATCH", manager.cookie!, { mode: "shared_pool" });
    assert.equal(shared.status, 200);
    assert.equal(shared.body?.territoryVisibilityMode, "shared_pool");
    const exclusive = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "PATCH", manager.cookie!, { mode: "exclusive_zones" });
    assert.equal(exclusive.status, 200);
    assert.equal(exclusive.body?.territoryVisibilityMode, "exclusive_zones");
    const reread = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "GET", manager.cookie!);
    assert.equal(reread.status, 200);
    assert.equal(reread.body?.territoryVisibilityMode, "exclusive_zones", "write must survive API re-read");

    const repeated = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "PATCH", manager.cookie!, { mode: "exclusive_zones" });
    assert.equal(repeated.status, 200);
    assert.equal(repeated.body?.territoryVisibilityMode, "exclusive_zones", "repeated write is idempotent");
    const invalid = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "PATCH", manager.cookie!, { mode: "locked" });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body?.code, "TERRITORY_VISIBILITY_MODE_INVALID");
    const repWrite = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "PATCH", rep.cookie!, { mode: "shared_pool" });
    assert.equal(repWrite.status, 403);
    const foreignRead = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "GET", foreign.cookie!);
    assert.equal(foreignRead.status, 404);
    const foreignWrite = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "PATCH", foreign.cookie!, { mode: "shared_pool" });
    assert.equal(foreignWrite.status, 404);

    const settingsAfter = await pool.query(`SELECT settings FROM blitz_campaigns WHERE id = $1`, [campaignId]);
    const { territoryVisibilityMode: _beforeMode, ...unrelatedBefore } = settingsBefore.rows[0].settings;
    const { territoryVisibilityMode: afterMode, ...unrelatedAfter } = settingsAfter.rows[0].settings;
    assert.equal(afterMode, "exclusive_zones");
    assert.deepEqual(unrelatedAfter, unrelatedBefore, "mode updates preserve all unrelated settings");
    assert.deepEqual(await pool.query(`SELECT id, name, boundary, owner_rep_user_id FROM zones WHERE id = $1`, [zoneId]), zoneSnapshot);
    assert.deepEqual(await pool.query(`SELECT zone_id, home_id, revoked_at FROM zone_homes WHERE zone_id = $1`, [zoneId]), zoneHomeSnapshot);
    const repHomesAfter = await requestJson(`/api/homes?campaignId=${campaignId}`, "GET", rep.cookie!);
    assert.equal(repHomesAfter.status, 200);
    assert.deepEqual((repHomesAfter.body ?? []).map((home: { id: number }) => home.id), [homeId], "Exclusive Zones exposes only rep A's owned slice");
    const repTwoHomesAfter = await requestJson(`/api/homes?campaignId=${campaignId}`, "GET", repTwo.cookie!);
    assert.equal(repTwoHomesAfter.status, 200);
    assert.deepEqual((repTwoHomesAfter.body ?? []).map((home: { id: number }) => home.id), [repTwoHomeId], "Exclusive Zones exposes only rep B's owned slice");
    const repHomeDetailAfter = await requestJson(`/api/homes/${homeId}?campaignId=${campaignId}`, "GET", rep.cookie!);
    assert.equal(repHomeDetailAfter.status, 200, "owned-zone deep link remains readable");
    const repUnslicedDetailAfter = await requestJson(`/api/homes/${unzonedHomeId}?campaignId=${campaignId}`, "GET", rep.cookie!);
    assert.equal(repUnslicedDetailAfter.status, 404, "exclusive mode blocks unsliced deep links");
    const exclusiveTint = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", rep.cookie!);
    assert.equal(exclusiveTint.status, 200);
    assert.equal(exclusiveTint.body?.territoryVisibilityMode, "exclusive_zones");
    assert.deepEqual(exclusiveTint.body?.unslicedPoints, [], "Exclusive Zones never returns unzoned homes to reps");
  });
});
