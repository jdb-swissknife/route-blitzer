import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  homeTasksTable,
  homeVisitsTable,
  homesTable,
  neighborhoodsTable,
} from "@workspace/db";
import { canSeeAllReps } from "../middlewares/local-auth";

const router: IRouter = Router();

const STATUS_ORDER: Record<string, number> = {
  callback_due: 0,
  booked: 1,
  retry_not_home: 2,
  to_knock: 3,
  not_interested: 4,
};

router.get("/homes", async (req, res): Promise<void> => {
  const neighborhoodId = req.query.neighborhoodId
    ? parseInt(req.query.neighborhoodId as string)
    : undefined;
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const repName = typeof req.query.repName === "string" ? req.query.repName : undefined;

  // Role-based scoping: reps see only homes with their lastRepUserId.
  // Managers see all. Explicit ?repName= overrides for managers.
  // Authenticated reps are ALWAYS scoped to their userId (can't see others).
  const homeRepCondition = canSeeAllReps(req.userRole)
    ? repName
      ? eq(homesTable.lastRepName, repName)
      : undefined
    : req.userId
      ? eq(homesTable.lastRepUserId, req.userId)
      : undefined;

  const homes = await db
    .select({
      id: homesTable.id,
      neighborhoodId: homesTable.neighborhoodId,
      displayAddress: homesTable.displayAddress,
      normalizedAddress: homesTable.normalizedAddress,
      currentStatus: homesTable.currentStatus,
      currentStatusUpdatedAt: homesTable.currentStatusUpdatedAt,
      lastVisitedAt: homesTable.lastVisitedAt,
      lastOutcome: homesTable.lastOutcome,
      bookedForAt: homesTable.bookedForAt,
      lastRepName: homesTable.lastRepName,
      lastRepUserId: homesTable.lastRepUserId,
      contactName: homesTable.contactName,
      contactPhone: homesTable.contactPhone,
      heareEligible: homesTable.heareEligible,
      hasGas: homesTable.hasGas,
      hvacAge: homesTable.hvacAge,
      latitude: homesTable.latitude,
      longitude: homesTable.longitude,
      parcelId: homesTable.parcelId,
      ownerName: homesTable.ownerName,
      notesSummary: homesTable.notesSummary,
      neighborhoodName: neighborhoodsTable.name,
    })
    .from(homesTable)
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(
      neighborhoodId && status
        ? and(eq(homesTable.neighborhoodId, neighborhoodId), eq(homesTable.currentStatus, status), homeRepCondition ?? sql`true`)
        : neighborhoodId
          ? and(eq(homesTable.neighborhoodId, neighborhoodId), homeRepCondition ?? sql`true`)
          : status
            ? and(eq(homesTable.currentStatus, status), homeRepCondition ?? sql`true`)
            : homeRepCondition ?? undefined,
    );

  const openTasks = await db
    .select({
      id: homeTasksTable.id,
      homeId: homeTasksTable.homeId,
      taskType: homeTasksTable.taskType,
      status: homeTasksTable.status,
      title: homeTasksTable.title,
      details: homeTasksTable.details,
      dueAt: homeTasksTable.dueAt,
      createdAt: homeTasksTable.createdAt,
    })
    .from(homeTasksTable)
    .where(eq(homeTasksTable.status, "open"))
    .orderBy(homeTasksTable.dueAt, desc(homeTasksTable.createdAt));

  const taskMap = new Map<number, (typeof openTasks)[number][]>();
  for (const task of openTasks) {
    const list = taskMap.get(task.homeId) ?? [];
    list.push(task);
    taskMap.set(task.homeId, list);
  }

  const rows = homes
    .map((home) => ({
      ...home,
      openTask: taskMap.get(home.id)?.[0] ?? null,
      openTaskCount: taskMap.get(home.id)?.length ?? 0,
    }))
    .sort((a, b) => {
      const statusDelta = (STATUS_ORDER[a.currentStatus] ?? 99) - (STATUS_ORDER[b.currentStatus] ?? 99);
      if (statusDelta !== 0) return statusDelta;

      const aDue = a.openTask?.dueAt ? new Date(a.openTask.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      const bDue = b.openTask?.dueAt ? new Date(b.openTask.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      if (aDue !== bDue) return aDue - bDue;

      const aVisited = a.lastVisitedAt ? new Date(a.lastVisitedAt).getTime() : 0;
      const bVisited = b.lastVisitedAt ? new Date(b.lastVisitedAt).getTime() : 0;
      return bVisited - aVisited;
    });

  res.json(rows);
});

router.get("/homes/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [home] = await db
    .select({
      id: homesTable.id,
      neighborhoodId: homesTable.neighborhoodId,
      displayAddress: homesTable.displayAddress,
      normalizedAddress: homesTable.normalizedAddress,
      currentStatus: homesTable.currentStatus,
      currentStatusUpdatedAt: homesTable.currentStatusUpdatedAt,
      lastVisitedAt: homesTable.lastVisitedAt,
      lastOutcome: homesTable.lastOutcome,
      bookedForAt: homesTable.bookedForAt,
      lastRepName: homesTable.lastRepName,
      lastRepUserId: homesTable.lastRepUserId,
      contactName: homesTable.contactName,
      contactPhone: homesTable.contactPhone,
      heareEligible: homesTable.heareEligible,
      hasGas: homesTable.hasGas,
      hvacAge: homesTable.hvacAge,
      latitude: homesTable.latitude,
      longitude: homesTable.longitude,
      parcelId: homesTable.parcelId,
      ownerName: homesTable.ownerName,
      notesSummary: homesTable.notesSummary,
      neighborhoodName: neighborhoodsTable.name,
    })
    .from(homesTable)
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(eq(homesTable.id, id))
    .limit(1);

  if (!home) {
    res.status(404).json({ error: "Home not found" });
    return;
  }

  // Reps can only see homes where they are the last rep
  if (!canSeeAllReps(req.userRole) && home.lastRepUserId !== req.userId) {
    res.status(404).json({ error: "Home not found" });
    return;
  }

  // Build per-rep scoping conditions
  const visitRepCondition = canSeeAllReps(req.userRole)
    ? undefined
    : req.userId
      ? eq(homeVisitsTable.repUserId, req.userId)
      : sql`false`;
  const taskRepCondition = canSeeAllReps(req.userRole)
    ? undefined
    : req.userId
      ? eq(homeTasksTable.repUserId, req.userId)
      : sql`false`;

  const [tasks, visits] = await Promise.all([
    db
      .select()
      .from(homeTasksTable)
      .where(and(eq(homeTasksTable.homeId, id), taskRepCondition ?? sql`true`))
      .orderBy(homeTasksTable.dueAt, desc(homeTasksTable.createdAt)),
    db
      .select()
      .from(homeVisitsTable)
      .where(and(eq(homeVisitsTable.homeId, id), visitRepCondition ?? sql`true`))
      .orderBy(desc(homeVisitsTable.visitedAt)),
  ]);

  res.json({ ...home, tasks, visits });
});

export default router;
