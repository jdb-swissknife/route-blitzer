import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  homeVisitsTable,
  homeTasksTable,
  homesTable,
  neighborhoodsTable,
  notesTable,
  mediaTable,
} from "@workspace/db";
import { deriveVisitWorkflow, type VisitOutcome, rederiveHomeState, type VisitRowForRederive } from "../lib/home-state";
import { computeConditionScore, calcTier } from "../lib/scoring";
import { matchParcel } from "../lib/parcel-match";
import { forwardGeocode } from "../lib/geocode";
import { canSeeAllReps } from "../middlewares/local-auth";
import { ensureNeighborhoodAccess } from "./neighborhood-assignments";
import { runCoachingForVisit } from "../lib/coaching-runner";

const router: IRouter = Router();

function parseOptionalDate(value: unknown): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// List home visits, optionally filtered by neighborhood or home
router.get("/visits", async (req, res): Promise<void> => {
  const neighborhoodId = req.query.neighborhoodId
    ? parseInt(req.query.neighborhoodId as string)
    : undefined;
  const homeId = req.query.homeId ? parseInt(req.query.homeId as string) : undefined;
  const repName = typeof req.query.repName === "string" ? req.query.repName : undefined;

  const visits = await db
    .select({
      id: homeVisitsTable.id,
      neighborhoodId: homeVisitsTable.neighborhoodId,
      homeId: homeVisitsTable.homeId,
      neighborhoodName: neighborhoodsTable.name,
      repName: homeVisitsTable.repName,
      repUserId: homeVisitsTable.repUserId,
      streetAddress: homeVisitsTable.streetAddress,
      visitedAt: homeVisitsTable.visitedAt,
      outcome: homeVisitsTable.outcome,
      contactName: homeVisitsTable.contactName,
      contactPhone: homeVisitsTable.contactPhone,
      hvacAge: homeVisitsTable.hvacAge,
      hvacBrand: homeVisitsTable.hvacBrand,
      hvacCondition: homeVisitsTable.hvacCondition,
      roofCondition: homeVisitsTable.roofCondition,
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
      and(
        // Reps are hard-scoped to their own rows via userId
        canSeeAllReps(req.userRole)
          ? undefined
          : req.userId
            ? eq(homeVisitsTable.repUserId, req.userId)
            : eq(homeVisitsTable.repName, req.repName ?? ""),
        // Overlay optional filters on top of the scope
        neighborhoodId
          ? eq(homeVisitsTable.neighborhoodId, neighborhoodId)
          : homeId
            ? eq(homeVisitsTable.homeId, homeId)
            : repName
              ? eq(homeVisitsTable.repName, repName)
              : undefined,
      ),
    )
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

  // Reps can only view their own visits
  if (!canSeeAllReps(req.userRole) && visit.repUserId !== req.userId) {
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

// Log a door knock and update home/task state
router.post("/visits", async (req, res): Promise<void> => {
  const neighborhoodId = Number(req.body.neighborhoodId);
  if (!Number.isInteger(neighborhoodId) || neighborhoodId <= 0) {
    res.status(400).json({ error: "Valid neighborhoodId is required" });
    return;
  }

  const visitedAt = parseOptionalDate(req.body.visitedAt) ?? new Date();
  const nextActionDate = parseOptionalDate(req.body.nextActionDate);

  const access = await ensureNeighborhoodAccess(neighborhoodId, req.userId, req.userRole);
  if (!access.allowed) {
    res.status(403).json({ error: access.message });
    return;
  }

  // repName comes from the authenticated Clerk session, not the request body.
  // Falls back to body.repName for backwards compatibility during transition.
  const repName = req.repName ?? (req.body.repName as string | undefined) ?? null;

  let workflow;
  try {
    workflow = deriveVisitWorkflow({
      outcome: req.body.outcome as VisitOutcome,
      streetAddress: req.body.streetAddress,
      nextActionDate,
      userId: req.userId,
      username: req.repName,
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

    // Try parcel match for accurate centroid coordinates.
    // Parcel centroids are more accurate than GPS (phone) or Census geocoder
    // (street interpolation) for pin placement on the map.
    const parcelMatch = matchParcel(String(req.body.streetAddress).trim());
    const gpsLat = typeof req.body.latitude === "number" ? req.body.latitude : null;
    const gpsLng = typeof req.body.longitude === "number" ? req.body.longitude : null;

    // If no parcel match and no GPS coordinates (manual entry),
    // try server-side geocode (Census + Nominatim) so the home still gets a map pin.
    let finalLat: number | null = parcelMatch ? parcelMatch.latitude : gpsLat;
    let finalLng: number | null = parcelMatch ? parcelMatch.longitude : gpsLng;
    if (finalLat === null && finalLng === null) {
      const geoResult = await forwardGeocode(String(req.body.streetAddress).trim());
      if (geoResult) {
        finalLat = geoResult.latitude;
        finalLng = geoResult.longitude;
      }
    }

    const homeValues = {
      neighborhoodId,
      displayAddress: String(req.body.streetAddress).trim(),
      normalizedAddress: workflow.normalizedAddress,
      latitude: finalLat,
      longitude: finalLng,
      parcelId: parcelMatch ? parcelMatch.parcelId : existingHome?.parcelId ?? null,
      ownerName: parcelMatch ? parcelMatch.ownerName : existingHome?.ownerName ?? null,
      contactName: req.body.contactName ?? null,
      contactPhone: req.body.contactPhone ?? null,
      currentStatus: workflow.currentStatus,
      currentStatusUpdatedAt: visitedAt,
      lastVisitedAt: visitedAt,
      lastOutcome: req.body.outcome as string,
      bookedForAt: workflow.bookedForAt,
      lastRepName: repName,
      lastRepUserId: req.userId ?? null,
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
        repUserId: req.userId ?? null,
        repName: repName,
        streetAddress: String(req.body.streetAddress).trim(),
        visitedAt,
        outcome: req.body.outcome as string,
        contactName: req.body.contactName ?? null,
        contactPhone: req.body.contactPhone ?? null,
        hvacAge: req.body.hvacAge ?? null,
        hvacBrand: req.body.hvacBrand ?? null,
        hvacCondition: req.body.hvacCondition ?? null,
        roofCondition: req.body.roofCondition ?? null,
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
        repUserId: req.userId ?? null,
        repName: repName,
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

    // --- Door-confirmed condition scoring ---
    // When a rep logs HVAC/roof condition, update the neighborhood's
    // door-confirmed factor (max 5 pts) using the strongest signal across
    // all homes visited in this neighborhood.
    if (visit.hvacCondition || visit.roofCondition) {
      const conditionVisits = await tx
        .select({
          hvacCondition: homeVisitsTable.hvacCondition,
          roofCondition: homeVisitsTable.roofCondition,
        })
        .from(homeVisitsTable)
        .where(
          and(
            eq(homeVisitsTable.neighborhoodId, neighborhoodId),
            sql`${homeVisitsTable.hvacCondition} IS NOT NULL OR ${homeVisitsTable.roofCondition} IS NOT NULL`,
          ),
        );

      const maxCondition = conditionVisits.reduce(
        (max, v) => Math.max(max, computeConditionScore(v.hvacCondition, v.roofCondition)),
        0,
      );

      const [nb] = await tx
        .select({ scoreBreakdown: neighborhoodsTable.scoreBreakdown })
        .from(neighborhoodsTable)
        .where(eq(neighborhoodsTable.id, neighborhoodId))
        .limit(1);

      if (nb?.scoreBreakdown) {
        try {
          const breakdown = JSON.parse(nb.scoreBreakdown);
          if (breakdown.model === "parcel-tract-8factor" && Array.isArray(breakdown.rows)) {
            const rows = breakdown.rows.map((r: { key: string; value: number; detail?: string }) => {
              if (r.key === "condition") {
                return {
                  ...r,
                  value: maxCondition,
                  detail: maxCondition > 0
                    ? `Rep confirmed at door (${conditionVisits.length} home${conditionVisits.length !== 1 ? "s" : ""} checked)`
                    : "Not yet confirmed at door",
                };
              }
              return r;
            });

            const totalScore = rows.reduce((sum: number, r: { value: number }) => sum + r.value, 0);
            const tier = calcTier(totalScore);
            const newBreakdown = JSON.stringify({ ...breakdown, rows, totalScore, tier });

            await tx
              .update(neighborhoodsTable)
              .set({
                knockScore: Math.round(totalScore),
                scoreTier: tier,
                scoreBreakdown: newBreakdown,
                updatedAt: new Date(),
              })
              .where(eq(neighborhoodsTable.id, neighborhoodId));
          }
        } catch {
          // score_breakdown parse error: skip condition update
        }
      }
    }

    return visit;
  });

  // --- Auto-run coaching (fire-and-forget) ---
  // Per-visit coaching runs automatically when a visit is logged. We do NOT
  // await it -- the LLM call takes several seconds and the rep doesn't need
  // to wait for it to get their "visit logged" confirmation. The coaching
  // card appears on the Coaching page (and the SSE stream) within seconds.
  // runCoachingForVisit never throws and is self-contained (own run row,
  // dedupeKey, error handling), so we can safely fire it and forget it.
  void runCoachingForVisit(result.id).catch(() => {
    // Swallow -- the function already logs its own errors to agent_runs.
  });

  res.status(201).json(result);
});

// Update visit
router.put("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);

  // Load visit to check ownership before updating
  const [existing] = await db
    .select({ repUserId: homeVisitsTable.repUserId })
    .from(homeVisitsTable)
    .where(eq(homeVisitsTable.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  // Reps can only edit their own visits
  if (!canSeeAllReps(req.userRole) && existing.repUserId !== req.userId) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }

  const updateData: Record<string, unknown> = {};

  const fields = [
    "streetAddress", "outcome", "contactName", "contactPhone",
    "hvacAge", "hvacBrand", "hvacCondition", "roofCondition", "hasGas", "heareEligible",
    "financingStatus", "notes", "repName", "homeId",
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

  res.json(updated);
});

// Delete visit -- re-derives home state, cancels orphaned tasks, recomputes condition score
router.delete("/visits/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);

  const result = await db.transaction(async (tx) => {
    // 1. Find the visit before deleting (need homeId + neighborhoodId)
    const [visit] = await tx
      .select()
      .from(homeVisitsTable)
      .where(eq(homeVisitsTable.id, id));

    if (!visit) return null;

    // Reps can only delete their own visits
    if (!canSeeAllReps(req.userRole) && visit.repUserId !== req.userId) {
      return null; // treated as "not found" by the outer handler
    }

    const { homeId: rawHomeId, neighborhoodId: rawNeighborhoodId } = visit;

    if (!rawHomeId || !rawNeighborhoodId) {
      // Visit not linked to a home/neighborhood -- just delete it
      await tx.delete(homeVisitsTable).where(eq(homeVisitsTable.id, id));
      return { homeId: null, neighborhoodId: null };
    }
    const homeId = rawHomeId;
    const neighborhoodId = rawNeighborhoodId;

    // 2. Cancel any tasks that were created by this specific visit
    //    (must run BEFORE deleting the visit, because the FK has onDelete: set null)
    await tx
      .update(homeTasksTable)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(homeTasksTable.sourceVisitId, id));

    // 3. Delete the visit
    await tx.delete(homeVisitsTable).where(eq(homeVisitsTable.id, id));

    // 4. Re-derive home state from remaining visits
    const remainingVisits = await tx
      .select({
        outcome: homeVisitsTable.outcome,
        visitedAt: homeVisitsTable.visitedAt,
        nextActionDate: homeVisitsTable.nextActionDate,
        repName: homeVisitsTable.repName,
        contactName: homeVisitsTable.contactName,
        contactPhone: homeVisitsTable.contactPhone,
        notes: homeVisitsTable.notes,
        hvacAge: homeVisitsTable.hvacAge,
        hvacCondition: homeVisitsTable.hvacCondition,
        roofCondition: homeVisitsTable.roofCondition,
        hasGas: homeVisitsTable.hasGas,
        heareEligible: homeVisitsTable.heareEligible,
      })
      .from(homeVisitsTable)
      .where(eq(homeVisitsTable.homeId, homeId));

    const newState = rederiveHomeState(remainingVisits as VisitRowForRederive[]);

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

    // 5. Decrement neighborhood doorsKnocked (floor at 0)
    await tx
      .update(neighborhoodsTable)
      .set({
        doorsKnocked: sql`GREATEST(${neighborhoodsTable.doorsKnocked} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(neighborhoodsTable.id, neighborhoodId));

    // 6. Recompute condition score if the deleted visit had condition data
    if (visit.hvacCondition || visit.roofCondition) {
      const conditionVisits = await tx
        .select({
          hvacCondition: homeVisitsTable.hvacCondition,
          roofCondition: homeVisitsTable.roofCondition,
        })
        .from(homeVisitsTable)
        .where(
          and(
            eq(homeVisitsTable.neighborhoodId, neighborhoodId),
            sql`${homeVisitsTable.hvacCondition} IS NOT NULL OR ${homeVisitsTable.roofCondition} IS NOT NULL`,
          ),
        );

      const maxCondition = conditionVisits.reduce(
        (max, v) => Math.max(max, computeConditionScore(v.hvacCondition, v.roofCondition)),
        0,
      );

      const [nb] = await tx
        .select({ scoreBreakdown: neighborhoodsTable.scoreBreakdown })
        .from(neighborhoodsTable)
        .where(eq(neighborhoodsTable.id, neighborhoodId))
        .limit(1);

      if (nb?.scoreBreakdown) {
        try {
          const breakdown = JSON.parse(nb.scoreBreakdown);
          if (breakdown.model === "parcel-tract-8factor" && Array.isArray(breakdown.rows)) {
            const rows = breakdown.rows.map((r: { key: string; value: number; detail?: string }) => {
              if (r.key === "condition") {
                return {
                  ...r,
                  value: maxCondition,
                  detail: maxCondition > 0
                    ? `Rep confirmed at door (${conditionVisits.length} home${conditionVisits.length !== 1 ? "s" : ""} checked)`
                    : "Not yet confirmed at door",
                };
              }
              return r;
            });

            const totalScore = rows.reduce((sum: number, r: { value: number }) => sum + r.value, 0);
            const tier = calcTier(totalScore);
            const newBreakdown = JSON.stringify({ ...breakdown, rows, totalScore, tier });

            await tx
              .update(neighborhoodsTable)
              .set({
                knockScore: Math.round(totalScore),
                scoreTier: tier,
                scoreBreakdown: newBreakdown,
                updatedAt: new Date(),
              })
              .where(eq(neighborhoodsTable.id, neighborhoodId));
          }
        } catch {
          // score_breakdown parse error: skip condition update
        }
      }
    }

    return { homeId, neighborhoodId };
  });

  if (!result) {
    res.status(404).json({ error: "Visit not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
