/**
 * Match DeKalb HVAC permit records to existing parcel records.
 *
 * Two strategies:
 *  1. Address match (preferred): normalize the permit `locationLine` to the
 *     same `house number + street name + suffix` shape that the parcel data
 *     uses for `siteAddress`.
 *  2. Geometry fallback: when the address is empty or doesn't normalize to a
 *     match, fall back to nearest parcel within a configurable radius.
 *
 * The match quality is exposed to consumers as `permitConfidence`:
 *  - "exact"            site address normalizes to equal
 *  - "likely"           prefix match (e.g. "2445 KELLY LAKE" vs "2445 KELLY LAKE DR")
 *  - "geometry"         matched by nearest point within 50m
 *  - "ambiguous"        multiple candidate parcels within 50m
 *  - "no_match"         no parcel found nearby
 */

import type { PermitRecord } from "./fetch-permits";

export interface ParcelFact {
  county: string;
  zip: string;
  parcelId: string;
  siteAddress: string;
  city: string | null;
  state: string | null;
  mailingAddress: string | null;
  ownerName: string | null;
  subdivisionName: string | null;
  subdivisionId: number | null;
  propertyClass: string | null;
  assessedValue: number | null;
  appraisedValue: number | null;
  acreage: number | null;
  latitude: number | null;
  longitude: number | null;
  ownerOccupiedProxy: boolean | null;
}

export type PermitConfidence =
  | "exact"
  | "likely"
  | "geometry"
  | "ambiguous"
  | "no_match";

