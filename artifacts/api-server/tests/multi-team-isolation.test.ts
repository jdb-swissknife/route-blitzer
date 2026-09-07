import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

/**
 * S66 multi-team isolation regression suite.
 *
 * Two workspaces/teams (A and B), one manager each, one campaign per team
 * targeting a distinct neighborhood, a couple of homes per campaign
 * neighborhood, plus one legacy (campaign-null) zone/neighborhood.
 * Asserts cross-team reads 404, manager surfaces exclude the other team's
 * rows and cross-team writes fail. Legacy data is deliberately not inherited
 * by either synthetic non-Route-Erica team.
 */
d("multi-team isolation", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  let hashPassword: (password: string) => string;

  const TAG = `S66-${Date.now()}`;
  const password = "TestPassword123!";

  let workspaceAId = 0;
  let workspaceBId = 0;
  let teamAId = 0;
  let teamBId = 0;
  let managerAUserId = 0;
  let managerBUserId = 0;
  let repAUserId = 0;
  let managerAMembershipId = 0;
  let managerBMembershipId = 0;
  const userIds: number[] = [];
  const membershipIds: number[] = [];

  let campaignAId = 0;
  let campaignBId = 0;
  let neighborhoodA1Id = 0;
  let neighborhoodB1Id = 0;
  let legacyNeighborhoodId = 0;
  const neighborhoodIds: number[] = [];
  let campaignZoneAId = 0;
  let campaignZoneBId = 0;
  let legacyZoneId = 0;
  const zoneIds: number[] = [];
  let homeA1Id = 0;
  let homeB1Id = 0;
  const homeIds: number[] = [];
  let visitAId = 0;
  let visitBId = 0;
  let legacyVisitId = 0;
  const visitIds: number[] = [];
  let createdNeighborhoodId = 0;

  async function login(username: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    assert.equal(res.status, 200, `expected login success for ${username}`);
    const cookie = res.headers.get("set-cookie");
    assert.ok(cookie, "login should set a session cookie");
    return cookie;
  }

  async function requestJson(path: string, method: string, cookie: string, body?: unknown) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        cookie,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = res.headers.get("content-type")?.includes("json")
      ? await res.json().catch(() => null)
      : null;
    return { status: res.status, body: json };
  }

  function campaignBody(name: string, zip: string, teamMembershipIds: number[]) {
    return {
      name,
      objective: "S66 multi-team isolation test",
      startDate: "2026-09-02",
      endDate: "2026-09-30",
      regions: [{ type: "zip", value: zip, stateCode: "GA" }],
      products: [{ code: "hvac", role: "targeting", weight: 100 }],
      teamMembershipIds,
    };
  }

  before(async () => {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";

    const [dbm, appMod, passwordMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;

    await pool.query(
      `INSERT INTO products (code, name, category, status)
       VALUES ('hvac', 'HVAC', 'home_services', 'active')
       ON CONFLICT (code) DO UPDATE SET status = 'active'`,
    );

    // Workspaces + teams: two fully separate tenants.
    const workspaces = await pool.query(
      `INSERT INTO workspaces (name, slug, state_code) VALUES
        ('S66 Team A', $1, 'GA'), ('S66 Team B', $2, 'GA')
       RETURNING id, slug`,
      [`s66-a-${TAG.toLowerCase()}`, `s66-b-${TAG.toLowerCase()}`],
    );
    workspaceAId = Number(workspaces.rows.find((r: any) => r.slug === `s66-a-${TAG.toLowerCase()}`).id);
    workspaceBId = Number(workspaces.rows.find((r: any) => r.slug === `s66-b-${TAG.toLowerCase()}`).id);

    const teams = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug) VALUES
        ($1, 'S66 Team A', $3), ($2, 'S66 Team B', $4)
       RETURNING id, slug`,
      [workspaceAId, workspaceBId, `s66-a-${TAG.toLowerCase()}`, `s66-b-${TAG.toLowerCase()}`],
    );
    teamAId = Number(teams.rows.find((r: any) => r.slug === `s66-a-${TAG.toLowerCase()}`).id);
    teamBId = Number(teams.rows.find((r: any) => r.slug === `s66-b-${TAG.toLowerCase()}`).id);

    // Users: one manager per team + a rep on team A.
    const users = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'ManagerA', $4, 'manager', $5, false),
              ($2, 'ManagerB', $4, 'manager', $5, false),
              ($3, 'RepA', $4, 'rep', $5, false)
       RETURNING id, username`,
      [`Manager A ${TAG}`, `Manager B ${TAG}`, `Rep A ${TAG}`, TAG, hashPassword(password)],
    );
    const byUsername = new Map(users.rows.map((r: any) => [String(r.username), Number(r.id)]));
    managerAUserId = byUsername.get(`Manager A ${TAG}`)!;
    managerBUserId = byUsername.get(`Manager B ${TAG}`)!;
    repAUserId = byUsername.get(`Rep A ${TAG}`)!;
    userIds.push(managerAUserId, managerBUserId, repAUserId);

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES
        ($1, $3, 'manager', 'active'),
        ($2, $4, 'manager', 'active'),
        ($1, $5, 'rep', 'active')
       RETURNING id, user_id`,
      [teamAId, teamBId, managerAUserId, managerBUserId, repAUserId],
    );
    for (const row of memberships.rows) membershipIds.push(Number(row.id));
    managerAMembershipId = Number(memberships.rows.find((r: any) => Number(r.user_id) === managerAUserId).id);
    managerBMembershipId = Number(memberships.rows.find((r: any) => Number(r.user_id) === managerBUserId).id);

    // Neighborhoods: one per campaign + one legacy (untargeted) pool row.
    // Score breakdown shape must classify as a verified territory source, or
    // build-targets drops the neighborhood ("unverified") and campaign zone
    // creation 409s. Mirrors blitz-campaign-territory.test.ts.
    const scoreBreakdown = JSON.stringify({
      model: "parcel-tract-8factor",
      rows: [
        { key: "ownerOcc", value: 20, max: 20, source: "parcel" },
        { key: "homeValue", value: 15, max: 15, source: "parcel" },
        { key: "doorVolume", value: 10, max: 10, source: "parcel", detail: "60 parcels in subdivision" },
        { key: "hvacAge", value: 20, max: 20, source: "tract" },
        { key: "gas", value: 10, max: 10, source: "tract" },
        { key: "hear", value: 8, max: 10, source: "tract" },
        { key: "tenure", value: 5, max: 10, source: "tract" },
        { key: "condition", value: 0, max: 5, source: "door" },
      ],
    });
    const neighborhoods = await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
       VALUES
        ($1, 'Atlanta', '55501', 'Fulton', 33.80, -84.10, 85, 'priority', $4),
        ($2, 'Atlanta', '55502', 'Fulton', 33.81, -84.11, 80, 'priority', $4),
        ($3, 'Atlanta', '55503', 'Fulton', 33.82, -84.12, 60, 'backup', $4)
       RETURNING id, name`,
      [`S66 A1 ${TAG}`, `S66 B1 ${TAG}`, `S66 Legacy ${TAG}`, scoreBreakdown],
    );
    const byName = new Map(neighborhoods.rows.map((r: any) => [String(r.name), Number(r.id)]));
    neighborhoodA1Id = byName.get(`S66 A1 ${TAG}`)!;
    neighborhoodB1Id = byName.get(`S66 B1 ${TAG}`)!;
    legacyNeighborhoodId = byName.get(`S66 Legacy ${TAG}`)!;
    neighborhoodIds.push(neighborhoodA1Id, neighborhoodB1Id, legacyNeighborhoodId);

    // Legacy shared zone (campaign-null) on the legacy neighborhood.
    const legacyZone = await pool.query(
      `INSERT INTO zones (name, color, planning_scope_key, sort_order, created_by_user_id)
       VALUES ($1, '#2563eb', $2, 1, $3) RETURNING id`,
      [`S66 Legacy Zone ${TAG}`, `s66-legacy-${TAG}`, managerAUserId],
    );
    legacyZoneId = Number(legacyZone.rows[0].id);
    zoneIds.push(legacyZoneId);
    await pool.query(
      `INSERT INTO zone_neighborhoods (zone_id, neighborhood_id) VALUES ($1, $2)`,
      [legacyZoneId, legacyNeighborhoodId],
    );

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;

    // Campaigns (one per team) via the canonical API, then targets + zones.
    const managerACookie = await login(`Manager A ${TAG}`);
    const managerBCookie = await login(`Manager B ${TAG}`);

    const campaignA = await requestJson("/api/blitz-campaigns", "POST", managerACookie, campaignBody(`S66 Campaign A ${TAG}`, "55501", [managerAMembershipId]));
    assert.equal(campaignA.status, 201, JSON.stringify(campaignA.body));
    campaignAId = Number(campaignA.body?.campaign?.campaign?.id ?? campaignA.body?.campaign?.id);

    const campaignB = await requestJson("/api/blitz-campaigns", "POST", managerBCookie, campaignBody(`S66 Campaign B ${TAG}`, "55502", [managerBMembershipId]));
    assert.equal(campaignB.status, 201, JSON.stringify(campaignB.body));
    campaignBId = Number(campaignB.body?.campaign?.campaign?.id ?? campaignB.body?.campaign?.id);

    const buildA = await requestJson(`/api/blitz-campaigns/${campaignAId}/build-targets`, "POST", managerACookie);
    assert.equal(buildA.status, 200, JSON.stringify(buildA.body));
    const buildB = await requestJson(`/api/blitz-campaigns/${campaignBId}/build-targets`, "POST", managerBCookie);
    assert.equal(buildB.status, 200, JSON.stringify(buildB.body));

    const zoneA = await requestJson(`/api/blitz-campaigns/${campaignAId}/zones`, "POST", managerACookie, {
      name: `S66 Zone A ${TAG}`,
      color: "#16a34a",
      sortOrder: 1,
      neighborhoodIds: [neighborhoodA1Id],
    });
    assert.equal(zoneA.status, 201, JSON.stringify(zoneA.body));
    campaignZoneAId = Number(zoneA.body?.zone?.id);
    zoneIds.push(campaignZoneAId);

    const zoneB = await requestJson(`/api/blitz-campaigns/${campaignBId}/zones`, "POST", managerBCookie, {
      name: `S66 Zone B ${TAG}`,
      color: "#dc2626",
      sortOrder: 1,
      neighborhoodIds: [neighborhoodB1Id],
    });
    assert.equal(zoneB.status, 201, JSON.stringify(zoneB.body));
    campaignZoneBId = Number(zoneB.body?.zone?.id);
    zoneIds.push(campaignZoneBId);

    // Homes: campaign-linked, one per team neighborhood.
    const homes = await pool.query(
      `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude)
       VALUES
        ($1, $3, '100 A St', '100 a st', 33.80, -84.10),
        ($2, $4, '200 B St', '200 b st', 33.81, -84.11)
       RETURNING id, display_address`,
      [neighborhoodA1Id, neighborhoodB1Id, campaignAId, campaignBId],
    );
    homeA1Id = Number(homes.rows.find((r: any) => r.display_address === "100 A St").id);
    homeB1Id = Number(homes.rows.find((r: any) => r.display_address === "200 B St").id);
    homeIds.push(homeA1Id, homeB1Id);

    // Visits: campaign-attributed per team + one legacy (campaign-null) visit.
    const visits = await pool.query(
      `INSERT INTO home_visits (neighborhood_id, home_id, rep_user_id, rep_name, blitz_campaign_id, street_address, outcome)
       VALUES
        ($1, $4, $7, 'S66 Rep A', $3, '100 A St', 'not_home'),
        ($2, $5, $8, 'S66 Rep B', $6, '200 B St', 'not_home'),
        ($9, NULL, $7, 'S66 Rep A', NULL, '300 Legacy St', 'not_home')
       RETURNING id, street_address`,
      [
        neighborhoodA1Id, neighborhoodB1Id, campaignAId, homeA1Id,
        homeB1Id, campaignBId, repAUserId, managerBUserId, legacyNeighborhoodId,
      ],
    );
    visitAId = Number(visits.rows.find((r: any) => r.street_address === "100 A St").id);
    visitBId = Number(visits.rows.find((r: any) => r.street_address === "200 B St").id);
    legacyVisitId = Number(visits.rows.find((r: any) => r.street_address === "300 Legacy St").id);
    visitIds.push(visitAId, visitBId, legacyVisitId);
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (!pool) return;

    await pool.query(`DELETE FROM home_visits WHERE id = ANY($1::int[])`, [visitIds]).catch(() => {});
    await pool.query(`DELETE FROM homes WHERE id = ANY($1::int[])`, [homeIds]).catch(() => {});
    await pool.query(`DELETE FROM zone_neighborhoods WHERE zone_id = ANY($1::int[])`, [zoneIds]).catch(() => {});
    await pool.query(`DELETE FROM zones WHERE id = ANY($1::int[])`, [zoneIds]).catch(() => {});
    const campaignIds = [campaignAId, campaignBId].filter(Boolean);
    if (campaignIds.length) {
      await pool.query(`DELETE FROM blitz_campaigns WHERE id = ANY($1::int[])`, [campaignIds]).catch(() => {});
    }
    const allNeighborhoods = [...neighborhoodIds, createdNeighborhoodId].filter(Boolean);
    if (allNeighborhoods.length) {
      await pool.query(`DELETE FROM neighborhoods WHERE id = ANY($1::int[])`, [allNeighborhoods]).catch(() => {});
    }
    await pool.query(
      `DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])`,
      [membershipIds],
    ).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE id = ANY($1::int[])`, [membershipIds]).catch(() => {});
    await pool.query(`DELETE FROM teams WHERE id = ANY($1::int[])`, [[teamAId, teamBId].filter(Boolean)]).catch(() => {});
    await pool.query(`DELETE FROM workspaces WHERE id = ANY($1::int[])`, [[workspaceAId, workspaceBId].filter(Boolean)]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [userIds]).catch(() => {});
  });

  it("404s cross-team campaign reads (GET /blitz-campaigns/:id) and 200s same-team", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const foreign = await requestJson(`/api/blitz-campaigns/${campaignBId}`, "GET", managerACookie);
    assert.equal(foreign.status, 404, "cross-team campaign read must 404");

    const own = await requestJson(`/api/blitz-campaigns/${campaignAId}`, "GET", managerACookie);
    assert.equal(own.status, 200, "same-team campaign read must stay 200");
    assert.equal(Number(own.body?.campaign?.id ?? own.body?.campaign?.campaign?.id), campaignAId);
  });

  it("keeps team-role and manager-user surfaces tenant-local and blocks foreign user mutation", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const roles = await requestJson("/api/auth/team-roles", "GET", managerACookie);
    assert.equal(roles.status, 200);
    const roleUserIds: number[] = (roles.body?.users ?? []).map((user: { id: number }) => Number(user.id));
    assert.ok(roleUserIds.includes(managerAUserId));
    assert.ok(roleUserIds.includes(repAUserId));
    assert.ok(!roleUserIds.includes(managerBUserId), "team-role lookup must not disclose a foreign-team account");

    const users = await requestJson("/api/manager/users", "GET", managerACookie);
    assert.equal(users.status, 200);
    const managerUserIds: number[] = (users.body?.users ?? []).map((user: { id: number }) => Number(user.id));
    assert.ok(!managerUserIds.includes(managerBUserId), "manager roster must not disclose a foreign-team account");

    const foreignUpdate = await requestJson(`/api/manager/users/${managerBUserId}`, "PATCH", managerACookie, {
      firstName: "Cross-team mutation",
    });
    assert.equal(foreignUpdate.status, 404, "manager must not mutate a foreign-team account");

    const foreignDelete = await requestJson(`/api/manager/users/${managerBUserId}`, "DELETE", managerACookie);
    assert.equal(foreignDelete.status, 404, "manager must not deactivate a foreign-team account");
  });

  it("hides team B's campaign and legacy zones from manager A's /manager/zones", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const res = await requestJson(`/api/manager/zones`, "GET", managerACookie);
    assert.equal(res.status, 200);
    const zoneIdsListed: number[] = (res.body?.zones ?? []).map((z: { id: number }) => Number(z.id));
    assert.ok(!zoneIdsListed.includes(campaignZoneBId), "team B's campaign zone must not be listed for manager A");
    assert.ok(zoneIdsListed.includes(campaignZoneAId), "team A's own campaign zone must be listed");
    assert.ok(!zoneIdsListed.includes(legacyZoneId), "legacy zone must not be inherited by a non-owner team");
  });

  it("excludes team B's and legacy neighborhoods from manager A's /manager/territory", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const res = await requestJson(`/api/manager/territory`, "GET", managerACookie);
    assert.equal(res.status, 200);
    const ids: number[] = (res.body?.neighborhoods ?? []).map((n: { id: number }) => Number(n.id));
    assert.ok(!ids.includes(neighborhoodB1Id), "team B's targeted neighborhood must be excluded");
    assert.ok(ids.includes(neighborhoodA1Id), "team A's targeted neighborhood must be included");
    assert.ok(!ids.includes(legacyNeighborhoodId), "legacy neighborhood must not be inherited by a non-owner team");
  });

  it("404s GET /homes/:id for another team's campaign home and scopes the homes list", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const foreign = await requestJson(`/api/homes/${homeB1Id}`, "GET", managerACookie);
    assert.equal(foreign.status, 404, "cross-team campaign home must 404");

    const own = await requestJson(`/api/homes/${homeA1Id}`, "GET", managerACookie);
    assert.equal(own.status, 200, "same-team campaign home must stay readable");

    const list = await requestJson(`/api/homes`, "GET", managerACookie);
    assert.equal(list.status, 200);
    const listedIds: number[] = (Array.isArray(list.body) ? list.body : []).map((h: { id: number }) => Number(h.id));
    assert.ok(!listedIds.includes(homeB1Id), "homes list must exclude the other team's campaign homes");
    assert.ok(listedIds.includes(homeA1Id), "homes list must include own campaign homes");
  });

  it("404s /homes?campaignId=N for a foreign campaign", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const foreign = await requestJson(`/api/homes?campaignId=${campaignBId}`, "GET", managerACookie);
    assert.equal(foreign.status, 404, "foreign campaignId query must 404, not leak homes");

    const own = await requestJson(`/api/homes?campaignId=${campaignAId}`, "GET", managerACookie);
    assert.equal(own.status, 200);
    const ownIds: number[] = (Array.isArray(own.body) ? own.body : []).map((h: { id: number }) => Number(h.id));
    assert.ok(ownIds.includes(homeA1Id), "own campaign filter returns own homes");
  });

  it("excludes team B's and legacy visits from manager A's GET /visits", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const res = await requestJson(`/api/visits`, "GET", managerACookie);
    assert.equal(res.status, 200);
    const ids: number[] = (Array.isArray(res.body) ? res.body : []).map((v: { id: number }) => Number(v.id));
    assert.ok(!ids.includes(visitBId), "team B's campaign visit must be excluded from manager A's list");
    assert.ok(ids.includes(visitAId), "team A's own visit must be included");
    assert.ok(!ids.includes(legacyVisitId), "legacy visit must not be inherited by a non-owner team");
  });

  it("404s PATCH /manager/zones/:id/boundary on another team's campaign zone", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const ring = [
      [-84.2, 33.7],
      [-84.19, 33.7],
      [-84.19, 33.71],
      [-84.2, 33.71],
    ];
    const foreign = await requestJson(`/api/manager/zones/${campaignZoneBId}/boundary`, "PATCH", managerACookie, {
      boundary: ring,
    });
    assert.equal(foreign.status, 404, "cross-team campaign zone boundary write must 404");

    const nonexistent = await requestJson(`/api/manager/zones/999999999/boundary`, "PATCH", managerACookie, {
      boundary: ring,
    });
    assert.equal(nonexistent.status, 404, "nonexistent zone stays 404");
  });

  it("keeps the same-team 409 CAMPAIGN_ZONE_SCOPE_REQUIRED redirect and denies non-owner legacy writes", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    // Same-team campaign zone: legacy endpoint refuses with the redirect code.
    const ownCampaignZone = await requestJson(`/api/manager/zones/${campaignZoneAId}/owner`, "PATCH", managerACookie, {
      ownerRepUserId: null,
    });
    assert.equal(ownCampaignZone.status, 409);
    assert.equal(ownCampaignZone.body?.code, "CAMPAIGN_ZONE_SCOPE_REQUIRED");

    // Legacy zone: synthetic non-owner teams may not mutate the unassigned pool.
    const legacy = await requestJson(`/api/manager/zones/${legacyZoneId}/owner`, "PATCH", managerACookie, {
      ownerRepUserId: null,
    });
    assert.equal(legacy.status, 404, "legacy zone write must not be inherited");
  });

  it("scopes GET /neighborhoods for team managers (excludes other teams and legacy neighborhoods)", async () => {
    const managerACookie = await login(`Manager A ${TAG}`);

    const res = await requestJson(`/api/neighborhoods`, "GET", managerACookie);
    assert.equal(res.status, 200);
    const rows = Array.isArray(res.body) ? res.body : [];
    const ids: number[] = rows.map((n: { id: number }) => Number(n.id));
    assert.ok(!ids.includes(neighborhoodB1Id), "team B's claimed neighborhood must be excluded");
    assert.ok(ids.includes(neighborhoodA1Id), "own claimed neighborhood must be included");
    assert.ok(!ids.includes(legacyNeighborhoodId), "legacy neighborhood must not be inherited by a non-owner team");
  });

  it("rejects POST /neighborhoods from a rep (403) and allows a manager with an allowlisted payload", async () => {
    const repCookie = await login(`Rep A ${TAG}`);
    const managerACookie = await login(`Manager A ${TAG}`);

    const repCreate = await requestJson(`/api/neighborhoods`, "POST", repCookie, {
      name: `S66 Rep Blocked ${TAG}`,
      city: "Atlanta",
      zip: "55599",
    });
    assert.equal(repCreate.status, 403, "reps must not create neighborhoods");

    const repUpdate = await requestJson(`/api/neighborhoods/${legacyNeighborhoodId}`, "PUT", repCookie, {
      notes: "rep write attempt",
    });
    assert.equal(repUpdate.status, 403, "reps must not update neighborhoods");

    const managerCreate = await requestJson(`/api/neighborhoods`, "POST", managerACookie, {
      name: `S66 Manager Created ${TAG}`,
      city: "Atlanta",
      zip: "55598",
      notes: "created by manager",
      // Mass-assignment probe: non-allowlisted fields must be dropped.
      doorsKnocked: 999,
      coverageOverrideStatus: "completed",
    });
    assert.equal(managerCreate.status, 201, JSON.stringify(managerCreate.body));
    createdNeighborhoodId = Number(managerCreate.body?.id);
    assert.ok(createdNeighborhoodId > 0);
    assert.equal(managerCreate.body?.doorsKnocked, 0, "doorsKnocked must not be mass-assignable");
    assert.equal(managerCreate.body?.coverageOverrideStatus, null, "coverageOverrideStatus must not be mass-assignable");
  });
});
