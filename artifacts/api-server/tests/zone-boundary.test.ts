import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isValidRing,
  pointInRing,
  ringArea,
  convexIntersectionArea,
  coverageFraction,
  deriveMembership,
} from "../src/lib/zone-boundary";

// Square around (0,0): lng [-1,1], lat [-1,1]
const SQUARE: number[][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

const TRIANGLE: number[][] = [
  [0, 0],
  [2, 0],
  [0, 2],
];

describe("zone boundary geometry", () => {
  describe("isValidRing", () => {
    it("accepts a valid unclosed ring", () => {
      assert.equal(isValidRing(SQUARE), true);
    });
    it("rejects rings with fewer than 3 points", () => {
      assert.equal(isValidRing([[0, 0], [1, 1]]), false);
    });
    it("rejects non-numeric or out-of-range coordinates", () => {
      assert.equal(isValidRing([[0, 0], ["x", 1], [2, 2]]), false);
      assert.equal(isValidRing([[0, 0], [1, 95], [2, 2]]), false);
      assert.equal(isValidRing([[0, 0], [1, 1], [NaN, 2]] as unknown as number[][]), false);
    });
    it("rejects non-arrays", () => {
      assert.equal(isValidRing(null), false);
      assert.equal(isValidRing("polygon"), false);
      assert.equal(isValidRing([[0, 0, 5], [1, 1], [2, 2]]), false);
    });
  });

  describe("pointInRing", () => {
    it("classifies inside/outside/boundary-adjacent points", () => {
      assert.equal(pointInRing(0, 0, SQUARE), true);
      assert.equal(pointInRing(0.999, 0.999, SQUARE), true);
      assert.equal(pointInRing(2, 2, SQUARE), false);
      assert.equal(pointInRing(-5, 0, SQUARE), false);
    });
    it("handles concave-ish rings via ray casting", () => {
      const lShape = [
        [0, 0],
        [2, 0],
        [2, 1],
        [1, 1],
        [1, 2],
        [0, 2],
      ];
      assert.equal(pointInRing(0.5, 0.5, lShape), true);
      assert.equal(pointInRing(1.5, 1.5, lShape), false);
    });
  });

  describe("ringArea / convexIntersectionArea / coverageFraction", () => {
    it("computes shoelace area", () => {
      assert.equal(ringArea(SQUARE), 4);
      assert.equal(ringArea(TRIANGLE), 2);
    });
    it("computes full overlap for identical rings", () => {
      assert.equal(convexIntersectionArea(SQUARE, [...SQUARE]), 4);
    });
    it("computes half overlap for a half-square", () => {
      const half: number[][] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      const halfX: number[][] = [
        [0, -1],
        [1, -1],
        [1, 1],
        [0, 1],
      ];
      assert.equal(convexIntersectionArea(half, halfX), 2);
      assert.equal(coverageFraction(half, halfX), 0.5);
    });
    it("returns 0 for disjoint rings", () => {
      const far: number[][] = [
        [10, 10],
        [12, 10],
        [12, 12],
        [10, 12],
      ];
      assert.equal(convexIntersectionArea(SQUARE, far), 0);
    });
  });

  describe("deriveMembership", () => {
    it("derives membership from centroid containment", () => {
      assert.equal(
        deriveMembership(SQUARE, { latitude: 0, longitude: 0, hull: null }),
        true,
      );
      assert.equal(
        deriveMembership(SQUARE, { latitude: 5, longitude: 5, hull: null }),
        false,
      );
    });
    it("falls back to >50% hull coverage when centroid is outside", () => {
      // Hull 2/3 inside the boundary square: rectangle x 0.0..1.5, y
      // -0.25..0.25 (area 0.75); clipped to x 0..1 -> area 0.5 -> 66.7%
      // coverage. Representative point outside the boundary.
      const hull: number[][] = [
        [0.0, -0.25],
        [1.5, -0.25],
        [1.5, 0.25],
        [0.0, 0.25],
      ];
      assert.equal(
        deriveMembership(SQUARE, { latitude: 0.0, longitude: 2.0, hull }),
        true,
      );
      // Exactly 50% coverage -> NOT a member (strictly greater than 50%).
      const halfIn: number[][] = [
        [0.5, 0],
        [1.5, 0],
        [1.5, 1],
        [0.5, 1],
      ];
      assert.equal(
        deriveMembership(SQUARE, { latitude: 1.2, longitude: 0.75, hull: halfIn }),
        false,
      );
      // Mostly outside -> not a member.
      const hullMostlyOutside: number[][] = [
        [1.2, 0],
        [3, 0],
        [3, 1],
        [1.2, 1],
      ];
      assert.equal(
        deriveMembership(SQUARE, { latitude: 2.1, longitude: 0.75, hull: hullMostlyOutside }),
        false,
      );
    });
    it("returns false when no geometry is available", () => {
      assert.equal(
        deriveMembership(SQUARE, { latitude: null, longitude: null, hull: null }),
        false,
      );
    });
  });
});
