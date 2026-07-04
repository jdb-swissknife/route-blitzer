/**
 * Fetch Gwinnett County parcels by zip and group into subdivisions.
 *
 * Uses the gis3.gwinnettcounty.com ArcGIS MapServer discovered via the
 * Gwinnett Vertigis GIS viewer (GC_Parcel/MapServer/6).
 *
 * Output: data/parcel-subdivision-pilot/gwinnett-{zip}.parcels.json
 *         data/parcel-subdivision-pilot/gwinnett-{zip}.subdivisions.json
 *
 * Usage:
 *   npx tsx scripts/src/parcel-gwinnett.ts --zip 30047
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

// --- CLI ---
function getArg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}
const zipArg = getArg("--zip");
if (!zipArg) {
  console.error("Usage: npx tsx scripts/src/parcel-gwinnett.ts --zip 30047");
  process.exit(1);
}
const zip = zipArg;

const MAPSERVER_URL = "https://gis3.gwinnettcounty.com/mapvis/rest/services/GISDataBrowser/GC_Parcel/MapServer/6/query";
const PAGE_SIZE = 2000;

// --- Types ---
interface ArcGisFeature {
  attributes: Record<string, unknown>;
  geometry?: { rings?: number[][][] };
}

interface ParcelFact {
  county: "Gwinnett";
  zip: string;
  parcelId: string;
  siteAddress: string;
  city: string | null;
  state: string | null;
  mailingAddress: string | null;
  mailingCity: string | null;
  mailingState: string | null;
  mailingZip: string | null;
  ownerName: string | null;
  subdivisionName: string;
  propertyClass: string | null;
  propertyClassDesc: string | null;
  assessedValue: number | null;
  appraisedValue: number | null;
  dwellingValue: number | null;
  acreage: number | null;
  latitude: number | null;
  longitude: number | null;
  ownerOccupiedProxy: boolean | null;
  source: { service: string; fetchedAt: string };
}

interface SubdivisionAggregate {
  county: "Gwinnett";
  zip: string;
  subdivisionName: string;
  parcelCount: number;
  ownerOccupancyPct: number | null;
  medianAssessedValue: number | null;
  medianAppraisedValue: number | null;
  centroidLatitude: number | null;
  centroidLongitude: number | null;
  sampleStartAddress: string | null;
  yearBuiltMedian: null;
  gasPct: null;
  source: { service: string; fetchedAt: string; limitations: string[] };
}

// --- Helpers ---
function asString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return null;
    const p = Number(t.replaceAll(",", ""));
    return Number.isFinite(p) ? p : null;
  }
  return null;
}

function normalizeWhitespace(v: string): string {
  return v.replace(/\s+/g, " ").trim();
}

function normalizeAddressCore(v: string | null): string | null {
  if (!v) return null;
  let out = v.toUpperCase();
  out = out.replace(/,\s*/g, " ");
  out = out.replace(/\bGA\s+\d{5}(?:-\d{4})?\b/g, " ");
  out = out.replace(/[^A-Z0-9 ]/g, " ");
  out = normalizeWhitespace(out);
  return out.length > 0 ? out : null;
}

function addressesLikelyMatch(site: string | null, mail: string | null): boolean | null {
  const s = normalizeAddressCore(site);
  const m = normalizeAddressCore(mail);
  if (!s || !m) return null;
  if (s === m) return true;
  if (s.startsWith(m) || m.startsWith(s)) return true;
  const st = s.split(" ");
  const mt = m.split(" ");
  if (st.length >= 2 && mt.length >= 2) {
    return st.slice(0, 3).join(" ") === mt.slice(0, 3).join(" ");
  }
  return false;
}

/**
 * Extract subdivision name from LEGAL1 field.
 * Pattern: "L25 BA JACKSON FARMS #2" -> "JACKSON FARMS #2"
 * Strips: L{number} {block_code} {subdivision_name}
 */
