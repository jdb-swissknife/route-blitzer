import { Router, type IRouter } from "express";
import { and, eq, lt, sql } from "drizzle-orm";
import {
  db,
  homeTasksTable,
  homesTable,
  neighborhoodsTable,
} from "@workspace/db";
import { canSeeAllReps } from "../middlewares/local-auth";

const router: IRouter = Router();

const ESCALATION_DAYS = 3;

/**
 * PATCH /api/home-tasks/:id
 * Update a home task: complete, cancel, reopen, or reschedule.
 *
 * Body:
 *   status?: "completed" | "cancelled" | "open"
 *   dueAt?: string (ISO) | null   -- reschedule
 */
router.patch("/home-tasks/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid task id" });
    return;
  }

  const updateData: Record<string, unknown> = { updatedAt: new Date() };

  if (req.body.status) {
    const status = req.body.status as string;
    if (!["completed", "cancelled", "open"].includes(status)) {
      res.status(400).json({ error: "Invalid status. Use: completed, cancelled, or open." });
      return;
    }
    updateData.status = status;
    updateData.completedAt = status === "completed" ? new Date() : null;
  }

  if (req.body.dueAt !== undefined) {
    if (req.body.dueAt === null) {
      updateData.dueAt = null;
    } else {
      const parsed = new Date(req.body.dueAt);
      if (Number.isNaN(parsed.getTime())) {
        res.status(400).json({ error: "Invalid dueAt date" });
        return;
      }
      updateData.dueAt = parsed;
    }
  }

  if (Object.keys(updateData).length <= 1) {
    res.status(400).json({ error: "No updateable fields provided (status, dueAt)" });
    return;
  }

  const [updated] = await db
    .update(homeTasksTable)
    .set(updateData)
    .where(
      and(
        eq(homeTasksTable.id, id),
        // Reps can only modify their own tasks
        canSeeAllReps(req.userRole) ? sql`true` : eq(homeTasksTable.repUserId, req.userId ?? -1),
      ),
    )
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Task not found" });
    return;
  }

  res.json(updated);
});

/**
 * POST /api/tasks/sweep-overdue
 *
 * Finds open tasks past their due date and escalates those overdue by
 * ESCALATION_DAYS+ to manager_review follow-up tasks.
 *
 * Called by a daily cron job. Idempotent: skips homes that already have
 * an open manager_review task.
 */
router.post("/tasks/sweep-overdue", async (req, res): Promise<void> => {
  const now = new Date();
  const escalationCutoff = new Date(now.getTime() - ESCALATION_DAYS * 24 * 60 * 60 * 1000);

  // Find severely overdue open tasks (not just overdue -- 3+ days past)
  const overdueTasks = await db
    .select({
      id: homeTasksTable.id,
      homeId: homeTasksTable.homeId,
      taskType: homeTasksTable.taskType,
      title: homeTasksTable.title,
      dueAt: homeTasksTable.dueAt,
      displayAddress: homesTable.displayAddress,
      neighborhoodName: neighborhoodsTable.name,
    })
    .from(homeTasksTable)
    .innerJoin(homesTable, eq(homeTasksTable.homeId, homesTable.id))
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(
      and(
        eq(homeTasksTable.status, "open"),
        lt(homeTasksTable.dueAt, escalationCutoff),
      ),
    );

  let escalated = 0;
  for (const task of overdueTasks) {
    // Check if an open manager_review task already exists for this home
    const existing = await db
      .select({ id: homeTasksTable.id })
      .from(homeTasksTable)
      .where(
        and(
          eq(homeTasksTable.homeId, task.homeId),
          eq(homeTasksTable.taskType, "manager_review"),
          eq(homeTasksTable.status, "open"),
        ),
      )
      .limit(1);

    if (existing.length > 0) continue;

    const daysOverdue = task.dueAt
      ? Math.floor((now.getTime() - new Date(task.dueAt).getTime()) / (24 * 60 * 60 * 1000))
      : ESCALATION_DAYS;

    await db.insert(homeTasksTable).values({
      homeId: task.homeId,
      sourceVisitId: null,
      repUserId: null,
      repName: null,
      taskType: "manager_review",
      status: "open",
      title: `Escalation: ${task.title} (${daysOverdue}d overdue)`,
      details: `Original task "${task.title}" for ${task.displayAddress} (${task.neighborhoodName}) is ${daysOverdue} days overdue.`,
      dueAt: now,
      assignedBy: "system-cron",
      taskData: null,
    });
    escalated++;
  }

  // Count all overdue (not just escalated) for the response
  const [overdueCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(homeTasksTable)
    .where(
      and(
        eq(homeTasksTable.status, "open"),
        lt(homeTasksTable.dueAt, now),
      ),
    );

  res.json({
    sweptAt: now.toISOString(),
    totalOverdue: overdueCount?.count ?? 0,
    escalated: escalated,
    escalationThresholdDays: ESCALATION_DAYS,
  });
});

export default router;
