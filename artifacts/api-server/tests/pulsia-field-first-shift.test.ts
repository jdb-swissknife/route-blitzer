import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";

const d = process.env.DATABASE_URL ? describe : describe.skip;

type JsonRecord = Record<string, any>;
type QueryPool = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: JsonRecord[] }>;
};

function calendarDateInTimezone(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

d("Pulsia Field integrated first-shift acceptance", () => {
  const tag = `PF-FIRST-SHIFT-${Date.now()}`;
  const password = "TestPassword123!";
  const managerUsername = `PF Manager ${tag}`;
  const setterUsername = `Ilia Kaz ${tag}`;
  const foreignManagerUsername = `PF Foreign Manager ${tag}`;

  let server: Server;
  let baseUrl = "";
  let pool: QueryPool;
  let hashPassword: (value: string) => string;
  let onboardExplicitTeam: (input: {
    workspace: { name: string; slug: string; stateCode?: string | null; timezone?: string };
    team: { name: string; slug: string };
    members: Array<{ userId: number; role: "leader" | "manager" | "rep"; status?: "active" | "paused" | "deactivated" }>;
  }) => Promise<{ workspaceId: number; teamId: number; membershipsCreated: number }>;

  let firstWorkspaceId = 0;
  let firstTeamId = 0;
  let foreignWorkspaceId = 0;
  let foreignTeamId = 0;
  let managerUserId = 0;
  let setterUserId = 0;
  let closerUserId = 0;
  let foreignManagerUserId = 0;
  let managerMembershipId = 0;
  let setterMembershipId = 0;
  let campaignId = 0;
  let neighborhoodId = 0;
  let homeId = 0;
  let firstVisitId = 0;
  let mediaId = 0;
  let appointmentId = 0;
  let returnVisitId = 0;
  let alertId = 0;

  const userIds = () => [managerUserId, setterUserId, closerUserId, foreignManagerUserId].filter(Boolean);

  async function login(username: string) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const body = response.headers.get("content-type")?.includes("json")
      ? await response.json().catch(() => null)
      : null;
    return { status: response.status, cookie: response.headers.get("set-cookie"), body: body as JsonRecord | null };
  }

  async function request(path: string, method: string, cookie: string, body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = response.headers.get("content-type")?.includes("json")
      ? await response.json().catch(() => null)
      : null;
    return { status: response.status, body: json as JsonRecord | JsonRecord[] | null };
  }

  before(async () => {
    process.env.NODE_ENV = "test";
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "pulsia-field-first-shift-test-secret";

    const [dbm, appMod, passwordMod, onboardingMod] = await Promise.all([
      import("@workspace/db"),
      import("../src/app"),
      import("../src/lib/password"),
      import("../src/lib/team-onboarding"),
    ]);
    pool = dbm.pool;
    hashPassword = passwordMod.hashPassword;
    onboardExplicitTeam = onboardingMod.onboardExplicitTeam;

    await pool.query(
      `INSERT INTO products (code, name, category, status)
       VALUES ('hvac', 'HVAC', 'home_services', 'active')
       ON CONFLICT (code) DO UPDATE SET status = 'active'`,
    );

    const users = await pool.query(
      `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
       VALUES ($1, 'PF', $4, 'manager', $5, false),
              ($2, 'Ilia', 'Kaz', 'rep', $5, false),
              ($3, 'PF Foreign', $4, 'manager', $5, false)
       RETURNING id, username`,
      [managerUsername, setterUsername, foreignManagerUsername, tag, hashPassword(password)],
    );
    const byUsername = new Map(users.rows.map((row) => [String(row.username), Number(row.id)]));
    managerUserId = byUsername.get(managerUsername)!;
    setterUserId = byUsername.get(setterUsername)!;
    closerUserId = setterUserId;
    foreignManagerUserId = byUsername.get(foreignManagerUsername)!;

    const first = await onboardExplicitTeam({
      workspace: {
        name: `Pulsia Field Acceptance ${tag}`,
        slug: `pf-accept-${tag.toLowerCase()}`,
        stateCode: "GA",
        timezone: "America/New_York",
      },
      team: { name: "Synthetic HomeRun Field", slug: "synthetic-homerun-field" },
      members: [
        { userId: managerUserId, role: "leader" },
        { userId: setterUserId, role: "rep" },
      ],
    });
    firstWorkspaceId = first.workspaceId;
    firstTeamId = first.teamId;

    const foreign = await onboardExplicitTeam({
      workspace: {
        name: `Foreign Acceptance ${tag}`,
        slug: `pf-foreign-${tag.toLowerCase()}`,
        stateCode: "GA",
        timezone: "America/New_York",
      },
      team: { name: "Foreign Field", slug: "foreign-field" },
      members: [{ userId: foreignManagerUserId, role: "leader" }],
    });
    foreignWorkspaceId = foreign.workspaceId;
    foreignTeamId = foreign.teamId;

    const memberships = await pool.query(
      `SELECT id, user_id FROM team_memberships WHERE team_id = $1`,
      [firstTeamId],
    );
    const byUserId = new Map(memberships.rows.map((row) => [Number(row.user_id), Number(row.id)]));
    managerMembershipId = byUserId.get(managerUserId)!;
    setterMembershipId = byUserId.get(setterUserId)!;

    const scoreBreakdown = JSON.stringify({
      model: "parcel-tract-8factor",
      totalScore: 80,
      tier: "strong",
      synthetic: true,
      rows: [
        { key: "ownerOcc", value: 20, max: 20, source: "synthetic" },
        { key: "homeValue", value: 15, max: 15, source: "synthetic" },
        { key: "doorVolume", value: 10, max: 10, source: "synthetic", detail: "1 synthetic home" },
        { key: "hvacAge", value: 20, max: 20, source: "synthetic" },
        { key: "gas", value: 10, max: 10, source: "synthetic" },
        { key: "hear", value: 5, max: 10, source: "synthetic" },
        { key: "tenure", value: 0, max: 10, source: "synthetic" },
        { key: "condition", value: 0, max: 5, source: "synthetic" },
      ],
    });
    const neighborhood = await pool.query(
      `INSERT INTO neighborhoods
         (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown, notes)
       VALUES ($1, 'Synthetic Georgia', '99998', 'Synthetic', 33.45, -82.05, 80, 'strong', $2::jsonb,
               'Synthetic acceptance fixture; not an approved Georgia field dataset.')
       RETURNING id`,
      [`PF Synthetic Territory ${tag}`, scoreBreakdown],
    );
    neighborhoodId = Number(neighborhood.rows[0].id);

    server = appMod.default.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  it("runs the manager -> Ilia setter -> manager exception -> Ilia closer return-visit loop without cross-team leakage", async () => {
    const manager = await login(managerUsername);
    const setter = await login(setterUsername);
    const closer = await login(setterUsername);
    const foreignManager = await login(foreignManagerUsername);
    for (const session of [manager, setter, closer, foreignManager]) {
      assert.equal(session.status, 200, JSON.stringify(session.body));
      assert.ok(session.cookie);
    }
    assert.equal(manager.body?.role, "manager");
    assert.equal(setter.body?.role, "rep");
    assert.equal(closer.body?.role, "rep");

    const campaignTimezone = "America/New_York";
    const startDate = calendarDateInTimezone(new Date(), campaignTimezone);
    const endDate = calendarDateInTimezone(new Date(Date.now() + 14 * 86400_000), campaignTimezone);
    const created = await request("/api/blitz-campaigns", "POST", manager.cookie!, {
      name: `PF Synthetic First Shift ${tag}`,
      objective: "Verify the current first-shift workflow with synthetic data only.",
      startDate,
      endDate,
      timezone: campaignTimezone,
      regions: [{ type: "zip", value: "99998", stateCode: "GA" }],
      products: [{ code: "hvac", role: "targeting", weight: 100 }],
      teamMembershipIds: [managerMembershipId, setterMembershipId],
      targetDoorsPerRepDay: 1,
      targetingMode: "scored",
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const createdBody = created.body as JsonRecord;
    campaignId = Number(createdBody?.campaign?.campaign?.id ?? createdBody?.campaign?.id);
    assert.ok(campaignId > 0);

    const built = await request(`/api/blitz-campaigns/${campaignId}/build-targets`, "POST", manager.cookie!);
    assert.equal(built.status, 200, JSON.stringify(built.body));
    assert.equal((built.body as JsonRecord)?.result?.builtTargetCount, 1);

    const activated = await request(`/api/blitz-campaigns/${campaignId}/activate`, "POST", manager.cookie!, {
      acknowledgedWarningKeys: [],
    });
    assert.equal(activated.status, 200, JSON.stringify(activated.body));

    const mode = await request(`/api/blitz-campaigns/${campaignId}/territory-mode`, "GET", manager.cookie!);
    assert.equal(mode.status, 200, JSON.stringify(mode.body));
    assert.equal((mode.body as JsonRecord)?.territoryVisibilityMode, "shared_pool");

    const home = await pool.query(
      `INSERT INTO homes
         (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, current_status)
       VALUES ($1, $2, '1 Synthetic Test Way', '1 synthetic test way', 33.45, -82.05, 'to_knock')
       RETURNING id`,
      [neighborhoodId, campaignId],
    );
    homeId = Number(home.rows[0].id);
    await pool.query(
      `INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
       VALUES ($1, $2, 'primary', $3)`,
      [neighborhoodId, setterUserId, managerUserId],
    );

    const visibleHomes = await request(`/api/homes?campaignId=${campaignId}`, "GET", setter.cookie!);
    assert.equal(visibleHomes.status, 200, JSON.stringify(visibleHomes.body));
    assert.ok(Array.isArray(visibleHomes.body));
    assert.ok((visibleHomes.body as JsonRecord[]).some((row) => Number(row.id) === homeId));

    const firstVisit = await request("/api/visits", "POST", setter.cookie!, {
      neighborhoodId,
      campaignId,
      homeId,
      streetAddress: "1 Synthetic Test Way",
      outcome: "book",
      notes: "Synthetic setter text note persisted for the first-shift acceptance contract.",
      latitude: 33.45,
      longitude: -82.05,
      nextActionDate: new Date(Date.now() + 48 * 3600_000).toISOString(),
    });
    assert.equal(firstVisit.status, 201, JSON.stringify(firstVisit.body));
    firstVisitId = Number((firstVisit.body as JsonRecord)?.id ?? (firstVisit.body as JsonRecord)?.visit?.id);
    assert.ok(firstVisitId > 0);
    assert.equal(Number((firstVisit.body as JsonRecord)?.repUserId), setterUserId);

    const media = await request(`/api/visits/${firstVisitId}/media`, "POST", setter.cookie!, {
      type: "audio",
      url: `synthetic://pulsia-field/${tag}/voice-note.webm`,
      filename: "synthetic-voice-note.webm",
      caption: "Synthetic media tenant-isolation fixture.",
      mimeType: "audio/webm",
      sizeBytes: 128,
    });
    assert.equal(media.status, 201, JSON.stringify(media.body));
    mediaId = Number((media.body as JsonRecord)?.id);
    assert.ok(mediaId > 0);

    const appointment = await request("/api/appointments", "POST", setter.cookie!, {
      homeVisitId: firstVisitId,
      scheduledAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
      notes: "Synthetic manager-assigns appointment.",
    });
    assert.equal(appointment.status, 201, JSON.stringify(appointment.body));
    appointmentId = Number((appointment.body as JsonRecord)?.appointment?.id ?? (appointment.body as JsonRecord)?.id);
    assert.ok(appointmentId > 0);
    assert.equal((appointment.body as JsonRecord)?.appointment?.closerUserId ?? null, null);

    const alerts = await pool.query(
      `SELECT id, rep_name, status
       FROM agent_suggestions
       WHERE type = 'calendar_alert'
         AND data ->> 'appointmentId' = $1
         AND data ->> 'alertType' = 'unassigned_booking'`,
      [String(appointmentId)],
    );
    assert.equal(alerts.rows.length, 1);
    alertId = Number(alerts.rows[0].id);
    assert.equal(alerts.rows[0].rep_name, managerUsername);
    assert.equal(alerts.rows[0].status, "unread");
    assert.notEqual(alerts.rows[0].rep_name, foreignManagerUsername);

    const unassigned = await request("/api/appointments/unassigned-count", "GET", manager.cookie!);
    assert.equal(unassigned.status, 200, JSON.stringify(unassigned.body));
    assert.equal((unassigned.body as JsonRecord)?.count, 1);

    const foreignCampaign = await request(`/api/blitz-campaigns/${campaignId}`, "GET", foreignManager.cookie!);
    const foreignHome = await request(`/api/homes/${homeId}`, "GET", foreignManager.cookie!);
    const foreignVisit = await request(`/api/visits/${firstVisitId}`, "GET", foreignManager.cookie!);
    const foreignAppointment = await request(`/api/appointments/${appointmentId}`, "GET", foreignManager.cookie!);
    const foreignMedia = await request(`/api/visits/${firstVisitId}/media`, "GET", foreignManager.cookie!);
    const foreignMediaWrite = await request(`/api/visits/${firstVisitId}/media`, "POST", foreignManager.cookie!, {
      type: "audio",
      url: "synthetic://foreign/mutation.webm",
      filename: "foreign-mutation.webm",
      mimeType: "audio/webm",
      sizeBytes: 1,
    });
    const foreignPatch = await request(`/api/appointments/${appointmentId}`, "PATCH", foreignManager.cookie!, {
      closerUserId: foreignManagerUserId,
      assignmentReason: "Cross-team mutation must fail.",
    });
    for (const response of [foreignCampaign, foreignHome, foreignVisit, foreignAppointment, foreignMedia, foreignMediaWrite, foreignPatch]) {
      assert.equal(response.status, 404, JSON.stringify(response.body));
    }
    const foreignSuggestions = await request("/api/suggestions", "GET", foreignManager.cookie!);
    assert.equal(foreignSuggestions.status, 200, JSON.stringify(foreignSuggestions.body));
    assert.equal(
      (foreignSuggestions.body as JsonRecord[]).some((row) => Number(row.id) === alertId),
      false,
    );

    const assigned = await request(`/api/appointments/${appointmentId}`, "PATCH", manager.cookie!, {
      closerUserId,
      assignmentReason: "Synthetic manager assignment for first-shift acceptance.",
    });
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
    assert.equal(Number((assigned.body as JsonRecord)?.appointment?.closerUserId ?? (assigned.body as JsonRecord)?.closerUserId), closerUserId);

    const resolvedAlert = await pool.query(`SELECT status FROM agent_suggestions WHERE id = $1`, [alertId]);
    assert.equal(resolvedAlert.rows[0]?.status, "acted");
    const resolvedCount = await request("/api/appointments/unassigned-count", "GET", manager.cookie!);
    assert.equal(resolvedCount.status, 200);
    assert.equal((resolvedCount.body as JsonRecord)?.count, 0);

    const brief = await request(`/api/appointments/${appointmentId}/brief`, "GET", closer.cookie!);
    assert.equal(brief.status, 200, JSON.stringify(brief.body));
    assert.equal((brief.body as JsonRecord)?.visits?.length, 1);

    const returnVisit = await request("/api/visits", "POST", closer.cookie!, {
      appointmentId,
      outcome: "follow_up_required",
      notes: "Synthetic closer return-visit note.",
      outcomeNotes: "Synthetic follow-up remains open.",
      nextActionDate: new Date(Date.now() + 72 * 3600_000).toISOString(),
      visitedAt: new Date(Date.now() + 49 * 3600_000).toISOString(),
    });
    assert.equal(returnVisit.status, 201, JSON.stringify(returnVisit.body));
    returnVisitId = Number((returnVisit.body as JsonRecord)?.id);
    assert.ok(returnVisitId > 0);
    assert.equal(Number((returnVisit.body as JsonRecord)?.appointmentId), appointmentId);
    assert.equal(Number((returnVisit.body as JsonRecord)?.repUserId), closerUserId);

    const persisted = await pool.query(
      `SELECT
         source.rep_user_id AS setter_user_id,
         source.notes AS setter_notes,
         appt.closer_user_id,
         appt.status AS appointment_status,
         returned.rep_user_id AS return_closer_user_id,
         returned.notes AS return_notes,
         (SELECT count(*) FROM home_tasks WHERE source_visit_id = returned.id AND task_type = 'callback' AND status = 'open') AS open_callbacks
       FROM home_visits source
       JOIN appointments appt ON appt.id = $1
       JOIN home_visits returned ON returned.id = $2
       WHERE source.id = $3`,
      [appointmentId, returnVisitId, firstVisitId],
    );
    assert.equal(Number(persisted.rows[0]?.setter_user_id), setterUserId);
    assert.equal(setterUserId, closerUserId, "Ilia Kaz performs both setter and closer actions in this fixture");
    assert.match(String(persisted.rows[0]?.setter_notes), /text note persisted/);
    assert.equal(Number(persisted.rows[0]?.closer_user_id), closerUserId);
    assert.equal(persisted.rows[0]?.appointment_status, "completed");
    assert.equal(Number(persisted.rows[0]?.return_closer_user_id), closerUserId);
    assert.match(String(persisted.rows[0]?.return_notes), /return-visit note/);
    assert.equal(Number(persisted.rows[0]?.open_callbacks), 1);

    const attribution = await request(`/api/appointments/${appointmentId}/attribution`, "GET", setter.cookie!);
    assert.equal(attribution.status, 200, JSON.stringify(attribution.body));
    assert.equal((attribution.body as JsonRecord)?.setter?.id, setterUserId);
    assert.ok(
      (attribution.body as JsonRecord)?.assignmentEvents?.some(
        (event: JsonRecord) => Number(event.toCloserUserId) === closerUserId,
      ),
    );
    const foreignAttribution = await request(`/api/appointments/${appointmentId}/attribution`, "GET", foreignManager.cookie!);
    assert.equal(foreignAttribution.status, 404);
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;

    await pool.query(
      `DELETE FROM agent_suggestions
       WHERE id = $1 OR data ->> 'appointmentId' = $2 OR data ->> 'visitId' = ANY($3::text[])`,
      [alertId || null, String(appointmentId || 0), [String(firstVisitId || 0), String(returnVisitId || 0)]],
    );
    await pool.query(
      `DELETE FROM agent_runs WHERE event_id LIKE $1 OR event_id LIKE $2`,
      [`%${firstVisitId || 0}%`, `%${returnVisitId || 0}%`],
    );
    if (homeId) await pool.query(`DELETE FROM home_tasks WHERE home_id = $1`, [homeId]);
    if (mediaId) await pool.query(`DELETE FROM media WHERE id = $1`, [mediaId]);
    if (appointmentId) await pool.query(`DELETE FROM appointments WHERE id = $1`, [appointmentId]);
    if (firstVisitId || returnVisitId) {
      await pool.query(`DELETE FROM home_visits WHERE id = ANY($1::int[])`, [[firstVisitId, returnVisitId].filter(Boolean)]);
    }
    if (homeId) await pool.query(`DELETE FROM homes WHERE id = $1`, [homeId]);
    if (neighborhoodId) {
      await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]);
    }
    if (campaignId) {
      await pool.query(`DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1`, [campaignId]);
      await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [campaignId]);
    }
    if (neighborhoodId) await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]);

    const ids = userIds();
    if (ids.length > 0) {
      await pool.query(
        `DELETE FROM blitz_campaign_members
         WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`,
        [ids],
      );
      await pool.query(
        `DELETE FROM team_member_status_events
         WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = ANY($1::int[]))`,
        [ids],
      );
      await pool.query(`DELETE FROM team_memberships WHERE user_id = ANY($1::int[])`, [ids]);
    }
    if (firstTeamId || foreignTeamId) {
      await pool.query(`DELETE FROM teams WHERE id = ANY($1::int[])`, [[firstTeamId, foreignTeamId].filter(Boolean)]);
    }
    if (firstWorkspaceId || foreignWorkspaceId) {
      await pool.query(
        `DELETE FROM workspaces WHERE id = ANY($1::int[])`,
        [[firstWorkspaceId, foreignWorkspaceId].filter(Boolean)],
      );
    }
    if (ids.length > 0) await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [ids]);

    const residue = await pool.query(
      `SELECT
         (SELECT count(*) FROM users WHERE id = ANY($1::int[])) AS users,
         (SELECT count(*) FROM workspaces WHERE id = ANY($2::int[])) AS workspaces,
         (SELECT count(*) FROM teams WHERE id = ANY($3::int[])) AS teams,
         (SELECT count(*) FROM blitz_campaigns WHERE id = $4) AS campaigns,
         (SELECT count(*) FROM neighborhoods WHERE id = $5) AS neighborhoods,
         (SELECT count(*) FROM homes WHERE id = $6) AS homes,
         (SELECT count(*) FROM home_visits WHERE id = ANY($7::int[])) AS visits,
         (SELECT count(*) FROM appointments WHERE id = $8) AS appointments,
         (SELECT count(*) FROM agent_suggestions WHERE id = $9) AS alerts,
         (SELECT count(*) FROM media WHERE id = $10) AS media`,
      [
        ids,
        [firstWorkspaceId, foreignWorkspaceId].filter(Boolean),
        [firstTeamId, foreignTeamId].filter(Boolean),
        campaignId || null,
        neighborhoodId || null,
        homeId || null,
        [firstVisitId, returnVisitId].filter(Boolean),
        appointmentId || null,
        alertId || null,
        mediaId || null,
      ],
    );
    assert.deepEqual(Object.values(residue.rows[0]).map(Number), Array(10).fill(0), "synthetic first-shift cleanup must leave zero residue");
  });
});
