import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeRepCardAppointment,
  RepCardPoller,
  type PollStore,
  type PollState,
  type ImportedAppointment,
} from "../src/lib/repcard-polling";
import { synthetic } from "./fixtures/repcard-appointments.synthetic";
class MemoryStore implements PollStore {
  state: PollState = {
    cursor: null,
    cyclesSinceFull: 0,
    nextAt: 0,
    failures: 0,
    authErrors: 0,
    stopped: false,
  };
  rows = new Map<number, { row: ImportedAppointment; missing: number }>();
  commits = 0;
  locked = false;
  async exclusive<T>(fn: () => Promise<T>) {
    if (this.locked) return null;
    this.locked = true;
    try {
      return await fn();
    } finally {
      this.locked = false;
    }
  }
  async load() {
    return { ...this.state };
  }
  async save(state: PollState) {
    this.state = { ...state };
  }
  async commit(
    rows: ImportedAppointment[],
    state: PollState,
    covering: boolean,
  ) {
    this.commits++;
    const ids = new Set(rows.map((r) => r.id));
    for (const row of rows) this.rows.set(row.id, { row, missing: 0 });
    if (covering)
      for (const [id, r] of this.rows) if (!ids.has(id)) r.missing++;
    this.state = { ...state };
  }
}
// Simulated protocol adapter, NOT evidence of RepCard's live pagination support.
const protocol = {
  verified: true,
  buildParams: ({
    page,
    cursor,
    full,
  }: {
    page: number;
    cursor: string | null;
    full: boolean;
  }) => ({
    page: String(page),
    ...(full ? {} : { updated_after: cursor ?? "" }),
  }),
  decode: (json: any) => ({
    rows: json.rows,
    nextPage: json.next ?? null,
    complete: json.complete === true,
    covering: json.covering === true,
  }),
};
function make(store: MemoryStore, replies: Array<Response>, opts = {}) {
  const calls: RequestInit[] = [];
  const poller = new RepCardPoller({
    store,
    protocol,
    readApiKey: async () => "synthetic-not-a-real-key",
    fetch: async (_url, init) => {
      calls.push(init!);
      const r = replies.shift();
      if (!r) throw new Error("Unexpected fetch");
      return r;
    },
    ...opts,
  });
  return { poller, calls };
}
const page = (rows: unknown[], extra = {}) =>
  new Response(
    JSON.stringify({ rows, complete: true, covering: true, ...extra }),
    { status: 200 },
  );
