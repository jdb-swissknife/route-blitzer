import assert from "node:assert/strict";
import { before, after, test as nodeTest } from "node:test";
const isolated = process.env.DATABASE_URL?.includes("field_phase2_synthetic");
const test = isolated ? nodeTest : nodeTest.skip;
let pool: typeof import("@workspace/db").pool;
let setter: number, closer: number, manager: number, team: number;
let base: string, server: import("node:http").Server;
before(async () => {
  if (!isolated) return;
  pool = (await import("@workspace/db")).pool;
  team = (
    await (
      await import("../src/lib/blitz-campaigns")
    ).backfillRouteEricaCampaignFoundation()
  ).teamId;
  const users = (
    await pool.query(
      `insert into users(username,first_name,last_name,role) values('Review Setter','Review','Setter','rep'),('Review Closer','Review','Closer','rep'),('Review Manager','Review','Manager','manager') returning id`,
    )
  ).rows;
  [setter, closer, manager] = users.map((r) => r.id);
  for (const id of [setter, closer, manager])
    await pool.query(
      `insert into team_memberships(team_id,user_id,role,status)values($1,$2,$3,'active')`,
      [team, id, id === manager ? "manager" : "rep"],
    );
  const express = (await import("express")).default;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = Number(req.headers["x-user"] ?? manager);
    req.teamId = Number(req.headers["x-team"] ?? team);
    req.userRole =
      req.userId === setter || req.userId === closer ? "rep" : "manager";
    req.repName = String(req.headers["x-name"] ?? "Review Manager");
    next();
  });
  app.use((await import("../src/routes/appointments")).default);
  app.use((await import("../src/routes/callbacks")).default);
  app.use((await import("../src/routes/suggestions")).default);
  server = app.listen(0);
  await new Promise<void>((r) => server.once("listening", r));
  base =
    "http://127.0.0.1:" +
    (server.address() as import("node:net").AddressInfo).port;
});
after(async () => {
  if (server) await new Promise<void>((r) => server.close(() => r()));
  if (pool) await pool.end();
});
async function appointment(extra: Record<string, unknown> = {}) {
  const keys = [
    "created_by_user_id",
    "closer_user_id",
    "scheduled_at",
    "calendar_kind",
    "status",
    ...Object.keys(extra),
  ];
  const vals = [
    setter,
    closer,
    "2026-12-01T15:00:00Z",
    "appointment",
    "scheduled",
    ...Object.values(extra),
  ];
  // Explicit overrides without duplicate column names.
  const data = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
  return (
    await pool.query(
      `insert into appointments(${Object.keys(data).join(",")}) values(${Object.keys(
        data,
      )
        .map((_, i) => "$" + (i + 1))
        .join(",")}) returning id`,
      Object.values(data),
    )
  ).rows[0].id as number;
}
async function request(
  path: string,
  headers: Record<string, string> = {},
  body?: unknown,
) {
  const r = await fetch(base + path, {
    headers: { "content-type": "application/json", ...headers },
    method: body ? "PATCH" : "GET",
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, body: (await r.json()) as any };
}
async function secondTeam() {
  const workspace = (
    await pool.query("select workspace_id from teams where id=$1", [team])
  ).rows[0].workspace_id;
  const tid = (
    await pool.query(
      `insert into teams(workspace_id,name,slug)values($1,'Review second','review-second') on conflict(workspace_id,slug) do update set name=excluded.name returning id`,
      [workspace],
    )
  ).rows[0].id;
  return tid as number;
}
test("review 2: converted native callback reschedule stays real with original setter", async () => {
  const n = (
    await pool.query(
      `insert into neighborhoods(name,city,zip,latitude,longitude)values('Review Native','Test','00000',33,-82)returning id`,
    )
  ).rows[0].id;
  const v = (
    await pool.query(
      `insert into home_visits(neighborhood_id,rep_user_id,outcome,next_action_date)values($1,$2,'callback','2026-12-01T15:00:00Z') returning id`,
      [n, setter],
    )
  ).rows[0].id;
  const response = await fetch(base + "/callbacks/" + v + "/book", {
    method: "POST",
    headers: { "content-type": "application/json", "x-user": String(setter) },
    body: JSON.stringify({
      closerUserId: closer,
      scheduledAt: "2026-12-01T15:00:00Z",
    }),
  });
  assert.equal(response.status, 200);
  const id = ((await response.json()) as any).appointment.id;
  const r = await request(
    "/appointments/" + id,
    {},
    { status: "rescheduled", rescheduleTo: "2026-12-01T16:00:00Z" },
  );
  assert.equal(r.status, 200);
  const next = r.body.rescheduledTo.id;
  assert.ok(
    (await request("/appointments?scope=team")).body.some(
      (a: any) => a.id === next,
    ),
  );
  assert.equal(
    (await request("/appointments/" + next + "/attribution")).body.setter.id,
    setter,
  );
  assert.equal(
    (
      await pool.query("select calendar_kind from appointments where id=$1", [
        next,
      ])
    ).rows[0].calendar_kind,
    "appointment",
  );
});
test("review 2: second-team imported reschedule retains provider link, team, setter and reminder recipient", async () => {
  const tid = await secondTeam();
  for (const uid of [setter, closer, manager])
    await pool.query(
      `insert into team_memberships(team_id,user_id,role,status)values($1,$2,$3,'active') on conflict do nothing`,
      [tid, uid, uid === manager ? "manager" : "rep"],
    );
  const { PostgresCalendarPollStore } =
    await import("../src/lib/repcard-poll-store");
  const { normalizeRepCardAppointment, initialPollState } =
    await import("../src/lib/repcard-polling");
  const { synthetic } =
    await import("./fixtures/repcard-appointments.synthetic");
  const store = new PostgresCalendarPollStore({
    resolveUser: async (identity) => ({
      userId: identity.id === 214749 ? setter : closer,
      teamId: tid,
    }),
    mapStatus: () => "scheduled",
  });
  const payload = {
    ...synthetic(),
    id: 771,
    status: "scheduled",
    closer: { id: 9 },
    closerId: 9,
  };
  const commit = () =>
    store.exclusive(() =>
      store.commit(
        [normalizeRepCardAppointment(payload)],
        initialPollState(),
        false,
      ),
    );
  await commit();
  const id = (
    await pool.query(
      "select appointment_id from field_calendar_imports where repcard_id=771",
    )
  ).rows[0].appointment_id;
  const headers = { "x-team": String(tid) };
  const r = await request("/appointments/" + id, headers, {
    status: "rescheduled",
    rescheduleTo: "2026-12-01T16:00:00Z",
  });
  assert.equal(r.status, 200);
  const next = r.body.rescheduledTo.id;
  const replay = await request("/appointments/" + id, headers, {
    status: "rescheduled",
    rescheduleTo: "2026-12-01T16:00:00Z",
  });
  assert.equal(
    replay.body.rescheduledTo.id,
    next,
    "identical retry reuses successor",
  );
  const concurrent = await Promise.all(
    Array.from({ length: 4 }, () =>
      request("/appointments/" + id, headers, {
        status: "rescheduled",
        rescheduleTo: "2026-12-01T16:00:00Z",
      }),
    ),
  );
  assert.deepEqual(
    concurrent.map((r) => r.body.rescheduledTo.id),
    [next, next, next, next],
  );
  const changed = await request("/appointments/" + id, headers, {
    status: "rescheduled",
    rescheduleTo: "2026-12-01T17:00:00Z",
  });
  assert.equal(
    changed.status,
    409,
    "new target must reschedule the successor instead",
  );
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from appointments where location_address is not distinct from (select location_address from appointments where id=$1)",
        [id],
      )
    ).rows[0].n,
    2,
  );
  assert.ok(
    (await request("/appointments?scope=team", headers)).body.some(
      (a: any) => a.id === next,
    ),
  );
  assert.ok(
    !(await request("/appointments?scope=team")).body.some(
      (a: any) => a.id === next,
    ),
  );
  assert.equal(
    (await request("/appointments/" + next + "/attribution", headers)).body
      .setter.id,
    setter,
  );
  assert.equal((await request("/appointments/" + next)).status, 404);
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  await runCalendarAgent(new Date("2026-12-01T15:30:00Z"));
  assert.equal(
    (
      await pool.query(
        `select rep_name from agent_suggestions where type='calendar_reminder' and data->>'appointmentId'=$1 and status='unread'`,
        [String(next)],
      )
    ).rows[0].rep_name,
    "Review Closer",
  );
  assert.ok(
    !(await request("/suggestions")).body.some(
      (s: any) => s.data?.appointmentId === next,
    ),
    "wrong-team reminder list stays private",
  );
  await commit();
  payload.notes = "Provider note after local reschedule";
  payload.updatedAt = "2026-11-30 12:00:00";
  await commit();
  assert.equal(
    (await pool.query("select status from appointments where id=$1", [id]))
      .rows[0].status,
    "rescheduled",
  );
  assert.equal(
    (
      await pool.query(
        "select appointment_id from field_calendar_imports where repcard_id=771",
      )
    ).rows[0].appointment_id,
    id,
  );
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from appointments where id in ($1,$2)",
        [id, next],
      )
    ).rows[0].n,
    2,
  );
});
test("review 3: both agent alert paths route imported and native campaign appointments only to owning-team manager", async () => {
  const tid = await secondTeam();
  await pool.query(
    "delete from team_memberships where team_id=$1 and user_id=$2",
    [tid, manager],
  );
  const m = (
    await pool.query(
      `insert into users(username,first_name,last_name,role)values('Review Second Manager','Review','Second','manager')returning id`,
    )
  ).rows[0].id;
  await pool.query(
    `insert into team_memberships(team_id,user_id,role,status)values($1,$2,'manager','active')`,
    [tid, m],
  );
  const imported = (
    await pool.query(
      "select appointment_id from field_calendar_imports where repcard_id=771",
    )
  ).rows[0].appointment_id;
  await pool.query(
    `update appointments set status='scheduled',closer_user_id=null,scheduled_at='2026-12-01T17:00:00Z' where id=$1`,
    [imported],
  );
  const w = (
    await pool.query("select workspace_id from teams where id=$1", [tid])
  ).rows[0].workspace_id;
  const campaign = (
    await pool.query(
      `insert into blitz_campaigns(workspace_id,team_id,market_slug,name,slug,start_date,end_date)values($1,$2,'synthetic','Review','review','2026-12-01','2026-12-02')returning id`,
      [w, tid],
    )
  ).rows[0].id;
  const n = (
    await pool.query(
      `insert into neighborhoods(name,city,zip,latitude,longitude)values('Review Scope','Test','00000',33,-82)returning id`,
    )
  ).rows[0].id;
  const v = (
    await pool.query(
      `insert into home_visits(neighborhood_id,rep_user_id,outcome,blitz_campaign_id)values($1,$2,'appointment',$3)returning id`,
      [n, setter, campaign],
    )
  ).rows[0].id;
  const native = await appointment({
    home_visit_id: v,
    closer_user_id: null,
    scheduled_at: "2026-12-01T17:00:00Z",
  });
  for (const id of [imported, native])
    for (const kind of ["unassigned", "noshow"])
      await pool.query(
        `insert into agent_suggestions(type,title,body,rep_name,dedupe_key,data)values('calendar_alert','Old misroute','Old private body','Review Manager',$1,$2::jsonb) on conflict(dedupe_key) do update set rep_name=excluded.rep_name`,
        ["calendar-" + kind + ":" + id, JSON.stringify({ appointmentId: id })],
      );
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  await runCalendarAgent(new Date("2026-12-01T16:30:00Z"));
  for (const id of [imported, native]) {
    const cards = (
      await pool.query(
        `select rep_name from agent_suggestions where dedupe_key=$1`,
        ["calendar-unassigned:" + id],
      )
    ).rows;
    assert.deepEqual(
      cards.map((r) => r.rep_name),
      ["Review Second Manager"],
    );
  }
  await runCalendarAgent(new Date("2026-12-01T20:00:00Z"));
  for (const id of [imported, native])
    assert.equal(
      (
        await pool.query(
          "select rep_name from agent_suggestions where dedupe_key=$1",
          ["calendar-noshow:" + id],
        )
      ).rows[0].rep_name,
      "Review Second Manager",
    );
});
test("review 3: list and SSE reject misrouted appointment cards even when recipient belongs to viewer team", async () => {
  const tid = await secondTeam();
  const imported = (
    await pool.query(
      "select appointment_id from field_calendar_imports where repcard_id=771",
    )
  ).rows[0].appointment_id;
  const native = (
    await pool.query(
      `select a.id from appointments a join home_visits v on a.home_visit_id=v.id where v.blitz_campaign_id=(select id from blitz_campaigns where slug='review')`,
    )
  ).rows[0].id;
  const { suggestionBus } = await import("../src/lib/suggestion-bus");
  const cards: Array<{
    id: number;
    type: string;
    title: string;
    body: string;
    rep_name: string;
    data: unknown;
  }> = [];
  for (const id of [imported, native])
    for (const alertType of ["noshow", "unassigned"])
      cards.push(
        (
          await pool.query(
            `insert into agent_suggestions(type,title,body,rep_name,data)values('calendar_alert','Private review','Secret address','Review Manager',$1::jsonb)returning *`,
            [JSON.stringify({ appointmentId: id, alertType })],
          )
        ).rows[0],
      );
  const list = await request("/suggestions");
  const secondManager = (
    await pool.query(
      `select id from users where username='Review Second Manager'`,
    )
  ).rows[0].id;
  const ownHeaders = {
    "x-team": String(tid),
    "x-user": String(secondManager),
    "x-name": "Review Second Manager",
  };
  const ownCards = (await request("/suggestions", ownHeaders)).body.filter(
    (c: any) =>
      ["unassigned", "noshow"].includes(c.data?.alertType) &&
      [imported, native].includes(c.data?.appointmentId),
  );
  assert.equal(ownCards.length, 4);
  const ownController = new AbortController();
  const ownResponse = await fetch(base + "/suggestions/stream", {
    headers: ownHeaders,
    signal: ownController.signal,
  });
  const ownReader = ownResponse.body!.getReader();
  await ownReader.read();
  const controller = new AbortController();
  const r = await fetch(base + "/suggestions/stream", {
    signal: controller.signal,
  });
  const reader = r.body!.getReader();
  await reader.read();
  try {
    const collected: string[] = [];
    const ownCollected: string[] = [];
    const ownReceive = (async () => {
      while (true) {
        const c = await ownReader.read();
        if (c.done) break;
        const text = new TextDecoder().decode(c.value);
        ownCollected.push(text);
        if (text.includes("review-own-marker")) break;
      }
    })();
    const receive = (async () => {
      while (true) {
        const c = await reader.read();
        if (c.done) break;
        const text = new TextDecoder().decode(c.value);
        collected.push(text);
        if (text.includes("review-stream-marker")) break;
      }
    })();
    for (const c of cards)
      suggestionBus.publish({
        id: c.id,
        type: c.type,
        title: c.title,
        body: c.body,
        repName: c.rep_name,
        data: c.data,
      } as any);
    for (const c of ownCards) suggestionBus.publish(c);
    // Wait until asynchronous appointment checks settle, then a same-team marker
    // establishes that the stream is live rather than silently disconnected.
    await new Promise((r) => setTimeout(r, 100));
    suggestionBus.publish({
      id: 999999,
      type: "coaching",
      title: "review-stream-marker",
      repName: "Review Manager",
      data: {},
    } as any);
    suggestionBus.publish({
      id: 999998,
      type: "coaching",
      title: "review-own-marker",
      repName: "Review Second Manager",
      data: {},
    } as any);
    await Promise.race([
      Promise.all([receive, ownReceive]),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("SSE marker timeout")), 2000),
      ),
    ]);
    const delivered = ownCollected
      .join("")
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => JSON.parse(l.slice(6)));
    for (const c of ownCards) assert.ok(delivered.some((d) => d.id === c.id));
    assert.deepEqual(
      {
        listLeaked: list.body.some((s: any) =>
          cards.some((c) => c.id === s.id),
        ),
        streamLeaked: collected.join("").includes("Secret address"),
      },
      { listLeaked: false, streamLeaked: false },
    );
    assert.equal(
      (await request("/suggestions/" + cards[0].id, {}, { status: "read" }))
        .status,
      404,
    );
  } finally {
    controller.abort();
    ownController.abort();
    await reader.cancel().catch(() => {});
    await ownReader.cancel().catch(() => {});
  }
});
test("review 1: native list payload has null timezone and is captured for real detail rendering", async () => {
  const id = await appointment();
  const response = await fetch(base + "/appointments?scope=team");
  assert.equal(response.status, 200);
  const row = ((await response.json()) as any[]).find((r) => r.id === id);
  assert.equal(row.timezone, null);
  await (
    await import("node:fs/promises")
  ).writeFile(
    "/home/ubuntu/field-baseline-20261130/evidence/phase2/native-handler-payload.json",
    JSON.stringify(row),
  );
  await pool.query(`update appointments set status='cancelled' where id=$1`, [
    id,
  ]);
});
test("review 6: time and recipient round trips reactivate only invalidated reminders, unchanged polls never refire", async () => {
  const id = await appointment();
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  const { suggestionBus } = await import("../src/lib/suggestion-bus");
  let published = 0;
  const unsub = suggestionBus.subscribe((s) => {
    if ((s.data as any)?.appointmentId === id && s.type === "calendar_reminder")
      published++;
  });
  const run = () => runCalendarAgent(new Date("2026-12-01T14:45:00Z"));
  try {
    await run();
    await run();
    assert.equal(published, 1);
    await pool.query(
      `update appointments set scheduled_at='2026-12-01T15:10:00Z' where id=$1`,
      [id],
    );
    await run();
    await pool.query(
      `update appointments set scheduled_at='2026-12-01T15:00:00Z' where id=$1`,
      [id],
    );
    await run();
    let cards = (
      await pool.query(
        `select * from agent_suggestions where type='calendar_reminder' and status in ('unread','read') and data->>'appointmentId'=$1`,
        [String(id)],
      )
    ).rows;
    assert.equal(cards.length, 1);
    assert.equal(cards[0].data.scheduledAt, "2026-12-01T15:00:00.000Z");
    assert.equal(published, 3);
    await pool.query("update appointments set closer_user_id=$2 where id=$1", [
      id,
      setter,
    ]);
    await run();
    await pool.query("update appointments set closer_user_id=$2 where id=$1", [
      id,
      closer,
    ]);
    await run();
    await run();
    cards = (
      await pool.query(
        `select * from agent_suggestions where type='calendar_reminder' and status in ('unread','read') and data->>'appointmentId'=$1`,
        [String(id)],
      )
    ).rows;
    assert.equal(cards.length, 1);
    assert.equal(cards[0].rep_name, "Review Closer");
    assert.equal(published, 5);
  } finally {
    unsub();
    await pool.query(`update appointments set status='cancelled' where id=$1`, [
      id,
    ]);
  }
});
test("review 4: capped scan and failed continuation survive real Postgres worker replacement without duplicate projections", async () => {
  const { PostgresCalendarPollStore } =
    await import("../src/lib/repcard-poll-store");
  const { RepCardPoller, initialPollState, normalizeRepCardAppointment } =
    await import("../src/lib/repcard-polling");
  const { synthetic } =
    await import("./fixtures/repcard-appointments.synthetic");
  const mapping = {
    resolveUser: async () => ({ userId: setter, teamId: team }),
    mapStatus: () => "scheduled",
  };
  const seed = new PostgresCalendarPollStore(mapping);
  await seed.exclusive(() =>
    seed.commit(
      [normalizeRepCardAppointment({ ...synthetic(), id: 880000 })],
      initialPollState(),
      false,
    ),
  );
  const urls: number[] = [];
  let failThird = true;
  const worker = () =>
    new RepCardPoller({
      store: new PostgresCalendarPollStore(mapping),
      readApiKey: async () => "synthetic-only",
      maxRequestsPerCycle: 2,
      fullRescanEvery: 1,
      protocol: {
        verified: true,
        buildParams: ({ page }) => ({ page: String(page) }),
        decode: (raw: any) => raw,
      },
      fetch: async (url) => {
        const page = Number(new URL(url).searchParams.get("page"));
        urls.push(page);
        if (page === 3 && failThird) {
          failThird = false;
          return new Response("synthetic retry", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            rows: [{ ...synthetic(), id: 880000 + page }],
            nextPage: page === 3 ? null : page + 1,
            complete: page === 3,
            covering: true,
          }),
        );
      },
    });
  assert.equal((await worker().cycle(100000))?.status, "request_cap");
  let state = await new PostgresCalendarPollStore(mapping).load();
  assert.equal(state.pending?.page, 3);
  assert.equal(state.pending?.rows.length, 2);
  assert.equal(state.cursor, null);
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from field_calendar_imports where repcard_id between 880001 and 880003",
      )
    ).rows[0].n,
    0,
  );
  assert.equal((await worker().cycle(200000))?.status, "http_error");
  state = await new PostgresCalendarPollStore(mapping).load();
  assert.equal(state.pending?.page, 3);
  assert.equal(state.cursor, null);
  assert.equal(
    (
      await pool.query(
        "select missing_polls from field_calendar_imports where repcard_id=880000",
      )
    ).rows[0].missing_polls,
    0,
  );
  assert.equal((await worker().cycle(300000))?.status, "ok");
  state = await new PostgresCalendarPollStore(mapping).load();
  assert.equal(state.pending, undefined);
  assert.equal(state.cursor, "2026-11-30T10:00:00.000Z");
  assert.equal(
    (
      await pool.query(
        "select missing_polls from field_calendar_imports where repcard_id=880000",
      )
    ).rows[0].missing_polls,
    1,
  );
  assert.equal((await worker().cycle(400000))?.status, "request_cap");
  assert.equal((await worker().cycle(500000))?.status, "ok");
  assert.deepEqual(urls, [1, 2, 3, 3, 1, 2, 3]);
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from appointments where id in (select appointment_id from field_calendar_imports where repcard_id between 880001 and 880003)",
      )
    ).rows[0].n,
    3,
  );
});

