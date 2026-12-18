import assert from "node:assert/strict";
import { after, before, test as nodeTest } from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const isolated = process.env.DATABASE_URL?.includes("savannah_mindvault_test");
const test = isolated ? nodeTest : nodeTest.skip;

let server: Server;
let base = "";
let pool: typeof import("@workspace/db").pool;
let cookies: Record<string, string> = {};
let setterId = 0;
let closerId = 0;
let otherCloserId = 0;
let managerId = 0;
let visitIds: number[] = [];
const TAG = `fx-${Date.now()}`;

async function call(
  path: string,
  who: string,
  method = "GET",
  body?: unknown,
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      cookie: cookies[who] ?? "",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = response.headers.get("content-type")?.includes("json")
    ? await response.json().catch(() => null)
    : null;
  return { status: response.status, body: json as any };
}

async function login(username: string) {
  const response = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username,
      password: "Savannah-test-password-1!",
    }),
  });
  assert.equal(response.status, 200, `login ${username}`);
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

before(async () => {
  if (!isolated) return;
  process.env.SESSION_SECRET = "savannah-calendar-test-secret";
  process.env.SEED_MARKET = "savannah";
  const dbm = await import("@workspace/db");
  pool = dbm.pool;
  const { hashPassword } = await import("../src/lib/password");
  const { onboardExplicitTeam } = await import("../src/lib/team-onboarding");

  const passwordHash = hashPassword("Savannah-test-password-1!");
  async function ensureUser(
    username: string,
    first: string,
    last: string,
    role: string,
  ) {
    const existing = (
      await pool.query(
        `SELECT id FROM users WHERE username = $1 AND deactivated_at IS NULL LIMIT 1`,
        [username],
      )
    ).rows[0];
    if (existing) return Number(existing.id);
    return Number(
      (
        await pool.query(
          `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
           VALUES ($1, $2, $3, $4, $5, false) RETURNING id`,
          [username, first, last, role, passwordHash],
        )
      ).rows[0].id,
    );
  }
  setterId = await ensureUser("Savannah Setter", "Savannah", "Setter", "rep");
  closerId = await ensureUser("John Bird Host", "John", "Bird", "rep");
  otherCloserId = await ensureUser("Other Closer", "Other", "Closer", "rep");
  managerId = await ensureUser(
    "Savannah Manager",
    "Savannah",
    "Manager",
    "manager",
  );

  const existingWorkspace = (
    await pool.query(
      `SELECT id FROM workspaces WHERE slug = 'mindvault-savannah' LIMIT 1`,
    )
  ).rows[0];
  let team: { workspaceId: number; teamId: number };
  if (existingWorkspace) {
    const existingTeam = (
      await pool.query(
        `SELECT id FROM teams WHERE workspace_id = $1 AND slug = 'mindvault-savannah-field' LIMIT 1`,
        [existingWorkspace.id],
      )
    ).rows[0];
    team = {
      workspaceId: Number(existingWorkspace.id),
      teamId: Number(existingTeam.id),
    };
    for (const [userId, role] of [
      [managerId, "manager"],
      [setterId, "rep"],
      [closerId, "rep"],
      [otherCloserId, "rep"],
    ] as const) {
      await pool.query(
        `INSERT INTO team_memberships (team_id, user_id, role, status)
         VALUES ($1, $2, $3, 'active')
         ON CONFLICT (team_id, user_id) DO NOTHING`,
        [team.teamId, userId, role],
      );
    }
  } else {
    team = await onboardExplicitTeam({
      workspace: {
        name: "MindVault Savannah",
        slug: "mindvault-savannah",
        stateCode: "GA",
        timezone: "America/New_York",
      },
      team: {
        name: "MindVault Savannah Field",
        slug: "mindvault-savannah-field",
      },
      members: [
        { userId: managerId, role: "leader" },
        { userId: setterId, role: "rep" },
        { userId: closerId, role: "rep" },
        { userId: otherCloserId, role: "rep" },
      ],
    });
  }

  await pool.query(
    `UPDATE appointments SET status = 'cancelled', updated_at = now()
     WHERE closer_user_id IN ($1, $2) AND status = 'scheduled'`,
    [closerId, otherCloserId],
  );
  await pool.query(`DELETE FROM rep_unavailability WHERE user_id IN ($1, $2)`, [
    closerId,
    otherCloserId,
  ]);

  const neighborhoodId = (
    await pool.query(
      `INSERT INTO neighborhoods (name, city, zip, latitude, longitude)
       VALUES ($1, 'Savannah', '31405', 32.02, -81.11)
       RETURNING id`,
      [`Savannah calendar fixture ${TAG}`],
    )
  ).rows[0].id;
  const campaignId = (
    await pool.query(
      `INSERT INTO blitz_campaigns
         (workspace_id, team_id, market_slug, name, slug, status, timezone, start_date, end_date)
       VALUES ($1, $2, 'savannah-ga', $3, $4, 'active', 'America/New_York', '2026-12-01', '2027-12-31')
       RETURNING id`,
      [
        team.workspaceId,
        team.teamId,
        `Savannah calendar fixture ${TAG}`,
        `savannah-calendar-fixture-${TAG}`,
      ],
    )
  ).rows[0].id;

  for (let i = 0; i < 9; i++) {
    const homeId = (
      await pool.query(
        `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, owner_name, contact_name, contact_phone, latitude, longitude)
         VALUES ($1, $2, $3, $4, $5, $5, '(912) 555-0100', 32.02, -81.11)
         RETURNING id`,
        [
          neighborhoodId,
          campaignId,
          `${i + 1} Fixture St, Savannah, GA 31405`,
          `${i + 1} fixture st, savannah, ga 31405`,
          `Fixture Business ${i + 1}`,
        ],
      )
    ).rows[0].id;
    const visitId = (
      await pool.query(
        `INSERT INTO home_visits (neighborhood_id, home_id, blitz_campaign_id, rep_user_id, outcome, contact_name, street_address)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          neighborhoodId,
          homeId,
          campaignId,
          setterId,
          i === 8 ? "callback" : "book",
          `Fixture Business ${i + 1}`,
          `${i + 1} Fixture St, Savannah, GA 31405`,
        ],
      )
    ).rows[0].id;
    visitIds.push(Number(visitId));
  }

  const app = (await import("../src/app")).default;
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  cookies = {
    setter: await login("Savannah Setter"),
    closer: await login("John Bird Host"),
    other: await login("Other Closer"),
    manager: await login("Savannah Manager"),
  };
});

after(async () => {
  if (!isolated) return;
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  if (pool) await pool.end();
});

test("MindVault types store real durations on create", async () => {
  const cases = [
    ["discovery_15m", 15, visitIds[0], "2026-12-21T14:00:00.000Z"],
    ["paid_audit_60m", 60, visitIds[1], "2026-12-21T15:00:00.000Z"],
    ["audit_followup_30m", 30, visitIds[2], "2026-12-21T17:00:00.000Z"],
  ] as const;
  for (const [appointmentType, duration, homeVisitId, scheduledAt] of cases) {
    const created = await call("/api/field/appointments", "manager", "POST", {
      homeVisitId,
      closerUserId: closerId,
      scheduledAt,
      appointmentType,
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.appointment.durationMinutes, duration);
    assert.equal(created.body.appointment.calendarKind, appointmentType);
  }
});

test("Door Callback type stores a 15-minute duration", async () => {
  const created = await call("/api/field/appointments", "setter", "POST", {
    homeVisitId: visitIds[8],
    scheduledAt: "2026-12-21T19:00:00.000Z",
    appointmentType: "callback",
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.appointment.durationMinutes, 15);
  assert.equal(created.body.appointment.calendarKind, "callback");
});

test("exact and partial Zoom overlaps hard-block with 409", async () => {
  const exact = await call("/api/field/appointments", "manager", "POST", {
    homeVisitId: visitIds[3],
    closerUserId: closerId,
    scheduledAt: "2026-12-21T15:00:00.000Z",
    appointmentType: "paid_audit_60m",
  });
  assert.equal(exact.status, 409);
  assert.equal(exact.body.error, "conflict");
  assert.ok(exact.body.conflictingAppointment?.id);
  assert.equal(exact.body.conflictingAppointment.appointmentType, "paid_audit_60m");

  const partial = await call("/api/field/appointments", "manager", "POST", {
    homeVisitId: visitIds[3],
    closerUserId: closerId,
    scheduledAt: "2026-12-21T15:30:00.000Z",
    appointmentType: "paid_audit_60m",
  });
  assert.equal(partial.status, 409);
  assert.equal(partial.body.error, "conflict");
});

test("back-to-back Zoom audits are allowed", async () => {
  const created = await call("/api/field/appointments", "manager", "POST", {
    homeVisitId: visitIds[3],
    closerUserId: closerId,
    scheduledAt: "2026-12-21T16:00:00.000Z",
    appointmentType: "paid_audit_60m",
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.appointment.durationMinutes, 60);
});

test("canceled bookings do not block the host calendar", async () => {
  const first = await call("/api/field/appointments", "manager", "POST", {
    homeVisitId: visitIds[4],
    closerUserId: closerId,
    scheduledAt: "2026-12-22T15:00:00.000Z",
    appointmentType: "paid_audit_60m",
  });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const cancelled = await call(
    `/api/field/appointments/${first.body.appointment.id}`,
    "manager",
    "DELETE",
  );
  assert.equal(cancelled.status, 204);
  const reuse = await call("/api/field/appointments", "manager", "POST", {
    homeVisitId: visitIds[5],
    closerUserId: closerId,
    scheduledAt: "2026-12-22T15:00:00.000Z",
    appointmentType: "paid_audit_60m",
  });
  assert.equal(reuse.status, 201, JSON.stringify(reuse.body));
});

test("explicit host unavailability hard-blocks booking", async () => {
  await pool.query(
    `INSERT INTO rep_unavailability (user_id, start_at, end_at, reason)
     VALUES ($1, '2026-12-23T15:00:00Z', '2026-12-23T17:00:00Z', 'Zoom hold')`,
    [closerId],
  );
  const blocked = await call("/api/field/appointments", "manager", "POST", {
    homeVisitId: visitIds[6],
    closerUserId: closerId,
    scheduledAt: "2026-12-23T15:30:00.000Z",
    appointmentType: "discovery_15m",
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error, "conflict");
});

test("GET /api/field/appointments filters by rep and returns calendar fields", async () => {
  const other = await call("/api/field/appointments", "manager", "POST", {
    homeVisitId: visitIds[7],
    closerUserId: otherCloserId,
    scheduledAt: "2026-12-21T18:00:00.000Z",
    appointmentType: "discovery_15m",
  });
  assert.equal(other.status, 201, JSON.stringify(other.body));

  const team = await call(
    "/api/field/appointments?scope=team",
    "manager",
  );
  assert.equal(team.status, 200);
  assert.ok(Array.isArray(team.body));
  const johnOnly = await call(
    `/api/field/appointments?scope=team&closerUserId=${closerId}`,
    "manager",
  );
  assert.equal(johnOnly.status, 200);
  assert.ok(johnOnly.body.length >= 1);
  assert.ok(johnOnly.body.every((row: any) => row.closerUserId === closerId));
  const sample = johnOnly.body[0];
  assert.ok(sample.setterName);
  assert.ok(sample.closerName);
  assert.ok(sample.appointmentType);
  assert.ok(sample.calendarKind);
  assert.ok(sample.durationMinutes);
  assert.ok(sample.endsAt);
  assert.ok(sample.businessName);

  const setterOnly = await call(
    `/api/field/appointments?scope=team&setterUserId=${setterId}`,
    "manager",
  );
  assert.ok(setterOnly.body.every((row: any) => row.setterUserId === setterId));

  const audits = await call(
    "/api/field/appointments?scope=team&appointmentType=paid_audit_60m",
    "manager",
  );
  assert.ok(
    audits.body.every((row: any) => row.appointmentType === "paid_audit_60m"),
  );
});

test("reschedule onto an occupied Zoom slot returns 409", async () => {
  const list = await call(
    `/api/field/appointments?scope=team&status=scheduled&closerUserId=${closerId}&appointmentType=paid_audit_60m`,
    "manager",
  );
  const movable = list.body.find(
    (row: any) => row.scheduledAt === "2026-12-21T16:00:00.000Z" || new Date(row.scheduledAt).toISOString() === "2026-12-21T16:00:00.000Z",
  );
  assert.ok(movable, "expected back-to-back audit to reschedule");
  const patched = await call(
    `/api/field/appointments/${movable.id}`,
    "manager",
    "PATCH",
    { scheduledAt: "2026-12-21T15:00:00.000Z" },
  );
  assert.equal(patched.status, 409);
  assert.equal(patched.body.error, "conflict");
});
