import assert from "node:assert/strict";
import { test } from "node:test";
import { outcomeToStatus, normalizeAddress } from "../src/lib/home-state";

test("return visit outcomes remain on the booked home workflow", () => {
  for (const outcome of [
    "closed_won",
    "closed_lost",
    "follow_up_required",
    "rescheduled",
    "no_show",
    "customer_not_ready",
  ]) {
    assert.equal(outcomeToStatus(outcome), "booked", outcome);
  }
  assert.equal(outcomeToStatus("not_interested"), "not_interested");
});

test("return visit address normalization is stable for the shared home key", () => {
  assert.equal(normalizeAddress("  123 Main St.  "), "123 main st");
});