test("review 6: imported time and closer round trips reactivate once while unchanged provider polls and user dismissal do not refire", async () => {
  const { PostgresCalendarPollStore } =
    await import("../src/lib/repcard-poll-store");
  const { initialPollState, normalizeRepCardAppointment } =
    await import("../src/lib/repcard-polling");
  const { synthetic } =
    await import("./fixtures/repcard-appointments.synthetic");
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  const { suggestionBus } = await import("../src/lib/suggestion-bus");
  const store = new PostgresCalendarPollStore({
    resolveUser: async (identity) => ({
      userId: identity.id === 9 ? closer : setter,
      teamId: team,
    }),
    mapStatus: () => "scheduled",
  });
  let payload = {
    ...synthetic(),
    id: 880010,
    startAt: "2026-12-01 15:00:00",
    endAt: "2026-12-01 16:00:00",
    status: "scheduled",
    closer: { id: 9, fullName: "Synthetic Closer" },
    closerId: 9,
  };
  const commit = () =>
    store.exclusive(() =>
      store.commit(
        [normalizeRepCardAppointment(payload)],
        initialPollState(),
        false,
      ),
    );
  await commit();
  const id = (
    await pool.query(
      "select appointment_id from field_calendar_imports where repcard_id=880010",
    )
  ).rows[0].appointment_id;
  let published = 0;
  const unsubscribe = suggestionBus.subscribe((s) => {
    if ((s.data as any)?.appointmentId === id && s.type === "calendar_reminder")
      published++;
  });
  const run = () => runCalendarAgent(new Date("2026-12-01T14:45:00Z"));
  try {
    await run();
    await commit();
    await run();
    assert.equal(published, 1);
    payload = {
      ...payload,
      startAt: "2026-12-01 15:10:00",
      updatedAt: "2026-11-30 11:00:00",
    };
    await commit();
    await run();
    payload = {
      ...payload,
      startAt: "2026-12-01 15:00:00",
      updatedAt: "2026-11-30 12:00:00",
    };
    await commit();
    await run();
    payload = {
      ...payload,
      closer: { id: 10, fullName: "Synthetic Setter" },
      closerId: 10,
      updatedAt: "2026-11-30 13:00:00",
    };
    await commit();
    await run();
    payload = {
      ...payload,
      closer: { id: 9, fullName: "Synthetic Closer" },
      closerId: 9,
      updatedAt: "2026-11-30 14:00:00",
    };
    await commit();
    await run();
    await commit();
    await run();
    assert.equal(published, 5);
    const cards = (
      await pool.query(
        "select * from agent_suggestions where type='calendar_reminder' and status in ('unread','read') and data->>'appointmentId'=$1",
        [String(id)],
      )
    ).rows;
    assert.equal(cards.length, 1);
    assert.equal(cards[0].rep_name, "Review Closer");
    assert.equal(cards[0].data.scheduledAt, "2026-12-01T15:00:00.000Z");
    await pool.query(
      "update agent_suggestions set status='dismissed',dismissed_at=now() where id=$1",
      [cards[0].id],
    );
    await commit();
    await run();
    assert.equal(published, 5);
  } finally {
    unsubscribe();
  }
});

