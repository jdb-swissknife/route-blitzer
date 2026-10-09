// Shared activity only. Never include draft notes, customer names, phones, audio or parcel tokens.
export interface FieldPresence {
  id: string; userId: number; repName: string; campaignId: number; parcelKey: string;
  lat: number; lng: number; address: string; expiresAt: number;
}
export const PRESENCE_TTL_MS = 120000;
export const PRESENCE_IDLE_MS = 15 * 60000;
export const PRESENCE_MAX_MS = 60 * 60000;
