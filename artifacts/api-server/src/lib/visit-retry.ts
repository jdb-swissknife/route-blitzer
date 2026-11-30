import { createHash } from "node:crypto";
import { normalizeVisitEmail } from "../../../../lib/visit-email";

/** Immutable submitted intent, not mutable home/appointment state. Keep this list
 * in sync with POST /visits writes. Omitted server-generated visitedAt is a
 * sentinel, not the clock at retry time. Catalog order has no meaning. */
export function visitRequestFingerprint(body: Record<string, unknown>, scope: {
  workspaceId?: number; teamId?: number; campaignId: number | null; neighborhoodId: number;
}): string {
  const nullable = [
    "outcome", "contactName", "contactPhone", "hvacAge", "hvacBrand",
    "hvacCondition", "roofCondition", "hasGas", "financingStatus",
    "productContext", "solarDisposition", "doorContactObservation",
    "solarPitchStatus", "homeownerStatus", "hoaStatus", "financingReadiness",
    "shadeConcern", "propertyType", "notes",
  ];
  const intent: Record<string, unknown> = { version: 2, scope: {
    workspaceId: scope.workspaceId ?? null, teamId: scope.teamId ?? null,
    campaignId: scope.campaignId, neighborhoodId: scope.neighborhoodId,
  } };
  for (const field of nullable) intent[field] = body[field] ?? null;
  // New Georgia fields must not silently replay a materially different visit.
  intent.contactEmail = normalizeVisitEmail(body.contactEmail);
  intent.locationConfirmed = body.locationConfirmed ?? null;
  intent.stateCode = body.stateCode ?? null;
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]),
    );
    return value;
  };
  intent.parcelSelection = canonical(body.parcelSelection ?? null);
  intent.heareEligible = body.heareEligible ?? "unknown";
  // Preserve user text except the trim performed by the write path.
  intent.streetAddress = String(body.streetAddress ?? "").trim();
  for (const field of ["neighborhoodId", "campaignId", "homeId", "appointmentId", "dealValueCents"]) {
    intent[field] = body[field] == null ? null : Number(body[field]);
  }
  for (const field of ["latitude", "longitude"]) {
    intent[field] = typeof body[field] === "number" ? body[field] : null;
  }
  for (const field of ["visitedAt", "nextActionDate", "rescheduleTo"]) {
    const value = body[field];
    const date = value ? new Date(String(value)) : null;
    intent[field] = date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
  }
  intent.outcomeNotes = body.outcomeNotes ?? body.notes ?? null;
  intent.productInterests = ((body.productInterests ?? []) as Array<Record<string, unknown>>)
    .map(p => ({ productId: p.productId, interestLevel: p.interestLevel ?? null, result: p.result ?? null }))
    .sort((a, b) => Number(a.productId) - Number(b.productId));
  return createHash("sha256").update(JSON.stringify(intent)).digest("hex");
}

export const VISIT_RETRY_CONFLICT = "This request ID has already been used and its original payload cannot be matched. Do not start a new visit to retry it; review the saved visit first.";

export function matchesVisitRetry(
  saved: { repUserId: number | null; requestFingerprint: string | null },
  userId: number | undefined,
  fingerprint: string,
): boolean {
  // Historical rows cannot be reconstructed from mutable home/appointment data.
  return userId != null && saved.repUserId === userId && saved.requestFingerprint === fingerprint;
}