test("rereview 1: concurrent initial reschedules preserve one imported successor and link failure rolls back", async () => {
  const tid = await secondTeam();
  await pool.query(
    "insert into team_memberships(team_id,user_id,role,status)values($1,$2,'manager','active') on conflict(team_id,user_id) do update set status='active'",
    [tid, manager],
  );
  const id = await appointment({
    location_address: "Concurrent private import",
  });
  await pool.query(
    "insert into field_calendar_imports(repcard_id,appointment_id,team_id,calendar_id,kind,payload,fingerprint,timezone)values(991000,$1,$2,1,'appointment','{}','synthetic','UTC')",
    [id, tid],
  );
  const body = { status: "rescheduled", rescheduleTo: "2026-12-01T16:00:00Z" };
  const replies = await Promise.all(
    Array.from({ length: 8 }, () =>
      request("/appointments/" + id, { "x-team": String(tid) }, body),
    ),
  );
  assert.ok(replies.every((r) => r.status === 200));
  const next = replies[0].body.rescheduledTo.id;
  assert.ok(replies.every((r) => r.body.rescheduledTo.id === next));
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from appointments where location_address='Concurrent private import'",
      )
    ).rows[0].n,
    2,
  );
  assert.equal(
    (
      await pool.query(
        "select rescheduled_to_appointment_id from appointments where id=$1",
        [id],
      )
    ).rows[0].rescheduled_to_appointment_id,
    next,
  );
  assert.equal((await request("/appointments/" + next)).status, 404);
  assert.ok(
    !(await request("/appointments?scope=team")).body.some(
      (r: any) => r.id === next,
    ),
  );
  const fail = await appointment({ location_address: "Rollback synthetic" });
  const before = (
    await pool.query(
      "select count(*)::int n from appointment_assignment_events",
    )
  ).rows[0].n;
  await pool.query(
    `create function rereview_fail_link() returns trigger language plpgsql as $$ begin if new.id=${fail} and new.rescheduled_to_appointment_id is not null then raise exception 'synthetic link failure'; end if; return new; end $$; create trigger rereview_fail_link before update on appointments for each row execute function rereview_fail_link()`,
  );
  try {
    const response = await fetch(base + "/appointments/" + fail, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 500);
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from appointments where location_address='Rollback synthetic'",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (await pool.query("select status from appointments where id=$1", [fail]))
        .rows[0].status,
      "scheduled",
    );
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from appointment_assignment_events",
        )
      ).rows[0].n,
      before,
    );
  } finally {
    await pool.query(
      "drop trigger rereview_fail_link on appointments; drop function rereview_fail_link()",
    );
  }
});

