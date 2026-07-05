import { Router, type IRouter, type Request } from "express";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, homeTasksTable, homeVisitsTable, neighborhoodsTable, usersTable } from "@workspace/db";
import { canSeeAllReps, requireManager, sessionContext, requireAuth } from "../middlewares/local-auth";
import { runCoachingForRep, runCoachingAll } from "../lib/coaching-runner";
import { runCalendarAgent, runWeeklyLoadBalance } from "../lib/calendar-agent";

const router: IRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function isoDay(date: Date): string {
  return startOfDay(date).toISOString().slice(0, 10);
}

function computeStreak(dates: Date[]): number {
  const activeDays = new Set(dates.map(isoDay));
  if (activeDays.size === 0) return 0;

  const today = startOfDay(new Date());
  let cursor = today;

  // If nothing logged today, allow a streak ending yesterday.
  if (!activeDays.has(isoDay(cursor))) {
    cursor = new Date(cursor.getTime() - DAY_MS);
  }

  let streak = 0;
  while (activeDays.has(isoDay(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - DAY_MS);
  }

  return streak;
}

function calcLevel(xp: number): number {
  return Math.floor(xp / 100) + 1;
}

/**
 * Resolve the effective rep identity from the request.
 * - Authenticated rep callers use their own userId.
 * - Unauthenticated iframe callers pass ?repName=.
 * Returns { effectiveRepUserId, effectiveRepName } or null on failure.
 */
async function resolveRep(req: Request): Promise<{ effectiveRepUserId: number | null; effectiveRepName: string } | null> {
  const repUserIdFilter = canSeeAllReps(req.userRole) ? null : (req.userId ?? null);
  const repNameParam = typeof req.query.repName === "string" ? req.query.repName.trim() : "";

  let effectiveRepUserId: number | null = repUserIdFilter;
  let effectiveRepName: string;

  if (effectiveRepUserId !== null) {
    const [user] = await db
      .select({ username: usersTable.username })
      .from(usersTable)
      .where(eq(usersTable.id, effectiveRepUserId))
      .limit(1);
    effectiveRepName = user?.username ?? req.repName ?? "";
  } else if (repNameParam) {
    effectiveRepName = repNameParam;
  } else {
    return null;
  }

  if (!effectiveRepName) return null;
  return { effectiveRepUserId, effectiveRepName };
}

// GET /api/coach/xp-summary?repName=Bob
// Public, read-only, aggregate-only endpoint for the standalone Coach app.
// Does not return homeowner addresses, names, phones, or notes.
router.get("/coach/xp-summary", sessionContext, async (req, res): Promise<void> => {
  const daysParam = typeof req.query.days === "string" ? Number(req.query.days) : 30;
  const days = Number.isFinite(daysParam) ? Math.min(Math.max(daysParam, 1), 365) : 30;
  const since = new Date(Date.now() - days * DAY_MS);

  const resolved = await resolveRep(req);
  if (!resolved) {
    res.status(400).json({ error: "repName is required for unauthenticated requests" });
    return;
  }
  const { effectiveRepUserId, effectiveRepName } = resolved;

  // Build filters: use repUserId when available, fall back to repName for legacy rows
  const repUserIdCondition = effectiveRepUserId !== null
    ? eq(homeVisitsTable.repUserId, effectiveRepUserId)
    : eq(homeVisitsTable.repName, effectiveRepName);
  const taskRepCondition = effectiveRepUserId !== null
    ? eq(homeTasksTable.repUserId, effectiveRepUserId)
    : eq(homeTasksTable.repName, effectiveRepName);

  const visitWhere = and(repUserIdCondition, gte(homeVisitsTable.visitedAt, since));

  const outcomeRows = await db
    .select({
      outcome: homeVisitsTable.outcome,
      count: sql<number>`count(*)::int`,
    })
    .from(homeVisitsTable)
    .where(visitWhere)
    .groupBy(homeVisitsTable.outcome);

  const outcomes: Record<string, number> = {
    not_home: 0,
    callback: 0,
    book: 0,
    not_interested: 0,
  };
  let totalVisits = 0;
  for (const row of outcomeRows) {
    outcomes[row.outcome] = row.count;
    totalVisits += row.count;
  }

  const completedTasks = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(homeTasksTable)
    .where(and(taskRepCondition, eq(homeTasksTable.status, "completed"), gte(homeTasksTable.completedAt, since)));

  const visitDates = await db
    .select({ visitedAt: homeVisitsTable.visitedAt })
    .from(homeVisitsTable)
    .where(effectiveRepUserId !== null ? repUserIdCondition : eq(homeVisitsTable.repName, effectiveRepName))
    .orderBy(desc(homeVisitsTable.visitedAt))
    .limit(365);

  const recentVisits = await db
    .select({
      id: homeVisitsTable.id,
      outcome: homeVisitsTable.outcome,
      visitedAt: homeVisitsTable.visitedAt,
    })
    .from(homeVisitsTable)
    .where(visitWhere)
    .orderBy(desc(homeVisitsTable.visitedAt))
    .limit(10);

  const recentTasks = await db
    .select({
      id: homeTasksTable.id,
      taskType: homeTasksTable.taskType,
      completedAt: homeTasksTable.completedAt,
    })
    .from(homeTasksTable)
    .where(and(taskRepCondition, eq(homeTasksTable.status, "completed"), gte(homeTasksTable.completedAt, since)))
    .orderBy(desc(homeTasksTable.completedAt))
    .limit(10);

  const xpBreakdown = {
    doors: totalVisits * 2,
    callbacks: outcomes.callback * 5,
    books: outcomes.book * 20,
    completedTasks: (completedTasks[0]?.count ?? 0) * 5,
  };
  const xp = Object.values(xpBreakdown).reduce((sum, value) => sum + value, 0);
  const streakDays = computeStreak(visitDates.map((row) => row.visitedAt));
  const contacted = outcomes.callback + outcomes.book + outcomes.not_interested;

  const visitEvents = recentVisits.map((visit) => {
    const base = visit.outcome === "book" ? 22 : visit.outcome === "callback" ? 7 : 2;
    return {
      id: `visit-${visit.id}`,
      type: "visit",
      label: visit.outcome === "book" ? "Booked appointment" : visit.outcome === "callback" ? "Callback created" : "Door logged",
      xp: base,
      occurredAt: visit.visitedAt,
    };
  });

  const taskEvents = recentTasks
    .filter((task) => task.completedAt)
    .map((task) => ({
      id: `task-${task.id}`,
      type: "task",
      label: `Completed ${task.taskType.replace(/_/g, " ")}`,
      xp: 5,
      occurredAt: task.completedAt,
    }));

  const recentEvents = [...visitEvents, ...taskEvents]
    .filter(
      (
        event,
      ): event is (typeof visitEvents)[number] | ((typeof taskEvents)[number] & { occurredAt: Date }) =>
        event.occurredAt instanceof Date,
    )
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .slice(0, 10);

  res.json({
    source: "route-blitzer",
    repName: effectiveRepName,
    repUserId: effectiveRepUserId,
    rangeDays: days,
    xp,
    level: calcLevel(xp),
    xpToNext: 100 - (xp % 100),
    streakDays,
    breakdown: xpBreakdown,
    stats: {
      totalVisits,
      conversations: contacted,
      callbacks: outcomes.callback,
      books: outcomes.book,
      notHome: outcomes.not_home,
      notInterested: outcomes.not_interested,
      completedTasks: completedTasks[0]?.count ?? 0,
      contactRate: totalVisits > 0 ? Math.round((contacted / totalVisits) * 1000) / 10 : 0,
      bookRate: totalVisits > 0 ? Math.round((outcomes.book / totalVisits) * 1000) / 10 : 0,
    },
    recentEvents,
    generatedAt: new Date().toISOString(),
  });
});

// GET /api/coach/visits?repName=Bob&days=30
// Returns individual visit instances for the Coach debrief page.
// Joined with neighborhoods for the neighborhood name.
router.get("/coach/visits", sessionContext, async (req, res): Promise<void> => {
  const daysParam = typeof req.query.days === "string" ? Number(req.query.days) : 30;
  const days = Number.isFinite(daysParam) ? Math.min(Math.max(daysParam, 1), 365) : 30;
  const since = new Date(Date.now() - days * DAY_MS);

  const resolved = await resolveRep(req);
  if (!resolved) {
    res.status(400).json({ error: "repName is required for unauthenticated requests" });
    return;
  }
  const { effectiveRepUserId, effectiveRepName } = resolved;

  const repUserIdCondition = effectiveRepUserId !== null
    ? eq(homeVisitsTable.repUserId, effectiveRepUserId)
    : eq(homeVisitsTable.repName, effectiveRepName);

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      neighborhoodId: homeVisitsTable.neighborhoodId,
      neighborhoodName: neighborhoodsTable.name,
      streetAddress: homeVisitsTable.streetAddress,
      outcome: homeVisitsTable.outcome,
      contactName: homeVisitsTable.contactName,
      hvacAge: homeVisitsTable.hvacAge,
      hvacBrand: homeVisitsTable.hvacBrand,
      hvacCondition: homeVisitsTable.hvacCondition,
      hasGas: homeVisitsTable.hasGas,
      financingStatus: homeVisitsTable.financingStatus,
      nextActionDate: homeVisitsTable.nextActionDate,
      notes: homeVisitsTable.notes,
      occurredAt: homeVisitsTable.visitedAt,
    })
    .from(homeVisitsTable)
    .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
    .where(and(repUserIdCondition, gte(homeVisitsTable.visitedAt, since)))
    .orderBy(desc(homeVisitsTable.visitedAt))
    .limit(200);

  res.json({
    source: "route-blitzer",
    repName: effectiveRepName,
    rangeDays: days,
    visits,
    generatedAt: new Date().toISOString(),
  });
});

