/**
 * Rescore ALL subdivisions using the 8-factor parcel-over-tract model.
 *
 * Reads ACS tract data from all data/acs-tract-data/dekalb-*-acs.json files,
 * merges subdivision-to-tract mappings, joins to neighborhoods by subdivision
 * name, and recalculates knock scores with source tracking.
 *
 * Usage:
 *   DATABASE_URL='postgres:///route_blitzer?host=/var/run/postgresql' npx tsx scripts/rescore-8factor.ts
 */

import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { Pool } from "pg";

interface AcsTractData {
  name?: string;
  hvac_age: { pct_1980_1999: number };
  gas: { pct_gas: number };
  income: { pct_50_100: number };
  tenure: { pct_15yr_plus: number };
}

interface AcsFile {
  subdivisionTracts: Record<string, string>;
  tracts: Record<string, AcsTractData>;
}

// --- Load all ACS data files ---
function loadAllAcs(): { subdivisionToTract: Map<string, string>; tractData: Record<string, AcsTractData> } {
  const dir = resolve(process.cwd(), "data/acs-tract-data");
  const files = readdirSync(dir).filter(f => f.startsWith("dekalb-") && f.endsWith("-acs.json"));

  const subdivisionToTract = new Map<string, string>();
  const tractData: Record<string, AcsTractData> = {};

  for (const file of files) {
    const raw = readFileSync(join(dir, file), "utf-8");
    const data = JSON.parse(raw) as AcsFile;
    for (const [name, fips] of Object.entries(data.subdivisionTracts)) {
      subdivisionToTract.set(name, fips);
    }
    for (const [fips, tract] of Object.entries(data.tracts)) {
      if (!tractData[fips]) {
        tractData[fips] = tract;
      }
    }
  }

  return { subdivisionToTract, tractData };
}

