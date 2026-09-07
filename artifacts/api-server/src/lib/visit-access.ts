import { eq } from "drizzle-orm";
import { db, appointmentsTable, homeVisitsTable } from "@workspace/db";
import { canSeeAllReps } from "../middlewares/local-auth";
import type { Request } from "express";
import { campaignBelongsToTeam, legacyDataVisibleToTeam } from "./team-scoping";

/**
 * A visit is readable by its creator, a manager, or the closer assigned to
 * either the appointment it completes or the appointment created from it.
 * This keeps return-visit context available to a closer without making all
 * visits team-readable through a client-supplied rep name.
 */
export async function canAccessVisit(req: Request, visitId: number): Promise<boolean> {
  if (!req.userId) return false;

  const [visit] = await db
    .select({
      repUserId: homeVisitsTable.repUserId,
      appointmentId: homeVisitsTable.appointmentId,
      campaignId: homeVisitsTable.blitzCampaignId,
    })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, visitId))
    .limit(1);
  if (!visit) return false;
  if (req.teamId) {
    const teamReadable = visit.campaignId !== null
      ? await campaignBelongsToTeam(visit.campaignId, req.teamId)
      : await legacyDataVisibleToTeam(req.teamId);
    if (!teamReadable) return false;
  }
  if (canSeeAllReps(req.userRole)) return true;
  if (visit.repUserId === req.userId) return true;

  const assignments = await db
    .select({ closerUserId: appointmentsTable.closerUserId })
    .from(appointmentsTable)
    .where(
      visit.appointmentId
        ? eq(appointmentsTable.id, visit.appointmentId)
        : eq(appointmentsTable.homeVisitId, visitId),
    )
    .limit(20);
  return assignments.some((assignment) => assignment.closerUserId === req.userId);
}
