export interface SeedNeighborhoodInput {
  id: number;
  name: string;
  latitude: number | null;
  longitude: number | null;
  estimatedKnocks: number;
}

export interface SeedZonePlan {
  sortOrder: number;
  neighborhoods: SeedNeighborhoodInput[];
  estimatedKnocks: number;
}

export function parseEstimatedKnocksFromScoreBreakdown(scoreBreakdown: string | null | undefined): number {
  if (!scoreBreakdown) return 0;

  try {
    const parsed = JSON.parse(scoreBreakdown) as {
      rows?: Array<{ key?: string; detail?: string }>;
    };
    const detail = parsed.rows?.find((row) => row.key === "doorVolume")?.detail ?? "";
    const match = detail.match(/(\d+)\s+parcels/i);
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

export function partitionNeighborhoodsIntoZones(
  neighborhoods: SeedNeighborhoodInput[],
  zoneCount: number,
): SeedZonePlan[] {
  if (!Number.isInteger(zoneCount) || zoneCount <= 0) {
    throw new Error("zoneCount must be a positive integer");
  }
  if (neighborhoods.length < zoneCount) {
    throw new Error(`Need at least ${zoneCount} neighborhoods to create ${zoneCount} zones`);
  }

  const ordered = [...neighborhoods].sort((a, b) => {
    const lonA = a.longitude ?? 0;
    const lonB = b.longitude ?? 0;
    if (lonA !== lonB) return lonA - lonB;
    const latA = a.latitude ?? 0;
    const latB = b.latitude ?? 0;
    if (latA !== latB) return latA - latB;
    return a.id - b.id;
  });

  const totalKnocks = ordered.reduce((sum, row) => sum + row.estimatedKnocks, 0);
  const plans: SeedZonePlan[] = [];
  let cursor = 0;
  let remainingKnocks = totalKnocks;

  for (let zoneIndex = 0; zoneIndex < zoneCount; zoneIndex += 1) {
    const zonesLeft = zoneCount - zoneIndex;
    const neighborhoodsLeft = ordered.length - cursor;
    const minNeighborhoodsToLeave = zonesLeft - 1;

    if (zonesLeft === 1) {
      const tail = ordered.slice(cursor);
      plans.push({
        sortOrder: zoneIndex + 1,
        neighborhoods: tail,
        estimatedKnocks: tail.reduce((sum, row) => sum + row.estimatedKnocks, 0),
      });
      break;
    }

    const targetKnocks = remainingKnocks / zonesLeft;
    const current: SeedNeighborhoodInput[] = [];
    let currentKnocks = 0;

    while (cursor < ordered.length - minNeighborhoodsToLeave) {
      const next = ordered[cursor]!;
      current.push(next);
      currentKnocks += next.estimatedKnocks;
      cursor += 1;

      if (currentKnocks >= targetKnocks && current.length > 0) {
        break;
      }
    }

    plans.push({
      sortOrder: zoneIndex + 1,
      neighborhoods: current,
      estimatedKnocks: currentKnocks,
    });
    remainingKnocks -= currentKnocks;
  }

  return plans;
}
