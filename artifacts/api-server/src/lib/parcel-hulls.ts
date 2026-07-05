/**
 * Parcel-level convex hull computation per subdivision.
 *
 * Loads parcel JSON files from data/parcel-subdivision-pilot/,
 * groups coordinates by subdivisionName, and computes a convex hull
 * for each. The hull is a polygon ring of [lng, lat] pairs.
 *
 * Hulls are matched to DB neighborhoods by exact subdivision name.
 */

import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";

// Andrew's monotone chain convex hull.
// Points are [lng, lat] pairs. Returns ordered hull ring (not closed).
function convexHull(points: number[][]): number[][] {
  if (points.length < 3) return points;
  const pts = [...points].sort(
    (a, b) => a[0] - b[0] || a[1] - b[1],
  );
  const cross = (o: number[], a: number[], b: number[]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: number[][] = [];
  for (const p of pts) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: number[][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

interface ParcelRecord {
  latitude: number;
  longitude: number;
  subdivisionName: string | null;
}

interface ParcelFile {
  parcels: ParcelRecord[];
}

// Cache: subdivisionName (exact) -> hull ring [lng, lat][] | null
let hullCache: Map<string, number[][] | null> | null = null;

function loadHulls(): Map<string, number[][] | null> {
  if (hullCache) return hullCache;

  const cache = new Map<string, number[][] | null>();
  const dir = resolve(process.cwd(), "data/parcel-subdivision-pilot");

  let files: string[] = [];
  try {
    files = readdirSync(dir)
      .filter(
        (f) =>
          (f.startsWith("dekalb-") || f.startsWith("gwinnett-")) &&
          f.endsWith(".parcels.json"),
      )
      .map((f) => join(dir, f));
  } catch {
    // Directory doesn't exist
    hullCache = cache;
    return cache;
  }

  // Group parcel coordinates by subdivision name
  const grouped = new Map<string, number[][]>();

  for (const filePath of files) {
    const raw = readFileSync(filePath, "utf-8");
    const data = JSON.parse(raw) as ParcelFile;

    for (const parcel of data.parcels) {
      if (!parcel.subdivisionName || !parcel.latitude || !parcel.longitude) {
        continue;
      }
      const coords: number[] = [parcel.longitude, parcel.latitude];
      const arr = grouped.get(parcel.subdivisionName);
      if (arr) {
        arr.push(coords);
      } else {
        grouped.set(parcel.subdivisionName, [coords]);
      }
    }
  }

  // Compute hull for each subdivision
  for (const [name, points] of grouped) {
    if (points.length < 3) {
      cache.set(name, null);
    } else {
      cache.set(name, convexHull(points));
    }
  }

  hullCache = cache;
  return cache;
}

/**
 * Get the convex hull polygon for a neighborhood by its subdivision name.
 * Returns [lng, lat][] ring (not closed), or null if no parcel data.
 */
export function getNeighborhoodHull(subdivisionName: string): number[][] | null {
  const cache = loadHulls();
  return cache.get(subdivisionName) ?? null;
}

/**
 * Get hulls for multiple neighborhoods at once.
 * Returns a map of neighborhoodId -> hull ring (or null).
 */
export function getNeighborhoodHulls(
  neighborhoods: Array<{ id: number; name: string }>,
): Map<number, number[][] | null> {
  const cache = loadHulls();
  const result = new Map<number, number[][] | null>();
  for (const nb of neighborhoods) {
    result.set(nb.id, cache.get(nb.name) ?? null);
  }
  return result;
}
