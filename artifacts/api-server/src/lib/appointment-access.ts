import { and, eq } from "drizzle-orm";
import type { Request } from "express";
import { appointmentsTable, db, homeVisitsTable, teamMembershipsTable } from "@workspace/db";
import { canSeeAllReps } from "../middlewares/local-auth";
import { campaignBelongsToTeam, legacyDataVisibleToTeam } from "./team-scoping";

/** Authorization for appointments follows their source visit's campaign. */
export async function canAccessAppointment(req: Request, appointmentId: number): Promise<boolean> {
  if (!req.userId) return false;
  const [appointment] = await db
    .select({
      closerUserId: appointmentsTable.closerUserId,
      createdByUserId: appointmentsTable.createdByUserId,
      setterUserId: homeVisitsTable.repUserId,
      campaignId: homeVisitsTable.blitzCampaignId,
    })
    .from(appointmentsTable)
    .leftJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
    .where(eq(appointmentsTable.id, appointmentId))
    .limit(1);
  if (!appointment) return false;
  if (req.teamId) {
    const teamReadable = appointment.campaignId !== null
      ? await campaignBelongsToTeam(appointment.campaignId, req.teamId)
      : await legacyDataVisibleToTeam(req.teamId);
    if (!teamReadable) return false;
  }
  if (canSeeAllReps(req.userRole)) return true;
  return appointment.closerUserId === req.userId
    || appointment.createdByUserId === req.userId
    || appointment.setterUserId === req.userId;
}

export async function canAssignAppointmentCloser(req: Request, closerUserId: number | null): Promise<boolean> {
  if (closerUserId === null || !req.teamId) return true;
  const [membership] = await db
    .select({ id: teamMembershipsTable.id })
    .from(teamMembershipsTable)
    .where(and(
      eq(teamMembershipsTable.teamId, req.teamId),
      eq(teamMembershipsTable.userId, closerUserId),
      eq(teamMembershipsTable.status, "active"),
    ))
    .limit(1);
  return Boolean(membership);
}