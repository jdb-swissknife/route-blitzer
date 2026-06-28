import { Router, type IRouter } from "express";
import { eq, and, gte, lte, desc, notInArray, sql, isNotNull } from "drizzle-orm";
import {
  db,
  neighborhoodsTable,
  routePlansTable,
  routePlanNeighborhoodsTable,
  homeVisitsTable,
} from "@workspace/db";

const router: IRouter = Router();

// Get route plans for a date range
router.get("/routes", async (req, res): Promise<void> => {
  const startDate = req.query.startDate as string;
  const endDate = req.query.endDate as string;
  const repName = (req.query.repName as string) || "rep";

  const conditions = [eq(routePlansTable.repName, repName)];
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
  const repName = (req.body.repName as string) || "rep";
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
    .from(routePlanNeighborhoodsTable);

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

  if (candidates.length === 0) {
    res.status(404).json({ error: "No available neighborhoods to route. Try lowering the score threshold or waiting for the 14-day cooldown." });
    return;
  }

  // Split into 2 days: 3 neighborhoods per day
  const neighborhoodsPerDay = 3;
  const days = [
    { date: startDate, stops: [] as typeof candidates },
    { date: day2, stops: [] as typeof candidates },
  ];

  // Greedy nearest-neighbor: start from highest score, pick next closest
  const remaining = [...candidates];
  let currentDay = 0;

  while (remaining.length > 0 && days.some((d) => d.stops.length < neighborhoodsPerDay)) {
    const day = days[currentDay];

    if (day.stops.length >= neighborhoodsPerDay) {
      currentDay++;
      if (currentDay >= days.length) break;
      continue;
    }

    if (day.stops.length === 0) {
      // First stop of the day: highest remaining score
      day.stops.push(remaining.shift()!);
    } else {
      // Next stop: closest to last stop in this day
      const lastStop = day.stops[day.stops.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;

      for (let i = 0; i < remaining.length; i++) {
        const c = remaining[i];
        const dist = haversineMiles(
          lastStop.latitude!,
          lastStop.longitude!,
          c.latitude!,
          c.longitude!,
        );
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }

      day.stops.push(remaining.splice(bestIdx, 1)[0]);
    }

    // Move to next day after filling current
    if (day.stops.length >= neighborhoodsPerDay) {
      currentDay++;
    }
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
    .where(eq(routePlansTable.id, id))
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