// POST /api/coach/run-coaching  (manager only)
// Manually trigger the coaching agent for all reps or a single rep.
router.post("/coach/run-coaching", requireAuth, requireManager, async (req, res): Promise<void> => {
  const repName = typeof req.query.repName === "string" ? req.query.repName.trim() : null;
  const now = new Date();

  try {
    const results = repName
      ? [await runCoachingForRep(repName)]
      : await runCoachingAll();
    res.json({ triggered: true, results, generatedAt: now.toISOString() });
  } catch (err) {
    res.status(500).json({
      error: "Coaching run failed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// POST /api/coach/run-calendar-agent  (manager only)
// Manually trigger the calendar coordinator agent.
// Checks unassigned appts, sends closer reminders, detects no-shows.
router.post("/coach/run-calendar-agent", requireAuth, requireManager, async (req, res): Promise<void> => {
  const now = new Date();
  try {
    const result = await runCalendarAgent(now);
    res.json({ triggered: true, result, generatedAt: now.toISOString() });
  } catch (err) {
    res.status(500).json({
      error: "Calendar agent failed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

// POST /api/coach/run-weekly-balance  (manager only)
// Generate the weekly load balance summary card.
router.post("/coach/run-weekly-balance", requireAuth, requireManager, async (req, res): Promise<void> => {
  const now = new Date();
  try {
    const result = await runWeeklyLoadBalance(now);
    res.json({ triggered: true, ...result, generatedAt: now.toISOString() });
  } catch (err) {
    res.status(500).json({
      error: "Weekly balance failed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
});

export default router;
