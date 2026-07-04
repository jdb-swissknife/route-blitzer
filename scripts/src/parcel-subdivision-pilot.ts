type ArcGisFeature = {
  attributes: Record<string, unknown>;
  geometry?: {
    rings?: number[][][];
  };
};

type ParcelFact = {
  county: "DeKalb";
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
  subdivisionId: number | null;
  propertyClass: string | null;
  assessedValue: number | null;
  appraisedValue: number | null;
  acreage: number | null;
  latitude: number | null;
  longitude: number | null;
  ownerOccupiedProxy: boolean | null;
  source: {
    service: string;
    fetchedAt: string;
  };
};

type SubdivisionAggregate = {
  county: "DeKalb";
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
  yearBuiltMedian: null;
  gasPct: null;
  source: {
    service: string;
    fetchedAt: string;
    limitations: string[];
  };
};

const DEKALB_TAX_PARCELS_URL = "https://dcgis.dekalbcountyga.gov/mapping/rest/services/TaxParcels/FeatureServer/0/query";
const DEFAULT_PAGE_SIZE = 2000;

function getArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function requireZip(): string {
  const zip = getArg("--zip");
  if (!zip) {
    throw new Error("Usage: npx tsx scripts/src/parcel-subdivision-pilot.ts --zip 30084");
  }
  return zip;
}

async function fetchJson(url: string, params: Record<string, string>): Promise<unknown> {
  const qs = new URLSearchParams(params);
  const response = await fetch(`${url}?${qs.toString()}`);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  return response.json();
}

function isArcGisError(payload: unknown): payload is { error: { message?: string; details?: string[] } } {
  return typeof payload === "object" && payload !== null && "error" in payload;
}