// --- Load all parcel files for door volume counts ---
function loadAllParcelCounts(): Record<string, number> {
  const dir = resolve(process.cwd(), "data/parcel-subdivision-pilot");
  const files = readdirSync(dir).filter(f => f.startsWith("dekalb-") && f.endsWith(".parcels.json"));

  const counts: Record<string, number> = {};
  for (const file of files) {
    const raw = readFileSync(join(dir, file), "utf-8");
    const data = JSON.parse(raw) as { parcels: Array<{ subdivisionName: string }> };
    for (const p of data.parcels) {
      counts[p.subdivisionName] = (counts[p.subdivisionName] ?? 0) + 1;
    }
  }
  return counts;
}

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL || "postgres:///route_blitzer?host=/var/run/postgresql",
  });

  const { subdivisionToTract, tractData } = loadAllAcs();
  const parcelCounts = loadAllParcelCounts();

  console.log(`Loaded ${subdivisionToTract.size} subdivision-tract mappings, ${Object.keys(tractData).length} tracts, ${Object.keys(parcelCounts).length} subdivision parcel counts.\n`);

  const { rows: neighborhoods } = await pool.query(`
    SELECT id, name, owner_occupancy_pct, median_home_value
    FROM neighborhoods WHERE latitude IS NOT NULL ORDER BY id
  `);

  console.log(`Rescoring ${neighborhoods.length} neighborhoods with 8-factor model...\n`);

  let scored = 0;
  let noTract = 0;
  let noParcels = 0;

  for (const nh of neighborhoods) {
    const tractFips = subdivisionToTract.get(nh.name);
    const acs = tractFips ? tractData[tractFips] : null;
    const parcelCount = parcelCounts[nh.name] ?? 0;

    if (!acs) noTract++;
    if (parcelCount === 0) noParcels++;

    const rows = [];

    // --- Parcel-level (verified) ---
    const occPct = nh.owner_occupancy_pct ?? 0;
    const occScore = occPct >= 80 ? 20 : Math.round((occPct / 80) * 20);
    rows.push({
      key: "ownerOcc", label: "Owner occupancy proxy", value: occScore, max: 20, icon: "home",
      source: "parcel", sourceLabel: "Parcel-level (verified)",
      detail: nh.owner_occupancy_pct != null ? `${Math.round(occPct)}% owner-occupied (mailing vs site address)` : "No parcel data",
    });

    const val = nh.median_home_value ?? 0;
    let valScore = 0;
    if (val > 0 && val < 200000) valScore = 15;
    else if (val >= 200000 && val < 300000) valScore = 12;
    else if (val >= 300000 && val < 400000) valScore = 5;
    rows.push({
      key: "homeValue", label: "Home value fit", value: valScore, max: 15, icon: "dollar",
      source: "parcel", sourceLabel: "Parcel-level (verified)",
      detail: val > 0 ? `Median appraised: $${Math.round(val / 1000)}K` : "No parcel data",
    });

    const volScore = parcelCount >= 40 ? 10 : Math.round((parcelCount / 40) * 10);
    rows.push({
      key: "doorVolume", label: "Door volume per stop", value: volScore, max: 10, icon: "map",
      source: "parcel", sourceLabel: "Parcel-level (verified)",
      detail: parcelCount > 0 ? `${parcelCount} parcels in subdivision` : "No parcel data",
    });

    // --- Tract-level (ACS estimate) ---
    const agePct = acs?.hvac_age?.pct_1980_1999 ?? 0;
    let ageScore = 0;
    if (agePct >= 60) ageScore = 20;
    else if (agePct >= 40) ageScore = 15;
    else if (agePct >= 20) ageScore = 10;
    else if (agePct > 0) ageScore = 5;
    rows.push({
      key: "hvacAge", label: "HVAC replacement age", value: ageScore, max: 20, icon: "clock",
      source: "tract", sourceLabel: "Tract-level estimate (ACS)",
      detail: acs ? `${agePct}% of tract homes built 1980-1999` : "No ACS data",
    });

    const gasPct = acs?.gas?.pct_gas ?? 0;
    let gasScore = 0;
    if (gasPct >= 75) gasScore = 10;
    else if (gasPct >= 50) gasScore = 7;
    else if (gasPct >= 25) gasScore = 4;
    rows.push({
      key: "gas", label: "Gas infrastructure", value: gasScore, max: 10, icon: "flame",
      source: "tract", sourceLabel: "Tract-level estimate (ACS)",
      detail: acs ? `${gasPct}% of tract homes use utility gas` : "No ACS data",
    });

    const incPct = acs?.income?.pct_50_100 ?? 0;
    let incScore = 0;
    if (incPct >= 35) incScore = 10;
    else if (incPct >= 25) incScore = 8;
    else if (incPct >= 15) incScore = 6;
    else if (incPct > 0) incScore = 3;
    rows.push({
      key: "hear", label: "HEAR income eligibility", value: incScore, max: 10, icon: "users",
      source: "tract", sourceLabel: "Tract-level estimate (ACS)",
      detail: acs ? `${incPct}% of tract households in $50K-$100K band` : "No ACS data",
    });

    const tenPct = acs?.tenure?.pct_15yr_plus ?? 0;
    let tenScore = 0;
    if (tenPct >= 50) tenScore = 10;
    else if (tenPct >= 40) tenScore = 8;
    else if (tenPct >= 25) tenScore = 5;
    else if (tenPct > 0) tenScore = 2;
    rows.push({
      key: "tenure", label: "Long ownership tenure", value: tenScore, max: 10, icon: "key",
      source: "tract", sourceLabel: "Tract-level estimate (ACS)",
      detail: acs ? `${tenPct}% of owners moved in 15+ years ago` : "No ACS data",
    });

    // --- Door-confirmed ---
    rows.push({
      key: "condition", label: "Roof/HVAC condition", value: 0, max: 5, icon: "wrench",
      source: "door", sourceLabel: "Door-confirmed",
      detail: "Not yet confirmed at door",
    });

    const total = rows.reduce((s, r) => s + r.value, 0);
    const tier = total >= 80 ? "priority" : total >= 68 ? "strong" : total >= 55 ? "backup" : "skip";
    const breakdown = JSON.stringify({ model: "parcel-tract-8factor", totalScore: total, tier, rows });

    await pool.query(
      `UPDATE neighborhoods SET knock_score = $1, score_tier = $2, score_breakdown = $3, updated_at = NOW() WHERE id = $4`,
      [total, tier, breakdown, nh.id],
    );

    scored++;
    if (scored <= 10 || scored % 20 === 0) {
      const parcelPts = rows.filter(r => r.source === "parcel").reduce((s, r) => s + r.value, 0);
      const tractPts = rows.filter(r => r.source === "tract").reduce((s, r) => s + r.value, 0);
      console.log(`  ${nh.id} ${nh.name}: ${total}/100 (${tier}) [parcel:${parcelPts} tract:${tractPts} door:0]`);
    }
  }

  console.log(`\nRescore complete. ${scored} neighborhoods scored.`);
  console.log(`Missing tract data: ${noTract}, Missing parcel counts: ${noParcels}`);

  // Summary by tier and zip
  const { rows: summary } = await pool.query(`
    SELECT zip, score_tier, count(*) as cnt
    FROM neighborhoods GROUP BY zip, score_tier ORDER BY zip, score_tier
  `);
  console.log("\nBy zip and tier:");
  for (const row of summary) {
    console.log(`  ${row.zip} ${row.score_tier}: ${row.cnt}`);
  }

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