test("rereview 4: team leader with global rep gets both alerts and closer delivery survives no manager", async () => {
  const tid = await secondTeam();
  await pool.query(
    "update team_memberships set status='inactive' where team_id=$1 and role in ('manager','leader')",
    [tid],
  );
  const leader = (
    await pool.query(
      "insert into users(username,first_name,last_name,role)values('Review Leader','Review','Leader','rep')returning id",
    )
  ).rows[0].id;
  await pool.query(
    "insert into team_memberships(team_id,user_id,role,status)values($1,$2,'leader','active'),($1,$3,'rep','active') on conflict(team_id,user_id) do update set status='active'",
    [tid, leader, closer],
  );
  const ids: number[] = [];
  for (const assigned of [false, true]) {
    const id = await appointment({
      closer_user_id: assigned ? closer : null,
      location_address: "Leader private",
      scheduled_at: "2026-12-01T15:00:00Z",
    });
    ids.push(id);
    await pool.query(
      "insert into field_calendar_imports(repcard_id,appointment_id,team_id,calendar_id,kind,payload,fingerprint,timezone)values($1,$2,$3,1,'appointment','{}','synthetic','UTC')",
      [990000 + id, id, tid],
    );
  }
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  await runCalendarAgent(new Date("2026-12-01T14:30:00Z"));
  const recipients = async (key: string) =>
    (
      await pool.query(
        "select rep_name from agent_suggestions where dedupe_key=$1",
        [key],
      )
    ).rows.map((r) => r.rep_name);
  assert.deepEqual(await recipients("calendar-unassigned:" + ids[0]), [
    "Review Leader",
  ]);
  await runCalendarAgent(new Date("2026-12-01T18:00:00Z"));
  for (const id of ids)
    assert.deepEqual(await recipients("calendar-noshow:" + id), [
      "Review Leader",
    ]);
  assert.deepEqual(await recipients("calendar-noshow:" + ids[1] + ":closer"), [
    "Review Closer",
  ]);
  assert.ok(
    !(await request("/suggestions")).body.some((s: any) =>
      ids.includes(s.data?.appointmentId),
    ),
  );
  await pool.query(
    "update team_memberships set status='inactive' where team_id=$1 and user_id=$2",
    [tid, leader],
  );
  await pool.query("delete from agent_suggestions where dedupe_key=$1", [
    "calendar-noshow:" + ids[1] + ":closer",
  ]);
  await runCalendarAgent(new Date("2026-12-01T18:00:00Z"));
  assert.deepEqual(await recipients("calendar-noshow:" + ids[1] + ":closer"), [
    "Review Closer",
  ]);
});

