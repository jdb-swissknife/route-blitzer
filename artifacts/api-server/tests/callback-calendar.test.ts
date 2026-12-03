import assert from "node:assert/strict";
import { before, after, test as nodeTest } from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
// Refuse accidental connected database execution. Runner owns an unpublished socket.
const isolated = process.env.DATABASE_URL?.includes("field_phase2_synthetic");
const test = isolated ? nodeTest : nodeTest.skip;
let server: Server, base: string, pool: typeof import("@workspace/db").pool;
let setter: number,
  other: number,
  manager: number,
  visit: number,
  rawVisit: number,
  appt: number,
  team: number;
let cookies: Record<string, string> = {};
async function call(path: string, who = "setter", body?: unknown) {
  const r = await fetch(base + "/api" + path, {
    method: body ? "POST" : "GET",
    headers: { cookie: cookies[who], "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, body: (await r.json()) as any };
}
before(async () => {
  if (!isolated) return;
  process.env.SESSION_SECRET = "synthetic-phase2-test-only";
  const d = await import("@workspace/db");
  pool = d.pool;
  const { hashPassword } = await import("../src/lib/password");
  team = (
    await (
      await import("../src/lib/blitz-campaigns")
    ).backfillRouteEricaCampaignFoundation()
  ).teamId;
  const users = (
    await pool.query(
      `insert into users(username,first_name,last_name,role,password_hash,must_reset) values ('P2 Setter','P2','Setter','rep',$1,false),('P2 Other','P2','Other','rep',$1,false),('P2 Manager','P2','Manager','manager',$1,false) returning id`,
      [hashPassword("Synthetic-password-123!")],
    )
  ).rows;
  [setter, other, manager] = users.map((x) => x.id);
  for (const [i, id] of [setter, other, manager].entries())
    await pool.query(
      `insert into team_memberships(team_id,user_id,role,status) values($1,$2,$3,'active')`,
      [team, id, i === 2 ? "manager" : "rep"],
    );
  const n = (
    await pool.query(
      `insert into neighborhoods(name,city,zip,latitude,longitude) values('P2 synthetic','Test','00000',33,-82) returning id`,
    )
  ).rows[0].id;
  const vs = (
    await pool.query(
      `insert into home_visits(neighborhood_id,rep_user_id,outcome,contact_name,street_address,notes,next_action_date) values($1,$2,'callback','Synthetic A','1 Fiction Lane','Door notes','2026-12-01T15:00:00Z'),($1,$2,'callback','Synthetic B','2 Fiction Lane','Visit only','2026-12-01T15:00:00Z') returning id`,
      [n, setter],
    )
  ).rows;
  [visit, rawVisit] = vs.map((x) => x.id);
  appt = (
    await pool.query(
      `insert into appointments(home_visit_id,closer_user_id,scheduled_at,created_by_user_id) values($1,$2,'2026-12-01T15:00:00Z',$3) returning id`,
      [visit, other, setter],
    )
  ).rows[0].id;
  const app = (await import("../src/app")).default;
  server = app.listen(0);
  await new Promise<void>((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  for (const [key, name] of Object.entries({
    setter: "P2 Setter",
    other: "P2 Other",
    manager: "P2 Manager",
  })) {
    const r = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: name,
        password: "Synthetic-password-123!",
      }),
    });
    assert.equal(r.status, 200);
    cookies[key] = r.headers.get("set-cookie")!;
  }
});
after(async () => {
  if (server) await new Promise<void>((r) => server.close(() => r()));
  if (pool) await pool.end();
});
test("own callback list includes legacy and visit-only, never teammates or manager overlay", async () => {
  const r = await call("/callbacks");
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.body.map((x: any) => x.visitId).sort(),
    [visit, rawVisit].sort(),
  );
  for (const who of ["other", "manager"])
    assert.deepEqual((await call("/callbacks", who)).body, []);
  assert.equal(
    (
      await pool.query("select calendar_kind from appointments where id=$1", [
        appt,
      ])
    ).rows[0].calendar_kind,
    null,
  );
});
test("team appointment grid and attention/unassigned counts exclude callbacks", async () => {
  assert.deepEqual(
    (await call("/appointments?scope=team", "manager")).body,
    [],
  );
  assert.equal(
    (await call("/appointments/attention-count?scope=team", "manager")).body
      .needsAttention,
    0,
  );
  assert.equal(
    (await call("/appointments/unassigned-count", "manager")).body.count,
    0,
  );
  assert.equal((await call("/appointments/" + appt, "manager")).status, 404);
  assert.equal((await call("/appointments/" + appt, "other")).status, 404);
});
test("callback reminder is setter-only and identical checks do not refire", async () => {
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  await runCalendarAgent(new Date("2026-12-01T14:30:00Z"));
  const rows = (
    await pool.query(
      `select rep_name from agent_suggestions where type='calendar_reminder' and status='unread'`,
    )
  ).rows;
  assert.deepEqual(
    rows.map((x) => x.rep_name),
    ["P2 Setter", "P2 Setter"],
  );
  assert.equal(
    (await call("/suggestions?status=unread", "manager")).body.filter(
      (r: any) => r.type === "calendar_reminder",
    ).length,
    0,
  );
  assert.equal(
    (await call("/suggestions?status=unread", "other")).body.filter(
      (r: any) => r.type === "calendar_reminder",
    ).length,
    0,
  );
  let publishes = 0;
  const { suggestionBus } = await import("../src/lib/suggestion-bus");
  const unsub = suggestionBus.subscribe(() => {
    publishes++;
  });
  await runCalendarAgent(new Date("2026-12-01T14:31:00Z"));
  unsub();
  assert.equal(publishes, 0);
});
test("conversion refuses nonowner; preserves original setter and retries one booking", async () => {
  const body = { closerUserId: other, scheduledAt: "2026-12-01T16:00:00Z" };
  assert.equal(
    (await call("/callbacks/" + visit + "/book", "manager", body)).status,
    404,
  );
  const r = await call("/callbacks/" + visit + "/book", "setter", body);
  assert.equal(r.status, 200);
  assert.equal(r.body.appointment.id, appt);
  assert.equal(
    (await call("/callbacks/" + visit + "/book", "setter", body)).body
      .appointment.id,
    appt,
  );
  const row = (
    await pool.query(
      "select rep_user_id,outcome from home_visits where id=$1",
      [visit],
    )
  ).rows[0];
  assert.equal(row.rep_user_id, setter);
  assert.equal(row.outcome, "callback");
  assert.equal((await call("/callbacks")).body.length, 1);
  assert.equal(
    (await call("/appointments?scope=team", "manager")).body.length,
    1,
  );
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from appointments where home_visit_id=$1",
        [visit],
      )
    ).rows[0].n,
    1,
  );
});
test("self-gen conversion closes with a distinct single unsplit participant", async () => {
  const r = await call("/callbacks/" + rawVisit + "/book", "setter", {
    closerUserId: setter,
    scheduledAt: "2026-12-01T17:00:00Z",
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.credit, [
    { userId: setter, role: "self_gen", creditPercent: 100 },
  ]);
  await pool.query(`update appointments set status='closed_won' where id=$1`, [
    r.body.appointment.id,
  ]);
  const { ensureDealForClosedWon } =
    await import("../src/lib/deal-attribution");
  await ensureDealForClosedWon({
    appointmentId: r.body.appointment.id,
    actualCloserUserId: setter,
  });
  const rows = (
    await pool.query(
      `select user_id,role,credit_percent from deal_participants`,
    )
  ).rows;
  assert.deepEqual(rows, [
    { user_id: setter, role: "self_gen", credit_percent: 100 },
  ]);
});
test("native callbacks return no zone and land on their ET day near UTC midnight; setter reminder text is ET", async () => {
  const { calendarDateKey, calendarTimeLabel } =
    await import("../../sales-outreach/src/lib/calendar-display");
  const n = (
    await pool.query(
      `insert into neighborhoods(name,city,zip,latitude,longitude) values('P2 ET synthetic','Test','00000',33,-82) returning id`,
    )
  ).rows[0].id;
  // 7:00 PM ET Dec 2, 11:30 PM ET Dec 2, 12:30 AM ET Dec 3 (all UTC Dec 3).
  const instants = [
    "2026-12-03T00:00:00.000Z",
    "2026-12-03T04:30:00.000Z",
    "2026-12-03T05:30:00.000Z",
  ];
  const ids: number[] = [];
  for (const [i, at] of instants.entries())
    ids.push(
      (
        await pool.query(
          `insert into home_visits(neighborhood_id,rep_user_id,outcome,contact_name,street_address,notes,next_action_date) values($1,$2,'callback',$3,'9 Fiction Lane','ET edge',$4) returning id`,
          [n, setter, "Synthetic ET " + i, at],
        )
      ).rows[0].id,
    );
  const listed = (await call("/callbacks")).body.filter((r: any) =>
    ids.includes(r.visitId),
  );
  assert.equal(listed.length, 3);
  const byVisit = new Map(listed.map((r: any) => [r.visitId, r]));
  for (const [i, [key, label]] of [
    ["2026-12-02", "7:00 PM ET"],
    ["2026-12-02", "11:30 PM ET"],
    ["2026-12-03", "12:30 AM ET"],
  ].entries()) {
    const row: any = byVisit.get(ids[i]);
    assert.equal(row.timezone, null);
    assert.equal(row.scheduledAt, instants[i]);
    assert.equal(calendarDateKey(row.scheduledAt), key);
    assert.equal(calendarTimeLabel(row.scheduledAt), label);
  }
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  const bodyFor = async (visitId: number) =>
    (
      await pool.query(
        `select body,rep_name from agent_suggestions where type='calendar_reminder' and data->>'callbackVisitId'=$1`,
        [String(visitId)],
      )
    ).rows;
  // Reminder lead is 30 minutes.
  await runCalendarAgent(new Date("2026-12-02T23:40:00Z"));
  const sevenPm = await bodyFor(ids[0]);
  assert.equal(sevenPm.length, 1);
  assert.equal(sevenPm[0].rep_name, "P2 Setter");
  assert.match(sevenPm[0].body, /Wed, Dec 2, 7:00 PM ET/);
  assert.doesNotMatch(sevenPm[0].body, /UTC|GMT/);
  await runCalendarAgent(new Date("2026-12-03T05:10:00Z"));
  const halfPastMidnight = await bodyFor(ids[2]);
  assert.equal(halfPastMidnight.length, 1);
  assert.match(halfPastMidnight[0].body, /Thu, Dec 3, 12:30 AM ET/);
  assert.doesNotMatch(halfPastMidnight[0].body, /UTC|GMT/);
});
