import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  CONNECTOR_EXCLUDED_FIELDS,
  ConnectorSnapshotV1Schema,
  ROUTE_BLITZER_FIELD_SALES_CONTRACT_VERSION,
} from "../src/lib/mindvault-connector-contract";

const fixturePath = fileURLToPath(new URL("../../../docs/field-sales-os/route-blitzer-field-sales-v1.golden.json", import.meta.url));
const fixtureText = readFileSync(fixturePath, "utf8");

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

describe("Route Blitzer Field Sales Connector frozen v1 golden contract", () => {
  it("serializes the canonical producer field names and exact prefixed identities", () => {
    const raw = JSON.parse(fixtureText) as Record<string, unknown>;
    const fixture = ConnectorSnapshotV1Schema.parse(raw);
    assert.equal(fixture.contract_version, ROUTE_BLITZER_FIELD_SALES_CONTRACT_VERSION);
    assert.equal(Object.hasOwn(raw, "campaign_facts"), true);
    assert.equal(Object.hasOwn(raw, "campaigns"), false);
    assert.equal(fixture.members[0].route_blitzer_member_ref, "membership:303");
    assert.equal(fixture.visit_facts[0].member_ref, "membership:303");
    assert.equal(fixture.appointment_facts[0].setter_member_ref, "membership:303");
    assert.equal(fixture.visit_facts[0].visit_ref, fixture.visit_facts[0].authoritative_source.source_record_id);
    assert.equal(fixture.appointment_facts[0].appointment_ref, fixture.appointment_facts[0].authoritative_source.source_record_id);
  });

  it("preserves explicit nullability, handoff states, corrections, completeness, and source watermark", () => {
    const fixture = ConnectorSnapshotV1Schema.parse(JSON.parse(fixtureText));
    assert.equal(fixture.next_cursor, null);
    assert.equal(fixture.job_stage_facts[0].completed_at, null);
    assert.equal(fixture.appointment_facts[0].handoff_acceptance_state, "accepted");
    assert.equal(fixture.appointment_facts[0].handoff_preparation_state, "complete");
    assert.equal(fixture.visit_facts[0].correction.revision, 2);
    assert.equal(fixture.visit_facts[0].correction.status, "corrected");
    assert.equal(fixture.completeness, "complete");
    assert.equal(fixture.data_as_of, "2026-08-17T22:00:00Z");
  });

  it("freezes the exclusion allowlist and rejects partial snapshots without truncation metadata", () => {
    const fixture = ConnectorSnapshotV1Schema.parse(JSON.parse(fixtureText));
    assert.deepEqual(sorted(fixture.excluded_fields), sorted(CONNECTOR_EXCLUDED_FIELDS));
    for (const prohibited of ["contact_name", "contact_phone", "location_address", "notes", "outcome_notes", "transcript", "recording", "geometry", "password", "credential_hash"]) {
      assert.equal(fixtureText.includes(`"${prohibited}":`), false, `${prohibited} must not serialize as a field`);
    }
    const partial = { ...fixture, completeness: "partial", continuation: { ...fixture.continuation, truncated_collections: [] } };
    assert.throws(() => ConnectorSnapshotV1Schema.parse(partial), /partial snapshots must name truncated collections/);
  });

  it("rejects source-reference identity mismatch and absolute-field substitution", () => {
    const mismatch = JSON.parse(fixtureText);
    mismatch.visit_facts[0].authoritative_source.source_record_id = "701";
    assert.throws(() => ConnectorSnapshotV1Schema.parse(mismatch), /fact and authoritative source identities must match/);
    const wrongField = JSON.parse(fixtureText);
    wrongField.campaigns = wrongField.campaign_facts;
    delete wrongField.campaign_facts;
    assert.throws(() => ConnectorSnapshotV1Schema.parse(wrongField));
  });

  it("rejects malformed correction and attribution identities", () => {
    const wrongCorrection = JSON.parse(fixtureText);
    wrongCorrection.visit_facts[0].correction.identity = "visit:701:revision:999";
    assert.throws(() => ConnectorSnapshotV1Schema.parse(wrongCorrection), /correction identity must match/);

    const wrongAttribution = JSON.parse(fixtureText);
    wrongAttribution.attribution_facts[0].authoritative_source.source_record_id = "appointment:999";
    assert.throws(() => ConnectorSnapshotV1Schema.parse(wrongAttribution), /fact and authoritative source identities must match/);
  });
});