test("rereview 3: HTTP time and recipient round trips invalidate between checks without reviving user dismissal", async () => {
  const id = await appointment();
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  const run = () => runCalendarAgent(new Date("2026-12-01T14:45:00Z"));
  const card = async () =>
    (
      await pool.query(
        "select * from agent_suggestions where type='calendar_reminder' and data->>'appointmentId'=$1",
        [String(id)],
      )
    ).rows[0];
  await run();
  for (const changes of [
    [
      { scheduledAt: "2026-12-01T15:10:00Z" },
      { scheduledAt: "2026-12-01T15:00:00Z" },
    ],
    [{ closerUserId: setter }, { closerUserId: closer }],
  ]) {
    for (const body of changes)
      assert.equal(
        (await request("/appointments/" + id, {}, body)).status,
        200,
      );
    assert.equal(
      (await card()).status,
      "dismissed",
      "write-time invalidation survives A-B-A without a check",
    );
    assert.equal((await card()).data.scheduleInvalidated, true);
    await run();
    assert.equal((await card()).status, "unread");
    assert.equal((await card()).data.scheduleInvalidated, undefined);
  }
  const c = await card();
  await pool.query(
    "update agent_suggestions set status='dismissed',dismissed_at=now() where id=$1",
    [c.id],
  );
  await request(
    "/appointments/" + id,
    {},
    {
      scheduledAt: "2026-12-01T15:00:00Z",
      closerUserId: closer,
      notes: "unchanged key",
    },
  );
  await run();
  assert.equal((await card()).status, "dismissed");
  await request(
    "/appointments/" + id,
    {},
    { scheduledAt: "2026-12-01T15:10:00Z" },
  );
  await request(
    "/appointments/" + id,
    {},
    { scheduledAt: "2026-12-01T15:00:00Z" },
  );
  await run();
  assert.equal(
    (await card()).status,
    "dismissed",
    "explicit dismissal must survive return",
  );
  await pool.query("update appointments set status='cancelled' where id=$1", [
    id,
  ]);
});

