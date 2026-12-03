import { wallClockToIso } from "./appointment-time";

/**
 * The Field calendar is fixed to Eastern Time for every viewer, regardless of
 * the browser/phone timezone or any provider timezone label. A blitz in another
 * timezone will get its own calendar later; never derive this from row data.
 */
export const FIELD_CALENDAR_TIMEZONE = "America/New_York";
export const FIELD_CALENDAR_TIMEZONE_LABEL = "ET";
export const FIELD_CALENDAR_TIMEZONE_NOTICE = "Times shown in ET";

function part(
  iso: string | Date,
  zone: string,
  type: Intl.DateTimeFormatPartTypes,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options })
    .formatToParts(new Date(iso))
    .find((p) => p.type === type)!.value;
}
/** yyyy-MM-dd of the instant on the Field (ET) calendar. */
export function calendarDateKey(
  iso: string | Date,
  zone: string = FIELD_CALENDAR_TIMEZONE,
): string {
  const options = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  } as const;
  return `${part(iso, zone, "year", options)}-${part(iso, zone, "month", options)}-${part(iso, zone, "day", options)}`;
}
/** 0-23 hour of the instant on the Field (ET) calendar. */
export function calendarHour(
  iso: string | Date,
  zone: string = FIELD_CALENDAR_TIMEZONE,
): number {
  return Number(part(iso, zone, "hour", { hour: "2-digit", hourCycle: "h23" }));
}
/** e.g. "1:00 PM ET". */
export function calendarTimeLabel(iso: string | Date): string {
  return `${new Date(iso).toLocaleTimeString("en-US", {
    timeZone: FIELD_CALENDAR_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
  })} ${FIELD_CALENDAR_TIMEZONE_LABEL}`;
}
/** e.g. "Wednesday, Dec 2" on the ET calendar. */
export function calendarDateLabel(
  iso: string | Date,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "short",
    day: "numeric",
  },
): string {
  return new Date(iso).toLocaleDateString("en-US", {
    timeZone: FIELD_CALENDAR_TIMEZONE,
    ...options,
  });
}
/** e.g. "Wed, Dec 2 at 1:00 PM ET". */
export function calendarDateTimeLabel(iso: string | Date): string {
  return `${calendarDateLabel(iso, { weekday: "short", month: "short", day: "numeric" })} at ${calendarTimeLabel(iso)}`;
}
/**
 * Team grid placement. Uses ONLY the instant and fixed ET; any per-row
 * provider timezone label (e.g. RepCard's America/Chicago) is ignored, so the
 * first appointment can never change the grid's zone.
 */
export function fieldDayAppointments<
  T extends { scheduledAt: string; status: string },
>(appointments: readonly T[], dayKey: string): T[] {
  return appointments
    .filter(
      (a) => a.status !== "cancelled" && calendarDateKey(a.scheduledAt) === dayKey,
    )
    .sort(
      (a, b) =>
        new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
    );
}
/** Non-cancelled appointment counts per ET yyyy-MM-dd. */
export function fieldDayCounts(
  appointments: readonly { scheduledAt: string; status: string }[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const a of appointments) {
    if (a.status === "cancelled") continue;
    const key = calendarDateKey(a.scheduledAt);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}
/** Today's yyyy-MM-dd on the Field (ET) calendar. */
export function fieldTodayKey(now: Date = new Date()): string {
  return calendarDateKey(now);
}
/**
 * A local Date used only as an ET calendar-day carrier for date-fns grids
 * (format/addDays/startOfWeek/getDay read its local Y-M-D, never its instant).
 * Noon avoids local-midnight DST gaps in the viewer's own zone.
 */
export function dateFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
/** Start of an ET calendar day as a UTC ISO instant. */
export function fieldDayStartIso(key: string): string {
  return wallClockToIso(`${key}T00:00`, FIELD_CALENDAR_TIMEZONE);
}
/** ET date and time picker values for an instant. */
export function fieldInputParts(iso: string | Date): {
  date: string;
  time: string;
} {
  const hour = String(calendarHour(iso)).padStart(2, "0");
  const minute = part(iso, FIELD_CALENDAR_TIMEZONE, "minute", {
    minute: "2-digit",
  }).padStart(2, "0");
  return { date: calendarDateKey(iso), time: `${hour}:${minute}` };
}
/** ET datetime-local picker value (yyyy-MM-ddTHH:mm) for an instant. */
export function fieldDateTimeLocal(iso: string | Date): string {
  const { date, time } = fieldInputParts(iso);
  return `${date}T${time}`;
}
/**
 * Interpret picker values as ET wall-clock time, never the browser's zone.
 * Throws for nonexistent DST wall times (e.g. 2:30 AM on spring-forward day).
 */
export function fieldInputToIso(date: string, time: string): string {
  return wallClockToIso(`${date}T${time}`, FIELD_CALENDAR_TIMEZONE);
}
/** datetime-local value (yyyy-MM-ddTHH:mm) interpreted as ET. */
export function fieldDateTimeLocalToIso(value: string): string {
  return wallClockToIso(value, FIELD_CALENDAR_TIMEZONE);
}
