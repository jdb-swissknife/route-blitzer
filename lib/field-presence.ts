// Shared activity only. Never include draft notes, customer names, phones, audio or parcel tokens.
import type { ParcelPrefill } from './parcel-prefill';
export function fieldPropertyKey(p:Pick<ParcelPrefill,'countyId'|'source'|'parcelId'|'completeAddress'>,address=p.completeAddress){
  return JSON.stringify([p.countyId,p.source,p.parcelId,address.match(/(?:\b(?:APT|UNIT|SUITE)\s*|#\s*)([A-Z0-9]+)/i)?.[1]?.toUpperCase()??'']);
}
export interface FieldPresence {
  id: string; userId: number; repName: string; campaignId: number; parcelKey: string;
  lat: number; lng: number; address: string; expiresAt: number;
}
export const PRESENCE_TTL_MS = 120000;
export const PRESENCE_IDLE_MS = 15 * 60000;
export const PRESENCE_MAX_MS = 60 * 60000;
