import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("blitz campaign foundation", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> };
  let hashPassword: (password: string) => string;
  let backfillCampaignFoundation: () => Promise<{ campaignId: number; workspaceId: number; teamId: number }>;
  let teamId = 0;
  let workspaceId = 0;
  let managerUserId = 0;
  let activeUserId = 0;
  let pausedUserId = 0;
  let activeMembershipId = 0;
  let managerMembershipId = 0;
  let pausedMembershipId = 0;
  let foreignMembershipId = 0;
  let campaignId = 0;
  let secondCampaignId = 0;
  const TAG = `S2${Date.now()}`;
  const password = "TestPassword123!";
  const userIds: number[] = [];
  const neighborhoodNames = [`Slice 2 North ${TAG}`, `Slice 2 South ${TAG}`];

  const scoreBreakdown = JSON.stringify({
    model: "parcel-tract-8factor",
    totalScore: 88,
    tier: "priority",
    rows: [
      { key: "ownerOcc", label: "Owner occupancy proxy", value: 20, max: 20, source: "parcel" },
      { key: "homeValue", label: "Home value fit", value: 15, max: 15, source: "parcel" },
      { key: "doorVolume", label: "Door volume per stop", value: 10, max: 10, source: "parcel", detail: "50 parcels in subdivision" },
      { key: "hvacAge", label: "HVAC replacement age", value: 20, max: 20, source: "tract" },
      { key: "gas", label: "Gas infrastructure", value: 10, max: 10, source: "tract" },
      { key: "hear", label: "HEAR income eligibility", value: 8, max: 10, source: "tract" },
      { key: "tenure", label: "Long ownership tenure", value: 5, max: 10, source: "tract" },
      { key: "condition", label: "Roof/HVAC condition", value: 0, max: 5, source: "door" },
    ],
  });

  async function login(username: string): Promise<{ status: number; cookie: string | null; body: Record<string, unknown> | null }> {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const body = response.headers.get("content-type")?.includes("json")
      ? await response.json().catch(() => null)
      : null;
    return { status: response.status, cookie: response.headers.get("set-cookie"), body };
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

  const campaignEndDate = new Date(Date.now() + 9 * 86400_000).toISOString().slice(0, 10);
  const campaignBody = (teamMembershipIds: number[], name = `Atlanta HVAC + Solar ${TAG}`) => ({
    name,
    objective: "Book qualified HVAC inspections and identify solar opportunities",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: campaignEndDate,
    timezone: "America/New_York",
    regions: [
      { type: "zip", value: "30084", stateCode: "GA" },
      { type: "zip", value: "30087", stateCode: "GA" },
    ],
    products: [
      { code: "hvac", role: "targeting", weight: 70 },
      { code: "solar", role: "targeting", weight: 30 },
      { code: "battery", role: "offer_only", weight: 0 },
    ],
    teamMembershipIds,
    targetDoorsPerRepDay: 85,
    targetingMode: "scored",
  });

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
    backfillCampaignFoundation = campaignMod.backfillRouteEricaCampaignFoundation;

    const firstBackfill = await backfillCampaignFoundation();
    const secondBackfill = await backfillCampaignFoundation();
    workspaceId = firstBackfill.workspaceId;
    teamId = firstBackfill.teamId;
    assert.equal(secondBackfill.campaignId, firstBackfill.campaignId, "historical campaign backfill must reuse its stable slug");

    for (const [username, firstName, role] of [
      [`Campaign Manager ${TAG}`, "Campaign", "manager"],
      [`Active Campaign Rep ${TAG}`, "Active", "rep"],
      [`Paused Campaign Rep ${TAG}`, "Paused", "rep"],
    ] as const) {
      const result = await pool.query(
        `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
         VALUES ($1, $2, $3, $4, $5, false) RETURNING id`,
        [username, firstName, TAG, role, hashPassword(password)],
      );
      userIds.push(Number(result.rows[0].id));
    }
    [managerUserId, activeUserId, pausedUserId] = userIds;

    const memberships = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status, paused_at, status_reason)
       VALUES ($1, $2, 'manager', 'active', NULL, NULL),
              ($1, $3, 'rep', 'active', NULL, NULL),
              ($1, $4, 'rep', 'paused', now(), 'Slice 2 test sabbatical')
       RETURNING id, user_id`,
      [teamId, managerUserId, activeUserId, pausedUserId],
    );
    const membershipByUserId = new Map(memberships.rows.map((row) => [Number(row.user_id), row]));
    managerMembershipId = Number(membershipByUserId.get(managerUserId)?.id);
    activeMembershipId = Number(membershipByUserId.get(activeUserId)?.id);
    pausedMembershipId = Number(membershipByUserId.get(pausedUserId)?.id);
    assert.ok(activeMembershipId > 0);
    assert.ok(pausedMembershipId > 0);

    const foreignUser = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'Foreign', $2, 'rep', $3, false) RETURNING id`,
      [`Foreign Campaign Rep ${TAG}`, TAG, hashPassword(password)],
    );
    const foreignUserId = Number(foreignUser.rows[0].id);
    userIds.push(foreignUserId);
    const foreignTeam = await pool.query(
      `INSERT INTO teams (workspace_id, name, slug, status) VALUES ($1, $2, $3, 'active') RETURNING id`,
      [workspaceId, `Foreign Team ${TAG}`, `foreign-team-${TAG.toLowerCase()}`],
    );
    const foreignTeamId = Number(foreignTeam.rows[0].id);
    const foreignMembership = await pool.query(
      `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES ($1, $2, 'rep', 'active') RETURNING id`,
      [foreignTeamId, foreignUserId],
    );
    foreignMembershipId = Number(foreignMembership.rows[0].id);

    await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, county, knock_score, score_tier, score_breakdown)
       VALUES ($1, 'Atlanta', '30084', 'DeKalb', 88, 'priority', $3),
              ($2, 'Atlanta', '30087', 'DeKalb', 88, 'priority', $3)`,
      [neighborhoodNames[0], neighborhoodNames[1], scoreBreakdown],
    );

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    // The activation sweep adds our memberships to ANY active team campaign
    // (not just ours), so clear campaign_members BY MEMBERSHIP first —
    // otherwise the FK silently blocks cleanup (.catch) and leaks fixture
    // users. Same for status events.
    await pool.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [userIds]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaigns WHERE name LIKE $1`, [`%${TAG}`]).catch(() => {});
    await pool.query(`DELETE FROM neighborhoods WHERE name = ANY($1::text[])`, [neighborhoodNames]).catch(() => {});
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`, [userIds]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE user_id = ANY($1::int[])`, [userIds]).catch(() => {});
    await pool.query(`DELETE FROM teams WHERE slug = $1`, [`foreign-team-${TAG.toLowerCase()}`]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [userIds]).catch(() => {});
  });

  it("seeds the catalog and keeps the historical campaign backfill idempotent", async () => {
    const products = await pool.query(`SELECT code FROM products WHERE code = ANY($1::text[]) ORDER BY code`, [["hvac", "solar", "battery"]]);
    assert.deepEqual(products.rows.map((row) => row.code), ["battery", "hvac", "solar"]);

    const campaigns = await pool.query(`SELECT id, status FROM blitz_campaigns WHERE slug = 'route-erica-atlanta-prototype'`);
    assert.equal(campaigns.rows.length, 1);
    assert.ok(["completed", "archived"].includes(String(campaigns.rows[0].status)));
    const targets = await pool.query(`SELECT id FROM blitz_campaign_targets WHERE blitz_campaign_id = $1`, [Number(campaigns.rows[0].id)]);
    assert.equal(targets.rows.length, 0, "historical backfill must not invent campaign targets");
  });

  it("creates, previews, builds, and lifecycle-manages a campaign through the manager API", async () => {
    const manager = await login(`Campaign Manager ${TAG}`);
    assert.equal(manager.status, 200);
    assert.ok(manager.cookie);

    const products = await requestJson("/api/products", "GET", manager.cookie!);
    assert.equal(products.status, 200);
    assert.deepEqual(products.body?.products.map((product: { code: string }) => product.code), ["battery", "hvac", "solar"]);

    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody([activeMembershipId]));
    assert.equal(created.status, 201);
    campaignId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);
    assert.ok(campaignId > 0);
    assert.equal(created.body?.campaign?.campaign?.endDate ?? created.body?.campaign?.endDate, campaignEndDate);
    const repeatedCreate = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody([activeMembershipId]));
    assert.equal(repeatedCreate.status, 200);
    assert.equal(repeatedCreate.body?.idempotent, true);
    assert.equal(Number(repeatedCreate.body?.campaign?.campaign?.id), campaignId);
    const sameScopeCount = await pool.query(`SELECT count(*) AS count FROM blitz_campaigns WHERE workspace_id = $1 AND slug = $2`, [workspaceId, `atlanta-hvac-solar-${TAG.toLowerCase()}`]);
    assert.equal(Number(sameScopeCount.rows[0].count), 1);

    const preview = await requestJson(`/api/blitz-campaigns/${campaignId}/preview`, "POST", manager.cookie!);
    assert.equal(preview.status, 200);
    assert.equal(preview.body?.preview?.matchedNeighborhoodCount, 2);
    assert.equal(preview.body?.preview?.estimatedDoors, 100);
    assert.ok(preview.body?.preview?.warnings.some((warning: { key: string }) => warning.key === "solar:targeting-model-unavailable"));
    assert.equal(preview.body?.preview?.perProductReadiness.find((product: { productCode: string }) => product.productCode === "solar")?.score, null);
    assert.equal(preview.body?.preview?.blockers.length, 0, "HVAC is an approved targeting model even while solar is unavailable");

    const firstBuild = await requestJson(`/api/blitz-campaigns/${campaignId}/build-targets`, "POST", manager.cookie!);
    const secondBuild = await requestJson(`/api/blitz-campaigns/${campaignId}/build-targets`, "POST", manager.cookie!);
    assert.equal(firstBuild.status, 200);
    assert.equal(secondBuild.status, 200);
    assert.equal(firstBuild.body?.result?.builtTargetCount, 2);
    assert.equal(secondBuild.body?.result?.builtTargetCount, 2);
    const counts = await pool.query(
      `SELECT (SELECT count(*) FROM blitz_campaign_targets WHERE blitz_campaign_id = $1) AS targets,
              (SELECT count(*) FROM blitz_campaign_target_product_scores s JOIN blitz_campaign_targets t ON t.id = s.blitz_campaign_target_id WHERE t.blitz_campaign_id = $1) AS scores,
              (SELECT knock_score FROM neighborhoods WHERE name = $2) AS legacy_score`,
      [campaignId, neighborhoodNames[0]],
    );
    assert.equal(Number(counts.rows[0].targets), 2);
    assert.equal(Number(counts.rows[0].scores), 6, "two targets x three selected products");
    assert.equal(Number(counts.rows[0].legacy_score), 88, "campaign scoring must not overwrite legacy neighborhood score");

    const blockedActivation = await requestJson(`/api/blitz-campaigns/${campaignId}/activate`, "POST", manager.cookie!, {});
    assert.equal(blockedActivation.status, 409);
    assert.equal(blockedActivation.body?.code, "CAMPAIGN_WARNING_ACK_REQUIRED");

    const activated = await requestJson(`/api/blitz-campaigns/${campaignId}/activate`, "POST", manager.cookie!, {
      acknowledgedWarningKeys: ["solar:targeting-model-unavailable"],
    });
    assert.equal(activated.status, 200);
    assert.equal(activated.body?.campaign?.status, "active");

    const paused = await requestJson(`/api/blitz-campaigns/${campaignId}/pause`, "POST", manager.cookie!);
    assert.equal(paused.status, 200);
    assert.equal(paused.body?.campaign?.status, "paused");
    const completed = await requestJson(`/api/blitz-campaigns/${campaignId}/complete`, "POST", manager.cookie!);
    assert.equal(completed.status, 200);
    assert.equal(completed.body?.campaign?.status, "completed");
  });

  it("enforces product readiness, roster status, team scope, and rep authorization", async () => {
    const manager = await login(`Campaign Manager ${TAG}`);
    const rep = await login(`Active Campaign Rep ${TAG}`);
    assert.ok(manager.cookie);
    assert.ok(rep.cookie);

    const repCreate = await requestJson("/api/blitz-campaigns", "POST", rep.cookie!, campaignBody([activeMembershipId], `Rep Attempt ${TAG}`));
    assert.equal(repCreate.status, 403);

    const pausedCreate = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody([pausedMembershipId], `Paused Attempt ${TAG}`));
    assert.equal(pausedCreate.status, 409);
    assert.equal(pausedCreate.body?.code, "MEMBER_NOT_ACTIVE");

    await pool.query(`UPDATE team_memberships SET status = 'deactivated', deactivated_at = now() WHERE id = $1`, [pausedMembershipId]);
    const deactivatedCreate = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody([pausedMembershipId], `Deactivated Attempt ${TAG}`));
    assert.equal(deactivatedCreate.status, 409);
    assert.equal(deactivatedCreate.body?.code, "MEMBER_NOT_ACTIVE");

    const foreignCreate = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody([foreignMembershipId], `Foreign Attempt ${TAG}`));
    assert.equal(foreignCreate.status, 403);
    assert.equal(foreignCreate.body?.code, "TEAM_SCOPE_VIOLATION");

    const solarOnly = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      ...campaignBody([activeMembershipId], `Solar Only ${TAG}`),
      products: [{ code: "solar", role: "targeting", weight: 100 }],
      targetingMode: "unscored_neutral",
    });
    assert.equal(solarOnly.status, 201);
    const solarOnlyId = Number(solarOnly.body?.campaign?.campaign?.id ?? solarOnly.body?.campaign?.id);
    const solarProduct = await pool.query(
      `SELECT bcp.score_profile_key
       FROM blitz_campaign_products bcp
       JOIN products p ON p.id = bcp.product_id
       WHERE bcp.blitz_campaign_id = $1 AND p.code = 'solar'`,
      [solarOnlyId],
    );
    assert.equal(solarProduct.rows[0]?.score_profile_key, null, "unscored Solar must not retain a score profile");
    const solarPreview = await requestJson(`/api/blitz-campaigns/${solarOnlyId}/preview`, "POST", manager.cookie!);
    assert.equal(solarPreview.status, 200);
    assert.equal(solarPreview.body?.preview?.targetingMode, "unscored_neutral");
    assert.equal(solarPreview.body?.preview?.perProductReadiness?.[0]?.score, null);
    assert.equal(solarPreview.body?.preview?.perProductReadiness?.[0]?.scoreTier, null);

    const invalid = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      ...campaignBody([activeMembershipId], `Invalid Weight ${TAG}`),
      products: [{ code: "hvac", role: "targeting", weight: 70 }, { code: "solar", role: "targeting", weight: 20 }],
    });
    assert.equal(invalid.status, 400);
    assert.match(String(invalid.body?.error), /total exactly 100/i);
  });

  it("fails safe for a solar-first pilot when territory is not loaded", async () => {
    const manager = await login(`Campaign Manager ${TAG}`);
    assert.ok(manager.cookie);
    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      ...campaignBody([activeMembershipId], `Solar Pilot Territory Not Loaded ${TAG}`),
      objective: "Verify fail-safe pilot readiness without inventing territory or scores",
      regions: [{ type: "zip", value: "99999", stateCode: "OH" }],
      products: [
        { code: "solar", role: "targeting", weight: 100 },
        { code: "hvac", role: "offer_only", weight: 0 },
      ],
      qualificationProfile: "detached_residential",
      marketCity: "Synthetic test market",
      marketStateCode: "OH",
      pilotMode: true,
      targetingMode: "unscored_neutral",
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const pilotId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);

    const preview = await requestJson(`/api/blitz-campaigns/${pilotId}/preview`, "POST", manager.cookie!);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body?.preview?.territorySourceState, "territory_not_loaded");
    assert.equal(preview.body?.preview?.scoresHidden, true);
    assert.equal(preview.body?.preview?.matchedNeighborhoodCount, 0);
    assert.equal(preview.body?.preview?.scoreDistribution?.unavailable, 0);
    assert.equal(preview.body?.preview?.targetingMode, "unscored_neutral");
    assert.ok(preview.body?.preview?.blockers.some((blocker: string) => /territory is loaded/i.test(blocker)));
    assert.ok(preview.body?.preview?.blockers.some((blocker: string) => /pilot mode/i.test(blocker)));

    const built = await requestJson(`/api/blitz-campaigns/${pilotId}/build-targets`, "POST", manager.cookie!);
    assert.equal(built.status, 200, JSON.stringify(built.body));
    assert.equal(built.body?.result?.builtTargetCount, 0);
    assert.equal(built.body?.result?.territorySourceState, "territory_not_loaded");

    const activation = await requestJson(`/api/blitz-campaigns/${pilotId}/activate`, "POST", manager.cookie!, {});
    assert.equal(activation.status, 409);
    assert.equal(activation.body?.code, "CAMPAIGN_ACTIVATION_BLOCKED");
  });

  it("releases an unscored-neutral pilot only for a selected manager and records the audit event", async () => {
    const manager = await login(`Campaign Manager ${TAG}`);
    const rep = await login(`Active Campaign Rep ${TAG}`);
    assert.ok(manager.cookie);
    assert.ok(rep.cookie);
    const created = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, {
      ...campaignBody([managerMembershipId], `Auditable Solar Pilot ${TAG}`),
      products: [{ code: "solar", role: "targeting", weight: 100 }],
      regions: [{ type: "zip", value: "30084", stateCode: "GA" }],
      pilotMode: true,
      targetingMode: "unscored_neutral",
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const pilotId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);
    const built = await requestJson(`/api/blitz-campaigns/${pilotId}/build-targets`, "POST", manager.cookie!);
    assert.equal(built.status, 200, JSON.stringify(built.body));
    const repRelease = await requestJson(`/api/blitz-campaigns/${pilotId}/release-pilot`, "POST", rep.cookie!, {
      acknowledgement: { kind: "pilot_release", accepted: true, reason: "Representative must not release a pilot" },
    });
    assert.equal(repRelease.status, 403);
    const released = await requestJson(`/api/blitz-campaigns/${pilotId}/release-pilot`, "POST", manager.cookie!, {
      acknowledgement: { kind: "pilot_release", accepted: true, reason: "Manager reviewed technical and territory readiness." },
    });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    assert.equal(released.body?.campaign?.status, "ready");
    const audit = await pool.query(`SELECT transition, reason, acknowledgement FROM blitz_campaign_release_events WHERE blitz_campaign_id = $1`, [pilotId]);
    assert.equal(audit.rows.length, 1);
    assert.equal(audit.rows[0].transition, "draft_to_ready");
    assert.equal((audit.rows[0].acknowledgement as { targetingMode: string }).targetingMode, "unscored_neutral");
  });

  it("enforces scoped territory non-overlap instead of one active campaign per workspace", async () => {
    const manager = await login(`Campaign Manager ${TAG}`);
    assert.ok(manager.cookie);
    const activeBefore = await requestJson("/api/blitz-campaigns/active", "GET", manager.cookie!);
    assert.equal(activeBefore.status, 200);
    const first = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody([activeMembershipId], `Active One ${TAG}`));
    // Second campaign targets the SAME zip (30084) → overlapping territory.
    const second = await requestJson("/api/blitz-campaigns", "POST", manager.cookie!, campaignBody([activeMembershipId], `Active Two ${TAG}`));
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    const firstId = Number(first.body?.campaign?.campaign?.id ?? first.body?.campaign?.id);
    secondCampaignId = Number(second.body?.campaign?.campaign?.id ?? second.body?.campaign?.id);
    for (const id of [firstId, secondCampaignId]) {
      const built = await requestJson(`/api/blitz-campaigns/${id}/build-targets`, "POST", manager.cookie!);
      assert.equal(built.status, 200);
    }
    const activationBody = { acknowledgedWarningKeys: ["solar:targeting-model-unavailable"] };

    // If a legacy active campaign (e.g. a prior run of this test, or a
    // parallel suite's campaign) still holds claims on this territory,
    // activation must fail with the new scoped error. Branch on the
    // RESPONSE, not on /active: another file's active team-1 campaign makes
    // /active non-empty without claiming OUR tag-unique neighborhoods.
    const firstActivated = await requestJson(`/api/blitz-campaigns/${firstId}/activate`, "POST", manager.cookie!, activationBody);
    if (firstActivated.status === 409) {
      assert.equal(firstActivated.body?.code, "TERRITORY_CLAIMED");
      const secondBlocked = await requestJson(`/api/blitz-campaigns/${secondCampaignId}/activate`, "POST", manager.cookie!, activationBody);
      assert.equal(secondBlocked.status, 409);
      assert.equal(secondBlocked.body?.code, "TERRITORY_CLAIMED");
      return;
    }
    assert.equal(firstActivated.status, 200, JSON.stringify(firstActivated.body));
    // Same territory → blocked with the owning campaign named in the error.
    const secondBlocked = await requestJson(`/api/blitz-campaigns/${secondCampaignId}/activate`, "POST", manager.cookie!, activationBody);
    assert.equal(secondBlocked.status, 409, JSON.stringify(secondBlocked.body));
    assert.equal(secondBlocked.body?.code, "TERRITORY_CLAIMED");
    assert.ok(/Active One/.test(secondBlocked.body?.error ?? ""), "error must name the owning campaign");

    // Claim ledger: first campaign holds live claims on its targets.
    const firstClaims = await requestJson(`/api/blitz-campaigns/${firstId}/claims`, "GET", manager.cookie!);
    assert.equal(firstClaims.status, 200);
    assert.ok((firstClaims.body?.claims ?? []).length > 0);
    assert.ok(firstClaims.body!.claims.every((claim: { releasedAt: string | null }) => claim.releasedAt === null));

    // Completing releases claims; the second campaign may now claim the same territory.
    const completed = await requestJson(`/api/blitz-campaigns/${firstId}/complete`, "POST", manager.cookie!);
    assert.equal(completed.status, 200);
    const releasedClaims = await requestJson(`/api/blitz-campaigns/${firstId}/claims`, "GET", manager.cookie!);
    assert.ok((releasedClaims.body?.claims ?? []).every((claim: { releasedAt: string | null }) => claim.releasedAt !== null));
    assert.ok((releasedClaims.body?.claims ?? []).every((claim: { releaseReason: string | null }) => claim.releaseReason === "completed"));
    const secondActivated = await requestJson(`/api/blitz-campaigns/${secondCampaignId}/activate`, "POST", manager.cookie!, activationBody);
    assert.equal(secondActivated.status, 200, JSON.stringify(secondActivated.body));
    assert.equal(secondActivated.body?.campaign?.status, "active");

    // The workspace now holds active AND completed campaigns simultaneously —
    // the old one-active rule would have forbidden this sequence. Parallel
    // suites may legitimately hold their own active team-1 campaigns, so
    // assert MEMBERSHIP, not a global count: our second campaign is active,
    // our first is not.
    const activeList = await requestJson("/api/blitz-campaigns/active", "GET", manager.cookie!);
    assert.equal(activeList.status, 200);
    const activeIds = (activeList.body?.campaigns ?? []).map((c: { id: number }) => Number(c.id));
    assert.ok(activeIds.includes(secondCampaignId), `second campaign must be active, saw ${activeIds.join(",")}`);
    assert.ok(!activeIds.includes(firstId), "completed first campaign must not be active");
    assert.equal(Number(activeList.body?.campaign?.id), secondCampaignId, "latest active campaign is the second one");
    const firstTarget = (firstClaims.body?.claims ?? [])[0] as { neighborhoodId: number } | undefined;
    if (firstTarget) {
      const timeline = await requestJson(`/api/territory-claims?neighborhoodId=${firstTarget.neighborhoodId}`, "GET", manager.cookie!);
      assert.equal(timeline.status, 200);
      assert.ok((timeline.body?.claims ?? []).length >= 1);
    }
  });
});
