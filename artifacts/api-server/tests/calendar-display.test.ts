import { test } from "node:test";
import assert from "node:assert/strict";
import { format, startOfWeek } from "date-fns";
import {
  calendarDateKey,
  calendarDateLabel,
  calendarHour,
  calendarTimeLabel,
  dateFromKey,
  fieldDateTimeLocal,
  fieldDateTimeLocalToIso,
  fieldDayAppointments,
  fieldDayCounts,
  fieldDayStartIso,
  fieldInputParts,
  fieldInputToIso,
  FIELD_CALENDAR_TIMEZONE,
} from "../../sales-outreach/src/lib/calendar-display";
import { normalizeRepCardAppointment } from "../src/lib/repcard-polling";
import {
  fieldDayAndHour,
  formatFieldDateTime,
} from "../src/lib/field-timezone";

// The Field calendar is fixed to ET. Every assertion below must hold no matter
// where the browser or server runs, so each test runs under non-ET zones.
const NON_ET_ZONES = [
  "Asia/Tokyo",
  "America/Los_Angeles",
  "Pacific/Kiritimati",
  "UTC",
];
function inEachNonEtZone(fn: () => void) {
  const original = process.env.TZ;
  try {
    for (const zone of NON_ET_ZONES) {
      process.env.TZ = zone;
      // Prove the process really is in the non-ET zone for this iteration.
      assert.notEqual(
        new Date("2026-12-02T12:00:00Z").getTimezoneOffset(),
        300,
        zone,
      );
      fn();
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}

test("calendar display defaults to fixed ET, not the provider or browser zone", () => {
  assert.equal(FIELD_CALENDAR_TIMEZONE, "America/New_York");
  inEachNonEtZone(() => {
    for (const [iso, hour, label] of [
      ["2026-12-01T14:00:00Z", 9, "9:00 AM ET"],
      ["2026-12-01T15:00:00Z", 10, "10:00 AM ET"],
    ] as const) {
      assert.equal(calendarHour(iso), hour);
      assert.equal(calendarDateKey(iso), "2026-12-01");
      assert.equal(calendarTimeLabel(iso), label);
    }
    // An explicit zone is still honoured by the low-level helpers.
    assert.equal(calendarHour("2026-12-01T14:00:00Z", "America/Chicago"), 8);
    assert.equal(calendarDateKey("2026-12-01T02:00:00Z"), "2026-11-30");
  });
});

test("native callbacks at 7pm ET and around UTC midnight land on their ET day", () => {
  inEachNonEtZone(() => {
    for (const [iso, key, label] of [
      // 7:00 PM ET Wed Dec 2 is 00:00 UTC Dec 3; UTC bucketing put it on Dec 3.
      ["2026-12-03T00:00:00.000Z", "2026-12-02", "7:00 PM ET"],
      ["2026-12-03T04:30:00.000Z", "2026-12-02", "11:30 PM ET"],
      ["2026-12-03T05:30:00.000Z", "2026-12-03", "12:30 AM ET"],
    ] as const) {
      assert.equal(calendarDateKey(iso), key, iso);
      assert.equal(calendarTimeLabel(iso), label, iso);
    }
  });
});

test("team grid uses ET even when the first appointment carries another zone", () => {
  const rows = [
    // First row deliberately labelled with a non-ET provider zone.
    {
      id: 1,
      scheduledAt: "2026-12-03T00:00:00.000Z",
      status: "scheduled",
      timezone: "America/Los_Angeles",
    },
    {
      id: 2,
      scheduledAt: "2026-12-02T18:00:00.000Z",
      status: "scheduled",
      timezone: "America/Chicago",
    },
    {
      id: 3,
      scheduledAt: "2026-12-03T05:30:00.000Z",
      status: "scheduled",
      timezone: null,
    },
    {
      id: 4,
      scheduledAt: "2026-12-02T20:00:00.000Z",
      status: "cancelled",
      timezone: null,
    },
  ];
  inEachNonEtZone(() => {
    const dec2 = fieldDayAppointments(rows, "2026-12-02");
    assert.deepEqual(
      dec2.map((r) => r.id),
      [2, 1],
    );
    assert.deepEqual(
      dec2.map((r) => calendarHour(r.scheduledAt)),
      [13, 19],
    );
    assert.deepEqual(
      fieldDayAppointments(rows, "2026-12-03").map((r) => r.id),
      [3],
    );
    assert.deepEqual(Object.fromEntries(fieldDayCounts(rows)), {
      "2026-12-02": 2,
      "2026-12-03": 1,
    });
  });
});

test("booking inputs read and write ET regardless of the browser timezone", () => {
  inEachNonEtZone(() => {
    const iso = fieldInputToIso("2026-12-02", "19:00");
    assert.equal(iso, "2026-12-03T00:00:00.000Z");
    assert.deepEqual(fieldInputParts(iso), {
      date: "2026-12-02",
      time: "19:00",
    });
    assert.equal(fieldDateTimeLocal(iso), "2026-12-02T19:00");
    assert.equal(fieldDateTimeLocalToIso(fieldDateTimeLocal(iso)), iso);
    for (const value of [
      "2026-12-02T23:30",
      "2026-12-03T00:30",
      "2026-07-04T09:15",
    ])
      assert.equal(fieldDateTimeLocal(fieldDateTimeLocalToIso(value)), value);
    // Week/day carriers keep their ET calendar date in any browser zone.
    assert.equal(format(dateFromKey("2026-12-02"), "yyyy-MM-dd"), "2026-12-02");
    assert.equal(
      format(startOfWeek(dateFromKey("2026-12-02")), "yyyy-MM-dd"),
      "2026-11-29",
    );
    assert.equal(dateFromKey("2026-12-02").getDay(), 3);
    // Fetch window starts at ET midnight.
    assert.equal(fieldDayStartIso("2026-12-02"), "2026-12-02T05:00:00.000Z");
  });
});

test("RepCard startAt '2026-12-02 18:00:00' is UTC and shows as 1:00 PM ET on Dec 2", () => {
  inEachNonEtZone(() => {
    const row = normalizeRepCardAppointment({
      id: 1,
      calendarId: 37398,
      startAt: "2026-12-02 18:00:00",
      startAtTimezone: "America/Chicago",
    });
    assert.equal(row.startAt, "2026-12-02T18:00:00.000Z");
    assert.equal(calendarTimeLabel(row.startAt), "1:00 PM ET");
    assert.equal(calendarDateKey(row.startAt), "2026-12-02");
    assert.equal(calendarDateLabel(row.startAt), "Wednesday, Dec 2");
  });
});

test("DST edges in March and November stay on ET wall-clock time", () => {
  inEachNonEtZone(() => {
    // Spring forward: Sun Mar 8 2026, 2:00 AM EST -> 3:00 AM EDT.
    assert.equal(
      fieldInputToIso("2026-03-08", "01:30"),
      "2026-03-08T06:30:00.000Z",
    );
    assert.equal(
      fieldInputToIso("2026-03-08", "03:30"),
      "2026-03-08T07:30:00.000Z",
    );
    assert.throws(() => fieldInputToIso("2026-03-08", "02:30"));
    assert.equal(fieldDayStartIso("2026-03-08"), "2026-03-08T05:00:00.000Z");
    assert.equal(fieldDayStartIso("2026-03-09"), "2026-03-09T04:00:00.000Z");
    assert.equal(calendarTimeLabel("2026-03-08T23:00:00Z"), "7:00 PM ET");
    assert.equal(calendarDateKey("2026-03-09T03:30:00Z"), "2026-03-08");
    // Fall back: Sun Nov 1 2026, 2:00 AM EDT -> 1:00 AM EST.
    assert.equal(
      fieldInputToIso("2026-11-01", "12:00"),
      "2026-11-01T17:00:00.000Z",
    );
    assert.equal(calendarTimeLabel("2026-11-01T05:30:00Z"), "1:30 AM ET");
    assert.equal(calendarTimeLabel("2026-11-01T06:30:00Z"), "1:30 AM ET");
    assert.equal(calendarDateKey("2026-11-02T04:30:00Z"), "2026-11-01");
    assert.equal(calendarTimeLabel("2026-11-02T04:30:00Z"), "11:30 PM ET");
    assert.equal(fieldDayStartIso("2026-11-02"), "2026-11-02T05:00:00.000Z");
  });
});

test("server reminder and availability formatting use ET, not server TZ", () => {
  inEachNonEtZone(() => {
    assert.equal(
      formatFieldDateTime(new Date("2026-12-03T00:00:00Z")),
      "Wed, Dec 2, 7:00 PM ET",
    );
    assert.equal(
      formatFieldDateTime(new Date("2026-12-03T05:30:00Z")),
      "Thu, Dec 3, 12:30 AM ET",
    );
    assert.deepEqual(fieldDayAndHour(new Date("2026-12-03T00:00:00Z")), {
      dayOfWeek: 3,
      hour: 19,
    });
    assert.deepEqual(fieldDayAndHour(new Date("2026-07-04T13:00:00Z")), {
      dayOfWeek: 6,
      hour: 9,
    });
  });
});