test("rereview 2: callback creator cannot manufacture a real appointment through generic PATCH", async () => {
  const id = await appointment({
    calendar_kind: "callback",
    closer_user_id: null,
    location_address: "Private callback only",
  });
  const beforeCounts = (
    await request("/appointments/attention-count?scope=team")
  ).body;
  const before = (await pool.query("select count(*)::int n from appointments"))
    .rows[0].n;
  const r = await request(
    "/appointments/" + id,
    { "x-user": String(setter) },
    { status: "rescheduled", rescheduleTo: "2026-12-01T16:00:00Z" },
  );
  assert.equal(r.status, 403);
  assert.equal(
    (await pool.query("select count(*)::int n from appointments")).rows[0].n,
    before,
  );
  assert.equal(
    (await pool.query("select status from appointments where id=$1", [id]))
      .rows[0].status,
    "scheduled",
  );
  const managerAttempt = await request(
    "/appointments/" + id,
    {},
    { status: "rescheduled", rescheduleTo: "2026-12-01T16:00:00Z" },
  );
  assert.equal(
    managerAttempt.status,
    404,
    "callback remains private even to team manager",
  );
  const afterCounts = (
    await request("/appointments/attention-count?scope=team")
  ).body;
  delete beforeCounts.asOf;
  delete afterCounts.asOf;
  assert.deepEqual(afterCounts, beforeCounts);
  assert.ok(
    !(await request("/appointments?scope=team")).body.some(
      (a: any) => a.locationAddress === "Private callback only",
    ),
  );
  const { runCalendarAgent } = await import("../src/lib/calendar-agent");
  await runCalendarAgent(new Date("2026-12-01T14:45:00Z"));
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from agent_suggestions where type='calendar_alert' and data->>'appointmentId'=$1",
        [String(id)],
      )
    ).rows[0].n,
    0,
  );
});

test("review 5: historical same-user split and split to self-gen retain history with exactly one active credit", async () => {
  const { ensureDealForClosedWon } =
    await import("../src/lib/deal-attribution");
  for (const sameUser of [true, false]) {
    const id = await appointment({ status: "closed_won" });
    const n = (
      await pool.query(
        `insert into neighborhoods(name,city,zip,latitude,longitude)values('Review','Test','00000',33,-82) returning id`,
      )
    ).rows[0].id;
    const v = (
      await pool.query(
        `insert into home_visits(neighborhood_id,rep_user_id,outcome)values($1,$2,'appointment') returning id`,
        [n, setter],
      )
    ).rows[0].id;
    await pool.query("update appointments set home_visit_id=$2 where id=$1", [
      id,
      v,
    ]);
    const deal = (
      await pool.query(
        `insert into deals(originating_appointment_id)values($1)returning id`,
        [id],
      )
    ).rows[0].id;
    await pool.query(
      `insert into deal_participants(deal_id,user_id,role)values($1,$2,'setter'),($1,$3,'closer')`,
      [deal, setter, sameUser ? setter : closer],
    );
    await ensureDealForClosedWon({
      appointmentId: id,
      actualCloserUserId: setter,
    });
    await ensureDealForClosedWon({
      appointmentId: id,
      actualCloserUserId: setter,
    });
    const rows = (
      await pool.query("select * from deal_participants where deal_id=$1", [
        deal,
      ])
    ).rows;
    assert.deepEqual(
      rows
        .filter((r) => !r.ended_at)
        .map((r) => ({
          user: r.user_id,
          role: r.role,
          credit: r.credit_percent,
        })),
      [{ user: setter, role: "self_gen", credit: 100 }],
    );
    assert.equal(rows.filter((r) => r.ended_at).length, 2);
  }
});

