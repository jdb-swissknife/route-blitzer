import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appointmentEndsAt,
  appointmentTypeFromStored,
  calendarKindForAppointmentType,
  resolveDurationMinutes,
  windowsOverlap,
} from "../src/lib/appointment-types";
import { calendarKind } from "../src/lib/callback-policy";

test("MindVault appointment types resolve to real durations", () => {
  assert.equal(
    resolveDurationMinutes({ appointmentType: "discovery_15m" }),
    15,
  );
  assert.equal(
    resolveDurationMinutes({ appointmentType: "paid_audit_60m" }),
    60,
  );
  assert.equal(
    resolveDurationMinutes({ appointmentType: "audit_followup_30m" }),
    30,
  );
  assert.equal(resolveDurationMinutes({ appointmentType: "callback" }), 15);
});

test("legacy HRN appointment and callback defaults stay 90 minutes", () => {
  assert.equal(resolveDurationMinutes({ calendarKind: "appointment" }), 90);
  assert.equal(resolveDurationMinutes({ calendarKind: "callback" }), 90);
  assert.equal(
    resolveDurationMinutes({ visitOutcome: "callback", calendarKind: null }),
    90,
  );
  assert.equal(
    resolveDurationMinutes({
      appointmentType: "paid_audit_60m",
      durationMinutes: 45,
    }),
    45,
  );
});

test("calendar_kind compatibility preserves HRN values and stores MindVault types", () => {
  assert.equal(calendarKindForAppointmentType(null, "book"), "appointment");
  assert.equal(calendarKindForAppointmentType(null, "callback"), "callback");
  assert.equal(
    calendarKindForAppointmentType("paid_audit_60m", "book"),
    "paid_audit_60m",
  );
  assert.equal(calendarKind("appointment", "book"), "appointment");
  assert.equal(calendarKind("callback", "callback"), "callback");
  assert.equal(calendarKind("paid_audit_60m", "book"), "appointment");
  assert.equal(
    appointmentTypeFromStored({ calendarKind: "paid_audit_60m" }),
    "paid_audit_60m",
  );
});

test("overlap is half-open so back-to-back Zoom slots are allowed", () => {
  const start = new Date("2026-12-21T15:00:00Z");
  const end = appointmentEndsAt(start, 60);
  const next = appointmentEndsAt(start, 60);
  assert.equal(windowsOverlap(start, end, next, appointmentEndsAt(next, 60)), false);
  assert.equal(
    windowsOverlap(
      start,
      end,
      new Date("2026-12-21T15:30:00Z"),
      new Date("2026-12-21T16:30:00Z"),
    ),
    true,
  );
  assert.equal(
    windowsOverlap(
      start,
      end,
      new Date("2026-12-21T14:30:00Z"),
      new Date("2026-12-21T15:15:00Z"),
    ),
    true,
  );
});
