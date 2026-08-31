import { eq } from "drizzle-orm";
import { db, appointmentsTable, homeVisitsTable } from "@workspace/db";
import { canSeeAllReps } from "../middlewares/local-auth";
import type { Request } from "express";

/**
 * A visit is readable by its creator, a manager, or the closer assigned to
 * either the appointment it completes or the appointment created from it.
 * This keeps return-visit context available to a closer without making all
 * visits team-readable through a client-supplied rep name.
 */
export async function canAccessVisit(req: Request, visitId: number): Promise<boolean> {
  if (!req.userId) return false;
  if (canSeeAllReps(req.userRole)) return true;

  const [visit] = await db
    .select({ repUserId: homeVisitsTable.repUserId, appointmentId: homeVisitsTable.appointmentId })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, visitId))
    .limit(1);
  if (!visit) return false;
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