function extractSubdivisionName(legal: string | null): string {
  if (!legal) return "UNKNOWN SUBDIVISION";
  // Common pattern: L{num} {1-2 char block} {name}
  // e.g. "L25 BA JACKSON FARMS #2", "L3 A WALNUT CREEK"
  const m = legal.match(/^L\d+\s+\S+\s+(.+)/);
  if (m) return m[1].trim();
  // Try without block code: "LOT 25 JACKSON FARMS"
  const m2 = legal.match(/^LOT\s+\d+\s+(.+)/i);
  if (m2) return m2[1].trim();
  // Just return the whole thing if no match
  const trimmed = legal.trim();
  return trimmed.length > 0 ? trimmed : "UNKNOWN SUBDIVISION";
}

function geometryCenter(feature: ArcGisFeature): { latitude: number | null; longitude: number | null } {
  const rings = feature.geometry?.rings;
  if (!rings?.length) return { latitude: null, longitude: null };

  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const ring of rings) {
    for (const point of ring) {
      const [lng, lat] = point;
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
  }
  if (!Number.isFinite(minLng)) return { latitude: null, longitude: null };
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
  };
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function round2(v: number | null, places = 2): number | null {
  if (v == null) return null;
  const f = 10 ** places;
  return Math.round(v * f) / f;
}

function sampleAddress(records: ParcelFact[]): string | null {
  const sorted = [...records].sort((a, b) => a.siteAddress.localeCompare(b.siteAddress));
  return sorted[0]?.siteAddress ?? null;
}

