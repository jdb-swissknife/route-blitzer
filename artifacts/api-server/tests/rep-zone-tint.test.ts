import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

/**
 * S68 rep zone tint (my-zone-homes) — the payload behind the rep map shading.
 *
 * Fixtures follow the S67 slicing pattern: own team + manager/repA/repB/repC,
 * one campaign with imported-style homes in ONE neighborhood. Seven homes in
 * three columns — A and B columns get drawn into disjoint zones owned by
 * repA/repB, the C-column home stays unsliced.
 */
d("rep zone tint my-zone-homes (S68)", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;
  let teamId = 0;
  let managerUserId = 0;
  let repAUserId = 0;
  let repBUserId = 0;
  let repCUserId = 0;
  let managerMembershipId = 0;
  let repAMembershipId = 0;
  let repBMembershipId = 0;
  let repCMembershipId = 0;
  let foreignUserId = 0;
  let foreignTeamId = 0;
  let foreignMembershipId = 0;
  let campaignId = 0;
  let neighborhoodId = 0;
  let zoneAId = 0;
  let zoneBId = 0;
  let homeIdsA: number[] = [];
  let homeIdsB: number[] = [];
  let homeIdC = 0;
  const TAG = `S68-${Date.now()}`;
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
       VALUES ($1, 'S68', $2, 'manager', $3, false),
              ($4, 'S68', $5, 'rep', $3, false),
              ($6, 'S68', $7, 'rep', $3, false),
              ($8, 'S68', $9, 'rep', $3, false)
       RETURNING id, username`,
      [
        `S68 Manager ${TAG}`, TAG, hashPassword(password),
        `S68 RepA ${TAG}`, TAG,
        `S68 RepB ${TAG}`, TAG,
        `S68 RepC ${TAG}`, TAG,
      ],
    );
    managerUserId = Number(users.rows.find((row: any) => row.username === `S68 Manager ${TAG}`).id);
    repAUserId = Number(users.rows.find((row: any) => row.username === `S68 RepA ${TAG}`).id);
    repBUserId = Number(users.rows.find((row: any) => row.username === `S68 RepB ${TAG}`).id);
    repCUserId = Number(users.rows.find((row: any) => row.username === `S68 RepC ${TAG}`).id);

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active'),
              ($1, $4, 'rep', 'active'), ($1, $5, 'rep', 'active')
       RETURNING id, user_id`,
      [teamId, managerUserId, repAUserId, repBUserId, repCUserId],
    );
    const byUser = new Map(memberships.rows.map((row: any) => [Number(row.user_id), Number(row.id)]));
    managerMembershipId = byUser.get(managerUserId)!;
    repAMembershipId = byUser.get(repAUserId)!;
    repBMembershipId = byUser.get(repBUserId)!;
    repCMembershipId = byUser.get(repCUserId)!;

    const foreignUser = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'S68', $2, 'manager', $3, false) RETURNING id`,
      [`S68 Foreign ${TAG}`, TAG, hashPassword(password)],
    );
    foreignUserId = Number(foreignUser.rows[0].id);
    const foreignTeam = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, status)
       SELECT workspace_id, $2, $3, 'active' FROM teams WHERE id = $1 RETURNING id`,
      [teamId, `S68 Foreign Team ${TAG}`, `s68-foreign-${TAG.toLowerCase()}`],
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
        { key: "doorVolume", value: 10, max: 10, source: "parcel", detail: "7 parcels in subdivision" },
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
      [`S68 Tint Neighborhood ${TAG}`, scoreBreakdown],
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
      [[managerMembershipId, repAMembershipId, repBMembershipId, repCMembershipId, foreignMembershipId].filter(Boolean)],
    ).catch(() => {});
    await pool.query(
      `DELETE FROM team_memberships WHERE id = ANY($1::int[])`,
      [[managerMembershipId, repAMembershipId, repBMembershipId, repCMembershipId, foreignMembershipId].filter(Boolean)],
    ).catch(() => {});
    if (foreignTeamId) await pool.query(`DELETE FROM teams WHERE id = $1`, [foreignTeamId]).catch(() => {});
    await pool.query(
      `DELETE FROM users WHERE id = ANY($1::int[])`,
      [[managerUserId, repAUserId, repBUserId, repCUserId, foreignUserId].filter(Boolean)],
    ).catch(() => {});
  });

  // Square rings (unclosed, repo convention): A covers the lng -82.051
  // column, B the -82.049 column. The C home (-82.047) stays outside both.
  const ringA = [
    [-82.052, 33.448],
    [-82.050, 33.448],
    [-82.050, 33.452],
    [-82.052, 33.452],
  ];
  const ringB = [
    [-82.050, 33.448],
    [-82.048, 33.448],
    [-82.048, 33.452],
    [-82.050, 33.452],
  ];

  it("sets up campaign, homes, and two drawn zones owned by repA/repB", async () => {
    const manager = await login(`S68 Manager ${TAG}`);
    assert.equal(manager.status, 200);
    assert.ok(manager.cookie);

    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      name: `S68 Tint Campaign ${TAG}`,
      objective: "S68 rep zone tint test",
      startDate: "2026-08-20",
      endDate: "2026-12-31",
      regions: [{ type: "zip", value: "30903", stateCode: "GA" }],
      products: [{ code: "hvac", role: "targeting", weight: 100 }],
      // repC is a team member but deliberately NOT a campaign member.
      teamMembershipIds: [managerMembershipId, repAMembershipId, repBMembershipId],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    campaignId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);

    const built = await requestJson(`/api/blitz-campaigns/${campaignId}/build-targets`, "POST", manager.cookie!);
    assert.equal(built.status, 200, JSON.stringify(built.body));
    const activated = await requestJson(`/api/blitz-campaigns/${campaignId}/activate`, "POST", manager.cookie!, { acknowledgedWarningKeys: [] });
    assert.equal(activated.status, 200, JSON.stringify(activated.body));

    // Activation sweeps every active team member in as "selected" — repC was
    // deliberately left out of teamMembershipIds, so remove the swept
    // membership to model a rep who is on the team but not on this campaign.
    await pool.query(
      `UPDATE blitz_campaign_members
       SET participation_status = 'removed', removed_at = now()
       WHERE blitz_campaign_id = $1 AND team_membership_id = $2`,
      [campaignId, repCMembershipId],
    );

    const homes = await pool.query(
      `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, current_status)
       VALUES
         ($1, $2, '100 A St', '100 a st', 33.449, -82.051, 'to_knock'),
         ($1, $2, '102 A St', '102 a st', 33.450, -82.051, 'to_knock'),
         ($1, $2, '104 A St', '104 a st', 33.451, -82.051, 'to_knock'),
         ($1, $2, '200 B St', '200 b st', 33.449, -82.049, 'to_knock'),
         ($1, $2, '202 B St', '202 b st', 33.450, -82.049, 'to_knock'),
         ($1, $2, '204 B St', '204 b st', 33.451, -82.049, 'to_knock'),
         ($1, $2, '300 C St', '300 c st', 33.450, -82.047, 'to_knock')
       RETURNING id, display_address`,
      [neighborhoodId, campaignId],
    );
    const byAddress = new Map(homes.rows.map((row: any) => [String(row.display_address), Number(row.id)]));
    homeIdsA = ["100 A St", "102 A St", "104 A St"].map((a) => byAddress.get(a)!);
    homeIdsB = ["200 B St", "202 B St", "204 B St"].map((a) => byAddress.get(a)!);
    homeIdC = byAddress.get("300 C St")!;

    const zoneA = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: `S68 Tint Zone A ${TAG}`,
      color: "#7c3aed",
      sortOrder: 10,
      ownerRepUserId: repAUserId,
      neighborhoodIds: [],
      boundary: ringA,
    });
    assert.equal(zoneA.status, 201, JSON.stringify(zoneA.body));
    zoneAId = Number(zoneA.body?.zone?.id);
    assert.equal(zoneA.body?.zone?.homeCount, 3);

    const zoneB = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: `S68 Tint Zone B ${TAG}`,
      color: "#0d9488",
      sortOrder: 11,
      ownerRepUserId: repBUserId,
      neighborhoodIds: [],
      boundary: ringB,
    });
    assert.equal(zoneB.status, 201, JSON.stringify(zoneB.body));
    zoneBId = Number(zoneB.body?.zone?.id);
    assert.equal(zoneB.body?.zone?.homeCount, 3);
  });

  it("returns exactly the rep's sliced homes with zone color and aligned coords", async () => {
    const repA = await login(`S68 RepA ${TAG}`);
    assert.ok(repA.cookie);

    const tint = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", repA.cookie!);
    assert.equal(tint.status, 200, JSON.stringify(tint.body));
    assert.equal(tint.body?.campaignId, campaignId);

    const zones = (tint.body?.zones ?? []) as any[];
    assert.equal(zones.length, 1, "repA owns exactly one zone");
    const zoneA = zones[0];
    assert.equal(zoneA.zoneId, zoneAId);
    assert.equal(zoneA.name, `S68 Tint Zone A ${TAG}`);
    assert.equal(zoneA.color, "#7c3aed");
    assert.ok(Array.isArray(zoneA.boundary) && zoneA.boundary.length >= 3, "drawn boundary ring present");

    assert.deepEqual([...zoneA.homeIds].sort((a, b) => a - b), [...homeIdsA].sort((a, b) => a - b));
    assert.equal(zoneA.points.length, 3);
    assert.deepEqual(tint.body.slicedZoneIds, [zoneAId]);

    // points/homeIds index alignment: coordinates match the DB rows.
    const coords = await pool.query(
      `SELECT id, latitude, longitude FROM homes WHERE id = ANY($1::int[])`,
      [homeIdsA],
    );
    const coordById = new Map(coords.rows.map((row: any) => [Number(row.id), [Number(row.longitude), Number(row.latitude)]]));
    zoneA.homeIds.forEach((homeId: number, index: number) => {
      const expected = coordById.get(homeId)!;
      assert.ok(Math.abs(zoneA.points[index][0] - expected[0]) < 1e-6);
      assert.ok(Math.abs(zoneA.points[index][1] - expected[1]) < 1e-6);
    });

    // Un-sliced visibility truth: only the C home (assigned neighborhood,
    // not in any active zone) — B homes belong to repB's zone and must NOT
    // appear anywhere in repA's payload.
    const unsliced = tint.body.unslicedPoints as number[][];
    assert.equal(unsliced.length, 1);
    const payloadPoints = [...zoneA.points, ...unsliced] as number[][];
    const bColumnPoints = payloadPoints.filter((p) => Math.abs(p[0] - -82.049) < 1e-9);
    assert.equal(bColumnPoints.length, 0, "repA payload must contain no B-column homes");
  });

  it("repB sees zone B homes; C home unsliced; manager sees empty shape", async () => {
    const repB = await login(`S68 RepB ${TAG}`);
    const tintB = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", repB.cookie!);
    assert.equal(tintB.status, 200);
    const zoneB = (tintB.body?.zones ?? []).find((z: any) => z.zoneId === zoneBId);
    assert.ok(zoneB, "repB owns zone B");
    assert.equal(zoneB.color, "#0d9488");
    assert.deepEqual([...zoneB.homeIds].sort((a: number, b: number) => a - b), [...homeIdsB].sort((a, b) => a - b));
    assert.equal((tintB.body?.unslicedPoints as number[][]).length, 1);

    // Manager (no owned zones, no neighborhood assignments): empty shape.
    const manager = await login(`S68 Manager ${TAG}`);
    const tintM = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", manager.cookie!);
    assert.equal(tintM.status, 200);
    assert.deepEqual(tintM.body?.zones, []);
    assert.deepEqual(tintM.body?.slicedZoneIds, []);
    assert.deepEqual(tintM.body?.unslicedPoints, []);
  });

  it("404s cross-team reads and non-member reps", async () => {
    const foreign = await login(`S68 Foreign ${TAG}`);
    const foreignRead = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", foreign.cookie!);
    assert.equal(foreignRead.status, 404);

    // repC: team member but never added to the campaign membership.
    const repC = await login(`S68 RepC ${TAG}`);
    assert.ok(repC.cookie);
    const repCRead = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", repC.cookie!);
    assert.equal(repCRead.status, 404);
  });

  it("redraw excludes revoked zone_homes and reclassifies them unsliced", async () => {
    const manager = await login(`S68 Manager ${TAG}`);
    // Shrink zone A to the northernmost home only (33.451).
    const smaller = [
      [-82.052, 33.4505],
      [-82.050, 33.4505],
      [-82.050, 33.452],
      [-82.052, 33.452],
    ];
    const redrawn = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}/boundary`, "POST", manager.cookie!, { boundary: smaller });
    assert.equal(redrawn.status, 200, JSON.stringify(redrawn.body));

    const repA = await login(`S68 RepA ${TAG}`);
    const tint = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", repA.cookie!);
    assert.equal(tint.status, 200);
    const zoneA = (tint.body?.zones ?? []).find((z: any) => z.zoneId === zoneAId);
    assert.equal(zoneA.homeIds.length, 1, "only the northernmost home stays sliced");
    // Revoked homes (2) + the C home become unsliced for repA (still assigned).
    assert.equal((tint.body?.unslicedPoints as number[][]).length, 3);

    // Restore for later tests.
    const restored = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}/boundary`, "POST", manager.cookie!, { boundary: ringA });
    assert.equal(restored.status, 200);
    assert.equal(restored.body?.zone?.homeCount, 3);
  });

  it("clearing a boundary empties that zone's tint for its owner", async () => {
    const manager = await login(`S68 Manager ${TAG}`);
    const cleared = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneBId}/boundary`, "POST", manager.cookie!, { boundary: null });
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body));

    const repB = await login(`S68 RepB ${TAG}`);
    const tint = await requestJson(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", repB.cookie!);
    assert.equal(tint.status, 200);
    const zoneB = (tint.body?.zones ?? []).find((z: any) => z.zoneId === zoneBId);
    assert.equal(zoneB.points.length, 0);
    assert.equal(zoneB.homeIds.length, 0);
    assert.equal(zoneB.boundary, null);
    assert.ok(!((tint.body?.slicedZoneIds ?? []) as number[]).includes(zoneBId));
    // Cleared B homes + C home are now unsliced for repB (assignment retained).
    assert.equal((tint.body?.unslicedPoints as number[][]).length, 4);
  });
});
