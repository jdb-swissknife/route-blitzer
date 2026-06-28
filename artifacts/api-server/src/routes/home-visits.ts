import { Router, type IRouter } from "express";
import { eq, desc, sql } from "drizzle-orm";
import {
  db,
  homeVisitsTable,
  neighborhoodsTable,
  notesTable,
  mediaTable,
} from "@workspace/db";

const router: IRouter = Router();

// List home visits, optionally filtered by neighborhood
router.get("/visits", async (req, res): Promise<void> => {
  const neighborhoodId = req.query.neighborhoodId
    ? parseInt(req.query.neighborhoodId as string)
    : undefined;

  const conditions = [];
  if (neighborhoodId) conditions.push(eq(homeVisitsTable.neighborhoodId, neighborhoodId));

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      neighborhoodId: homeVisitsTable.neighborhoodId,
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
    .where(conditions.length > 0 ? eq(homeVisitsTable.neighborhoodId, neighborhoodId!) : undefined)
    .orderBy(desc(homeVisitsTable.visitedAt));

  res.json(visits);
});

// Get single visit with notes and media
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

// Log a door knock
router.post("/visits", async (req, res): Promise<void> => {
  const [visit] = await db
    .insert(homeVisitsTable)
    .values({
      ...req.body,
      visitedAt: req.body.visitedAt ? new Date(req.body.visitedAt) : new Date(),
    })
    .returning();

  // Update neighborhood's lastKnockedAt and door count
  await db
    .update(neighborhoodsTable)
    .set({
      lastKnockedAt: new Date(),
      doorsKnocked: sql`${neighborhoodsTable.doorsKnocked} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(neighborhoodsTable.id, visit.neighborhoodId));

  res.status(201).json(visit);
});

// Update visit
router.put("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  const updateData: Record<string, unknown> = {};

  const fields = [
    "streetAddress", "outcome", "contactName", "contactPhone",
    "hvacAge", "hvacBrand", "hasGas", "heareEligible",
    "financingStatus", "notes", "repName",
  ];

  for (const f of fields) {
    if (req.body[f] !== undefined) updateData[f] = req.body[f];
  }
  if (req.body.nextActionDate !== undefined) {
    updateData.nextActionDate = req.body.nextActionDate ? new Date(req.body.nextActionDate) : null;
  }

  const [updated] = await db
    .update(homeVisitsTable)
    .set(updateData)
    .where(eq(homeVisitsTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  res.json(updated);
});

// Delete visit
router.delete("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  await db.delete(homeVisitsTable).where(eq(homeVisitsTable.id, id));
  res.sendStatus(204);
});

export default router;
