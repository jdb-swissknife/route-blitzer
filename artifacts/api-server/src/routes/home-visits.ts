import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  homeTasksTable,
  homeVisitsTable,
  homesTable,
  neighborhoodsTable,
  notesTable,
  mediaTable,
} from "@workspace/db";
import {
  deriveVisitWorkflow,
  rederiveHomeState,
  type VisitOutcome,
  type VisitRowForRederive,
} from "../lib/home-state";

const router: IRouter = Router();

function parseOptionalDate(value: unknown): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function syncHomeFromVisits(tx: any, homeId: number): Promise<void> {
  const visits = await tx
    .select({
      id: homeVisitsTable.id,
      streetAddress: homeVisitsTable.streetAddress,
      outcome: homeVisitsTable.outcome,
      visitedAt: homeVisitsTable.visitedAt,
      nextActionDate: homeVisitsTable.nextActionDate,
      repName: homeVisitsTable.repName,
      contactName: homeVisitsTable.contactName,
      contactPhone: homeVisitsTable.contactPhone,
      notes: homeVisitsTable.notes,
      hvacAge: homeVisitsTable.hvacAge,
      hasGas: homeVisitsTable.hasGas,
      heareEligible: homeVisitsTable.heareEligible,
    })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.homeId, homeId));

  const newState = rederiveHomeState(visits as VisitRowForRederive[]);

  await tx
    .update(homesTable)
    .set({
      currentStatus: newState.currentStatus,
      currentStatusUpdatedAt: new Date(),
      lastVisitedAt: newState.lastVisitedAt,
      lastOutcome: newState.lastOutcome,
      bookedForAt: newState.bookedForAt,
      lastRepName: newState.lastRepName,
      contactName: newState.contactName,
      contactPhone: newState.contactPhone,
      notesSummary: newState.notesSummary,
      hvacAge: newState.hvacAge,
      hasGas: newState.hasGas,
      heareEligible: newState.heareEligible,
      updatedAt: new Date(),
    })
    .where(eq(homesTable.id, homeId));

  await tx
    .update(homeTasksTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(homeTasksTable.homeId, homeId), eq(homeTasksTable.status, "open")));

  if (visits.length === 0) return;

  const latest = [...visits].sort(
    (a, b) => new Date(b.visitedAt).getTime() - new Date(a.visitedAt).getTime(),
  )[0];

  if (!latest.streetAddress?.trim()) return;

  const workflow = deriveVisitWorkflow({
    outcome: latest.outcome as VisitOutcome,
    streetAddress: latest.streetAddress,
    nextActionDate: latest.nextActionDate,
  });

  if (!workflow.taskToCreate) return;

  await tx.insert(homeTasksTable).values({
    homeId,
    sourceVisitId: latest.id,
    repName: latest.repName,
    taskType: workflow.taskToCreate.taskType,
    status: "open",
    title: workflow.taskToCreate.title,
    details: workflow.taskToCreate.details,
    dueAt: workflow.taskToCreate.dueAt,
    assignedBy: "system",
    taskData: null,
  });
}

router.get("/visits", async (req, res): Promise<void> => {
  const neighborhoodId = req.query.neighborhoodId
    ? parseInt(req.query.neighborhoodId as string)
    : undefined;
  const homeId = req.query.homeId ? parseInt(req.query.homeId as string) : undefined;

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      neighborhoodId: homeVisitsTable.neighborhoodId,
      homeId: homeVisitsTable.homeId,
      neighborhoodName: neighborhoodsTable.name,
      repName: homeVisitsTable.repName,
      streetAddress: homeVisitsTable.streetAddress,
      visitedAt: homeVisitsTable.visitedAt,
      outcome: homeVisitsTable.outcome,
      contactName: homeVisitsTable.contactName,
      contactPhone: homeVisitsTable.contactPhone,
      hvacAge: homeVisitsTable.hvacAge,
      hvacBrand: homeVisitsTable.hvacBrand,
      hasGas: homeVisitsTable.hasGas,
      heareEligible: homeVisitsTable.heareEligible,
      financingStatus: homeVisitsTable.financingStatus,
      nextActionDate: homeVisitsTable.nextActionDate,
      notes: homeVisitsTable.notes,
      noteCount: sql<number>`(SELECT COUNT(*) FROM notes WHERE notes.home_visit_id = ${homeVisitsTable.id})::int`,
    })
    .from(homeVisitsTable)
    .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
    .where(
      neighborhoodId && homeId
        ? and(eq(homeVisitsTable.neighborhoodId, neighborhoodId), eq(homeVisitsTable.homeId, homeId))
        : neighborhoodId
          ? eq(homeVisitsTable.neighborhoodId, neighborhoodId)
          : homeId
            ? eq(homeVisitsTable.homeId, homeId)
            : undefined,
    )
    .orderBy(desc(homeVisitsTable.visitedAt));

  res.json(visits);
});

router.get("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);

  const [visit] = await db
    .select()
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, id));

  if (!visit) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  const notes = await db
    .select()
    .from(notesTable)
    .where(eq(notesTable.homeVisitId, id))
    .orderBy(notesTable.createdAt);

  const media = await db
    .select()
    .from(mediaTable)
    .where(eq(mediaTable.homeVisitId, id))
    .orderBy(mediaTable.createdAt);

  res.json({ ...visit, notes, media });
});

