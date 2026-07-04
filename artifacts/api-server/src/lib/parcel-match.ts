/**
 * Parcel matching for accurate pin placement.
 *
 * Census geocoder coordinates come from street interpolation, which places
 * pins at the approximate curb position. Parcel centroids from the county
 * assessor are the real building-centroid coordinates.
 *
 * This module loads the DeKalb parcel export once, builds a lookup by
 * normalized street key (house number + street name through type suffix),
 * and exposes matchParcel() for use in the visit-logging flow.
 */

import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";

interface ParcelRecord {
  parcelId: string;
  siteAddress: string;
  latitude: number;
  longitude: number;
  ownerName: string | null;
  appraisedValue: number | null;
  ownerOccupiedProxy: boolean | null;
  subdivisionName: string | null;
}

interface ParcelFile {
  parcels: ParcelRecord[];
}

export interface ParcelMatch {
  latitude: number;
  longitude: number;
  parcelId: string;
  ownerName: string | null;
  appraisedValue: number | null;
}

// Street type suffixes that mark the end of the street name.
// Intentionally excludes ambiguous words that commonly appear inside
// compound street names (view, ridge, valley, meadow, etc.).
const STREET_TYPE_SUFFIXES = new Set([
  "circle", "drive", "road", "street", "lane", "way", "court", "place",
  "terrace", "boulevard", "avenue", "trail", "walk", "cove", "point",
  "run", "path", "crest", "hollow", "springs", "pass", "crossing",
  "row", "parkway", "highway", "loop", "fall", "falls", "manor",
]);

/**
 * Extract a normalized matching key: "house_number street_name [type_suffix]".
 * Strips city, state, and zip so that addresses with different city labels
 * (e.g. "Redan" vs "Stone Mountain" for the same unincorporated area) still match.
 *
 *   "1281 Carriage Trace Circle, Redan, GA, 30087"
 *   "1281 Carriage Trace Circle Stone Mountain, GA 30087"
 *   -> both produce "1281 carriage trace circle"
 */
export function extractStreetKey(address: string): string {
  let s = address.toLowerCase().trim();
  s = s.replace(/[^a-z0-9\s]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  const words = s.split(" ");

  const result: string[] = [];
  for (const w of words) {
    result.push(w);
    if (STREET_TYPE_SUFFIXES.has(w)) break;
  }
  return result.length > 0 ? result.join(" ") : s;
}

let parcelMap: Map<string, ParcelRecord[]> | null = null;
let _parcelCount = 0;

function getParcelMap(): Map<string, ParcelRecord[]> {
  if (parcelMap) return parcelMap;

  const dir = resolve(process.cwd(), "data/parcel-subdivision-pilot");
  let files: string[] = [];
  try {
    files = readdirSync(dir)
      .filter((f) => (f.startsWith("dekalb-") || f.startsWith("gwinnett-")) && f.endsWith(".parcels.json"))
      .map((f) => join(dir, f));
  } catch {
    // Directory doesn't exist - return empty map
    parcelMap = new Map();
    _parcelCount = 0;
    return parcelMap;
  }

  parcelMap = new Map<string, ParcelRecord[]>();
  let total = 0;
  for (const filePath of files) {
    const raw = readFileSync(filePath, "utf-8");
    const data = JSON.parse(raw) as ParcelFile;
    for (const parcel of data.parcels) {
      const key = extractStreetKey(parcel.siteAddress);
      const arr = parcelMap.get(key);
      if (arr) {
        arr.push(parcel);
      } else {
        parcelMap.set(key, [parcel]);
      }
    }
    total += data.parcels.length;
  }
  _parcelCount = total;
  return parcelMap;
}

/**
 * Try to match a visit address to a DeKalb parcel.
 * Returns parcel centroid coordinates + metadata, or null if no match.
 */
export function matchParcel(address: string): ParcelMatch | null {
  const map = getParcelMap();
  const key = extractStreetKey(address);
  const candidates = map.get(key);

  if (!candidates || candidates.length === 0) return null;

  // Single match: return directly.
  if (candidates.length === 1) {
    return toMatch(candidates[0]);
  }

  // Multiple matches (collision on street key, e.g. "625 lakewater view"
  // matching both "Drive" and "Lane"). Fall back to full normalized address
  // comparison to pick the best one.
  const normalized = address
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  let best: ParcelRecord | null = null;
  let bestScore = -1;
  for (const parcel of candidates) {
    const parcelNorm = parcel.siteAddress
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    // Count matching words as a simple similarity score
    const visitWords = new Set(normalized.split(" "));
    const parcelWords = parcelNorm.split(" ");
    let score = 0;
    for (const w of parcelWords) {
      if (visitWords.has(w)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      best = parcel;
    }
  }

  return best ? toMatch(best) : null;
}

function toMatch(p: ParcelRecord): ParcelMatch {
  return {
    latitude: p.latitude,
    longitude: p.longitude,
    parcelId: p.parcelId,
    ownerName: p.ownerName,
    appraisedValue: p.appraisedValue,
  };
}

/** Returns the total number of parcels loaded (for diagnostics). */
export function parcelCount(): number {
  getParcelMap();
  return _parcelCount;
}
