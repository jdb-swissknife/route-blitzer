import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SAVANNAH_ZONES,
  assertSavannahSeedAllowed,
  loadSavannahLeads,
} from "./seed-savannah-lib";

test("Savannah lead file has 47 verified businesses across Z1-Z8", () => {
  const leads = loadSavannahLeads();
  assert.equal(leads.length, 47);
  const zones = new Set(leads.map((lead) => lead.zone));
  assert.deepEqual([...zones].sort(), [
    "Z1",
    "Z2",
    "Z3",
    "Z4",
    "Z5",
    "Z6",
    "Z7",
    "Z8",
  ]);
  assert.equal(SAVANNAH_ZONES.length, 8);
  for (const lead of leads) {
    assert.ok(lead.name);
    assert.ok(lead.address);
    assert.ok(lead.phone);
    assert.equal(typeof lead.lat, "number");
    assert.equal(typeof lead.lng, "number");
  }
});

test("Savannah seed refuses to run without explicit market scoping", () => {
  assert.throws(
    () =>
      assertSavannahSeedAllowed({
        existingWorkspaceSlugs: ["route-erica"],
      }),
    /SEED_MARKET=savannah/,
  );
  assert.throws(
    () =>
      assertSavannahSeedAllowed({
        seedWorkspace: "route-erica",
        existingWorkspaceSlugs: ["route-erica"],
      }),
    /mindvault-savannah/,
  );
  assert.deepEqual(
    assertSavannahSeedAllowed({
      seedMarket: "savannah",
      existingWorkspaceSlugs: ["route-erica"],
    }),
    { workspaceSlug: "mindvault-savannah" },
  );
});
