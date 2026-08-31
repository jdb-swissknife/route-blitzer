import { Router, type IRouter } from "express";
import { eq, and, gte, lte, desc, notInArray, sql, isNotNull, isNull } from "drizzle-orm";
import {
  db,
  neighborhoodsTable,
  routePlansTable,
  routePlanNeighborhoodsTable,
  homeVisitsTable,
} from "@workspace/db";

const router: IRouter = Router();

// Subdivision names that indicate multi-family / shared-HVAC developments
// where door-to-door replacement doesn't apply.
const CONDO_NAME_PATTERNS = /\b(CONDO|CONDOMINIUM|TOWNHOME|TOWNHOMES|TOWNHOUSE|TOWNHOUSES)\b/i;

function isExcludedSubdivisionName(name: string): boolean {
  return CONDO_NAME_PATTERNS.test(name);
}

// Get route plans for a date range
router.get("/routes", async (req, res): Promise<void> => {
  const startDate = req.query.startDate as string;
  const endDate = req.query.endDate as string;
  const repName = req.repName ?? (req.query.repName as string) ?? "rep";

  const conditions = [eq(routePlansTable.repName, repName), isNull(routePlansTable.blitzCampaignId)];
  if (startDate) conditions.push(gte(routePlansTable.routeDate, startDate));

  const plans = await db
    .select()
    .from(routePlansTable)
    .where(and(...conditions))
    .orderBy(routePlansTable.routeDate);

  // For each plan, fetch its neighborhoods
  const result = [];
  for (const plan of plans) {
    if (endDate && plan.routeDate > endDate) break;
    const stops = await db
      .select({
        stopOrder: routePlanNeighborhoodsTable.stopOrder,
        driveTimeFromPrevMin: routePlanNeighborhoodsTable.driveTimeFromPrevMin,
        driveDistFromPrevMiles: routePlanNeighborhoodsTable.driveDistFromPrevMiles,
        neighborhood: neighborhoodsTable,
      })
      .from(routePlanNeighborhoodsTable)
      .innerJoin(neighborhoodsTable, eq(routePlanNeighborhoodsTable.neighborhoodId, neighborhoodsTable.id))
      .where(eq(routePlanNeighborhoodsTable.routePlanId, plan.id))
      .orderBy(routePlanNeighborhoodsTable.stopOrder);

    result.push({ ...plan, stops });
  }

  res.json(result);
});

