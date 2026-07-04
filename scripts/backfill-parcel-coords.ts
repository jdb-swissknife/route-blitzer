/**
 * Backfill: match existing homes to DeKalb parcel centroids.
 *
 * For each home, try to match its display_address to a parcel.
 * If matched, update latitude/longitude to the parcel centroid and set
 * parcel_id + owner_name. Log match rate.
 *
 * Usage:
 *   DATABASE_URL='postgres:///route_blitzer?host=/var/run/postgresql' \
 *   npx tsx scripts/backfill-parcel-coords.ts
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

const STREET_TYPE_SUFFIXES = new Set([
  "circle", "drive", "road", "street", "lane", "way", "court", "place",
  "terrace", "boulevard", "avenue", "trail", "walk", "cove", "point",
  "run", "path", "crest", "hollow", "springs", "pass", "crossing",
  "row", "parkway", "highway", "loop", "fall", "falls", "manor",
]);

function extractStreetKey(address: string): string {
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

interface ParcelRecord {
  parcelId: string;
  siteAddress: string;
  latitude: number;
  longitude: number;
  ownerName: string | null;
}

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  // Load parcels
  const dataPath = resolve(process.cwd(), "data/parcel-subdivision-pilot/dekalb-30087.parcels.json");
  const data = JSON.parse(readFileSync(dataPath, "utf-8"));
  const parcels: ParcelRecord[] = data.parcels;

  // Build lookup
  const map = new Map<string, ParcelRecord>();
  for (const p of parcels) {
    const key = extractStreetKey(p.siteAddress);
    if (!map.has(key)) map.set(key, p);
  }
  console.log(`Loaded ${parcels.length} parcels, ${map.size} unique keys`);

  // Fetch all homes
  const result = await pool.query("SELECT id, display_address FROM homes ORDER BY id");
  console.log(`Found ${result.rows.length} homes to backfill\n`);

  let matched = 0;
  let unmatched = 0;

  for (const row of result.rows) {
    const key = extractStreetKey(row.display_address);
    const parcel = map.get(key);
    if (parcel) {
      await pool.query(
        `UPDATE homes SET latitude = $1, longitude = $2, parcel_id = $3, owner_name = $4, updated_at = NOW() WHERE id = $5`,
        [parcel.latitude, parcel.longitude, parcel.parcelId, parcel.ownerName, row.id],
      );
      console.log(`  [MATCH] home#${row.id} "${row.display_address}" -> parcel ${parcel.parcelId} (${parcel.latitude}, ${parcel.longitude})`);
      matched++;
    } else {
      console.log(`  [MISS]  home#${row.id} "${row.display_address}" (key: "${key}") -- keeping existing coords`);
      unmatched++;
    }
  }

  console.log(`\nDone: ${matched} matched, ${unmatched} unmatched out of ${result.rows.length} homes`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
