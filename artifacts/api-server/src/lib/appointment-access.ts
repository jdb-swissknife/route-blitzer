import { and, eq } from "drizzle-orm";
import { calendarKind } from "./callback-policy";
import {
  importSourceAppointmentId,
  knownSetterUserId,
} from "./calendar-queries";
import type { Request } from "express";
import {
  appointmentsTable,
  db,
  homeVisitsTable,
  teamMembershipsTable,
  fieldCalendarImportsTable,
} from "@workspace/db";
import { canSeeAllReps } from "../middlewares/local-auth";
import { campaignBelongsToTeam, legacyDataVisibleToTeam } from "./team-scoping";

/** Authorization for appointments follows their source visit's campaign. */
export async function canAccessAppointment(
  req: Request,
  appointmentId: number,
  reader: Pick<typeof db, "select"> = db,
): Promise<boolean> {
  if (!req.userId) return false;
  const [appointment] = await reader
    .select({
      closerUserId: appointmentsTable.closerUserId,
      createdByUserId: appointmentsTable.createdByUserId,
      setterUserId: knownSetterUserId,
      campaignId: homeVisitsTable.blitzCampaignId,
      calendarKind: appointmentsTable.calendarKind,
      visitOutcome: homeVisitsTable.outcome,
      importedId: fieldCalendarImportsTable.repcardId,
      importedTeamId: fieldCalendarImportsTable.teamId,
    })
    .from(appointmentsTable)
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .leftJoin(
      fieldCalendarImportsTable,
      eq(fieldCalendarImportsTable.appointmentId, importSourceAppointmentId),
    )
    .where(eq(appointmentsTable.id, appointmentId))
    .limit(1);
  if (!appointment) return false;
  if (
    appointment.importedId &&
    (!req.teamId || appointment.importedTeamId !== req.teamId)
  )
    return false;
  if (req.teamId && !appointment.importedId) {
    const teamReadable =
      appointment.campaignId !== null
        ? await campaignBelongsToTeam(appointment.campaignId, req.teamId)
        : await legacyDataVisibleToTeam(req.teamId);
    if (!teamReadable) return false;
  }
  if (
    calendarKind(appointment.calendarKind, appointment.visitOutcome) ===
    "callback"
  ) {
    return (
      (appointment.setterUserId ?? appointment.createdByUserId) === req.userId
    );
  }
  if (canSeeAllReps(req.userRole)) return true;
  return (
    appointment.closerUserId === req.userId ||
    appointment.createdByUserId === req.userId ||
    appointment.setterUserId === req.userId
  );
}

export async function canAssignAppointmentCloser(
  req: Request,
  closerUserId: number | null,
  reader: Pick<typeof db, "select"> = db,
): Promise<boolean> {
  if (closerUserId === null || !req.teamId) return true;
  const [membership] = await reader
    .select({ id: teamMembershipsTable.id })
    .from(teamMembershipsTable)
    .where(
      and(
        eq(teamMembershipsTable.teamId, req.teamId),
        eq(teamMembershipsTable.userId, closerUserId),
        eq(teamMembershipsTable.status, "active"),
      ),
    )
    .limit(1);
  return Boolean(membership);
}
