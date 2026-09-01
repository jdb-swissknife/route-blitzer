/**
 * Zone boundary geometry — pure-TS implementations matching the repo's
 * no-turf convention (see parcel-hulls.ts monotone-chain hull).
 *
 * All coordinates are GeoJSON [lng, lat] pairs. Rings are treated as
 * unclosed ordered rings (repo convention: closing point not stored).
 */

export type Ring = number[][];

const RING_MAX_POINTS = 2000;

export function isValidRing(ring: unknown): ring is Ring {
  if (!Array.isArray(ring) || ring.length < 3 || ring.length > RING_MAX_POINTS) return false;
  for (const point of ring) {
    if (!Array.isArray(point) || point.length !== 2) return false;
    const [lng, lat] = point;
    if (typeof lng !== "number" || !Number.isFinite(lng)) return false;
    if (typeof lat !== "number" || !Number.isFinite(lat)) return false;
    if (lat < -90 || lat > 90) return false;
    if (lng < -180 || lng > 180) return false;
  }
  return true;
}

/** Ray casting; handles unclosed rings. */
export function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Spherical-ish polygon area in normalized planar degrees^2 using the
 * shoelace formula on raw lng/lat (adequate for small neighborhood-scale
 * polygons where the lat/lng -> planar distortion is negligible relative
 * to the 50% threshold decision, not for measurement).
 */
export function ringArea(ring: Ring): number {
  let sum = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[(i + 1) % n]!;
    sum += xi * yj - xj * yi;
  }
  return Math.abs(sum) / 2;
}

/**
 * Intersection area of two convex rings via Sutherland–Hodgman clipping.
 * The drawn boundaries and parcel hulls used here are convex (monotone
 * chain hulls); for non-convex drawn rings the result is an
 * approximation used only for the >50% tiebreak, not for measurement.
 */
export function convexIntersectionArea(a: Ring, b: Ring): number {
  let output = a;
  for (let i = 0; i < b.length; i++) {
    if (output.length === 0) return 0;
    const [cx, cy] = b[i]!;
    const [dx, dy] = b[(i + 1) % b.length]!;
    const input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const [px, py] = input[j]!;
      const [qx, qy] = input[(j + 1) % input.length]!;
      const pSide = (dx - cx) * (py - cy) - (dy - cy) * (px - cx);
      const qSide = (dx - cx) * (qy - cy) - (dy - cy) * (qx - cx);
      if (pSide >= 0) output.push([px, py]);
      if ((pSide > 0 && qSide < 0) || (pSide < 0 && qSide > 0)) {
        const t = pSide / (pSide - qSide);
        output.push([px + t * (qx - px), py + t * (qy - py)]);
      }
    }
  }
  return ringArea(output);
}

/** Fraction of ring `a` covered by ring `b` (0..1). */
export function coverageFraction(a: Ring, b: Ring): number {
  const area = ringArea(a);
  if (area === 0) return 0;
  return convexIntersectionArea(a, b) / area;
}

/**
 * Derive zone membership for one neighborhood from a boundary:
 * centroid inside boundary => member; else intersection >50% tiebreak.
 */
export function deriveMembership(
  boundary: Ring,
  neighborhood: { latitude: number | null; longitude: number | null; hull: Ring | null },
): boolean {
  if (neighborhood.latitude != null && neighborhood.longitude != null) {
    if (pointInRing(neighborhood.longitude, neighborhood.latitude, boundary)) return true;
  }
  if (neighborhood.hull && neighborhood.hull.length >= 3) {
    return coverageFraction(neighborhood.hull, boundary) > 0.5;
  }
  return false;
}
