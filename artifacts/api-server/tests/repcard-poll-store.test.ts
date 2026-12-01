import assert from "node:assert/strict";
import { before, after, test as nodeTest } from "node:test";
import {
  normalizeRepCardAppointment,
  initialPollState,
} from "../src/lib/repcard-polling";
import type { PostgresCalendarPollStore as StoreType } from "../src/lib/repcard-poll-store";
import { synthetic } from "./fixtures/repcard-appointments.synthetic";
const isolated = process.env.DATABASE_URL?.includes("field_phase2_synthetic");
const test = isolated ? nodeTest : nodeTest.skip;
let PostgresCalendarPollStore: typeof import("../src/lib/repcard-poll-store").PostgresCalendarPollStore;
let pool: typeof import("@workspace/db").pool,
  store: StoreType,
  setter: number,
  closer: number,
  team: number;
before(async () => {
  if (!isolated) return;
  PostgresCalendarPollStore = (await import("../src/lib/repcard-poll-store"))
    .PostgresCalendarPollStore;
  pool = (await import("@workspace/db")).pool;
  team = (
    await (
      await import("../src/lib/blitz-campaigns")
    ).backfillRouteEricaCampaignFoundation()
  ).teamId;
  const users = (
    await pool.query(
      `insert into users(username,first_name,last_name,role) values('Poll Setter','Poll','Setter','rep'),('Poll Closer','Poll','Closer','rep') returning id`,
    )
  ).rows;
  [setter, closer] = users.map((r) => r.id);
  for (const id of [setter, closer])
    await pool.query(
      `insert into team_memberships(team_id,user_id,role,status)values($1,$2,'rep','active')`,
      [team, id],
    );
  // Explicit synthetic mapping adapter, not a claim that Hrn Temp is mapped in Field.
  store = new PostgresCalendarPollStore({
    resolveUser: async (identity) =>
      identity.id === 214749
        ? { userId: setter, teamId: team }
        : identity.id === 9
          ? { userId: closer, teamId: team }
          : null,
    mapStatus: (value) => (value === "scheduled" ? "scheduled" : "unknown"),
    missingAfter: 2,
  });
});
after(async () => {
  if (pool) await pool.end();
});
const commit = async (rows: unknown[], covering = false) =>
  store.exclusive(() =>
    store.commit(
      rows.map((r) => normalizeRepCardAppointment(r)),
      initialPollState(),
      covering,
    ),
  );
