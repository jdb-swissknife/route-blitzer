/**
 * Fetch DeKalb HVAC/mechanical permit records from the public ArcGIS endpoint.
 *
 * Why this differs from a normal ArcGIS pull:
 *  - The Hansen Building Applications layer does NOT expose a `ZIP` field.
 *  - Most permits carry only `locationLine1` (street address) plus a
 *    geometry point; the `location` free-text city/state/zip is sparsely
 *    populated and inconsistent.
 *  - Per-ZIP server-side filtering is therefore not viable. We pull the
 *    full DeKalb SFD HVAC dataset once and partition by parcel match
 *    downstream.
 *
 * Sources verified 2026-07-02:
 *  - Hansen Building Applications layer `FeatureServer/0`.
 *  - Total SFD HVAC/mechanical records: ~9,488.
 *  - All have a geometry point; ~9,488 have `locationLine1`.
 */

import { setTimeout as delay } from "node:timers/promises";
import {
  DEFAULT_PAGE_SIZE,
  HVAC_KEYWORDS,
  HVAC_WORK_TYPES,
  PERMITS_SERVICE_URL,
  PERMIT_FIELDS,
} from "./endpoints";

export interface PermitRecord {
  objectId: number;
  applicationNumber: string | null;
  workType: string | null;
  workTypeDescription: string | null;
  occupancyType: string | null;
  occupancyTypeDescription: string | null;
  locationLine: string | null;
  comments: string | null;
  declaredValuation: number | null;
  issuedDate: string | null;
  finalizedDate: string | null;
  applicationDate: string | null;
  contactName: string | null;
  status: string | null;
  statusDescription: string | null;
  processState: string | null;
  latitude: number | null;
  longitude: number | null;
  isHvac: true;
  hvacSource: "workType" | "keyword";
  hvacKeywords: string[];
}

type ArcGisGeometry = {
  x?: number;
  y?: number;
};

type ArcGisFeature = {
  attributes: Record<string, unknown>;
  geometry?: ArcGisGeometry;
};

type ArcGisResponse = {
  features?: ArcGisFeature[];
  error?: { message?: string; details?: string[] };
  exceededTransferLimit?: boolean;
};

const PAGE_DELAY_MS = 200;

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

function epochMsToIso(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  // Hansen feed date fields are mixed: some are seconds, others are milliseconds.
  // 1e12 separates the two ranges comfortably.
  const ms = value > 1e12 ? value : value * 1000;
  try {
    return new Date(ms).toISOString();
  } catch {
    return null;
  }
}

function pickAddress(attrs: Record<string, unknown>): string | null {
  const line1 = asString(attrs.locationLine1);
  if (line1) return line1;
  return asString(attrs.location);
}

function looksLikeHvac(attrs: Record<string, unknown>): {
  isHvac: boolean;
  source: "workType" | "keyword" | null;
  matched: string[];
} {
  const workType = asString(attrs.workType) ?? "";
  if ((HVAC_WORK_TYPES as readonly string[]).includes(workType)) {
    return { isHvac: true, source: "workType", matched: [workType] };
  }
  const haystack = [
    asString(attrs.comments) ?? "",
    asString(attrs.applicationName) ?? "",
    asString(attrs.WorkTypeDescription) ?? "",
  ]
    .join(" ")
    .toUpperCase();
  const matched: string[] = [];
  for (const keyword of HVAC_KEYWORDS) {
    if (haystack.includes(keyword)) matched.push(keyword);
  }
  if (matched.length > 0) {
    return { isHvac: true, source: "keyword", matched };
  }
  return { isHvac: false, source: null, matched: [] };
}

