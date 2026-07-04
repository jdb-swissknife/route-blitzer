import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, neighborhoodsTable } from "./index";
import type { InsertNeighborhood } from "./index";

type PilotSubdivisionFile = {
  metadata: {
    county: string;
    zip: string;
    source: string;
    fetchedAt: string;
    subdivisionCount: number;
    parcelCount: number;
    filter: string;
  };
  subdivisions: PilotSubdivision[];
};

type PilotSubdivision = {
  county: string;
  zip: string;
  subdivisionName: string;
  subdivisionId: number | null;
  parcelCount: number;
  ownerOccupancyPct: number | null;
  medianAssessedValue: number | null;
  medianAppraisedValue: number | null;
  centroidLatitude: number | null;
  centroidLongitude: number | null;
  sampleStartAddress: string | null;
  yearBuiltMedian: number | null;
  gasPct: number | null;
  source: {
    service: string;
    fetchedAt: string;
    limitations: string[];
  };
};

type ScoreRow = {
  key: string;
  label: string;
  value: number;
  max: number;
  icon: "home" | "dollar" | "map";
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(
  __dirname,
  "../../../data/parcel-subdivision-pilot",
);

const ZIP_PRIMARY_CITY: Record<string, string> = {
  "30021": "Clarkston",
  "30039": "Snellville",
  "30047": "Lilburn",
  "30071": "Norcross",
  "30084": "Tucker",
  "30087": "Stone Mountain",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function scoreOwnerOccupancy(pct: number | null): number {
  if (pct == null) return 0;
  return Math.round((clamp(pct, 0, 80) / 80) * 40);
}

function scoreHomeValue(value: number | null): number {
  if (value == null) return 0;
  if (value <= 180000) return 18;
  if (value <= 250000) return 35;
  if (value <= 325000) return 30;
  if (value <= 400000) return 22;
  if (value <= 500000) return 12;
  return 4;
}

function scoreDoorVolume(parcelCount: number): number {
  return Math.round((clamp(parcelCount, 0, 100) / 100) * 25);
}

function scoreTier(score: number): string {
  if (score >= 75) return "priority";
  if (score >= 60) return "strong";
  if (score >= 45) return "backup";
  return "skip";
}

function toScoreRows(subdivision: PilotSubdivision): ScoreRow[] {
  return [
    {
      key: "ownerOcc",
      label: "Owner occupancy proxy",
      value: scoreOwnerOccupancy(subdivision.ownerOccupancyPct),
      max: 40,
      icon: "home",
    },
    {
      key: "homeValue",
      label: "Home value fit",
      value: scoreHomeValue(subdivision.medianAppraisedValue),
      max: 35,
      icon: "dollar",
    },
    {
      key: "doorVolume",
      label: "Door volume per stop",
      value: scoreDoorVolume(subdivision.parcelCount),
      max: 25,
      icon: "map",
    },
  ];
}

function parseCity(zip: string, startAddress: string | null): string {
  if (zip in ZIP_PRIMARY_CITY) {
    return ZIP_PRIMARY_CITY[zip] as string;
  }

  if (startAddress) {
    const match = startAddress.match(
      /\b([A-Za-z]+(?:\s+[A-Za-z]+)*)\s*,\s*[A-Z]{2}\s+\d{5}$/,
    );
    if (match?.[1]) {
      return match[1].trim();
    }
  }

  return "Unknown City";
}

function scoreBreakdownPayload(
  subdivision: PilotSubdivision,
  rows: ScoreRow[],
): string {
  return JSON.stringify({
    model: "subdivision-parcel-pilot",
    sourceLabel: `${subdivision.county} parcel/subdivision pilot`,
    entityType: "subdivision",
    rows,
  });
}

function provenanceNote(subdivision: PilotSubdivision): string {
  return [
    `Subdivision-level parcel pilot for ${subdivision.county} ${subdivision.zip}, based on the county parcel feed.`,
    "Scoring is provisional and uses owner-occupancy proxy, median appraised value, and parcel count because year built is not exposed in this source feed.",
  ].join(" ");
}

function toNeighborhoodRow(subdivision: PilotSubdivision): InsertNeighborhood {
  const rows = toScoreRows(subdivision);
  const knockScore = rows.reduce((sum, row) => sum + row.value, 0);

  return {
    name: subdivision.subdivisionName,
    city: parseCity(subdivision.zip, subdivision.sampleStartAddress),
    zip: subdivision.zip,
    county: subdivision.county,
    startAddress: subdivision.sampleStartAddress,
    latitude: subdivision.centroidLatitude,
    longitude: subdivision.centroidLongitude,
    knockScore,
    scoreTier: scoreTier(knockScore),
    yearBuiltMin: null,
    yearBuiltMax: null,
    yearBuiltAvg: subdivision.yearBuiltMedian,
    isGas: subdivision.gasPct != null ? subdivision.gasPct >= 50 : null,
    ownerOccupancyPct: subdivision.ownerOccupancyPct,
    medianIncome: null,
    medianHomeValue:
      subdivision.medianAppraisedValue != null
        ? Math.round(subdivision.medianAppraisedValue)
        : null,
    longOwnershipPct: null,
    roofScore: null,
    englishSpeakingPct: null,
    scoreBreakdown: scoreBreakdownPayload(subdivision, rows),
    doorsKnocked: 0,
    notes: provenanceNote(subdivision),
  };
}

function isUsableSubdivisionName(name: string): boolean {
  if (!name.trim()) return false;
  if (/^[@0-9]/.test(name)) return false;
  return true;
}

async function loadSubdivisionFiles(): Promise<PilotSubdivisionFile[]> {
  const entries: import("node:fs").Dirent[] = await fs
    .readdir(DATA_DIR, { withFileTypes: true })
    .catch(() => [] as import("node:fs").Dirent[]);
  const files = entries
    .filter(
      (entry) => entry.isFile() && entry.name.endsWith(".subdivisions.json"),
    )
    .map((entry) => path.join(DATA_DIR, entry.name))
    .sort();

  const loaded: PilotSubdivisionFile[] = [];
  for (const file of files) {
    const text = await fs.readFile(file, "utf8");
    loaded.push(JSON.parse(text) as PilotSubdivisionFile);
  }
  return loaded;
}

export async function seedSubdivisionNeighborhoods(
  log: (msg: string) => void,
): Promise<boolean> {
  const datasets = await loadSubdivisionFiles();
  if (datasets.length === 0) {
    return false;
  }

  const MIN_PARCEL_COUNT = 10;

  const rows = datasets.flatMap((dataset) =>
    dataset.subdivisions
      .filter((subdivision) =>
        isUsableSubdivisionName(subdivision.subdivisionName),
      )
      .filter((subdivision) => subdivision.parcelCount >= MIN_PARCEL_COUNT)
      .map(toNeighborhoodRow),
  );
  if (rows.length === 0) {
    log("Subdivision pilot files exist but contained 0 rows. Falling back.");
    return false;
  }

  const existing = await db
    .select({ id: neighborhoodsTable.id })
    .from(neighborhoodsTable)
    .limit(1);
  if (existing.length > 0) {
    log(
      "Existing neighborhood rows found. Clearing before subdivision-level seed...",
    );
    await db.delete(neighborhoodsTable);
  }

  const inserted = await db.insert(neighborhoodsTable).values(rows).returning();

  const byZip: Record<string, number> = {};
  const byTier: Record<string, number> = {};
  const byCounty: Record<string, number> = {};
  for (const row of inserted) {
    byZip[row.zip] = (byZip[row.zip] || 0) + 1;
    byTier[row.scoreTier] = (byTier[row.scoreTier] || 0) + 1;
    byCounty[row.county || "unknown"] =
      (byCounty[row.county || "unknown"] || 0) + 1;
  }

  log(
    `Seeded ${inserted.length} subdivision-level rows from ${datasets.length} parcel pilot file(s).`,
  );
  log(
    "By county: " +
      Object.entries(byCounty)
        .map(([k, v]) => `${k}=${v}`)
        .join(", "),
  );
  log(
    "By zip: " +
      Object.entries(byZip)
        .map(([k, v]) => `${k}=${v}`)
        .join(", "),
  );
  log(
    "By tier: " +
      Object.entries(byTier)
        .map(([k, v]) => `${k}=${v}`)
        .join(", "),
  );
  return true;
}
