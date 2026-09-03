import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

/**
 * S69 zone DELETE — DELETE /api/blitz-campaigns/:id/zones/:zoneId.
 *
 * S67 removed the owner's test zone via direct SQL; this is the API version.
 * Hard delete: zone_homes cascade, tint empties, homes revert to the
 * whole-neighborhood rule. neighborhood_assignments intentionally survive
 * (access grants are the manager's separate control).
 */
d("campaign zone delete (S69)", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;
  let teamId = 0;
  let managerUserId = 0;
  let repUserId = 0;
  let managerMembershipId = 0;
  let repMembershipId = 0;
  let foreignUserId = 0;
  let foreignTeamId = 0;
  let foreignMembershipId = 0;
  let campaignId = 0;
  let neighborhoodId = 0;
  let zoneAId = 0;
  let zoneBId = 0;
  let homeIdsA: number[] = [];
  let homeIdC = 0;
  const TAG = `S69-${Date.now()}`;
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
       VALUES ($1, 'S69', $2, 'manager', $3, false),
              ($4, 'S69', $5, 'rep', $3, false)
       RETURNING id, username`,
      [`S69 Manager ${TAG}`, TAG, hashPassword(password), `S69 Rep ${TAG}`, TAG],
    );
    managerUserId = Number(users.rows.find((row: any) => row.username === `S69 Manager ${TAG}`).id);
    repUserId = Number(users.rows.find((row: any) => row.username === `S69 Rep ${TAG}`).id);

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active') RETURNING id, user_id`,
      [teamId, managerUserId, repUserId],
    );
    const byUser = new Map(memberships.rows.map((row: any) => [Number(row.user_id), Number(row.id)]));
    managerMembershipId = byUser.get(managerUserId)!;
    repMembershipId = byUser.get(repUserId)!;

    const foreignUser = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'S69', $2, 'manager', $3, false) RETURNING id`,
      [`S69 Foreign ${TAG}`, TAG, hashPassword(password)],
    );
    foreignUserId = Number(foreignUser.rows[0].id);
    const foreignTeam = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, status)
       SELECT workspace_id, $2, $3, 'active' FROM teams WHERE id = $1 RETURNING id`,
      [teamId, `S69 Foreign Team ${TAG}`, `s69-foreign-${TAG.toLowerCase()}`],
    );
    foreignTeamId = Number(foreignTeam.rows[0].id);
    const foreignMembership = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES ($1, $2, 'manager', 'active') RETURNING id`,
      [foreignTeamId, foreignUserId],
    );
    foreignMembershipId = Number(foreignMembership.rows[0].id);

    const scoreBreakdown = JSON.stringify({
      model: "parcel-tract-8factor",
      rows: [
        { key: "ownerOcc", value: 20, max: 20, source: "parcel" },
        { key: "homeValue", value: 15, max: 15, source: "parcel" },
        { key: "doorVolume", value: 10, max: 10, source: "parcel", detail: "4 parcels" },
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
      [`S69 Delete Neighborhood ${TAG}`, scoreBreakdown],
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
      await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [campaignId]).catch(() => {});
    }
    await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
    await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]).catch(() => {});
    await pool.query(
      `DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])`,
      [[managerMembershipId, repMembershipId, foreignMembershipId].filter(Boolean)],
    ).catch(() => {});
    await pool.query(
      `DELETE FROM team_memberships WHERE id = ANY($1::int[])`,
      [[managerMembershipId, repMembershipId, foreignMembershipId].filter(Boolean)],
    ).catch(() => {});
    if (foreignTeamId) await pool.query(`DELETE FROM teams WHERE id = $1`, [foreignTeamId]).catch(() => {});
    await pool.query(
      `DELETE FROM users WHERE id = ANY($1::int[])`,
      [[managerUserId, repUserId, foreignUserId].filter(Boolean)],
    ).catch(() => {});
  });

  const ringA = [
    [-82.052, 33.448],
    [-82.050, 33.448],
    [-82.050, 33.452],
    [-82.052, 33.452],
  ];

  it("sets up a campaign with two zones (one drawn+sliced, one plain)", async () => {
    const manager = await login(`S69 Manager ${TAG}`);
    assert.ok(manager.cookie);

    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      name: `S69 Delete Campaign ${TAG}`,
      objective: "S69 zone delete test",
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

    const homes = await pool.query(
      `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, current_status)
       VALUES ($1, $2, '1 A St', '1 a st', 33.449, -82.051, 'to_knock'),
              ($1, $2, '2 A St', '2 a st', 33.450, -82.051, 'to_knock'),
              ($1, $2, '9 C St', '9 c st', 33.450, -82.047, 'to_knock')
       RETURNING id`,
      [neighborhoodId, campaignId],
    );
    homeIdsA = homes.rows.slice(0, 2).map((row: any) => Number(row.id));
    homeIdC = Number(homes.rows[2].id);

    const zoneA = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: `S69 Drawn ${TAG}`,
      color: "#7c3aed",
      sortOrder: 10,
      ownerRepUserId: repUserId,
      neighborhoodIds: [],
      boundary: ringA,
    });
    assert.equal(zoneA.status, 201, JSON.stringify(zoneA.body));
    zoneAId = Number(zoneA.body?.zone?.id);
    assert.equal(zoneA.body?.zone?.homeCount, 2);

    const zoneB = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: `S69 Plain ${TAG}`,
      color: "#16a34a",
      sortOrder: 11,
      neighborhoodIds: [],
    });
    assert.equal(zoneB.status, 201, JSON.stringify(zoneB.body));
    zoneBId = Number(zoneB.body?.zone?.id);

    // Rep scoping active: rep sees only the 2 sliced homes (C home unsliced
    // is also visible) — sanity for the revert assertions later.
    const rep = await login(`S69 Rep ${TAG}`);
    const before = await requestJson(`/api/homes?neighborhoodId=${neighborhoodId}&campaignId=${campaignId}`, "GET", rep.cookie!);
    assert.equal(((before.body ?? []) as any[]).length, 3);
  });

  it("manager deletes the drawn zone: rows cascade, tint empties, homes revert, assignments retained", async () => {
    const manager = await login(`S69 Manager ${TAG}`);
    const rep = await login(`S69 Rep ${TAG}`);

    const deleted = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}`, "DELETE", manager.cookie!);
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    const remainingIds = (deleted.body?.zones ?? []).map((z: any) => Number(z.id));
    assert.ok(!remainingIds.includes(zoneAId), "deleted zone must be gone from the list");
    assert.ok(remainingIds.includes(zoneBId), "other zone must remain");

    // DB truth: zone + zone_homes gone (hard delete, not archive).
    const zoneRow = await pool.query(`SELECT count(*)::int AS c FROM zones WHERE id = $1`, [zoneAId]);
    assert.equal(Number(zoneRow.rows[0].c), 0, "zone row must be deleted");
    const zhRow = await pool.query(`SELECT count(*)::int AS c FROM zone_homes WHERE zone_id = $1`, [zoneAId]);
    assert.equal(Number(zhRow.rows[0].c), 0, "zone_homes must cascade");

    // Tint payload empties for the owner (zone gone entirely).
    const tint = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", rep.cookie!);
    assert.equal(tint.status, 200);
    assert.deepEqual(tint.body?.zones?.map((z: any) => z.zoneId) ?? [], [], "rep owns no zones now");
    // All three homes (formerly sliced + unsliced) are now unsliced-visible.
    assert.equal((tint.body?.unslicedPoints ?? []).length, 3);

    // /api/homes reverts to the whole-neighborhood rule: rep still sees 3.
    const after = await requestJson(`/api/homes?neighborhoodId=${neighborhoodId}&campaignId=${campaignId}`, "GET", rep.cookie!);
    const afterIds = ((after.body ?? []) as any[]).map((h: any) => Number(h.id)).sort();
    assert.deepEqual(afterIds, [...homeIdsA, homeIdC].sort());

    // neighborhood_assignments intentionally retained (access grant).
    const assignment = await pool.query(
      `SELECT count(*)::int AS c FROM neighborhood_assignments WHERE neighborhood_id = $1 AND rep_user_id = $2 AND revoked_at IS NULL`,
      [neighborhoodId, repUserId],
    );
    assert.equal(Number(assignment.rows[0].c), 1, "assignment survives zone delete by design");
  });

  it("sortOrder freed by the delete is reusable (zones_scope_sort_order_uq)", async () => {
    const manager = await login(`S69 Manager ${TAG}`);
    // zone A held sortOrder 10; after deletion a NEW zone can take it.
    const recreated = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: `S69 Reuse ${TAG}`,
      color: "#0ea5e9",
      sortOrder: 10,
      neighborhoodIds: [],
    });
    assert.equal(recreated.status, 201, JSON.stringify(recreated.body));
    const reuseZoneId = Number(recreated.body?.zone?.id);
    assert.ok(reuseZoneId > 0);
    // Clean up the recreated zone via the DELETE route (double coverage).
    const cleanup = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${reuseZoneId}`, "DELETE", manager.cookie!);
    assert.equal(cleanup.status, 200);
  });

  it("enforces authorization: rep 403, foreign manager 404, unknown zone 404", async () => {
    const manager = await login(`S69 Manager ${TAG}`);
    const rep = await login(`S69 Rep ${TAG}`);
    const foreign = await login(`S69 Foreign ${TAG}`);

    const repDelete = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneBId}`, "DELETE", rep.cookie!);
    assert.equal(repDelete.status, 403);

    const foreignDelete = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneBId}`, "DELETE", foreign.cookie!);
    assert.equal(foreignDelete.status, 404);

    const unknown = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/999999`, "DELETE", manager.cookie!);
    assert.equal(unknown.status, 404);

    // Zone B (no boundary, no slicing) deletes cleanly too.
    const plain = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneBId}`, "DELETE", manager.cookie!);
    assert.equal(plain.status, 200, JSON.stringify(plain.body));
    assert.deepEqual((plain.body?.zones ?? []).map((z: any) => Number(z.id)), []);
  });
});
