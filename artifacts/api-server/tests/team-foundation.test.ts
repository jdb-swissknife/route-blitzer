import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

d("canonical team foundation", () => {
  let server: Server;
  let baseUrl = "";
  let pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> };
  let hashPassword: (password: string) => string;
  let bootstrapLegacyRouteEricaTeam: (input: { members: Array<{ userId: number; role: "leader" | "manager" | "rep"; status?: "active" | "paused" | "deactivated" }> }) => Promise<{
    workspaceId: number;
    teamId: number;
    membershipsCreated: number;
    statusEventsCreated: number;
  }>;

  const TAG = `TEAM-${Date.now()}`;
  const password = "TestPassword123!";
  const userIds: number[] = [];
  const inviteIds: number[] = [];
  let teamId = 0;
  let managerUserId = 0;
  let activeUserId = 0;
  let pausedUserId = 0;
  let deactivatedUserId = 0;
  let pausedMembershipId = 0;
  let deactivatedMembershipId = 0;

  async function login(username: string): Promise<{ status: number; cookie: string | null; body: Record<string, unknown> | null }> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const body = res.headers.get("content-type")?.includes("json")
      ? await res.json().catch(() => null)
      : null;
    return { status: res.status, cookie: res.headers.get("set-cookie"), body };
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

  before(async () => {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret";

    const [dbm, appMod, passwordMod, teamMembershipsMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
      import("../src/lib/team-memberships"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;
    bootstrapLegacyRouteEricaTeam = teamMembershipsMod.bootstrapLegacyRouteEricaTeam;

    for (const [username, firstName, role, deactivated] of [
      [`John Bird Pilot Manager ${TAG}`, "John", "manager", false],
      [`Ilia Kaz Pilot ${TAG}`, "Ilia", "rep", false],
      [`Paused Rep ${TAG}`, "Paused", "rep", false],
      [`Deactivated Rep ${TAG}`, "Deactivated", "rep", true],
    ] as const) {
      const result = await pool.query(
        `
          INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset, deactivated_at)
          VALUES ($1, $2, $3, $4, $5, false, CASE WHEN $6 THEN now() ELSE NULL END)
          RETURNING id
        `,
        [username, firstName, TAG, role, hashPassword(password), deactivated],
      );
      userIds.push(Number(result.rows[0].id));
    }

    [managerUserId, activeUserId, pausedUserId, deactivatedUserId] = userIds;

    const explicitMembers = [
      { userId: managerUserId, role: "manager" as const },
      { userId: activeUserId, role: "rep" as const },
      { userId: pausedUserId, role: "rep" as const },
      { userId: deactivatedUserId, role: "rep" as const, status: "deactivated" as const },
    ];
    const firstBackfill = await bootstrapLegacyRouteEricaTeam({ members: explicitMembers });
    const secondBackfill = await bootstrapLegacyRouteEricaTeam({ members: explicitMembers });
    teamId = firstBackfill.teamId;
    assert.equal(secondBackfill.membershipsCreated, 0, "backfill rerun must not create duplicate memberships");
    assert.equal(secondBackfill.statusEventsCreated, 0, "backfill rerun must not create duplicate status events");

    const memberships = await pool.query(
      `
        SELECT id, user_id, status
        FROM team_memberships
        WHERE team_id = $1 AND user_id = ANY($2::int[])
      `,
      [teamId, userIds],
    );
    assert.equal(memberships.rows.length, userIds.length, "each legacy user receives exactly one canonical membership");
    const membershipByUserId = new Map(memberships.rows.map((row) => [Number(row.user_id), row]));
    pausedMembershipId = Number(membershipByUserId.get(pausedUserId)?.id);
    deactivatedMembershipId = Number(membershipByUserId.get(deactivatedUserId)?.id);
    assert.equal(membershipByUserId.get(deactivatedUserId)?.status, "deactivated");

    const events = await pool.query(
      `
        SELECT team_membership_id, from_status, to_status
        FROM team_member_status_events
        WHERE team_membership_id = ANY($1::int[])
      `,
      [memberships.rows.map((row) => Number(row.id))],
    );
    assert.equal(events.rows.length, userIds.length, "each backfilled membership has one append-only initial status event");
    assert.ok(events.rows.every((row) => row.from_status === null));

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (!pool || userIds.length === 0) return;

    await pool.query(`DELETE FROM invites WHERE created_by = ANY($1::int[]) OR redeemed_by = ANY($1::int[])`, [userIds]).catch(() => {});
    if (inviteIds.length > 0) {
      await pool.query(`DELETE FROM invites WHERE id = ANY($1::int[])`, [inviteIds]).catch(() => {});
    }
    await pool.query(
      `
        DELETE FROM team_member_status_events
        WHERE team_membership_id IN (
          SELECT id FROM team_memberships WHERE user_id = ANY($1::int[])
        )
      `,
      [userIds],
    ).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE user_id = ANY($1::int[])`, [userIds]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [userIds]).catch(() => {});
  });

  it("exposes the canonical team and roster through membership-scoped APIs", async () => {
    const managerLogin = await login(`John Bird Pilot Manager ${TAG}`);
    assert.equal(managerLogin.status, 200);
    assert.ok(managerLogin.cookie);

    const current = await requestJson("/api/teams/current", "GET", managerLogin.cookie!);
    assert.equal(current.status, 200);
    assert.equal(current.body?.team?.id, teamId);
    // The backfill preserves the existing canonical team owner. A newly
    // seeded legacy manager is operationally a manager unless that user is
    // the team's leaderUserId; both roles must retain manager permissions.
    const canonicalLeaderUserId = Number(current.body?.team?.leaderUserId);
    assert.equal(
      current.body?.membership?.role,
      canonicalLeaderUserId === managerUserId ? "leader" : "manager",
    );
    assert.ok(["leader", "manager"].includes(String(current.body?.membership?.role)));

    const roster = await requestJson(`/api/teams/${teamId}/members`, "GET", managerLogin.cookie!);
    assert.equal(roster.status, 200);
    assert.equal(roster.body?.members?.filter((member: { userId: number }) => userIds.includes(member.userId)).length, userIds.length);

    const activeMembership = await pool.query(
      `SELECT id FROM team_memberships WHERE team_id = $1 AND user_id = $2`,
      [teamId, activeUserId],
    );
    const activeMembershipId = Number(activeMembership.rows[0].id);
    const activeLogin = await login(`Ilia Kaz Pilot ${TAG}`);
    assert.equal(activeLogin.status, 200);
    assert.ok(activeLogin.cookie);

    const repDenied = await requestJson(
      `/api/teams/${teamId}/members/${activeMembershipId}`,
      "PATCH",
      activeLogin.cookie!,
      { role: "manager" },
    );
    assert.equal(repDenied.status, 403, "reps cannot modify canonical roster roles");

    const promote = await requestJson(
      `/api/teams/${teamId}/members/${activeMembershipId}`,
      "PATCH",
      managerLogin.cookie!,
      { role: "manager" },
    );
    assert.equal(promote.status, 200);
    assert.equal(promote.body?.member?.role, "manager");

    const restore = await requestJson(
      `/api/teams/${teamId}/members/${activeMembershipId}`,
      "PATCH",
      managerLogin.cookie!,
      { role: "rep" },
    );
    assert.equal(restore.status, 200);
    assert.equal(restore.body?.member?.role, "rep");

    const crossTeam = await requestJson(`/api/teams/${teamId + 999999}/members`, "GET", managerLogin.cookie!);
    assert.equal(crossTeam.status, 404, "team IDs outside the session context are not exposed");
  });

  it("onboards three active managers plus Ilia Kaz as a rep with setter and closer access", async () => {
    const managerLogin = await login(`John Bird Pilot Manager ${TAG}`);
    assert.equal(managerLogin.status, 200);
    assert.ok(managerLogin.cookie);

    const managerCookies = [managerLogin.cookie!];
    for (const pilotUser of [
      { firstName: "Erica", lastName: "Torres" },
      { firstName: "Julian", lastName: "Rodriguez" },
    ]) {
      const invite = await requestJson(
        "/api/manager/invites",
        "POST",
        managerLogin.cookie!,
        {
          firstName: pilotUser.firstName,
          lastName: `${pilotUser.lastName} Pilot ${TAG}`,
          email: `${pilotUser.firstName.toLowerCase()}-${TAG.toLowerCase()}@example.com`,
          role: "manager",
        },
      );
      assert.equal(invite.status, 200, `${pilotUser.firstName}'s manager invite must not be blocked by a global account count`);
      inviteIds.push(Number(invite.body?.inviteId));

      const redeem = await fetch(`${baseUrl}/api/auth/redeem`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tokenOrCode: invite.body?.token, password }),
      });
      assert.equal(redeem.status, 200);
      assert.ok(redeem.headers.get("set-cookie"));
      managerCookies.push(redeem.headers.get("set-cookie")!);

      const redeemed = await redeem.json();
      userIds.push(Number(redeemed.userId));
    }

    const memberships = await pool.query(
      `
        SELECT user_id, role, status
        FROM team_memberships
        WHERE team_id = $1 AND user_id = ANY($2::int[])
      `,
      [teamId, userIds],
    );
    const activeManagerUserIds = memberships.rows
      .filter((row) => row.role === "manager" && row.status === "active")
      .map((row) => Number(row.user_id));
    assert.ok(activeManagerUserIds.includes(managerUserId));
    assert.equal(activeManagerUserIds.length, 3, "John Bird, Erica Torres, and Julian Rodriguez are exactly three active pilot managers");

    const iliaMembership = memberships.rows.find((row) => Number(row.user_id) === activeUserId);
    assert.equal(iliaMembership?.role, "rep", "Ilia Kaz remains a rep rather than receiving manager access");
    assert.equal(iliaMembership?.status, "active");

    for (const cookie of managerCookies) {
      const me = await requestJson("/api/auth/me", "GET", cookie);
      assert.equal(me.status, 200);
      assert.equal(me.body?.role, "manager");
      assert.ok(["leader", "manager"].includes(String(me.body?.teamMembershipRole)));

      assert.equal((await requestJson("/api/manager/users", "GET", cookie)).status, 200, "manager surface");
      assert.equal((await requestJson("/api/visits", "GET", cookie)).status, 200, "setter surface");
      assert.equal((await requestJson("/api/appointments", "GET", cookie)).status, 200, "closer surface");
    }

    const iliaLogin = await login(`Ilia Kaz Pilot ${TAG}`);
    assert.equal(iliaLogin.status, 200);
    assert.ok(iliaLogin.cookie);
    const iliaMe = await requestJson("/api/auth/me", "GET", iliaLogin.cookie!);
    assert.equal(iliaMe.status, 200);
    assert.equal(iliaMe.body?.role, "rep");
    assert.equal(iliaMe.body?.teamMembershipRole, "rep");
    assert.equal((await requestJson("/api/manager/users", "GET", iliaLogin.cookie!)).status, 403, "Ilia has no manager surface");
    assert.equal((await requestJson("/api/visits", "GET", iliaLogin.cookie!)).status, 200, "Ilia has setter access");
    assert.equal((await requestJson("/api/appointments", "GET", iliaLogin.cookie!)).status, 200, "Ilia has closer access");

    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { cookie: managerCookies[2] },
    });
    assert.equal(logout.status, 200);
    const clearedCookie = logout.headers.get("set-cookie");
    assert.ok(clearedCookie, "logout must overwrite the browser session cookie");
    assert.match(clearedCookie, /rb_session=;/i);
    assert.match(clearedCookie, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);
    assert.equal(
      (await requestJson("/api/auth/me", "GET", clearedCookie.split(";", 1)[0])).status,
      401,
      "the cleared browser cookie is unauthenticated",
    );
  });

  it("makes paused members read-only, preserves login, and records status history", async () => {
    const managerLogin = await login(`John Bird Pilot Manager ${TAG}`);
    assert.equal(managerLogin.status, 200);
    assert.ok(managerLogin.cookie);

    const pause = await requestJson(
      `/api/teams/${teamId}/members/${pausedMembershipId}`,
      "PATCH",
      managerLogin.cookie!,
      { status: "paused", reason: "Approved sabbatical" },
    );
    assert.equal(pause.status, 200);
    assert.equal(pause.body?.member?.status, "paused");
    assert.equal(pause.body?.statusEvents?.at(-1)?.fromStatus, "active");
    assert.equal(pause.body?.statusEvents?.at(-1)?.toStatus, "paused");

    const pausedLogin = await login(`Paused Rep ${TAG}`);
    assert.equal(pausedLogin.status, 200, "paused members retain login access");
    assert.ok(pausedLogin.cookie);

    const me = await requestJson("/api/auth/me", "GET", pausedLogin.cookie!);
    assert.equal(me.status, 200);
    assert.equal(me.body?.teamMembershipStatus, "paused");
    assert.match(String(me.body?.readOnlyNotice), /read-only access/i);

    const readVisits = await requestJson("/api/visits", "GET", pausedLogin.cookie!);
    assert.equal(readVisits.status, 200, "paused members retain read access");

    const generateRoute = await requestJson("/api/routes/generate", "POST", pausedLogin.cookie!, { startDate: "2026-08-18" });
    assert.equal(generateRoute.status, 403, "paused members cannot perform operational mutations");
    assert.equal(generateRoute.body?.code, "TEAM_MEMBERSHIP_PAUSED");

    const reactivate = await requestJson(
      `/api/teams/${teamId}/members/${pausedMembershipId}`,
      "PATCH",
      managerLogin.cookie!,
      { status: "active", reason: "Returned from sabbatical" },
    );
    assert.equal(reactivate.status, 200);
    assert.equal(reactivate.body?.member?.status, "active");
  });

  it("revokes deactivated authentication, supports explicit reactivation, and creates active invite memberships", async () => {
    const managerLogin = await login(`John Bird Pilot Manager ${TAG}`);
    assert.equal(managerLogin.status, 200);
    assert.ok(managerLogin.cookie);

    const existingRepLogin = await login(`Ilia Kaz Pilot ${TAG}`);
    assert.equal(existingRepLogin.status, 200);
    assert.ok(existingRepLogin.cookie);

    const deactivate = await requestJson(
      `/api/teams/${teamId}/members/${deactivatedMembershipId}`,
      "PATCH",
      managerLogin.cookie!,
      { status: "active", reason: "Rehired for the August blitz" },
    );
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.body?.member?.status, "active");

    const reactivatedLogin = await login(`Deactivated Rep ${TAG}`);
    assert.equal(reactivatedLogin.status, 200, "explicit reactivation restores login eligibility");

    const activeMembership = await pool.query(
      `SELECT id FROM team_memberships WHERE team_id = $1 AND user_id = $2`,
      [teamId, activeUserId],
    );
    const activeMembershipId = Number(activeMembership.rows[0].id);
    const deactivateActive = await requestJson(
      `/api/teams/${teamId}/members/${activeMembershipId}`,
      "PATCH",
      managerLogin.cookie!,
      { status: "deactivated", reason: "Left the company" },
    );
    assert.equal(deactivateActive.status, 200);
    assert.equal(deactivateActive.body?.member?.status, "deactivated");

    const deniedLogin = await login(`Ilia Kaz Pilot ${TAG}`);
    assert.equal(deniedLogin.status, 401, "deactivated members cannot authenticate");
    const revokedSessionRead = await requestJson("/api/visits", "GET", existingRepLogin.cookie!);
    assert.equal(revokedSessionRead.status, 401, "existing sessions are revoked after deactivation");

    const invite = await requestJson(
      "/api/manager/invites",
      "POST",
      managerLogin.cookie!,
      { firstName: "Invited", lastName: `Rep ${TAG}`, email: `invited-${TAG.toLowerCase()}@example.com`, role: "rep" },
    );
    assert.equal(invite.status, 200);
    inviteIds.push(Number(invite.body?.inviteId));

    const redeem = await fetch(`${baseUrl}/api/auth/redeem`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tokenOrCode: invite.body?.token, password }),
    });
    assert.equal(redeem.status, 200);
    const redeemed = await redeem.json();
    const invitedUserId = Number(redeemed.userId);
    userIds.push(invitedUserId);

    const invitedMembership = await pool.query(
      `SELECT team_id, status, role FROM team_memberships WHERE user_id = $1`,
      [invitedUserId],
    );
    assert.equal(invitedMembership.rows.length, 1);
    assert.equal(invitedMembership.rows[0].team_id, teamId);
    assert.equal(invitedMembership.rows[0].status, "active");
    assert.equal(invitedMembership.rows[0].role, "rep");
  });
});
