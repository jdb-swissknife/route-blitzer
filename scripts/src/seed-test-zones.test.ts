import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEstimatedKnocksFromScoreBreakdown, partitionNeighborhoodsIntoZones } from "./seed-test-zones-lib";

describe("seed-test-zones-lib", () => {
  it("parses estimated knocks from score breakdown detail", () => {
    const scoreBreakdown = JSON.stringify({
      rows: [{ key: "doorVolume", detail: "83 parcels in subdivision" }],
    });

    assert.equal(parseEstimatedKnocksFromScoreBreakdown(scoreBreakdown), 83);
    assert.equal(parseEstimatedKnocksFromScoreBreakdown(null), 0);
  });

  it("partitions the selected neighborhoods into non-empty contiguous zone buckets", () => {
    const zones = partitionNeighborhoodsIntoZones(
      [
        { id: 1, name: "A", latitude: 33.70, longitude: -84.20, estimatedKnocks: 60 },
        { id: 2, name: "B", latitude: 33.71, longitude: -84.19, estimatedKnocks: 55 },
        { id: 3, name: "C", latitude: 33.72, longitude: -84.18, estimatedKnocks: 40 },
        { id: 4, name: "D", latitude: 33.73, longitude: -84.17, estimatedKnocks: 35 },
        { id: 5, name: "E", latitude: 33.74, longitude: -84.16, estimatedKnocks: 30 },
      ],
      3,
    );

    assert.equal(zones.length, 3);
    assert.ok(zones.every((zone) => zone.neighborhoods.length > 0));

    const assignedIds = zones.flatMap((zone) => zone.neighborhoods.map((row) => row.id));
    assert.deepEqual(assignedIds, [1, 2, 3, 4, 5]);
    assert.equal(new Set(assignedIds).size, 5);
    assert.equal(zones.reduce((sum, zone) => sum + zone.estimatedKnocks, 0), 220);
  });
});