async function fetchAllArcGisFeatures(params: Record<string, string>): Promise<ArcGisFeature[]> {
  const features: ArcGisFeature[] = [];
  let offset = 0;

  for (;;) {
    const payload = await fetchJson(DEKALB_TAX_PARCELS_URL, {
      f: "json",
      outSR: "4326",
      returnGeometry: "true",
      resultRecordCount: String(DEFAULT_PAGE_SIZE),
      resultOffset: String(offset),
      ...params,
    });

    if (isArcGisError(payload)) {
      const details = payload.error.details?.join(" | ") ?? "";
      throw new Error(`ArcGIS query failed: ${payload.error.message ?? "unknown"} ${details}`.trim());
    }

    const page = (payload as { features?: ArcGisFeature[] }).features ?? [];
    features.push(...page);

    if (page.length < DEFAULT_PAGE_SIZE) {
      break;
    }

    offset += DEFAULT_PAGE_SIZE;
  }

  return features;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed.replaceAll(",", ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeAddressCore(value: string | null): string | null {
  if (!value) return null;
  let out = value.toUpperCase();
  out = out.replace(/,\s*/g, " ");
  out = out.replace(/\bGA\s+\d{5}(?:-\d{4})?\b/g, " ");
  out = out.replace(/\b[A-Z ]+\s+\d{5}(?:-\d{4})?\b$/, " ");
  out = out.replace(/[^A-Z0-9 ]/g, " ");
  out = normalizeWhitespace(out);
  return out.length > 0 ? out : null;
}

function addressesLikelyMatch(siteAddress: string | null, mailingAddress: string | null): boolean | null {
  const site = normalizeAddressCore(siteAddress);
  const mail = normalizeAddressCore(mailingAddress);
  if (!site || !mail) return null;

  if (site === mail) return true;
  if (site.startsWith(mail) || mail.startsWith(site)) return true;

  const siteTokens = site.split(" ");
  const mailTokens = mail.split(" ");
  if (siteTokens.length >= 2 && mailTokens.length >= 2) {
    const siteKey = siteTokens.slice(0, 3).join(" ");
    const mailKey = mailTokens.slice(0, 3).join(" ");
    return siteKey === mailKey;
  }

  return false;
}

function geometryCenter(feature: ArcGisFeature): { latitude: number | null; longitude: number | null } {
  const rings = feature.geometry?.rings;
  if (!rings?.length) {
    return { latitude: null, longitude: null };
  }

  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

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

  if (!Number.isFinite(minLng) || !Number.isFinite(minLat) || !Number.isFinite(maxLng) || !Number.isFinite(maxLat)) {
    return { latitude: null, longitude: null };
  }

  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value: number | null, places = 2): number | null {
  if (value == null) return null;
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function sampleAddress(records: ParcelFact[]): string | null {
  const sorted = [...records].sort((a, b) => a.siteAddress.localeCompare(b.siteAddress));
  return sorted[0]?.siteAddress ?? null;
}

function toParcelFact(feature: ArcGisFeature, fetchedAt: string): ParcelFact {
  const attrs = feature.attributes;
  const center = geometryCenter(feature);

  const siteAddress = asString(attrs.SITEADDRESS) ?? "";
  const mailingAddress = asString(attrs.PSTLADDRESS);

  return {
    county: "DeKalb",
    zip: asString(attrs.ZIP) ?? "30087",
    parcelId: asString(attrs.PARCELID) ?? "",
    siteAddress,
    city: asString(attrs.CITY),
    state: asString(attrs.STATE),
    mailingAddress,
    mailingCity: asString(attrs.PSTLCITY),
    mailingState: asString(attrs.PSTLSTATE),
    mailingZip: asString(attrs.PSTLZIP5),
    ownerName: asString(attrs.OWNERNME1),
    subdivisionName: asString(attrs.CNVYNAME) ?? "UNKNOWN SUBDIVISION",
    subdivisionId: asNumber(attrs.SUBDIVISION_ID),
    propertyClass: asString(attrs.CLASSDSCRP),
    assessedValue: asNumber(attrs.CNTASSDVAL),
    appraisedValue: asNumber(attrs.TOTAPR1),
    acreage: asNumber(attrs.ACREAGE),
    latitude: center.latitude,
    longitude: center.longitude,
    ownerOccupiedProxy: addressesLikelyMatch(siteAddress, mailingAddress),
    source: {
      service: DEKALB_TAX_PARCELS_URL,
      fetchedAt,
    },
  };
}

function toSubdivisionAggregate(subdivisionName: string, records: ParcelFact[], fetchedAt: string): SubdivisionAggregate {
  const assessed = records.map((record) => record.assessedValue).filter((value): value is number => value != null);
  const appraised = records.map((record) => record.appraisedValue).filter((value): value is number => value != null);
  const ownerOccupied = records.map((record) => record.ownerOccupiedProxy).filter((value): value is boolean => value != null);
  const lats = records.map((record) => record.latitude).filter((value): value is number => value != null);
  const lngs = records.map((record) => record.longitude).filter((value): value is number => value != null);

  const first = records[0];
  const ownerOccupiedPct = ownerOccupied.length > 0
    ? (ownerOccupied.filter(Boolean).length / ownerOccupied.length) * 100
    : null;

  return {
    county: "DeKalb",
    zip: first?.zip ?? "30087",
    subdivisionName,
    subdivisionId: first?.subdivisionId ?? null,
    parcelCount: records.length,
    ownerOccupancyPct: round(ownerOccupiedPct),
    medianAssessedValue: round(median(assessed), 0),
    medianAppraisedValue: round(median(appraised), 0),
    centroidLatitude: round(average(lats), 6),
    centroidLongitude: round(average(lngs), 6),
    sampleStartAddress: sampleAddress(records),
    yearBuiltMedian: null,
    gasPct: null,
    source: {
      service: DEKALB_TAX_PARCELS_URL,
      fetchedAt,
      limitations: [
        "Year built is not exposed in the verified DeKalb parcel feed used by this pilot.",
        "Owner occupancy is a mailing-versus-site address proxy.",
        "Parcels with blank county subdivision names are intentionally excluded from this first subdivision rollup export.",
      ],
    },
  };
}

async function main(): Promise<void> {
  const zip = requireZip();
  const fetchedAt = new Date().toISOString();

  const outFields = [
    "PARCELID",
    "SITEADDRESS",
    "CITY",
    "STATE",
    "ZIP",
    "OWNERNME1",
    "PSTLADDRESS",
    "PSTLCITY",
    "PSTLSTATE",
    "PSTLZIP5",
    "CNVYNAME",
    "SUBDIVISION_ID",
    "CLASSDSCRP",
    "CNTASSDVAL",
    "TOTAPR1",
    "ACREAGE",
  ].join(",");

  const where = [
    `ZIP='${zip}'`,
    "CLASSDSCRP LIKE 'R%'",
    "CNVYNAME IS NOT NULL",
  ].join(" AND ");

  const features = await fetchAllArcGisFeatures({
    where,
    outFields,
  });

  const parcels = features.map((feature) => toParcelFact(feature, fetchedAt));

  const grouped = new Map<string, ParcelFact[]>();
  for (const parcel of parcels) {
    const key = parcel.subdivisionName;
    const existing = grouped.get(key) ?? [];
    existing.push(parcel);
    grouped.set(key, existing);
  }

  const subdivisions = [...grouped.entries()]
    .map(([name, records]) => toSubdivisionAggregate(name, records, fetchedAt))
    .sort((a, b) => b.parcelCount - a.parcelCount || a.subdivisionName.localeCompare(b.subdivisionName));

  const outputDir = new URL("../../data/parcel-subdivision-pilot/", import.meta.url);
  const fs = await import("node:fs/promises");
  await fs.mkdir(outputDir, { recursive: true });

  const parcelOut = new URL(`dekalb-${zip}.parcels.json`, outputDir);
  const subdivOut = new URL(`dekalb-${zip}.subdivisions.json`, outputDir);
  const summaryOut = new URL(`dekalb-${zip}.summary.json`, outputDir);

  await fs.writeFile(parcelOut, JSON.stringify({
    metadata: {
      county: "DeKalb",
      zip,
      source: DEKALB_TAX_PARCELS_URL,
      fetchedAt,
      recordCount: parcels.length,
      filter: where,
    },
    parcels,
  }, null, 2));

  await fs.writeFile(subdivOut, JSON.stringify({
    metadata: {
      county: "DeKalb",
      zip,
      source: DEKALB_TAX_PARCELS_URL,
      fetchedAt,
      subdivisionCount: subdivisions.length,
      parcelCount: parcels.length,
      filter: where,
    },
    subdivisions,
  }, null, 2));

  const summary = {
    county: "DeKalb",
    zip,
    fetchedAt,
    parcelCount: parcels.length,
    subdivisionCount: subdivisions.length,
    topSubdivisions: subdivisions.slice(0, 10).map((subdivision) => ({
      subdivisionName: subdivision.subdivisionName,
      parcelCount: subdivision.parcelCount,
      ownerOccupancyPct: subdivision.ownerOccupancyPct,
      medianAppraisedValue: subdivision.medianAppraisedValue,
    })),
    outputs: {
      parcels: parcelOut.pathname,
      subdivisions: subdivOut.pathname,
    },
  };

  await fs.writeFile(summaryOut, JSON.stringify(summary, null, 2));

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
