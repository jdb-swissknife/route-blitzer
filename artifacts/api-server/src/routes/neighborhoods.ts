import { Router, type IRouter } from "express";
import { eq, sql, and, gte, lte, desc, isNotNull } from "drizzle-orm";
import {
  db,
  neighborhoodsTable,
  homeVisitsTable,
  type Neighborhood,
} from "@workspace/db";

const router: IRouter = Router();

// List neighborhoods with optional filters
router.get("/neighborhoods", async (req, res): Promise<void> => {
  const zip = req.query.zip as string | undefined;
  const minScore = req.query.minScore ? parseInt(req.query.minScore as string) : undefined;
  const tier = req.query.tier as string | undefined;

  const conditions = [];
  if (zip) conditions.push(eq(neighborhoodsTable.zip, zip));
  if (minScore != null) conditions.push(gte(neighborhoodsTable.knockScore, minScore));
  if (tier) conditions.push(eq(neighborhoodsTable.scoreTier, tier));

  const neighborhoods = await db
    .select({
      id: neighborhoodsTable.id,
      name: neighborhoodsTable.name,
      city: neighborhoodsTable.city,
      zip: neighborhoodsTable.zip,
      county: neighborhoodsTable.county,
      startAddress: neighborhoodsTable.startAddress,
      latitude: neighborhoodsTable.latitude,
      longitude: neighborhoodsTable.longitude,
      knockScore: neighborhoodsTable.knockScore,
      scoreTier: neighborhoodsTable.scoreTier,
      yearBuiltAvg: neighborhoodsTable.yearBuiltAvg,
      isGas: neighborhoodsTable.isGas,
      ownerOccupancyPct: neighborhoodsTable.ownerOccupancyPct,
      medianIncome: neighborhoodsTable.medianIncome,
      medianHomeValue: neighborhoodsTable.medianHomeValue,
      longOwnershipPct: neighborhoodsTable.longOwnershipPct,
      roofScore: neighborhoodsTable.roofScore,
      englishSpeakingPct: neighborhoodsTable.englishSpeakingPct,
      scoreBreakdown: neighborhoodsTable.scoreBreakdown,
      lastKnockedAt: neighborhoodsTable.lastKnockedAt,
      doorsKnocked: neighborhoodsTable.doorsKnocked,
      notes: neighborhoodsTable.notes,
    })
    .from(neighborhoodsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(neighborhoodsTable.knockScore));

  res.json(neighborhoods);
});

// Get single neighborhood with visit history
router.get("/neighborhoods/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [neighborhood] = await db
    .select()
    .from(neighborhoodsTable)
    .where(eq(neighborhoodsTable.id, id));

  if (!neighborhood) {
    res.status(404).json({ error: "Neighborhood not found" });
    return;
  }

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      streetAddress: homeVisitsTable.streetAddress,
      visitedAt: homeVisitsTable.visitedAt,
      outcome: homeVisitsTable.outcome,
      contactName: homeVisitsTable.contactName,
      contactPhone: homeVisitsTable.contactPhone,
      hvacAge: homeVisitsTable.hvacAge,
      hasGas: homeVisitsTable.hasGas,
      heareEligible: homeVisitsTable.heareEligible,
      notes: homeVisitsTable.notes,
    })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.neighborhoodId, id))
    .orderBy(desc(homeVisitsTable.visitedAt));

  res.json({ ...neighborhood, visits });
});

// Create neighborhood
router.post("/neighborhoods", async (req, res): Promise<void> => {
  const [created] = await db
    .insert(neighborhoodsTable)
    .values(req.body)
    .returning();
  res.status(201).json(created);
});

// Update neighborhood
router.put("/neighborhoods/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  const [updated] = await db
    .update(neighborhoodsTable)
    .set({ ...req.body, updatedAt: new Date() })
    .where(eq(neighborhoodsTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Neighborhood not found" });
    return;
  }
  res.json(updated);
});

// Get all distinct zips (for filter dropdowns)
router.get("/neighborhoods/meta/zips", async (_req, res): Promise<void> => {
  const result = await db
    .selectDistinct({ zip: neighborhoodsTable.zip })
    .from(neighborhoodsTable)
    .orderBy(neighborhoodsTable.zip);
  res.json(result.map((r: { zip: string }) => r.zip));
});

export default router;