test("review 4: cap plus one pages resume durably with no false coverage or lost checkpoint rows", async () => {
  const store = new MemoryStore();
  store.rows.set(99, {
    row: normalizeRepCardAppointment({ ...synthetic(), id: 99 }),
    missing: 0,
  });
  const urls: string[] = [];
  const replies = [
    page([{ ...synthetic(), id: 1 }], { complete: false, next: 2 }),
    page([{ ...synthetic(), id: 2 }], { complete: false, next: 3 }),
    page([{ ...synthetic(), id: 3 }]),
  ];
  const options = {
    store,
    protocol,
    readApiKey: async () => "synthetic",
    maxRequestsPerCycle: 2,
    fetch: async (url: string) => {
      urls.push(url);
      return replies.shift()!;
    },
  };
  assert.equal(
    (await new RepCardPoller(options).cycle(100000))?.status,
    "request_cap",
  );
  assert.equal(store.commits, 0);
  assert.equal(store.state.cursor, null);
  assert.equal(store.rows.size, 1);
  assert.equal(store.rows.get(99)!.missing, 0);
  // A new worker must load the continuation, not restart at page one.
  assert.equal((await new RepCardPoller(options).cycle(200000))?.status, "ok");
  assert.deepEqual(
    urls.map((u) => new URL(u).searchParams.get("page")),
    ["1", "2", "3"],
  );
  assert.equal(store.commits, 1);
  assert.deepEqual([...store.rows.keys()], [99, 1, 2, 3]);
  assert.equal(store.rows.get(99)!.missing, 1);
  assert.ok([1, 2, 3].every((id) => store.rows.get(id)!.missing === 0));
  assert.equal(store.state.cursor, "2026-11-30T10:00:00.000Z");
});
test("GET only, cadence, bounded pagination and complete rescan cursor checkpoint", async () => {
  const store = new MemoryStore();
  const { poller, calls } = make(store, [
    page([synthetic()], { complete: false, next: 2 }),
    page([synthetic(true)]),
  ]);
  await poller.cycle(100000);
  assert.equal(store.rows.size, 2);
  assert.equal(store.state.cursor, "2026-11-30T10:00:00.000Z");
  assert.equal(calls.length, 2);
  assert.ok(
    calls.every(
      (c) =>
        c.method === "GET" &&
        c.redirect === "error" &&
        new Headers(c.headers).has("x-api-key"),
    ),
  );
  await poller.cycle(100001);
  assert.equal(calls.length, 2);
});
test("failed or partial rescans never advance cursor or missing counters", async () => {
  const store = new MemoryStore();
  const { poller } = make(
    store,
    [page([synthetic()]), page([], { complete: false, next: 2 })],
    { maxRequestsPerCycle: 1, fullRescanEvery: 1 },
  );
  await poller.cycle(100000);
  await poller.cycle(200000);
  assert.equal(store.commits, 1);
  assert.equal(store.rows.get(907246)!.missing, 0);
  assert.equal(store.state.cursor, "2026-11-30T10:00:00.000Z");
});
test("only complete covering rescans count absence; incremental polls never do", async () => {
  const store = new MemoryStore();
  const { poller } = make(
    store,
    [page([synthetic()]), page([], { covering: false }), page([])],
    { fullRescanEvery: 2 },
  );
  await poller.cycle(100000);
  await poller.cycle(200000);
  assert.equal(store.rows.get(907246)!.missing, 0);
  await poller.cycle(300000);
  assert.equal(store.rows.get(907246)!.missing, 1);
});
test("429 and 5xx back off; repeated auth errors stop without response bodies in errors", async () => {
  const store = new MemoryStore();
  const { poller, calls } = make(store, [
    new Response("secret body", {
      status: 429,
      headers: { "Retry-After": "180" },
    }),
    new Response("secret body", { status: 503 }),
    new Response("secret body", { status: 401 }),
    new Response("secret body", { status: 403 }),
    new Response("secret body", { status: 401 }),
  ]);
  const a = await poller.cycle(100000);
  assert.equal(store.state.nextAt, 280000);
  assert.ok(!JSON.stringify(a).includes("secret body"));
  await poller.cycle(280000);
  assert.ok(store.state.nextAt >= 400000);
  await poller.cycle(1000000);
  await poller.cycle(2000000);
  await poller.cycle(4000000);
  assert.equal(store.state.stopped, true);
  await poller.cycle(8000000);
  assert.equal(calls.length, 5);
});
test("unverified protocol refuses network instead of assuming a 200 proves filter support", async () => {
  const store = new MemoryStore();
  const { poller, calls } = make(store, [], {
    protocol: { ...protocol, verified: false },
  });
  await poller.cycle(100000);
  assert.equal(calls.length, 0);
  assert.equal(store.commits, 0);
});
test("failed atomic persistence never advances the durable high-water checkpoint", async () => {
  const store = new MemoryStore();
  store.commit = async () => {
    throw new Error("synthetic storage error");
  };
  const { poller } = make(store, [page([synthetic()])]);
  await poller.cycle(100000);
  assert.equal(store.state.cursor, null);
});
test("UTC wall-clock is never interpreted in timezone label; numeric calendar IDs only", () => {
  const appt = normalizeRepCardAppointment(synthetic());
  const cb = normalizeRepCardAppointment(synthetic(true));
  assert.equal(appt.startAt, "2026-12-01T14:00:00.000Z");
  assert.equal(appt.kind, "appointment");
  assert.equal(cb.kind, "callback");
  assert.match(
    new Date(appt.startAt).toLocaleString("en-US", {
      timeZone: appt.timezone,
      hour: "numeric",
      minute: "2-digit",
    }),
    /8:00 AM/,
  );
  assert.match(
    new Date(cb.startAt).toLocaleString("en-US", {
      timeZone: cb.timezone,
      hour: "numeric",
      minute: "2-digit",
    }),
    /9:00 AM/,
  );
  assert.equal(
    normalizeRepCardAppointment({
      ...synthetic(),
      calendarId: 99,
      title: "Team 1",
    }).kind,
    "unmapped",
  );
  assert.throws(() =>
    normalizeRepCardAppointment({
      ...synthetic(),
      startAt: "2026-02-30 14:00:00",
    }),
  );
});
