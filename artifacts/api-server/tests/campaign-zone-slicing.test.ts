import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

/**
 * S67 campaign zone home slicing (Design B — zone_homes).
 *
 * Fixtures: own team + manager/rep/rep2 (S66 multi-team pattern), one campaign
 * with imported-style homes (lat/lng on every home) in ONE neighborhood — the
 * Tampa shape: a single giant neighborhood that must be carved into rep-sized
 * zones by drawing.
 */
d("campaign zone home slicing (S67)", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;
  let teamId = 0;
  let managerUserId = 0;
  let repUserId = 0;
  let rep2UserId = 0;
  let managerMembershipId = 0;
  let repMembershipId = 0;
  let rep2MembershipId = 0;
  let foreignUserId = 0;
  let foreignTeamId = 0;
  let foreignMembershipId = 0;
  let campaignId = 0;
  let neighborhoodId = 0;
  let zoneAId = 0;
  let zoneBId = 0;
  let homeIds: number[] = [];
  const TAG = `S67-${Date.now()}`;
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
       VALUES ($1, 'S67', $2, 'manager', $3, false),
              ($4, 'S67', $5, 'rep', $3, false),
              ($6, 'S67', $7, 'rep', $3, false)
       RETURNING id, username`,
      [`S67 Manager ${TAG}`, TAG, hashPassword(password), `S67 RepA ${TAG}`, TAG, `S67 RepB ${TAG}`, TAG],
    );
    managerUserId = Number(users.rows.find((row: any) => row.username === `S67 Manager ${TAG}`).id);
    repUserId = Number(users.rows.find((row: any) => row.username === `S67 RepA ${TAG}`).id);
    rep2UserId = Number(users.rows.find((row: any) => row.username === `S67 RepB ${TAG}`).id);

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status)
       VALUES ($1, $2, 'manager', 'active'), ($1, $3, 'rep', 'active'), ($1, $4, 'rep', 'active')
       RETURNING id, user_id`,
      [teamId, managerUserId, repUserId, rep2UserId],
    );
    const byUser = new Map(memberships.rows.map((row: any) => [Number(row.user_id), Number(row.id)]));
    managerMembershipId = byUser.get(managerUserId)!;
    repMembershipId = byUser.get(repUserId)!;
    rep2MembershipId = byUser.get(rep2UserId)!;

    const foreignUser = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'S67', $2, 'rep', $3, false) RETURNING id`,
      [`S67 Foreign ${TAG}`, TAG, hashPassword(password)],
    );
    foreignUserId = Number(foreignUser.rows[0].id);
    const foreignTeam = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, status)
       SELECT workspace_id, $2, $3, 'active' FROM teams WHERE id = $1 RETURNING id`,
      [teamId, `S67 Foreign Team ${TAG}`, `s67-foreign-${TAG.toLowerCase()}`],
    );
    foreignTeamId = Number(foreignTeam.rows[0].id);
    const foreignMembership = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES ($1, $2, 'manager', 'active') RETURNING id`,
      [foreignTeamId, foreignUserId],
    );
    foreignMembershipId = Number(foreignMembership.rows[0].id);

    // One neighborhood, six imported-style homes in a 2x3 grid around
    // (33.45, -82.05): A-column homes at lng -82.051, B-column at -82.049.
    // score_breakdown makes it a VERIFIED campaign target (visits require
    // target eligibility).
    const scoreBreakdown = JSON.stringify({
      model: "parcel-tract-8factor",
      rows: [
        { key: "ownerOcc", value: 20, max: 20, source: "parcel" },
        { key: "homeValue", value: 15, max: 15, source: "parcel" },
        { key: "doorVolume", value: 10, max: 10, source: "parcel", detail: "6 parcels in subdivision" },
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
      [`S67 Carve Neighborhood ${TAG}`, scoreBreakdown],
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
      [[managerMembershipId, repMembershipId, rep2MembershipId, foreignMembershipId].filter(Boolean)],
    ).catch(() => {});
    await pool.query(
      `DELETE FROM team_memberships WHERE id = ANY($1::int[])`,
      [[managerMembershipId, repMembershipId, rep2MembershipId, foreignMembershipId].filter(Boolean)],
    ).catch(() => {});
    if (foreignTeamId) await pool.query(`DELETE FROM teams WHERE id = $1`, [foreignTeamId]).catch(() => {});
    await pool.query(
      `DELETE FROM users WHERE id = ANY($1::int[])`,
      [[managerUserId, repUserId, rep2UserId, foreignUserId].filter(Boolean)],
    ).catch(() => {});
  });

  // Square rings (unclosed, repo convention) around each home column.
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

  it("creates a campaign, imports homes, and draws two disjoint zones that partition the homes", async () => {
    const manager = await login(`S67 Manager ${TAG}`);
    assert.equal(manager.status, 200);
    assert.ok(manager.cookie);

    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      name: `S67 Slicing Campaign ${TAG}`,
      objective: "S67 home slicing test",
      startDate: "2026-08-20",
      endDate: "2026-12-31",
      regions: [{ type: "zip", value: "30903", stateCode: "GA" }],
      products: [{ code: "hvac", role: "targeting", weight: 100 }],
      teamMembershipIds: [managerMembershipId, repMembershipId, rep2MembershipId],
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    campaignId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);

    const built = await requestJson(`/api/blitz-campaigns/${campaignId}/build-targets`, "POST", manager.cookie!);
    assert.equal(built.status, 200, JSON.stringify(built.body));

    // Visits require an active campaign.
    const activated = await requestJson(`/api/blitz-campaigns/${campaignId}/activate`, "POST", manager.cookie!, { acknowledgedWarningKeys: [] });
    assert.equal(activated.status, 200, JSON.stringify(activated.body));

    // Imported-style homes: every home carries coordinates + campaign id.
    const homes = await pool.query(
      `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, current_status)
       VALUES
         ($1, $2, '100 A St', '100 a st', 33.449, -82.051, 'to_knock'),
         ($1, $2, '102 A St', '102 a st', 33.450, -82.051, 'to_knock'),
         ($1, $2, '104 A St', '104 a st', 33.451, -82.051, 'to_knock'),
         ($1, $2, '200 B St', '200 b st', 33.449, -82.049, 'to_knock'),
         ($1, $2, '202 B St', '202 b st', 33.450, -82.049, 'to_knock'),
         ($1, $2, '204 B St', '204 b st', 33.451, -82.049, 'to_knock')
       RETURNING id`,
      [neighborhoodId, campaignId],
    );
    homeIds = homes.rows.map((row: any) => Number(row.id));
    assert.equal(homeIds.length, 6);

    // Preview counts match the eventual membership (acceptance: preview
    // counts match).
    const previewA = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/boundary-preview`, "POST", manager.cookie!, { boundary: ringA });
    assert.equal(previewA.status, 200, JSON.stringify(previewA.body));
    assert.equal(previewA.body?.preview?.homesInRing, 3);
    assert.equal(previewA.body?.preview?.totalCampaignHomes, 6);

    // Draw-driven CREATE: zone A owned by repA.
    const zoneA = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: `S67 Zone A ${TAG}`,
      color: "#2563eb",
      sortOrder: 10,
      ownerRepUserId: repUserId,
      neighborhoodIds: [],
      boundary: ringA,
    });
    assert.equal(zoneA.status, 201, JSON.stringify(zoneA.body));
    zoneAId = Number(zoneA.body?.zone?.id);
    assert.equal(zoneA.body?.zone?.homeCount, 3);
    assert.ok(zoneA.body?.zone?.boundary?.length >= 3);

    // Zone B drawn via create then boundary-apply path variants both work;
    // use create-with-boundary for B too, owned by rep2.
    const zoneB = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "POST", manager.cookie!, {
      name: `S67 Zone B ${TAG}`,
      color: "#16a34a",
      sortOrder: 11,
      ownerRepUserId: rep2UserId,
      neighborhoodIds: [],
      boundary: ringB,
    });
    assert.equal(zoneB.status, 201, JSON.stringify(zoneB.body));
    zoneBId = Number(zoneB.body?.zone?.id);
    assert.equal(zoneB.body?.zone?.homeCount, 3);

    // Partition invariant: every campaign home is actively sliced into
    // exactly one zone; no home is in both.
    const memberships = await pool.query(
      `SELECT home_id, count(*)::int AS zones
       FROM zone_homes WHERE blitz_campaign_id = $1 AND revoked_at IS NULL
       GROUP BY home_id`,
      [campaignId],
    );
    assert.equal(memberships.rows.length, 6);
    for (const row of memberships.rows) {
      assert.equal(row.zones, 1, `home ${row.home_id} must be in exactly one active zone`);
    }

    // Owner assignment sync: repA holds an active primary assignment on the
    // neighborhood derived from zone_homes (drawn zones have no
    // zone_neighborhoods rows).
    const assignment = await pool.query(
      `SELECT id FROM neighborhood_assignments
       WHERE neighborhood_id = $1 AND rep_user_id = $2 AND revoked_at IS NULL`,
      [neighborhoodId, repUserId],
    );
    assert.equal(assignment.rows.length, 1, "sliced zone owner must gain neighborhood assignment");
  });

  it("rejects overlapping draws with 409 ZONE_HOME_OVERLAP and leaves membership untouched", async () => {
    const manager = await login(`S67 Manager ${TAG}`);
    assert.ok(manager.cookie);

    // Ring covering BOTH columns overlaps zone A's homes.
    const greedy = [
      [-82.052, 33.448],
      [-82.048, 33.448],
      [-82.048, 33.452],
      [-82.052, 33.452],
    ];
    const preview = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/boundary-preview`, "POST", manager.cookie!, { boundary: greedy });
    assert.equal(preview.status, 200);
    assert.equal(preview.body?.preview?.overlap?.homeCount, 6);
    assert.equal(preview.body?.preview?.overlap?.zones.length, 2);

    const drawn = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}/boundary`, "POST", manager.cookie!, { boundary: greedy });
    assert.equal(drawn.status, 409);
    assert.equal(drawn.body?.code, "ZONE_HOME_OVERLAP");

    // Zone A membership unchanged.
    const active = await pool.query(
      `SELECT count(*)::int AS count FROM zone_homes WHERE zone_id = $1 AND revoked_at IS NULL`,
      [zoneAId],
    );
    assert.equal(Number(active.rows[0].count), 3);
  });

  it("redraws a zone boundary and revokes old membership", async () => {
    const manager = await login(`S67 Manager ${TAG}`);
    assert.ok(manager.cookie);

    // Shrink zone A to only the northernmost home (33.451).
    const smaller = [
      [-82.052, 33.4505],
      [-82.050, 33.4505],
      [-82.050, 33.452],
      [-82.052, 33.452],
    ];
    const redrawn = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}/boundary`, "POST", manager.cookie!, { boundary: smaller });
    assert.equal(redrawn.status, 200, JSON.stringify(redrawn.body));
    assert.equal(redrawn.body?.zone?.homeCount, 1);

    const rows = await pool.query(
      `SELECT count(*) FILTER (WHERE revoked_at IS NULL)::int AS active,
              count(*) FILTER (WHERE revoked_at IS NOT NULL)::int AS revoked
       FROM zone_homes WHERE zone_id = $1`,
      [zoneAId],
    );
    assert.equal(Number(rows.rows[0].active), 1);
    assert.equal(Number(rows.rows[0].revoked), 3, "old membership must be revoked on redraw");

    // Restore the full column for the scoping tests below.
    const restored = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}/boundary`, "POST", manager.cookie!, { boundary: ringA });
    assert.equal(restored.status, 200);
    assert.equal(restored.body?.zone?.homeCount, 3);
  });

  it("scopes rep home lists by zone ownership (Joe sees ONLY his zone's homes)", async () => {
    const repA = await login(`S67 RepA ${TAG}`);
    const repB = await login(`S67 RepB ${TAG}`);
    assert.ok(repA.cookie);
    assert.ok(repB.cookie);

    const forA = await requestJson(`/api/homes?neighborhoodId=${neighborhoodId}&campaignId=${campaignId}`, "GET", repA.cookie!);
    assert.equal(forA.status, 200);
    const aHomes = (forA.body ?? []) as any[];
    assert.equal(aHomes.length, 3, `repA must see exactly zone A homes, saw ${aHomes.length}`);

    const forB = await requestJson(`/api/homes?neighborhoodId=${neighborhoodId}&campaignId=${campaignId}`, "GET", repB.cookie!);
    assert.equal(forB.status, 200);
    const bHomes = (forB.body ?? []) as any[];
    assert.equal(bHomes.length, 3);

    const aSet = new Set(aHomes.map((h: any) => h.id));
    const bSet = new Set(bHomes.map((h: any) => h.id));
    for (const id of bSet) assert.ok(!aSet.has(id), "zones must not share homes");
    assert.equal(new Set([...aSet, ...bSet]).size, 6, "reps' views must partition the neighborhood");

    // Manager still sees all six.
    const manager = await login(`S67 Manager ${TAG}`);
    const all = await requestJson(`/api/homes?neighborhoodId=${neighborhoodId}&campaignId=${campaignId}`, "GET", manager.cookie!);
    assert.equal(((all.body ?? []) as any[]).length, 6);
  });

  it("blocks visit logging on homes owned by another rep's zone", async () => {
    const repA = await login(`S67 RepA ${TAG}`);
    assert.ok(repA.cookie);

    const homes = await pool.query(
      `SELECT id, display_address FROM homes WHERE neighborhood_id = $1 AND blitz_campaign_id = $2 ORDER BY id`,
      [neighborhoodId, campaignId],
    );
    const zoneBHome = Number(homes.rows.find((row: any) => String(row.display_address).includes("B St")).id);

    const visit = await requestJson("/api/visits", "POST", repA.cookie!, {
      neighborhoodId,
      campaignId,
      homeId: zoneBHome,
      streetAddress: "200 B St, Augusta, GA 30903",
      outcome: "not_home",
    });
    assert.equal(visit.status, 403, JSON.stringify(visit.body));

    // The zone owner CAN log the same home.
    const repB = await login(`S67 RepB ${TAG}`);
    const ownerVisit = await requestJson("/api/visits", "POST", repB.cookie!, {
      neighborhoodId,
      campaignId,
      homeId: zoneBHome,
      streetAddress: "200 B St, Augusta, GA 30903",
      outcome: "not_home",
    });
    assert.ok([200, 201].includes(ownerVisit.status), JSON.stringify(ownerVisit.body));
  });

  it("404s cross-team zone reads and writes (S66 isolation patterns)", async () => {
    const manager = await login(`S67 Manager ${TAG}`);
    const foreign = await login(`S67 Foreign ${TAG}`);
    assert.ok(manager.cookie);
    assert.ok(foreign.cookie);

    // Foreign manager (different team) cannot read this campaign's zones.
    const foreignRead = await requestJson(`/api/blitz-campaigns/${campaignId}/zones`, "GET", foreign.cookie!);
    assert.equal(foreignRead.status, 404);

    // Foreign manager cannot draw on this campaign's zone.
    const foreignDraw = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}/boundary`, "POST", foreign.cookie!, { boundary: ringB });
    assert.equal(foreignDraw.status, 404);

    // Foreign manager cannot preview in this campaign.
    const foreignPreview = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/boundary-preview`, "POST", foreign.cookie!, { boundary: ringA });
    assert.equal(foreignPreview.status, 404);

    // Reps cannot write boundaries at all.
    const repA = await login(`S67 RepA ${TAG}`);
    const repDraw = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneAId}/boundary`, "POST", repA.cookie!, { boundary: ringB });
    assert.equal(repDraw.status, 403);

    // Legacy boundary endpoint still refuses campaign zones (S62/S66).
    const legacy = await requestJson(`/api/manager/zones/${zoneAId}/boundary`, "PATCH", manager.cookie!, { boundary: ringA });
    assert.equal(legacy.status, 409);
    assert.equal(legacy.body?.code, "CAMPAIGN_ZONE_SCOPE_REQUIRED");
  });

  it("clears a boundary (null) revoking all sliced membership", async () => {
    const manager = await login(`S67 Manager ${TAG}`);
    assert.ok(manager.cookie);

    const cleared = await requestJson(`/api/blitz-campaigns/${campaignId}/zones/${zoneBId}/boundary`, "POST", manager.cookie!, { boundary: null });
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
    assert.equal(cleared.body?.zone?.homeCount, 0);
    assert.equal(cleared.body?.zone?.boundary, null);

    const active = await pool.query(
      `SELECT count(*)::int AS count FROM zone_homes WHERE zone_id = $1 AND revoked_at IS NULL`,
      [zoneBId],
    );
    assert.equal(Number(active.rows[0].count), 0);

    // With zone B cleared, repB's visibility reverts to whole-neighborhood
    // (repB still holds the primary assignment): sees unsliced + zone-A-
    // leftover homes? No — zone A homes are still sliced and repB does not
    // own zone A, so repB sees only the 3 now-unsliced homes.
    const repB = await login(`S67 RepB ${TAG}`);
    const forB = await requestJson(`/api/homes?neighborhoodId=${neighborhoodId}&campaignId=${campaignId}`, "GET", repB.cookie!);
    assert.equal(forB.status, 200);
    assert.equal(((forB.body ?? []) as any[]).length, 3);

    // The same unzoned door becomes non-operational on the write path when
    // the manager switches this active campaign to Exclusive Zones.
    const exclusive = await requestJson(`/api/blitz-campaigns/${campaignId}/territory-mode`, "PATCH", manager.cookie!, { mode: "exclusive_zones" });
    assert.equal(exclusive.status, 200, JSON.stringify(exclusive.body));
    const zoneBHome = await pool.query(
      `SELECT id, display_address FROM homes WHERE id = ANY($1::int[]) AND display_address LIKE '%B St%' LIMIT 1`,
      [homeIds],
    );
    assert.equal(zoneBHome.rows.length, 1);
    const blockedVisit = await requestJson("/api/visits", "POST", repB.cookie!, {
      neighborhoodId,
      campaignId,
      homeId: Number(zoneBHome.rows[0].id),
      streetAddress: String(zoneBHome.rows[0].display_address),
      outcome: "not_home",
    });
    assert.equal(blockedVisit.status, 403, JSON.stringify(blockedVisit.body));
  });
});
