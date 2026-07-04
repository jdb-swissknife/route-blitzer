/**
 * Fetch ACS 5-year tract data for a DeKalb zip's subdivisions.
 *
 * For each subdivision centroid:
 *   1. Look up census tract FIPS via FCC Area API
 *   2. Collect unique tract FIPS
 *   3. Fetch ACS tables B25034, B25040, B19001, B25038 via Census Reporter
 *
 * Output: data/acs-tract-data/dekalb-{zip}-acs.json
 *
 * Usage:
 *   npx tsx scripts/src/fetch-acs-tract-data.ts --zip 30084
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

// --- CLI ---
function getArg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}
const zipArg = getArg("--zip");
const county = getArg("--county") ?? "dekalb";
const minParcels = parseInt(getArg("--min-parcels") ?? "0", 10);
if (!zipArg) {
  console.error("Usage: npx tsx scripts/src/fetch-acs-tract-data.ts --zip 30047 --county gwinnett --min-parcels 15");
  process.exit(1);
}
const zip = zipArg;

const FCC_URL = "https://geo.fcc.gov/api/census/area";
const CENSUS_REPORTER_URL = "https://api.censusreporter.org/1.0/data/show/latest";

// --- Types ---
interface SubdivisionRollup {
  subdivisions: Array<{
    subdivisionName: string;
    centroidLatitude: number | null;
    centroidLongitude: number | null;
    parcelCount?: number;
  }>;
}

interface AcsTract {
  name: string;
  hvac_age: { total: number; built_1980_1989: number; built_1990_1999: number; pct_1980_1999: number };
  gas: { total: number; utility_gas: number; pct_gas: number };
  income: { total: number; band_50_60: number; band_60_75: number; band_75_100: number; pct_50_100: number };
  tenure: { total: number; pre_1990: number; moved_1990_1999: number; moved_2000_2009: number; pct_15yr_plus: number };
}

interface AcsOutput {
  metadata: {
    source: string;
    release: string;
    fetchedAt: string;
    zip: string;
    county: string;
    tables: Record<string, string>;
    note: string;
  };
  subdivisionTracts: Record<string, string>;
  tracts: Record<string, AcsTract>;
}

// --- Helpers ---
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

async function fetchJson(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

async function lookupTractFips(lat: number, lon: number): Promise<string | null> {
  const url = `${FCC_URL}?lat=${lat}&lon=${lon}&format=json`;
  const data = await fetchJson(url);
  const results = data?.results;
  if (!Array.isArray(results) || results.length === 0) return null;
  const fips: string = results[0].block_fips ?? "";
  return fips.length >= 11 ? fips.slice(0, 11) : null;
}

function getEstimate(data: any, geoId: string, tableId: string, col: string): number {
  const val = data?.data?.[geoId]?.[tableId]?.estimate?.[col];
  return typeof val === "number" ? val : 0;
}

async function fetchTractAcs(tractFips: string): Promise<AcsTract | null> {
  const geoId = `14000US${tractFips}`;
  const params = new URLSearchParams({
    table_ids: "B25034,B25040,B19001,B25038",
    geo_ids: geoId,
  });
  const data = await fetchJson(`${CENSUS_REPORTER_URL}?${params}`);

  // B25034 - Year Structure Built
  const ageTotal = getEstimate(data, geoId, "B25034", "B25034001");
  const age80 = getEstimate(data, geoId, "B25034", "B25034004");
  const age90 = getEstimate(data, geoId, "B25034", "B25034005");
  const pctAge = ageTotal > 0 ? round1(((age80 + age90) / ageTotal) * 100) : 0;

  // B25040 - House Heating Fuel
  const gasTotal = getEstimate(data, geoId, "B25040", "B25040001");
  const gasUtility = getEstimate(data, geoId, "B25040", "B25040002");
  const pctGas = gasTotal > 0 ? round1((gasUtility / gasTotal) * 100) : 0;

  // B19001 - Household Income ($50-100K band)
  const incTotal = getEstimate(data, geoId, "B19001", "B19001001");
  const inc5060 = getEstimate(data, geoId, "B19001", "B19001011");
  const inc6075 = getEstimate(data, geoId, "B19001", "B19001012");
  const inc75100 = getEstimate(data, geoId, "B19001", "B19001013");
  const pctInc = incTotal > 0 ? round1(((inc5060 + inc6075 + inc75100) / incTotal) * 100) : 0;

  // B25038 - Year Householder Moved In (15+ years = pre-1990 + 1990-1999 + 2000-2009)
  // Actually B25038 columns: 01=total, 03=owner pre-1990, 05=owner 1990-1999, 07=owner 2000-2009
  // For 15yr+ from 2024 ACS: moved in 2009 or earlier
  const tenTotal = getEstimate(data, geoId, "B25038", "B25038001");
  const tenPre90 = getEstimate(data, geoId, "B25038", "B25038003");
  const ten9099 = getEstimate(data, geoId, "B25038", "B25038005");
  const ten0009 = getEstimate(data, geoId, "B25038", "B25038007");
  const pctTen = tenTotal > 0 ? round1(((tenPre90 + ten9099 + ten0009) / tenTotal) * 100) : 0;

  return {
    name: data?.data?.[geoId]?.["B25034"]?.name ?? `Tract ${tractFips}`,
    hvac_age: { total: ageTotal, built_1980_1989: age80, built_1990_1999: age90, pct_1980_1999: pctAge },
    gas: { total: gasTotal, utility_gas: gasUtility, pct_gas: pctGas },
    income: { total: incTotal, band_50_60: inc5060, band_60_75: inc6075, band_75_100: inc75100, pct_50_100: pctInc },
    tenure: { total: tenTotal, pre_1990: tenPre90, moved_1990_1999: ten9099, moved_2000_2009: ten0009, pct_15yr_plus: pctTen },
  };
}

// --- Main ---
async function main(): Promise<void> {
  const rollupPath = resolve(process.cwd(), `data/parcel-subdivision-pilot/${county}-${zip}.subdivisions.json`);
  const rollup = JSON.parse(readFileSync(rollupPath, "utf-8")) as SubdivisionRollup;

  console.log(`Looking up tract FIPS for ${rollup.subdivisions.length} subdivisions in zip ${zip}...`);

  // Step 1: Look up tract FIPS for each subdivision centroid
  const subdivisionTracts: Record<string, string> = {};
  const uniqueTracts = new Set<string>();

  const subsToProcess = minParcels > 0
    ? rollup.subdivisions.filter(
        (
          s,
        ): s is { subdivisionName: string; centroidLatitude: number | null; centroidLongitude: number | null; parcelCount: number } =>
          typeof s.parcelCount === "number" && s.parcelCount >= minParcels,
      )
    : rollup.subdivisions;
  console.log(`Processing ${subsToProcess.length} of ${rollup.subdivisions.length} subdivisions (min-parcels=${minParcels})...`);

  for (const sub of subsToProcess) {
    if (sub.centroidLatitude == null || sub.centroidLongitude == null) {
      console.log(`  SKIP ${sub.subdivisionName} (no centroid)`);
      continue;
    }
    try {
      const fips = await lookupTractFips(sub.centroidLatitude, sub.centroidLongitude);
      if (fips) {
        subdivisionTracts[sub.subdivisionName] = fips;
        uniqueTracts.add(fips);
        console.log(`  ${sub.subdivisionName} -> ${fips}`);
      } else {
        console.log(`  SKIP ${sub.subdivisionName} (no FIPS result)`);
      }
    } catch (e) {
      console.error(`  ERROR ${sub.subdivisionName}: ${e instanceof Error ? e.message : e}`);
    }
    await new Promise((r) => setTimeout(r, 200)); // be nice to FCC API
  }

  console.log(`\nFound ${uniqueTracts.size} unique tracts. Fetching ACS data...`);

  // Step 2: Fetch ACS data for each unique tract
  const tracts: Record<string, AcsTract> = {};
  for (const fips of uniqueTracts) {
    try {
      const acs = await fetchTractAcs(fips);
      if (acs) {
        tracts[fips] = acs;
        console.log(`  ${fips}: age=${acs.hvac_age.pct_1980_1999}% gas=${acs.gas.pct_gas}% inc=${acs.income.pct_50_100}% ten=${acs.tenure.pct_15yr_plus}%`);
      }
    } catch (e) {
      console.error(`  ERROR tract ${fips}: ${e instanceof Error ? e.message : e}`);
    }
    await new Promise((r) => setTimeout(r, 300)); // be nice to Census Reporter
  }

  // Step 3: Save output
  const outDir = resolve(process.cwd(), "data/acs-tract-data");
  mkdirSync(outDir, { recursive: true });

  const output: AcsOutput = {
    metadata: {
      source: "Census Reporter API (https://api.censusreporter.org)",
      release: "ACS 2024 5-year",
      fetchedAt: new Date().toISOString().slice(0, 10),
      zip,
      county,
      tables: {
        B25034: "Year Structure Built",
        B25040: "House Heating Fuel",
        B19001: "Household Income",
        B25038: "Year Householder Moved In by Tenure",
      },
      note: "Tract-level estimates (~4K people per tract). Not parcel-level.",
    },
    subdivisionTracts,
    tracts,
  };

  const outPath = resolve(outDir, `${county}-${zip}-acs.json`);
  writeFileSync(outPath, JSON.stringify(output, null, 2));

  console.log(`\nDone. Saved ${tracts.length} tracts for ${Object.keys(subdivisionTracts).length} subdivisions.`);
  console.log(`Output: ${outPath}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
