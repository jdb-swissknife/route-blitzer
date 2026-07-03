import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, homeTasksTable, homeVisitsTable, homesTable, neighborhoodsTable } from "@workspace/db";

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
      contactName: homesTable.contactName,
      contactPhone: homesTable.contactPhone,
      heareEligible: homesTable.heareEligible,
      hasGas: homesTable.hasGas,
      hvacAge: homesTable.hvacAge,
      latitude: homesTable.latitude,
      longitude: homesTable.longitude,
      notesSummary: homesTable.notesSummary,
      neighborhoodName: neighborhoodsTable.name,
    })
    .from(homesTable)
    .innerJoin(neighborhoodsTable, eq(homesTable.neighborhoodId, neighborhoodsTable.id))
    .where(
      neighborhoodId && status && repName
        ? and(
            eq(homesTable.neighborhoodId, neighborhoodId),
            eq(homesTable.currentStatus, status),
            eq(homesTable.lastRepName, repName),
          )
        : neighborhoodId && status
          ? and(eq(homesTable.neighborhoodId, neighborhoodId), eq(homesTable.currentStatus, status))
          : neighborhoodId && repName
            ? and(eq(homesTable.neighborhoodId, neighborhoodId), eq(homesTable.lastRepName, repName))
            : status && repName
              ? and(eq(homesTable.currentStatus, status), eq(homesTable.lastRepName, repName))
              : neighborhoodId
                ? eq(homesTable.neighborhoodId, neighborhoodId)
                : status
                  ? eq(homesTable.currentStatus, status)
                  : repName
                    ? eq(homesTable.lastRepName, repName)
                    : undefined,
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
      repName: homeTasksTable.repName,
    })
    .from(homeTasksTable)
    .where(
      repName
        ? and(eq(homeTasksTable.status, "open"), eq(homeTasksTable.repName, repName))
        : eq(homeTasksTable.status, "open"),
    )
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
      contactName: homesTable.contactName,
      contactPhone: homesTable.contactPhone,
      heareEligible: homesTable.heareEligible,
      hasGas: homesTable.hasGas,
      hvacAge: homesTable.hvacAge,
      latitude: homesTable.latitude,
      longitude: homesTable.longitude,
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

  const [tasks, visits] = await Promise.all([
    db
      .select()
      .from(homeTasksTable)
      .where(eq(homeTasksTable.homeId, id))
      .orderBy(homeTasksTable.dueAt, desc(homeTasksTable.createdAt)),
    db
      .select()
      .from(homeVisitsTable)
      .where(eq(homeVisitsTable.homeId, id))
      .orderBy(desc(homeVisitsTable.visitedAt)),
  ]);

  res.json({ ...home, tasks, visits });
});

export default router;
