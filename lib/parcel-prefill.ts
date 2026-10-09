export type CountyId = 'fulton_ga' | 'chatham_ga' | 'liberty_ga';
export type ParcelSource = 'fulton_arcgis' | 'chatham_sagis' | 'liberty_crc';
export const PARCEL_SOURCES: Record<CountyId, ParcelSource> = {
  fulton_ga: 'fulton_arcgis', chatham_ga: 'chatham_sagis', liberty_ga: 'liberty_crc',
};
export type Point = { lat: number; lon: number };
export type ParcelGeometry = { rings: number[][][] };
export interface ParcelPrefill {
  countyId: CountyId; source: ParcelSource; parcelId: string;
  situsAddress: string; addressNumber: string; addressStreet?: string;
  city?: string; state?: string; zip?: string; completeAddress: string;
  ownerRaw: string; owner2Raw?: string; ownerDisplay: string; ownerGreeting: string;
  ownerAmbiguous: boolean; isEntity: boolean; taxYear?: number; sourceUpdatedAt?: string;
  yearBuilt?: number; salePrice?: number; saleDate?: string; saleQuality?: string; propertyUse?: string;
  badges: string[]; restrictions: { noAdvertisingMail: true };
  fetchedAt: string; confidence: 'inside' | 'snapped' | 'ambiguous';
  geometry?: ParcelGeometry; distanceM: number; cached?: boolean; stale?: boolean;
  confirmationToken?: string;
  lookupMode?: 'gps' | 'tap';
}
export interface ParcelResult {
  status: 'ok' | 'empty' | 'unavailable' | 'unsupported';
  countyId?: CountyId; candidates: ParcelPrefill[]; ambiguous?: boolean;
  reason?: string; latencyMs?: number;
}
export interface OwnerContactChoice {
  personIndex: number; confirmedAtDoor: true; confirmationToken: string;
  /** Explicit rep-reviewed split; the raw county label is never auto-split. */
  reviewedName?: { firstName: string; lastName: string };
}
export interface OwnerContactCopy extends Omit<OwnerContactChoice, 'confirmationToken'> {
  originalFirstName: string; originalLastName: string; visitContactName: string | null;
  confirmedAt: string; confirmedByUserId: number; nameEdited: boolean;
  nameInterpretation?: 'rep_reviewed';
  restrictions: { noAdvertisingMail: true };
}
export interface ParcelSelection {
  confirmationToken: string; confirmed: true; ownerDisplay: string; ownerGreeting: string; houseNumberConfirmed?: true;
  ownerContact?: OwnerContactChoice;
}
export type SavedParcelPrefill = Omit<ParcelPrefill, 'geometry' | 'confirmationToken'> & {
  confirmedAt: string; confirmedByUserId: number;
  originalCompleteAddress: string; confirmedAddress: string; houseNumberConfirmed?: true;
  edits: { address: boolean; ownerDisplay: boolean; ownerGreeting: boolean };
  /** Explicitly verified person, still county-derived; never an unrestricted contact. */
  ownerContact?: OwnerContactCopy;
};
export const parcelKey = (p: Pick<ParcelPrefill, 'countyId' | 'source' | 'parcelId'>) =>
  JSON.stringify([p.countyId, p.source, p.parcelId]);

// ArcGIS rings use even/odd parity: holes and disjoint shells both work,
// regardless of ring winding. Boundaries are inclusive (parcel-line ambiguity).
export function distanceToPolygon(point: Point, geometry: ParcelGeometry): number {
  const scale = Math.cos(point.lat * Math.PI / 180), meters = 111195;
  let inside = false, distance = Infinity;
  for (const ring of geometry.rings) {
    if (ring.length < 4) continue;
    let ringInside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i];
      const ax = (a[0] - point.lon) * scale * meters, ay = (a[1] - point.lat) * meters;
      const bx = (b[0] - point.lon) * scale * meters, by = (b[1] - point.lat) * meters;
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      distance = Math.min(distance, Math.hypot(ax + t * dx, ay + t * dy));
      if ((a[1] > point.lat) !== (b[1] > point.lat) &&
          point.lon < (b[0] - a[0]) * (point.lat - a[1]) / (b[1] - a[1]) + a[0]) ringInside = !ringInside;
    }
    if (ringInside) inside = !inside;
  }
  return inside || distance < 0.01 ? 0 : distance;
}
export function hasCompleteAddress(address: string): boolean {
  return /^(?!0\s)\d+[A-Za-z-]*\s+[^,]+,\s*[^,]+,\s*(?:GA|Georgia)\s+\d{5}(?:-\d{4})?$/i.test(address.trim());
}
