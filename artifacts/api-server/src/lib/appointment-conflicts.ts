import { and, eq, ne, sql } from "drizzle-orm";
import {
  appointmentsTable,
  db,
  repAvailabilityTable,
  repUnavailabilityTable,
  teamsTable,
  workspacesTable,
} from "@workspace/db";
import { fieldDayAndHour } from "./field-timezone";
import {
  appointmentEndsAt,
  isMindVaultAppointmentType,
} from "./appointment-types";

export const MINDVAULT_SAVANNAH_WORKSPACE_SLUG = "mindvault-savannah";

const WINDOW_RANGES: Record<string, { startHour: number; endHour: number }> = {
  morning: { startHour: 8, endHour: 12 },
  afternoon: { startHour: 12, endHour: 17 },
  evening: { startHour: 17, endHour: 20 },
};

function windowForHour(hour: number): string | null {
  for (const [name, range] of Object.entries(WINDOW_RANGES)) {
    if (hour >= range.startHour && hour < range.endHour) return name;
  }
  return null;
}

export type ConflictingAppointment = {
  id: number;
  startsAt: string;
  endsAt: string;
  appointmentType: string;
};

export type HostCalendarConflict = {
  error: "conflict";
  message: string;
  conflictingAppointment: ConflictingAppointment | null;
  reason: "overlap" | "unavailability" | "outside_weekly_availability";
};

export async function workspaceSlugForTeam(
  teamId: number | undefined,
): Promise<string | null> {
  if (!teamId) return null;
  const [row] = await db
    .select({ slug: workspacesTable.slug })
    .from(teamsTable)
    .innerJoin(workspacesTable, eq(teamsTable.workspaceId, workspacesTable.id))
    .where(eq(teamsTable.id, teamId))
    .limit(1);
  return row?.slug ?? null;
}

/**
 * Hard-block host overlap on the dedicated MindVault Savannah workspace and
 * whenever a MindVault appointment type is used. Legacy HRN bookings keep the
 * existing soft-warning path.
 */
export async function shouldHardBlockHostCalendar(input: {
  teamId?: number;
  appointmentType?: string | null;
  calendarKind?: string | null;
}): Promise<boolean> {
  if (
    isMindVaultAppointmentType(input.appointmentType) ||
    isMindVaultAppointmentType(input.calendarKind)
  ) {
    return true;
  }
  const slug = await workspaceSlugForTeam(input.teamId);
  return slug === MINDVAULT_SAVANNAH_WORKSPACE_SLUG;
}

function storedAppointmentType(calendarKind: string | null): string {
  if (isMindVaultAppointmentType(calendarKind)) return calendarKind;
  if (calendarKind === "callback") return "callback";
  return calendarKind && calendarKind !== "unmapped"
    ? calendarKind
    : "appointment";
}

export async function findHostCalendarConflict(input: {
  hostUserId: number;
  startsAt: Date;
  durationMinutes: number;
  excludeAppointmentId?: number | null;
}): Promise<HostCalendarConflict | null> {
  const newStart = input.startsAt;
  const newEnd = appointmentEndsAt(input.startsAt, input.durationMinutes);

  const overlapConditions = [
    eq(appointmentsTable.closerUserId, input.hostUserId),
    sql`${appointmentsTable.status} NOT IN ('cancelled', 'canceled')`,
    sql`coalesce(${appointmentsTable.handoffAcceptanceState}, '') <> 'declined'`,
    sql`${appointmentsTable.status} <> 'rescheduled'`,
    sql`${appointmentsTable.scheduledAt} < ${newEnd}`,
    sql`${appointmentsTable.scheduledAt} + (${appointmentsTable.durationMinutes} * interval '1 minute') > ${newStart}`,
  ];
  if (input.excludeAppointmentId) {
    overlapConditions.push(ne(appointmentsTable.id, input.excludeAppointmentId));
  }

  const [overlap] = await db
    .select({
      id: appointmentsTable.id,
      scheduledAt: appointmentsTable.scheduledAt,
      durationMinutes: appointmentsTable.durationMinutes,
      calendarKind: appointmentsTable.calendarKind,
    })
    .from(appointmentsTable)
    .where(and(...overlapConditions))
    .limit(1);

  if (overlap) {
    const startsAt = overlap.scheduledAt;
    const endsAt = appointmentEndsAt(startsAt, overlap.durationMinutes);
    return {
      error: "conflict",
      message: `Host already has an appointment from ${startsAt.toISOString()} to ${endsAt.toISOString()}`,
      conflictingAppointment: {
        id: overlap.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        appointmentType: storedAppointmentType(overlap.calendarKind),
      },
      reason: "overlap",
    };
  }

  const [block] = await db
    .select({
      id: repUnavailabilityTable.id,
      startAt: repUnavailabilityTable.startAt,
      endAt: repUnavailabilityTable.endAt,
      reason: repUnavailabilityTable.reason,
    })
    .from(repUnavailabilityTable)
    .where(
      and(
        eq(repUnavailabilityTable.userId, input.hostUserId),
        sql`${repUnavailabilityTable.startAt} < ${newEnd}`,
        sql`${repUnavailabilityTable.endAt} > ${newStart}`,
      ),
    )
    .limit(1);

  if (block) {
    return {
      error: "conflict",
      message: `Host is blocked as unavailable${block.reason ? ` (${block.reason})` : ""}`,
      conflictingAppointment: null,
      reason: "unavailability",
    };
  }

  const weekly = await db
    .select({
      dayOfWeek: repAvailabilityTable.dayOfWeek,
      window: repAvailabilityTable.window,
    })
    .from(repAvailabilityTable)
    .where(eq(repAvailabilityTable.userId, input.hostUserId));

  if (weekly.length > 0) {
    const { dayOfWeek, hour } = fieldDayAndHour(newStart);
    const window = windowForHour(hour);
    const allowed =
      !!window &&
      weekly.some((row) => row.dayOfWeek === dayOfWeek && row.window === window);
    if (!allowed) {
      return {
        error: "conflict",
        message:
          "Requested slot is outside the host's weekly availability windows",
        conflictingAppointment: null,
        reason: "outside_weekly_availability",
      };
    }
  }

  return null;
}