export interface ParcelHvacLink {
  // Parcel identity (mirrors ParcelFact for ease of merge; the master file
  // does not depend on a DB schema).
  county: string;
  zip: string;
  parcelId: string;
  siteAddress: string;
  subdivisionName: string | null;
  propertyClass: string | null;
  ownerOccupiedProxy: boolean | null;
  appraisedValue: number | null;
  latitude: number | null;
  longitude: number | null;
  // HVAC truth (may be null when no permit matched).
  lastHvacPermit: {
    applicationNumber: string | null;
    workType: string | null;
    workTypeDescription: string | null;
    permitDate: string | null; // issued or application, whichever is later
    comments: string | null;
    declaredValuation: number | null;
    latitude: number | null;
    longitude: number | null;
    hvacSource: "workType" | "keyword";
  } | null;
  permitRecencyBand:
    | "recent_install_0_7"
    | "midlife_8_11"
    | "target_12_18"
    | "old_19_plus"
    | "unknown_no_permit";
  permitConfidence: PermitConfidence;
  allMatchedPermitCount: number;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeAddressCore(value: string | null | undefined): string | null {
  if (!value) return null;
  let out = value.toUpperCase();
  // Remove comma, periods and any punctuation.
  out = out.replace(/[.,]/g, " ");
  // Strip GA + ZIP and trailing city, state zip.
  out = out.replace(/\bGA\s+\d{5}(?:-\d{4})?\b/g, " ");
  out = out.replace(/\b[A-Z ]+\s+\d{5}(?:-\d{4})?\b$/, " ");
  // Reduce words to alphanumerics.
  out = out.replace(/[^A-Z0-9 ]/g, " ");
  out = normalizeWhitespace(out);
  return out.length > 0 ? out : null;
}

interface ParsedAddress {
  houseNumber: string;
  streetCore: string;
}

export function parseAddress(value: string | null | undefined): ParsedAddress | null {
  const core = normalizeAddressCore(value);
  if (!core) return null;
  const tokens = core.split(" ");
  if (tokens.length < 2) return null;
  const houseNumber = tokens[0];
  if (!/^\d+[A-Z]?$/.test(houseNumber)) return null;
  return { houseNumber, streetCore: tokens.slice(1).join(" ") };
}

/**
 * Compare two parsed addresses.
 * - exact: house number + every street token matches
 * - likely: house number matches AND the longer street core starts with the
 *   shorter street core (handles "2445 KELLY LAKE DR" matching "2445 KELLY LAKE"
 *   when one address omits the suffix).
 * - none: otherwise
 */
export function compareParsedAddresses(a: ParsedAddress, b: ParsedAddress): "exact" | "likely" | "none" {
  if (a.houseNumber !== b.houseNumber) return "none";
  if (a.streetCore === b.streetCore) return "exact";
  const longer = a.streetCore.length >= b.streetCore.length ? a.streetCore : b.streetCore;
  const shorter = a.streetCore === longer ? b.streetCore : a.streetCore;
  // Only call this "likely" if the shorter prefix covers at least the first
  // 3 tokens of the longer string AND no contradictory token appears. This
  // catches "2445 KELLY LAKE" -> "2445 KELLY LAKE DR" while still rejecting
  // "2445 KELLY LAKE DR" -> "2445 KELLY CHASE CT".
  const shorterTokens = shorter.split(" ");
  const longerTokens = longer.split(" ");
  for (let i = 0; i < shorterTokens.length; i += 1) {
    if (shorterTokens[i] !== longerTokens[i]) return "none";
  }
  // Require at least 2 street tokens to participate to avoid house-number-only
  // collisions.
  if (shorterTokens.length < 2) return "none";
  return "likely";
}

function haversineMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

export interface MatchResult {
  parcel: ParcelFact;
  confidence: "exact" | "likely" | "geometry";
  distanceMeters: number | null;
}

export interface MatchOptions {
  geometryRadiusMeters?: number;
}

const DEFAULT_GEOMETRY_RADIUS_METERS = 60;

/**
 * Match a single permit to its best parcel candidate within a zip.
 * Returns null when no candidate is acceptable.
 */
export function matchPermitToParcel(
  permit: PermitRecord,
  parcels: ParcelFact[],
  opts: MatchOptions = {},
): MatchResult | null {
  const radius = opts.geometryRadiusMeters ?? DEFAULT_GEOMETRY_RADIUS_METERS;
  const permitAddress = parseAddress(permit.locationLine);

  // Pass 1: address match.
  if (permitAddress) {
    const exact: ParcelFact[] = [];
    const likely: ParcelFact[] = [];
    for (const parcel of parcels) {
      const parsed = parseAddress(parcel.siteAddress);
      if (!parsed) continue;
      const cmp = compareParsedAddresses(permitAddress, parsed);
      if (cmp === "exact") exact.push(parcel);
      else if (cmp === "likely") likely.push(parcel);
    }
    if (exact.length === 1) {
      return { parcel: exact[0], confidence: "exact", distanceMeters: null };
    }
    if (likely.length === 1) {
      return { parcel: likely[0], confidence: "likely", distanceMeters: null };
    }
    if (exact.length > 1 || likely.length > 1) {
      // Ambiguous - fall through to geometry.
    }
  }

  // Pass 2: geometry fallback.
  if (permit.latitude == null || permit.longitude == null) return null;
  const candidates: Array<MatchResult> = [];
  for (const parcel of parcels) {
    if (parcel.latitude == null || parcel.longitude == null) continue;
    const distance = haversineMeters(
      permit.latitude,
      permit.longitude,
      parcel.latitude,
      parcel.longitude,
    );
    if (distance <= radius) {
      candidates.push({ parcel, confidence: "geometry", distanceMeters: distance });
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
  if (candidates.length > 1 && (candidates[0].distanceMeters ?? 0) === (candidates[1].distanceMeters ?? 0)) {
    return null; // ambiguous
  }
  return candidates[0];
}

/**
 * Choose the most recent permit for the same parcel.
 *
 * The Hansen feed exposes issuedDateTime, finalizedDateTime, and
 * applicationDateTime; many residential mechanical permits never reach
 * "issued" status because they only need a final inspection, so we
 * fall back to finalizedDate, then applicationDate.
 */
export function pickPermitDate(p: PermitRecord): string | null {
  return p.issuedDate ?? p.finalizedDate ?? p.applicationDate;
}

export function recencyBand(permitDate: string | null): ParcelHvacLink["permitRecencyBand"] {
  if (!permitDate) return "unknown_no_permit";
  const ms = Date.parse(permitDate);
  if (!Number.isFinite(ms)) return "unknown_no_permit";
  const ageMs = Date.now() - ms;
  const years = ageMs / (365.25 * 24 * 60 * 60 * 1000);
  if (years < 0) return "recent_install_0_7";
  if (years <= 7) return "recent_install_0_7";
  if (years <= 11) return "midlife_8_11";
  if (years <= 18) return "target_12_18";
  return "old_19_plus";
}
