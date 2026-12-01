import assert from "node:assert/strict";
import { test } from "node:test";
test("poll lease recovers after connection failure and releases after errors", async () => {
  // No connection is ever made: replace connect before invoking the real lease handler.
  process.env.DATABASE_URL = "postgresql://synthetic.invalid/unused";
  const { pool } = await import("@workspace/db");
  const { PostgresCalendarPollStore } =
    await import("../src/lib/repcard-poll-store");
  const original = pool.connect;
  let calls = 0,
    releases = 0;
  const fake = {
    query: async () => ({ rows: [{ locked: true }] }),
    release: () => {
      releases++;
    },
  };
  pool.connect = (async () => {
    calls++;
    if (calls === 1) throw new Error("Synthetic connection failure");
    return fake;
  }) as never;
  try {
    const store = new PostgresCalendarPollStore({
      resolveUser: async () => null,
      mapStatus: () => "unknown",
    });
    await assert.rejects(
      store.exclusive(async () => 42),
      /Synthetic/,
    );
    assert.equal(await store.exclusive(async () => 42), 42);
    await assert.rejects(
      store.exclusive(async () => {
        throw new Error("Synthetic handler failure");
      }),
      /Synthetic/,
    );
    assert.equal(await store.exclusive(async () => 43), 43);
    assert.equal(releases, 3);
  } finally {
    pool.connect = original;
    await pool.end();
  }
});
