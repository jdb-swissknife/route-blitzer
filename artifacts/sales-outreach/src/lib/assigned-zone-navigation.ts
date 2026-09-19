import type { HomeRecord, ManagerZone, RepZoneTint } from "./api";

export function assignedZonesForCampaign(zones: ManagerZone[], campaignId: number, userId: number): ManagerZone[] {
  return zones.filter(z => z.status === "active" && z.blitzCampaignId === campaignId && z.ownerRep?.userId === userId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

export function nextAssignedZoneId(zones: ManagerZone[], currentId: number | null): number | null {
  if (!zones.length) return null;
  const index = zones.findIndex(z => z.id === currentId);
  return zones[(index + 1) % zones.length].id;
}

export function homesForAssignedZone(homes: HomeRecord[], zone: ManagerZone, tint: RepZoneTint): HomeRecord[] {
  if (zone.blitzCampaignId !== tint.campaignId) return [];
  // A sliced zone must not inherit an entire neighborhood (including another
  // rep's zone). The API remains the authorization boundary for every read/write.
  const sliced = tint.slicedZoneIds.includes(zone.id);
  const ids = new Set(tint.zones.find(z => z.zoneId === zone.id)?.homeIds ?? []);
  const neighborhoods = new Set(zone.neighborhoods.map(n => n.id));
  const otherSlicedIds = new Set(tint.zones.filter(z => z.zoneId !== zone.id).flatMap(z => z.homeIds));
  return homes.filter(h => h.blitzCampaignId === tint.campaignId &&
    (sliced || tint.territoryVisibilityMode === "exclusive_zones" ? ids.has(h.id) : neighborhoods.has(h.neighborhoodId) && !otherSlicedIds.has(h.id)));
}