test("mapped callback and appointment materialize separately; identical repoll preserves one row each", async () => {
  await commit([synthetic(), synthetic(true)]);
  await commit([synthetic(), synthetic(true)]);
  const rows = (
    await pool.query(
      `select calendar_kind,scheduled_at,created_by_user_id from appointments order by scheduled_at`,
    )
  ).rows;
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => r.calendar_kind),
    ["appointment", "callback"],
  );
  assert.equal(rows[0].scheduled_at.toISOString(), "2026-12-01T14:00:00.000Z");
  assert.ok(rows.every((r) => r.created_by_user_id === setter));
});
test("synthetic examples flow through the real callback and team list handlers without cross-view leakage", async () => {
  const express = (await import("express")).default;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = Number(req.headers["x-synthetic-user"] ?? setter);
    req.userRole = "manager";
    req.teamId = Number(req.headers["x-synthetic-team"] ?? team);
    next();
  });
  app.use((await import("../src/routes/callbacks")).default);
  app.use((await import("../src/routes/appointments")).default);
  const server = app.listen(0);
  await new Promise<void>((r) => server.once("listening", r));
  const base =
    "http://127.0.0.1:" +
    (server.address() as import("node:net").AddressInfo).port;
  try {
    const callbacks = (await (
      await fetch(base + "/callbacks")
    ).json()) as any[];
    const appointments = (await (
      await fetch(base + "/appointments?scope=team")
    ).json()) as any[];
    assert.equal(callbacks.length, 1);
    assert.equal(appointments.length, 1);
    assert.equal(callbacks[0].scheduledAt, "2026-12-01T15:00:00.000Z");
    assert.equal(callbacks[0].timezone, "America/Chicago");
    assert.equal(appointments[0].scheduledAt, "2026-12-01T14:00:00.000Z");
    assert.equal(appointments[0].selfGen, true);
    assert.deepEqual(
      await (
        await fetch(base + "/callbacks", {
          headers: { "x-synthetic-user": String(closer) },
        })
      ).json(),
      [],
    );
    assert.deepEqual(
      await (
        await fetch(base + "/appointments?scope=team", {
          headers: { "x-synthetic-team": "999999" },
        })
      ).json(),
      [],
    );
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});
test("unknown calendar and users retained flagged but never guessed or materialized", async () => {
  await commit([
    { ...synthetic(), id: 800001, calendarId: 999 },
    { ...synthetic(), id: 800002, setter: { id: 999 }, userId: 999 },
  ]);
  const rows = (
    await pool.query(
      `select appointment_id,flags from field_calendar_imports where repcard_id in (800001,800002) order by repcard_id`,
    )
  ).rows;
  assert.ok(rows.every((r) => r.appointment_id === null));
  assert.ok(rows[0].flags.includes("unmapped_calendar"));
  assert.ok(rows[1].flags.includes("unmapped_setter"));
});
test("time/closer/calendar/status/outcome updates preserve identity and dismiss stale reminders", async () => {
  await commit([{ ...synthetic(true), status: "scheduled" }]);
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  await runCalendarAgent(new Date("2026-12-01T14:30:00Z"));
  const before = (
    await pool.query(
      "select appointment_id from field_calendar_imports where repcard_id=907257",
    )
  ).rows[0].appointment_id;
  await commit([
    {
      ...synthetic(true),
      calendarId: 37398,
      closer: { id: 9 },
      closerId: 9,
      startAt: "2026-12-01 16:00:00",
      endAt: "2026-12-01 16:30:00",
      status: "scheduled",
      outcome: "synthetic_outcome",
      updatedAt: "2026-11-30 11:00:00",
    },
  ]);
  const a = (
    await pool.query("select * from appointments where id=$1", [before])
  ).rows[0];
  assert.equal(a.calendar_kind, "appointment");
  assert.equal(a.closer_user_id, closer);
  assert.equal(a.created_by_user_id, setter);
  assert.equal(a.scheduled_at.toISOString(), "2026-12-01T16:00:00.000Z");
  assert.equal(
    (
      await pool.query(
        `select count(*)::int n from agent_suggestions where status='unread' and data->>'appointmentId'=$1`,
        [String(before)],
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await pool.query(
        "select payload from field_calendar_imports where repcard_id=907257",
      )
    ).rows[0].payload.outcome,
    "synthetic_outcome",
  );
});
test("only covering rescans increment missing count; absent appointments are retained for review", async () => {
  await commit([], false);
  await commit([], true);
  let row = (
    await pool.query(
      "select * from field_calendar_imports where repcard_id=907246",
    )
  ).rows[0];
  assert.equal(row.missing_polls, 1);
  assert.equal(row.needs_review, false);
  await commit([], true);
  row = (
    await pool.query(
      "select * from field_calendar_imports where repcard_id=907246",
    )
  ).rows[0];
  assert.equal(row.needs_review, true);
  assert.ok(row.appointment_id);
  assert.equal(
    (await pool.query("select count(*)::int n from appointments")).rows[0].n,
    2,
  );
});
test("poll state survives repository instances and concurrent workers cannot share the lease", async () => {
  const state = {
    ...initialPollState(),
    cursor: "2026-11-30T11:00:00.000Z",
    nextAt: 100000,
  };
  await store.exclusive(() => store.save(state));
  assert.deepEqual(await store.load(), state);
  const other = new PostgresCalendarPollStore({
    resolveUser: async () => null,
    mapStatus: () => "unknown",
  });
  let entered = false;
  await store.exclusive(async () => {
    assert.equal(
      await other.exclusive(async () => {
        entered = true;
      }),
      null,
    );
  });
  assert.equal(entered, false);
});