// Observe an actual PostgreSQL lock wait, not an elapsed-time assumption.
async function waitForBlocked(blocker: number) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const r = await pool.query(
      "select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid)) and datname=current_database()",
      [blocker],
    );
    if (r.rowCount) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("Expected database lock barrier was not reached");
}

test("concurrency 1: reassignment before lock rejects stale closer outcomes without side effects", async () => {
  for (const body of [
    { status: "rescheduled", rescheduleTo: "2026-12-01T16:00:00Z" },
    { status: "closed_won", dealValueCents: 10000 },
  ]) {
    const id = await appointment({
      location_address: "Authority barrier " + body.status,
    });
    const before = (
      await pool.query(
        "select (select count(*) from appointments)::int appointments, (select count(*) from job_stages)::int stages, (select count(*) from deals)::int deals, (select count(*) from appointment_assignment_events)::int events",
      )
    ).rows[0];
    const c = await pool.connect();
    let pending: ReturnType<typeof request> | undefined;
    try {
      await c.query("begin");
      await c.query("update appointments set closer_user_id=$2 where id=$1", [
        id,
        setter,
      ]);
      pending = request(
        "/appointments/" + id,
        { "x-user": String(closer) },
        body,
      );
      await waitForBlocked(c.processID);
      await c.query("commit");
      const response = await pending;
      assert.equal(
        response.status,
        404,
        "former closer loses appointment access at lock acquisition",
      );
      const row = (
        await pool.query(
          "select status,rescheduled_to_appointment_id,closer_user_id,deal_value_cents from appointments where id=$1",
          [id],
        )
      ).rows[0];
      assert.equal(row.status, "scheduled");
      assert.equal(row.rescheduled_to_appointment_id, null);
      assert.equal(row.closer_user_id, setter);
      assert.equal(String(row.deal_value_cents), "0");
      assert.deepEqual(
        (
          await pool.query(
            "select (select count(*) from appointments)::int appointments, (select count(*) from job_stages)::int stages, (select count(*) from deals)::int deals, (select count(*) from appointment_assignment_events)::int events",
          )
        ).rows[0],
        before,
      );
    } finally {
      await c.query("rollback");
      c.release();
      await pending?.catch(() => {});
    }
  }
});

// Pause only after the real native PATCH SELECT FOR UPDATE has completed.
// SQL, transaction and row locks remain real; no query results are fabricated.
async function holdNextNativeLock() {
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  let reached!: (pid: number) => void;
  const locked = new Promise<number>((r) => {
    reached = r;
  });
  const original = pool.connect;
  (pool as any).connect = async function () {
    const client = await original.call(pool);
    const query = client.query;
    (client as any).query = function (...args: any[]) {
      const text = typeof args[0] === "string" ? args[0] : args[0]?.text;
      const result = (query as any).apply(client, args);
      if (/from "appointments".*for update/s.test(text ?? "")) {
        (client as any).query = query;
        (pool as any).connect = original;
        return result.then(async (value: any) => {
          reached(client.processID);
          await gate;
          return value;
        });
      }
      return result;
    };
    return client;
  };
  return {
    locked,
    release,
    restore: () => {
      (pool as any).connect = original;
      release();
    },
  };
}

test("concurrency 2: waiting provider poll cannot reactivate native reschedule predecessor", async () => {
  const { PostgresCalendarPollStore } =
    await import("../src/lib/repcard-poll-store");
  const { initialPollState, normalizeRepCardAppointment } =
    await import("../src/lib/repcard-polling");
  const { synthetic } =
    await import("./fixtures/repcard-appointments.synthetic");
  const store = new PostgresCalendarPollStore({
    resolveUser: async (identity) => ({
      userId: identity.id === 9 ? closer : setter,
      teamId: team,
    }),
    mapStatus: () => "scheduled",
  });
  const payload = {
    ...synthetic(),
    id: 880020,
    appointmentLocation: "Unique concurrency 880020",
    status: "scheduled",
    closer: { id: 9 },
    closerId: 9,
    startAt: "2026-12-01 15:00:00",
    endAt: "2026-12-01 16:00:00",
  };
  const commit = () =>
    store.exclusive(() =>
      store.commit(
        [normalizeRepCardAppointment(payload)],
        initialPollState(),
        false,
      ),
    );
  await commit();
  const id = (
    await pool.query(
      "select appointment_id from field_calendar_imports where repcard_id=880020",
    )
  ).rows[0].appointment_id;
  const barrier = await holdNextNativeLock();
  let native: ReturnType<typeof request> | undefined;
  let polling: ReturnType<typeof commit> | undefined;
  try {
    native = request(
      "/appointments/" + id,
      {},
      { status: "rescheduled", rescheduleTo: "2026-12-01T16:00:00Z" },
    );
    const pid = await barrier.locked;
    payload.notes = "Changed provider note while reschedule holds lock";
    polling = commit();
    await waitForBlocked(pid);
    barrier.release();
    const response = await native;
    assert.equal(response.status, 200);
    await polling;
    const next = response.body.rescheduledTo.id;
    const attentionBefore = (
      await request("/appointments/attention-count?scope=team")
    ).body;
    delete attentionBefore.asOf;
    const rows = (
      await pool.query(
        "select id,status,rescheduled_to_appointment_id from appointments where id in ($1,$2) order by id",
        [id, next],
      )
    ).rows;
    assert.equal(
      rows[0].status,
      "rescheduled",
      "poll must derive status after acquiring predecessor lock",
    );
    assert.equal(rows[0].rescheduled_to_appointment_id, next);
    assert.equal(rows[1].status, "scheduled");
    const list = (await request("/appointments?scope=team")).body.filter(
      (a: any) => [id, next].includes(a.id) && a.status === "scheduled",
    );
    assert.deepEqual(
      list.map((a: any) => a.id),
      [next],
    );
    const { runCalendarAgent } = await import("../src/lib/calendar-agent");
    await runCalendarAgent(new Date("2026-12-01T15:45:00Z"));
    await commit();
    await runCalendarAgent(new Date("2026-12-01T15:45:00Z"));
    const attentionAfter = (
      await request("/appointments/attention-count?scope=team")
    ).body;
    delete attentionAfter.asOf;
    assert.deepEqual(
      attentionAfter,
      attentionBefore,
      "re-poll adds no count entries",
    );
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from agent_suggestions where type='calendar_reminder' and status in ('read','unread') and data->>'appointmentId'=any($1::text[])",
          [[String(id), String(next)]],
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from appointments where location_address=(select location_address from appointments where id=$1)",
          [id],
        )
      ).rows[0].n,
      2,
    );
  } finally {
    barrier.restore();
    await native?.catch(() => {});
    await polling?.catch(() => {});
  }
});

