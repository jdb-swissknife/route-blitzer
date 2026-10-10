import type { HomeRecord as Home } from "./api";
import type { FieldPresence } from "../../../../lib/field-presence";
import type { FieldAddressLocation } from "../../../../lib/field-address";
export interface FieldPin {
  key: string;
  lat: number;
  lng: number;
  address: string;
  active: boolean;
  repName?: string;
  status: string;
  homeId?: number;
  kind: "home" | "provisional" | "presence" | "saved" | "address";
  flagOpen?: boolean;
  action?: string;
  secondary?: string;
  cleanup?: boolean;
}
export const homeFieldKey = (home: Home) =>
  home.parcelIdentity || `home:${home.id}`;
export function hasOpenVisitFlag(pins: FieldPin[] | undefined): boolean {
  return pins?.some(pin => pin.flagOpen === true && pin.action === "Open visit") ?? false;
}
// One device-local slot, never a parcel identity. Exact displayed-address
// comparison avoids piling a search preview onto an already marked door;
// neighboring roofs and different units must never be merged by proximity.
export function addressFieldPin(address: FieldAddressLocation | null, existing: FieldPin[]): FieldPin | null {
  if (!address) return null;
  const displayKey = (value: string) => value.trim().toUpperCase().replace(/,/g, " ").replace(/\s+/g, " ");
  if (existing.some(pin => displayKey(pin.address) === displayKey(address.matchedAddress))) return null;
  return { key: "address-search", lat: address.latitude, lng: address.longitude,
    address: address.matchedAddress, active: false, status: "unvisited", kind: "address",
    action: "Choose actual roof", cleanup: true };
}
export function fieldPins(
  homes: Home[],
  presence: FieldPresence[],
  focus: FieldPin | null,
  flagKey: string | null,
  now: number,
): FieldPin[] {
  const pins = new Map<string, FieldPin>();
  for (const h of homes) {
    if (
      !h.lastVisitedAt ||
      typeof h.latitude !== "number" ||
      typeof h.longitude !== "number"
    )
      continue;
    const key = homeFieldKey(h);
    pins.set(key, {
      key,
      lat: h.latitude,
      lng: h.longitude,
      address: h.fullAddress,
      active: false,
      status: h.currentStatus,
      homeId: h.id,
      kind: "home",
      action: "Add note",
      secondary: h.currentStatus !== "booked" ? "Log another visit" : undefined,
    });
  }
  for (const p of presence) {
    if (p.expiresAt <= now) continue;
    const prior = pins.get(p.parcelKey);
    pins.set(p.parcelKey, {
      ...prior,
      key: p.parcelKey,
      lat: prior?.lat ?? p.lat,
      lng: prior?.lng ?? p.lng,
      address: p.address,
      active: true,
      repName: p.repName,
      status: prior?.status ?? "unvisited",
      kind: prior?.kind ?? "presence",
    });
  }
  if (focus) {
    if (focus.homeId)
      for (const [key, p] of pins)
        if (p.homeId === focus.homeId && key !== focus.key) pins.delete(key);
    pins.set(focus.key, {
      ...pins.get(focus.key),
      ...focus,
      active: focus.active || pins.get(focus.key)?.active === true,
    });
  }
  return [...pins.values()].map((p) => ({ ...p, flagOpen: p.key === flagKey }));
}