// --- Fetch ---
async function fetchJson(url: string, params: Record<string, string>): Promise<unknown> {
  const qs = new URLSearchParams(params);
  const resp = await fetch(`${url}?${qs.toString()}`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} from ${url}`);
  return resp.json();
}

function isArcGisError(payload: unknown): payload is { error: { message?: string } } {
  return typeof payload === "object" && payload !== null && "error" in payload;
}

async function fetchAllFeatures(params: Record<string, string>): Promise<ArcGisFeature[]> {
  const features: ArcGisFeature[] = [];
  let offset = 0;
  for (;;) {
    const payload = await fetchJson(MAPSERVER_URL, {
      f: "json",
      outSR: "4326",
      returnGeometry: "true",
      resultRecordCount: String(PAGE_SIZE),
      resultOffset: String(offset),
      ...params,
    });
    if (isArcGisError(payload)) {
      throw new Error(`ArcGIS query failed: ${payload.error.message ?? "unknown"}`);
    }
    const page = (payload as { features?: ArcGisFeature[] }).features ?? [];
    features.push(...page);
    process.stdout.write(`  Fetched ${features.length} parcels...\r`);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  console.log();
  return features;
}

// --- Main ---
async function main(): Promise<void> {
  const fetchedAt = new Date().toISOString();
  console.log(`Fetching Gwinnett County parcels for zip ${zip}...`);

  const outFields = [
    "PIN", "LOCADDR", "LOCCITY", "LOCSTATE", "LOCZIP",
    "OWNER1", "OWNER2", "MAILADDR", "MAILCITY", "MAILZIP",
    "TOTVAL1", "DWLGVAL1", "LANDVAL1", "PROPCLAS", "PCDESC",
    "DEEDEDACREAGE", "LEGAL1", "STRNUM", "STRNAME",
  ].join(",");

  const where = `LOCZIP='${zip}' AND PROPCLAS='101'`;
  console.log(`Filter: ${where}`);

  const features = await fetchAllFeatures({ where, outFields });
  console.log(`Total parcels fetched: ${features.length}`);

  const parcels = features.map((f) => {
    const a = f.attributes;
    const center = geometryCenter(f);
    const siteAddr = asString(a.LOCADDR) ?? "";
    const mailAddr = asString(a.MAILADDR);
    return {
      county: "Gwinnett" as const,
      zip,
      parcelId: asString(a.PIN) ?? "",
      siteAddress: siteAddr,
      city: asString(a.LOCCITY),
      state: asString(a.LOCSTATE),
      mailingAddress: mailAddr,
      mailingCity: asString(a.MAILCITY),
      mailingState: asString(a.MAILSTATE),
      mailingZip: asString(a.MAILZIP),
      ownerName: asString(a.OWNER1),
      subdivisionName: extractSubdivisionName(asString(a.LEGAL1)),
      propertyClass: asString(a.PROPCLAS),
      propertyClassDesc: asString(a.PCDESC),
      assessedValue: null,
      appraisedValue: asNumber(a.TOTVAL1),
      dwellingValue: asNumber(a.DWLGVAL1),
      acreage: asNumber(a.DEEDEDACREAGE),
      latitude: center.latitude,
      longitude: center.longitude,
      ownerOccupiedProxy: addressesLikelyMatch(siteAddr, mailAddr),
      source: { service: MAPSERVER_URL, fetchedAt },
    } satisfies ParcelFact;
  });

  // Group by subdivision
  const grouped = new Map<string, ParcelFact[]>();
  for (const p of parcels) {
    const key = p.subdivisionName;
    const arr = grouped.get(key) ?? [];
    arr.push(p);
    grouped.set(key, arr);
  }

  const subdivisions: SubdivisionAggregate[] = [...grouped.entries()]
    .map(([name, records]) => {
      const assessed = records.map((r) => r.appraisedValue).filter((v): v is number => v != null);
      const appraised = records.map((r) => r.appraisedValue).filter((v): v is number => v != null);
      const occ = records.map((r) => r.ownerOccupiedProxy).filter((v): v is boolean => v != null);
      const lats = records.map((r) => r.latitude).filter((v): v is number => v != null);
      const lngs = records.map((r) => r.longitude).filter((v): v is number => v != null);
      const occPct = occ.length > 0 ? (occ.filter(Boolean).length / occ.length) * 100 : null;
      return {
        county: "Gwinnett" as const,
        zip,
        subdivisionName: name,
        parcelCount: records.length,
        ownerOccupancyPct: round2(occPct),
        medianAssessedValue: round2(median(assessed), 0),
        medianAppraisedValue: round2(median(appraised), 0),
        centroidLatitude: round2(average(lats), 6),
        centroidLongitude: round2(average(lngs), 6),
        sampleStartAddress: sampleAddress(records),
        yearBuiltMedian: null as null,
        gasPct: null as null,
        source: {
          service: MAPSERVER_URL,
          fetchedAt,
          limitations: [
            "Year built is not exposed in the Gwinnett parcel feed.",
            "Owner occupancy is a mailing-versus-site address proxy.",
            "Subdivision name extracted from LEGAL1 field (lot/block prefix stripped).",
          ],
        },
      };
    })
    .filter((s) => isUsableSubdivisionName(s.subdivisionName))
    .sort((a, b) => b.parcelCount - a.parcelCount || a.subdivisionName.localeCompare(b.subdivisionName));

  // Save outputs
  const outDir = resolve(process.cwd(), "data/parcel-subdivision-pilot");
  mkdirSync(outDir, { recursive: true });

  const parcelPath = resolve(outDir, `gwinnett-${zip}.parcels.json`);
  const subdivPath = resolve(outDir, `gwinnett-${zip}.subdivisions.json`);

  writeFileSync(parcelPath, JSON.stringify({
    metadata: { county: "Gwinnett", zip, source: MAPSERVER_URL, fetchedAt, recordCount: parcels.length, filter: where },
    parcels,
  }, null, 2));

  writeFileSync(subdivPath, JSON.stringify({
    metadata: { county: "Gwinnett", zip, source: MAPSERVER_URL, fetchedAt, subdivisionCount: subdivisions.length, parcelCount: parcels.length, filter: where },
    subdivisions,
  }, null, 2));

  // Summary
  console.log(`\n${zip}: ${parcels.length} parcels, ${subdivisions.length} subdivisions`);
  console.log("Top subdivisions:");
  for (const s of subdivisions.slice(0, 10)) {
    console.log(`  ${s.subdivisionName}: ${s.parcelCount} parcels, ${s.ownerOccupancyPct}% occ, $${Math.round((s.medianAppraisedValue ?? 0) / 1000)}K median`);
  }
}

function isUsableSubdivisionName(name: string): boolean {
  if (!name.trim()) return false;
  if (/^[@0-9]/.test(name)) return false;
  return true;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack ?? e.message : String(e));
  process.exit(1);
});
