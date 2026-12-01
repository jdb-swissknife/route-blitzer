import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarDateKey,
  calendarHour,
  calendarTimeLabel,
} from "../../sales-outreach/src/lib/calendar-display";
test("production calendar display places UTC 14:00 and 15:00 at 8 and 9am CT", () => {
  for (const [iso, hour] of [
    ["2026-12-01T14:00:00Z", 8],
    ["2026-12-01T15:00:00Z", 9],
  ] as const) {
    assert.equal(calendarHour(iso, "America/Chicago"), hour);
    assert.equal(calendarDateKey(iso, "America/Chicago"), "2026-12-01");
    assert.match(
      calendarTimeLabel(iso, "America/Chicago"),
      new RegExp(hour + ":00 AM"),
    );
  }
  assert.equal(
    calendarDateKey("2026-12-01T02:00:00Z", "America/Chicago"),
    "2026-11-30",
  );
});