test("concurrency authority: locked callback classification and manager membership fail closed", async () => {
  for (const change of ["callback", "membership", "role"] as const) {
    const id = await appointment({ created_by_user_id: manager });
    const c = await pool.connect();
    let pending: ReturnType<typeof request> | undefined;
    try {
      await c.query("begin");
      await c.query("select id from appointments where id=$1 for update", [id]);
      if (change === "callback")
        await c.query(
          "update appointments set calendar_kind='callback' where id=$1",
          [id],
        );
      if (change === "membership")
        await c.query(
          "update team_memberships set status='inactive' where team_id=$1 and user_id=$2",
          [team, manager],
        );
      if (change === "role")
        await c.query(
          "update team_memberships set role='rep' where team_id=$1 and user_id=$2",
          [team, manager],
        );
      pending = request(
        "/appointments/" + id,
        {},
        { status: "rescheduled", rescheduleTo: "2026-12-01T16:00:00Z" },
      );
      await waitForBlocked(c.processID);
      await c.query("commit");
      assert.equal(
        (await pending).status,
        change === "callback" ? 409 : change === "membership" ? 404 : 403,
      );
      const row = (
        await pool.query(
          "select status,rescheduled_to_appointment_id from appointments where id=$1",
          [id],
        )
      ).rows[0];
      assert.equal(row.status, "scheduled");
      assert.equal(row.rescheduled_to_appointment_id, null);
    } finally {
      await c.query("rollback");
      c.release();
      await pending?.catch(() => {});
      await pool.query(
        "update team_memberships set status='active',role='manager' where team_id=$1 and user_id=$2",
        [team, manager],
      );
    }
  }
});

test("concurrency conversion: import-first locking preserves a local callback booking during changed poll", async () => {
  const { PostgresCalendarPollStore } =
    await import("../src/lib/repcard-poll-store");
  const { initialPollState, normalizeRepCardAppointment } =
    await import("../src/lib/repcard-polling");
  const { synthetic } =
    await import("./fixtures/repcard-appointments.synthetic");
  const store = new PostgresCalendarPollStore({
    resolveUser: async (identity) => ({
      userId: identity.id === 9 ? closer : setter,
      teamId: team,
    }),
    mapStatus: () => "scheduled",
  });
  const payload = {
    ...synthetic(true),
    id: 880021,
    status: "scheduled",
    startAt: "2026-12-01 15:00:00",
    endAt: "2026-12-01 16:00:00",
  };
  const commit = () =>
    store.exclusive(() =>
      store.commit(
        [normalizeRepCardAppointment(payload)],
        initialPollState(),
        false,
      ),
    );
  await commit();
  const id = (
    await pool.query(
      "select appointment_id from field_calendar_imports where repcard_id=880021",
    )
  ).rows[0].appointment_id;
  assert.equal(
    (
      await pool.query("select calendar_kind from appointments where id=$1", [
        id,
      ])
    ).rows[0].calendar_kind,
    "callback",
  );
  const c = await pool.connect();
  let booking: Promise<Response> | undefined,
    polling: ReturnType<typeof commit> | undefined;
  try {
    await c.query("begin");
    await c.query(
      "select * from field_calendar_imports where repcard_id=880021 for update",
    );
    booking = fetch(base + "/callbacks/appointment/" + id + "/book", {
      method: "POST",
      headers: { "content-type": "application/json", "x-user": String(setter) },
      body: JSON.stringify({
        closerUserId: closer,
        scheduledAt: "2026-12-01T16:00:00Z",
      }),
    });
    await waitForBlocked(c.processID);
    payload.notes = "Concurrent provider note";
    polling = commit();
    // Both operations must be queued on the import before releasing it.
    const deadline = Date.now() + 10000;
    while (true) {
      const n = (
        await pool.query(
          "select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and datname=current_database() and query ilike '%field_calendar_imports%'",
        )
      ).rows[0].n;
      if (n === 2) break;
      assert.ok(
        Date.now() < deadline,
        "conversion and poll reached import lock queue",
      );
      await new Promise((r) => setTimeout(r, 5));
    }
    await c.query("commit");
    assert.equal((await booking).status, 200);
    await polling;
    const row = (
      await pool.query(
        "select a.*,i.locally_booked from appointments a join field_calendar_imports i on i.appointment_id=a.id where a.id=$1",
        [id],
      )
    ).rows[0];
    assert.equal(row.calendar_kind, "appointment");
    assert.equal(row.locally_booked, true);
    assert.equal(row.closer_user_id, closer);
    assert.equal(row.scheduled_at.toISOString(), "2026-12-01T16:00:00.000Z");
    await commit();
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from appointment_assignment_events where appointment_id=$1 and reason='callback_converted'",
          [id],
        )
      ).rows[0].n,
      1,
    );
  } finally {
    await c.query("rollback");
    c.release();
    await booking?.catch(() => {});
    await polling?.catch(() => {});
  }
});