// Generate a 2-day route plan
// Picks top-scoring neighborhoods not knocked in last 14 days,
// greedily routes by proximity.
router.post("/routes/generate", async (req, res): Promise<void> => {
  const repName = req.repName ?? (req.body.repName as string) ?? "rep";
  const startDateStr = req.body.startDate as string;

  if (!startDateStr) {
    res.status(400).json({ error: "startDate is required (YYYY-MM-DD)" });
    return;
  }

  const startDate = new Date(startDateStr);
  const day2 = new Date(startDate);
  day2.setDate(day2.getDate() + 1);

  // Neighborhoods knocked in last 14 days
  const fourteenDaysAgo = new Date();
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

  const recentlyKnocked = await db
    .selectDistinct({ id: homeVisitsTable.neighborhoodId })
    .from(homeVisitsTable)
    .where(gte(homeVisitsTable.visitedAt, fourteenDaysAgo));

  const recentIds = recentlyKnocked.map((r: { id: number }) => r.id);

  // Neighborhoods already assigned to existing route plans (dedup across calls)
  const alreadyAssigned = await db
    .selectDistinct({ id: routePlanNeighborhoodsTable.neighborhoodId })
    .from(routePlanNeighborhoodsTable)
    .innerJoin(routePlansTable, eq(routePlanNeighborhoodsTable.routePlanId, routePlansTable.id))
    .where(isNull(routePlansTable.blitzCampaignId));

  const assignedIds = alreadyAssigned.map((r: { id: number }) => r.id);

  // Get candidate neighborhoods: scored, not recently knocked, not already routed
  let candidates = await db
    .select()
    .from(neighborhoodsTable)
    .where(
      and(
        gte(neighborhoodsTable.knockScore, 70),
        lte(neighborhoodsTable.medianHomeValue, 300000),
        isNotNull(neighborhoodsTable.latitude),
        isNotNull(neighborhoodsTable.longitude),
        ...recentIds.length > 0 ? [notInArray(neighborhoodsTable.id, recentIds)] : [],
        ...assignedIds.length > 0 ? [notInArray(neighborhoodsTable.id, assignedIds)] : [],
      ),
    )
    .orderBy(desc(neighborhoodsTable.knockScore));

  // Filter out condo/townhome subdivisions (shared HVAC, not door-to-door targets)
  candidates = candidates.filter((c) => !isExcludedSubdivisionName(c.name));

  if (candidates.length === 0) {
    res.status(404).json({ error: "No available neighborhoods to route. Try lowering the score threshold or waiting for the 14-day cooldown." });
    return;
  }

  // Split into 2 days: 3 neighborhoods per day
  const neighborhoodsPerDay = 3;
  const totalNeeded = neighborhoodsPerDay * 2;

  // Take top candidates by score
  const selected = candidates.slice(0, totalNeeded);

  // --- Geographic clustering: group selected neighborhoods into 2 days by proximity ---
  // Instead of alternating days by score rank, we cluster so each day's stops
  // are geographically close together (minimizing drive time between stops).
  type Candidate = (typeof selected)[number];
  const days: { date: Date; stops: Candidate[] }[] = [
    { date: startDate, stops: [] },
    { date: day2, stops: [] },
  ];

  if (selected.length <= neighborhoodsPerDay) {
    // Fewer than perDay: all go on day 1
    days[0].stops = [...selected];
  } else {
    // Find the two farthest-apart neighborhoods as day anchors
    let maxDist = 0;
    let anchorAIdx = 0;
    let anchorBIdx = 1;
    for (let i = 0; i < selected.length; i++) {
      for (let j = i + 1; j < selected.length; j++) {
        const d = haversineMiles(
          selected[i].latitude!, selected[i].longitude!,
          selected[j].latitude!, selected[j].longitude!,
        );
        if (d > maxDist) {
          maxDist = d;
          anchorAIdx = i;
          anchorBIdx = j;
        }
      }
    }

    const anchorA = selected[anchorAIdx];
    const anchorB = selected[anchorBIdx];

    // Assign remaining neighborhoods to nearest anchor
    const remaining = selected.filter((_, i) => i !== anchorAIdx && i !== anchorBIdx);
    remaining.sort((a, b) => (b.knockScore ?? 0) - (a.knockScore ?? 0)); // higher score gets priority placement

    for (const nb of remaining) {
      const distA = haversineMiles(nb.latitude!, nb.longitude!, anchorA.latitude!, anchorA.longitude!);
      const distB = haversineMiles(nb.latitude!, nb.longitude!, anchorB.latitude!, anchorB.longitude!);

      if (distA <= distB && days[0].stops.length < neighborhoodsPerDay) {
        days[0].stops.push(nb);
      } else if (days[1].stops.length < neighborhoodsPerDay) {
        days[1].stops.push(nb);
      } else if (days[0].stops.length < neighborhoodsPerDay) {
        days[0].stops.push(nb);
      }
    }

    // Prepend anchors
    days[0].stops.unshift(anchorA);
    days[1].stops.unshift(anchorB);
  }

  // Within each day, order stops by greedy nearest-neighbor
  // Optional: start from a staging area if provided
  const startLat = typeof req.body.startLat === "number" ? req.body.startLat : null;
  const startLng = typeof req.body.startLng === "number" ? req.body.startLng : null;

  for (const day of days) {
    if (day.stops.length <= 1) continue;
    const ordered: Candidate[] = [];
    const pool = [...day.stops];

    // Start from staging area if provided, else highest score
    if (startLat != null && startLng != null) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const d = haversineMiles(startLat, startLng, pool[i].latitude!, pool[i].longitude!);
        if (d < bestDist) { bestDist = d; bestIdx = i; }
      }
      ordered.push(pool.splice(bestIdx, 1)[0]);
    } else {
      ordered.push(pool.shift()!); // highest score first
    }

    while (pool.length > 0) {
      const last = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const d = haversineMiles(last.latitude!, last.longitude!, pool[i].latitude!, pool[i].longitude!);
        if (d < bestDist) { bestDist = d; bestIdx = i; }
      }
      ordered.push(pool.splice(bestIdx, 1)[0]);
    }

    day.stops = ordered;
  }

  // Create route plans
  const result = [];
  for (const day of days) {
    if (day.stops.length === 0) continue;

    const dateStr = day.date.toISOString().split("T")[0];

    // Check if a plan already exists for this date
    const existing = await db
      .select()
      .from(routePlansTable)
      .where(
        and(
          eq(routePlansTable.repName, repName),
          eq(routePlansTable.routeDate, dateStr),
          isNull(routePlansTable.blitzCampaignId),
        ),
      );

    let planId: number;

    if (existing.length > 0) {
      // Replace existing plan
      await db
        .delete(routePlanNeighborhoodsTable)
        .where(eq(routePlanNeighborhoodsTable.routePlanId, existing[0].id));
      planId = existing[0].id;
    } else {
      const [plan] = await db
        .insert(routePlansTable)
        .values({
          repName,
          routeDate: dateStr,
          status: "planned",
        })
        .returning();
      planId = plan.id;
    }

    // Fetch real OSRM drive times for consecutive stops
    const driveEstimates = await Promise.all(
      day.stops.slice(1).map((nb, i) => {
        const prev = day.stops[i];
        return osrmLeg(
          prev.latitude!, prev.longitude!,
          nb.latitude!, nb.longitude!,
        );
      }),
    );

    // Insert stops with drive estimates
    for (let i = 0; i < day.stops.length; i++) {
      const nb = day.stops[i];
      let driveTime: number | null = null;
      let driveDist: number | null = null;

      if (i > 0) {
        const est = driveEstimates[i - 1];
        driveTime = est.minutes;
        driveDist = est.miles;
      }

      await db.insert(routePlanNeighborhoodsTable).values({
        routePlanId: planId,
        neighborhoodId: nb.id,
        stopOrder: i,
        driveTimeFromPrevMin: driveTime,
        driveDistFromPrevMiles: driveDist,
      });
    }

    // Fetch the complete plan with neighborhoods
    const stops = await db
      .select({
        stopOrder: routePlanNeighborhoodsTable.stopOrder,
        driveTimeFromPrevMin: routePlanNeighborhoodsTable.driveTimeFromPrevMin,
        driveDistFromPrevMiles: routePlanNeighborhoodsTable.driveDistFromPrevMiles,
        neighborhood: neighborhoodsTable,
      })
      .from(routePlanNeighborhoodsTable)
      .innerJoin(neighborhoodsTable, eq(routePlanNeighborhoodsTable.neighborhoodId, neighborhoodsTable.id))
      .where(eq(routePlanNeighborhoodsTable.routePlanId, planId))
      .orderBy(routePlanNeighborhoodsTable.stopOrder);

    result.push({
      id: planId,
      repName,
      routeDate: dateStr,
      status: "planned",
      stops,
    });
  }

  res.status(201).json(result);
});