function featureToPermit(feature: ArcGisFeature): PermitRecord | null {
  const attrs = feature.attributes ?? {};
  const hvac = looksLikeHvac(attrs);
  if (!hvac.isHvac || !hvac.source) return null;

  const geometry = feature.geometry ?? {};
  const isSfd = asString(attrs.OccupancyTypeDescription) === "Single Family Detached";
  if (!isSfd) return null;

  return {
    objectId: typeof attrs.OBJECTID === "number" ? attrs.OBJECTID : 0,
    applicationNumber: asString(attrs.applicationNumber),
    workType: asString(attrs.workType),
    workTypeDescription: asString(attrs.WorkTypeDescription),
    occupancyType: asString(attrs.occupancyType),
    occupancyTypeDescription: asString(attrs.OccupancyTypeDescription),
    locationLine: pickAddress(attrs),
    comments: asString(attrs.comments),
    declaredValuation: asNumber(attrs.declaredValuation),
    issuedDate: epochMsToIso(attrs.issuedDateTime),
    finalizedDate: epochMsToIso(attrs.finalizedDateTime),
    applicationDate: epochMsToIso(attrs.applicationDateTime),
    contactName: asString(attrs.primaryContactName),
    status: asString(attrs.status),
    statusDescription: asString(attrs.statusDescription),
    processState: asString(attrs.processState),
    latitude: typeof geometry.y === "number" ? geometry.y : null,
    longitude: typeof geometry.x === "number" ? geometry.x : null,
    isHvac: true,
    hvacSource: hvac.source,
    hvacKeywords: hvac.matched,
  };
}

function buildWhere(opts: { workTypeFilter: "hvac_only" | "hvac_and_keyword" }): string {
  // Primary filter: SFD + one of the verified HVAC workType codes.
  // We always require SFD; the workType code list filters most of the noise.
  // Keyword fallback is not added here because the workType codes already cover
  // the bulk of mechanical HVAC permits in DeKalb.
  const workClause = HVAC_WORK_TYPES.map((w) => `workType='${w}'`).join(" OR ");
  const base = `OccupancyTypeDescription='Single Family Detached' AND (${workClause})`;
  if (opts.workTypeFilter === "hvac_only") return base;
  // hvac_and_keyword adds a free-text fallback. Keep disabled by default; it's
  // mostly D-ALT and D-REP rows with HVAC comments.
  const k = HVAC_KEYWORDS.slice(0, 3); // reduced set keeps the fetch fast
  const kw = k.map((key) => `comments LIKE '%${key}%'`).join(" OR ");
  return `${base} OR (OccupancyTypeDescription='Single Family Detached' AND (${kw}))`;
}

async function fetchPage(
  offset: number,
  workTypeFilter: "hvac_only" | "hvac_and_keyword",
): Promise<ArcGisFeature[]> {
  const params = new URLSearchParams();
  params.set("f", "json");
  params.set("where", buildWhere({ workTypeFilter }));
  params.set("outFields", PERMIT_FIELDS.join(","));
  params.set("resultOffset", String(offset));
  params.set("resultRecordCount", String(DEFAULT_PAGE_SIZE));
  params.set("returnGeometry", "true");
  params.set("outSR", "4326");

  const url = `${PERMITS_SERVICE_URL}?${params.toString()}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `ArcGIS fetch failed at offset=${offset}: ${response.status} ${response.statusText}`,
    );
  }
  const payload = (await response.json()) as ArcGisResponse;
  if (payload.error) {
    throw new Error(
      `ArcGIS error: ${payload.error.message ?? "unknown"} ${(payload.error.details ?? []).join(" | ")}`.trim(),
    );
  }
  return payload.features ?? [];
}

export interface FetchAllOptions {
  signal?: AbortSignal;
  onProgress?: (count: number) => void;
  workTypeFilter?: "hvac_only" | "hvac_and_keyword";
}

/**
 * Pull every DeKalb SFD HVAC/mechanical permit at once.
 *
 * Returns deduplicated rows (keyed by application number, then objectId).
 */
export async function fetchAllDekalbHvacPermits(
  opts: FetchAllOptions = {},
): Promise<PermitRecord[]> {
  const seen = new Set<string>();
  const records: PermitRecord[] = [];
  let offset = 0;
  const workTypeFilter = opts.workTypeFilter ?? "hvac_only";

  while (true) {
    if (opts.signal?.aborted) throw new Error("fetchAllDekalbHvacPermits aborted");
    const page = await fetchPage(offset, workTypeFilter);
    for (const feature of page) {
      const permit = featureToPermit(feature);
      if (!permit) continue;
      const key = permit.applicationNumber ?? `oid:${permit.objectId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      records.push(permit);
    }
    opts.onProgress?.(records.length);
    if (page.length < DEFAULT_PAGE_SIZE) break;
    offset += DEFAULT_PAGE_SIZE;
    await delay(PAGE_DELAY_MS);
  }

  return records;
}
