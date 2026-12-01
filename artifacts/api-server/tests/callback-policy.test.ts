import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calendarKind,
  callbackOwner,
  creditFor,
  reminderPlan,
} from "../src/lib/callback-policy";

test("legacy dated callback appointments are projected without rewriting storage", () => {
  assert.equal(calendarKind(null, "callback"), "callback");
  assert.equal(calendarKind(null, "book"), "appointment");
  assert.equal(calendarKind("appointment", "callback"), "appointment");
  assert.equal(callbackOwner({ setterUserId: 7, createdByUserId: 9 }), 7);
  assert.equal(callbackOwner({ setterUserId: null, createdByUserId: 9 }), 9);
});

test("callbacks remind only setter and real appointments only their assigned closer at 30 minutes", () => {
  const row = {
    kind: "callback" as const,
    setterUserId: 7,
    closerUserId: 8,
    status: "scheduled",
    scheduledAt: new Date("2026-12-01T15:00:00Z"),
  };
  assert.deepEqual(reminderPlan(row), {
    userId: 7,
    role: "setter",
    dueAt: new Date("2026-12-01T14:30:00Z"),
  });
  assert.deepEqual(reminderPlan({ ...row, kind: "appointment" }), {
    userId: 8,
    role: "closer",
    dueAt: new Date("2026-12-01T14:30:00Z"),
  });
  for (const status of ["cancelled", "completed", "unknown", "lost"])
    assert.equal(reminderPlan({ ...row, status }), null);
  assert.equal(reminderPlan({ ...row, kind: "unmapped" }), null);
  assert.equal(
    reminderPlan({ ...row, kind: "appointment", closerUserId: null }),
    null,
  );
});

test("same setter/closer has one self-gen role and 100 percent unsplit credit", () => {
  assert.deepEqual(creditFor(7, 7), [
    { userId: 7, role: "self_gen", creditPercent: 100 },
  ]);
  assert.deepEqual(creditFor(7, 8), [
    { userId: 7, role: "setter", creditPercent: null },
    { userId: 8, role: "closer", creditPercent: null },
  ]);
});
