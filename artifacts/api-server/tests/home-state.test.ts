import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { deriveVisitWorkflow, normalizeAddress } from "../src/lib/home-state";

describe("home-state workflow", () => {
  it("normalizes addresses for home identity", () => {
    assert.equal(normalizeAddress(" 123  Main St. "), "123 main st");
    assert.equal(normalizeAddress("123 Main St"), "123 main st");
  });

  it("rejects visit logging without an address", () => {
    assert.throws(
      () => deriveVisitWorkflow({ outcome: "not_home", streetAddress: "   " }),
      /street address is required/i,
    );
  });

  it("maps not_home into retry state without creating a task", () => {
    const result = deriveVisitWorkflow({
      outcome: "not_home",
      streetAddress: "123 Main St",
    });

    assert.equal(result.currentStatus, "retry_not_home");
    assert.equal(result.bookedForAt, null);
    assert.equal(result.taskToCreate, null);
  });

  it("creates an explicit callback task", () => {
    const dueAt = new Date("2026-07-01T15:30:00.000Z");
    const result = deriveVisitWorkflow({
      outcome: "callback",
      streetAddress: "123 Main St",
      nextActionDate: dueAt,
    });

    assert.equal(result.currentStatus, "callback_due");
    assert.equal(result.bookedForAt, null);
    assert.deepEqual(result.taskToCreate, {
      taskType: "callback",
      title: "Callback homeowner",
      dueAt,
      details: null,
    });
  });

  it("keeps legacy sale usable without an appointment time", () => {
    const result = deriveVisitWorkflow({
      outcome: "sale",
      streetAddress: "123 Main St",
    });

    assert.equal(result.currentStatus, "booked");
    assert.equal(result.bookedForAt, null);
    assert.equal(result.taskToCreate, null);
  });

  it("requires an appointment date and time for book", () => {
    assert.throws(
      () => deriveVisitWorkflow({ outcome: "book", streetAddress: "123 Main St" }),
      /appointment date and time are required/i,
    );
  });

  it("creates an appointment task for book", () => {
    const bookedForAt = new Date("2026-07-02T18:00:00.000Z");
    const result = deriveVisitWorkflow({
      outcome: "book",
      streetAddress: "123 Main St",
      nextActionDate: bookedForAt,
    });

    assert.equal(result.currentStatus, "booked");
    assert.deepEqual(result.taskToCreate, {
      taskType: "appointment",
      title: "Booked appointment",
      dueAt: bookedForAt,
      details: null,
    });
    assert.equal(result.bookedForAt?.toISOString(), bookedForAt.toISOString());
  });

  it("marks not interested as a terminal state with no task", () => {
    const result = deriveVisitWorkflow({
      outcome: "not_interested",
      streetAddress: "123 Main St",
    });

    assert.equal(result.currentStatus, "not_interested");
    assert.equal(result.bookedForAt, null);
    assert.equal(result.taskToCreate, null);
  });
});
