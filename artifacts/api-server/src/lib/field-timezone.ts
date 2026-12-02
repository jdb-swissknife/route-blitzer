/**
 * The Field calendar is fixed to Eastern Time for every viewer and every
 * server-generated calendar message, regardless of the server's own TZ or a
 * provider's timezone label. Instants are stored in UTC; only display and
 * availability windows use ET. Keep in sync with the UI constant in
 * artifacts/sales-outreach/src/lib/calendar-display.ts.
 */
export const FIELD_CALENDAR_TIMEZONE = "America/New_York";
export const FIELD_CALENDAR_TIMEZONE_LABEL = "ET";

/** e.g. "Wed, Dec 2, 7:00 PM ET". */
export function formatFieldDateTime(
  instant: Date,
  options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  },
): string {
  return `${instant.toLocaleString("en-US", {
    ...options,
    timeZone: FIELD_CALENDAR_TIMEZONE,
  })} ${FIELD_CALENDAR_TIMEZONE_LABEL}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** ET day of week (0=Sun..6=Sat) and 0-23 hour, for availability windows. */
export function fieldDayAndHour(instant: Date): {
  dayOfWeek: number;
  hour: number;
} {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: FIELD_CALENDAR_TIMEZONE,
      weekday: "short",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return {
    dayOfWeek: WEEKDAYS.indexOf(parts.weekday),
    hour: Number(parts.hour),
  };
}