router.post("/visits", async (req, res): Promise<void> => {
  const neighborhoodId = Number(req.body.neighborhoodId);
  if (!Number.isInteger(neighborhoodId) || neighborhoodId <= 0) {
    res.status(400).json({ error: "Valid neighborhoodId is required" });
    return;
  }

  const visitedAt = parseOptionalDate(req.body.visitedAt) ?? new Date();
  const nextActionDate = parseOptionalDate(req.body.nextActionDate);
  const repName = typeof req.body.repName === "string" ? req.body.repName : null;

  let workflow;
  try {
    workflow = deriveVisitWorkflow({
      outcome: req.body.outcome as VisitOutcome,
      streetAddress: req.body.streetAddress,
      nextActionDate,
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Invalid visit payload" });
    return;
  }

  const result = await db.transaction(async (tx) => {
    const [existingHome] = await tx
      .select()
      .from(homesTable)
      .where(
        and(
          eq(homesTable.neighborhoodId, neighborhoodId),
          eq(homesTable.normalizedAddress, workflow.normalizedAddress),
        ),
      )
      .limit(1);

    const homeValues = {
      neighborhoodId,
      displayAddress: String(req.body.streetAddress).trim(),
      normalizedAddress: workflow.normalizedAddress,
      latitude: typeof req.body.latitude === "number" ? req.body.latitude : null,
      longitude: typeof req.body.longitude === "number" ? req.body.longitude : null,
      parcelId: existingHome?.parcelId ?? null,
      ownerName: existingHome?.ownerName ?? null,
      contactName: req.body.contactName ?? null,
      contactPhone: req.body.contactPhone ?? null,
      currentStatus: workflow.currentStatus,
      currentStatusUpdatedAt: visitedAt,
      lastVisitedAt: visitedAt,
      lastOutcome: req.body.outcome as string,
      bookedForAt: workflow.bookedForAt,
      lastRepName: repName,
      heareEligible: req.body.heareEligible ?? "unknown",
      hasGas: req.body.hasGas ?? null,
      hvacAge: req.body.hvacAge ?? null,
      notesSummary: req.body.notes ?? null,
      updatedAt: new Date(),
    };

    const [home] = existingHome
      ? await tx
          .update(homesTable)
          .set(homeValues)
          .where(eq(homesTable.id, existingHome.id))
          .returning()
      : await tx
          .insert(homesTable)
          .values({
            ...homeValues,
            externalHomeKey: null,
            suppressedReason: null,
          })
          .returning();

    const [visit] = await tx
      .insert(homeVisitsTable)
      .values({
        neighborhoodId,
        homeId: home.id,
        repName,
        streetAddress: String(req.body.streetAddress).trim(),
        visitedAt,
        outcome: req.body.outcome as string,
        contactName: req.body.contactName ?? null,
        contactPhone: req.body.contactPhone ?? null,
        hvacAge: req.body.hvacAge ?? null,
        hvacBrand: req.body.hvacBrand ?? null,
        hasGas: req.body.hasGas ?? null,
        heareEligible: req.body.heareEligible ?? "unknown",
        financingStatus: req.body.financingStatus ?? null,
        nextActionDate,
        notes: req.body.notes ?? null,
      })
      .returning();

    await tx
      .update(homeTasksTable)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(homeTasksTable.homeId, home.id), eq(homeTasksTable.status, "open")));

    if (workflow.taskToCreate) {
      await tx.insert(homeTasksTable).values({
        homeId: home.id,
        sourceVisitId: visit.id,
        repName,
        taskType: workflow.taskToCreate.taskType,
        status: "open",
        title: workflow.taskToCreate.title,
        details: workflow.taskToCreate.details,
        dueAt: workflow.taskToCreate.dueAt,
        assignedBy: "system",
        taskData: null,
      });
    }

    await tx
      .update(neighborhoodsTable)
      .set({
        lastKnockedAt: visitedAt,
        doorsKnocked: sql`${neighborhoodsTable.doorsKnocked} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(neighborhoodsTable.id, neighborhoodId));

    return visit;
  });

  res.status(201).json(result);
});

router.put("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  const updateData: Record<string, unknown> = {};

  const fields = [
    "streetAddress",
    "outcome",
    "contactName",
    "contactPhone",
    "hvacAge",
    "hvacBrand",
    "hasGas",
    "heareEligible",
    "financingStatus",
    "notes",
    "repName",
  ];

  for (const field of fields) {
    if (req.body[field] !== undefined) updateData[field] = req.body[field];
  }
  if (req.body.nextActionDate !== undefined) {
    updateData.nextActionDate = req.body.nextActionDate ? new Date(req.body.nextActionDate) : null;
  }

  const [existing] = await db
    .select({ homeId: homeVisitsTable.homeId })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  const updated = await db.transaction(async (tx) => {
    const [visit] = await tx
      .update(homeVisitsTable)
      .set(updateData)
      .where(eq(homeVisitsTable.id, id))
      .returning();

    if (visit?.homeId) {
      await syncHomeFromVisits(tx, visit.homeId);
    }

    return visit;
  });

  res.json(updated);
});

router.delete("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);

  const result = await db.transaction(async (tx) => {
    const [visit] = await tx
      .select({
        homeId: homeVisitsTable.homeId,
        neighborhoodId: homeVisitsTable.neighborhoodId,
      })
      .from(homeVisitsTable)
      .where(eq(homeVisitsTable.id, id))
      .limit(1);

    if (!visit) return null;

    await tx.delete(homeVisitsTable).where(eq(homeVisitsTable.id, id));

    if (visit.homeId) {
      await syncHomeFromVisits(tx, visit.homeId);
    }

    await tx
      .update(neighborhoodsTable)
      .set({
        doorsKnocked: sql`GREATEST(${neighborhoodsTable.doorsKnocked} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(neighborhoodsTable.id, visit.neighborhoodId));

    return visit;
  });

  if (!result) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