// Update route plan status
router.put("/routes/:id/status", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  const status = req.body.status as string;

  const [updated] = await db
    .update(routePlansTable)
    .set({ status })
    .where(and(eq(routePlansTable.id, id), isNull(routePlansTable.blitzCampaignId)))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Route plan not found" });
    return;
  }
  res.json(updated);
});

// Haversine distance in miles (kept as fallback)
function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3959; // Earth radius in miles
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// --- OSRM real drive time/distance ---
const OSRM_BASE = "http://router.project-osrm.org/route/v1/driving";
const osrmCache = new Map<string, { minutes: number; miles: number }>();

function coordKey(lat1: number, lon1: number, lat2: number, lon2: number): string {
  return `${lon1.toFixed(5)},${lat1.toFixed(5)};${lon2.toFixed(5)},${lat2.toFixed(5)}`;
}

/**
 * Fetch real drive time and distance between two points via OSRM.
 * Falls back to haversine estimate on any error.
 * Results cached by coordinate pair.
 */
async function osrmLeg(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): Promise<{ minutes: number; miles: number }> {
  const key = coordKey(lat1, lon1, lat2, lon2);
  const cached = osrmCache.get(key);
  if (cached) return cached;

  try {
    const url = `${OSRM_BASE}/${lon1.toFixed(6)},${lat1.toFixed(6)};${lon2.toFixed(6)},${lat2.toFixed(6)}?overview=false`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!resp.ok) throw new Error(`OSRM HTTP ${resp.status}`);
    const data = (await resp.json()) as { routes?: { duration: number; distance: number }[] };
    if (!data.routes?.[0]) throw new Error("No OSRM route");

    const minutes = Math.max(1, Math.round(data.routes[0].duration / 60));
    const miles = +(data.routes[0].distance / 1609.34).toFixed(1);
    const result = { minutes, miles };
    osrmCache.set(key, result);
    return result;
  } catch {
    // Fallback to haversine estimate
    const miles = haversineMiles(lat1, lon1, lat2, lon2);
    const minutes = Math.max(1, Math.round((miles / 30) * 60));
    const result = { minutes, miles };
    osrmCache.set(key, result);
    return result;
  }
}

export default router;
