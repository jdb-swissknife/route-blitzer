import type { HomeRecord as Home } from "./api";
import type { FieldPresence } from "../../../../lib/field-presence";
export interface FieldPin {
  key: string;
  lat: number;
  lng: number;
  address: string;
  active: boolean;
  repName?: string;
  status: string;
  homeId?: number;
  kind: "home" | "provisional" | "presence" | "saved";
  flagOpen?: boolean;
  action?: string;
  secondary?: string;
  cleanup?: boolean;
}
export const homeFieldKey = (home: Home) =>
  home.parcelIdentity || `home:${home.id}`;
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
