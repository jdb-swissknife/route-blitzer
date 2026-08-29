import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { hashIntegrationCredential } from "../src/lib/mindvault-connector";
import {
  KNOWLEDGE_TRANSFER_SCOPE,
  knowledgeTransferEnabled,
  knowledgeTransferPayloadBytes,
  parseKnowledgeTransferConfig,
  validateKnowledgeTransferEnvelope,
} from "../src/lib/mindvault-knowledge-transfer";
import { buildKnowledgePromotionEnvelope } from "../src/lib/knowledge-capture";

const previousEnabled = process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_ENABLED;
const previousConfig = process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_JSON;

afterEach(() => {
  if (previousEnabled === undefined) delete process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_ENABLED;
  else process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_ENABLED = previousEnabled;
  if (previousConfig === undefined) delete process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_JSON;
  else process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_JSON = previousConfig;
});

const capture = {
  id: 1, workspaceId: 10, teamId: 20, originType: "standalone_recording", sourceMediaId: null, sourceVisitId: null,
  recordingDate: new Date("2026-08-20T00:00:00Z"), sourceKind: "training_explanation", consentState: null, privacyState: "reviewed", sourceState: "available",
  rawTranscriptHash: "raw", mediaHash: "media", sanitizedTranscript: "synthetic sanitized excerpt", structuredDraft: { title: "Synthetic", sourceConfidence: "high" }, spekoMetadata: null, analysisModel: "openai:gpt-5-mini", targetCorpus: "field_sales",
} as const;

function envelope() {
  return buildKnowledgePromotionEnvelope(capture, { idempotencyKey: "capture:1:v1", correlationId: "corr-1", sourceEnvironment: "isolated-synthetic", sourceVersion: "route-blitzer.v1", authoritativeSourceReference: "https://route.example.test/api/knowledge-captures/1" });
}

describe("disabled knowledge transfer boundary", () => {
  it("is disabled by default and uses a separate scope", () => {
    delete process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_ENABLED;
    delete process.env.ROUTE_BLITZER_MINDVAULT_KNOWLEDGE_TRANSFER_JSON;
    assert.equal(knowledgeTransferEnabled(), false);
    assert.equal(KNOWLEDGE_TRANSFER_SCOPE, "field_sales.knowledge:submit");
    assert.equal(parseKnowledgeTransferConfig().configured, false);
  });

  it("validates server-owned mapping, bounded payload, and no raw fields", () => {
    const rawToken = "synthetic-transfer-token";
    const config = {
      id: "synthetic",
      credential_hash: hashIntegrationCredential(rawToken),
      endpoint: "http://127.0.0.1:8099",
      workspace_id: 10,
      team_id: 20,
      target_corpus: "field_sales",
      status: "active",
      source_environment: "isolated-synthetic",
      source_version: "route-blitzer.v1",
      max_payload_bytes: 100_000,
    } as const;
    validateKnowledgeTransferEnvelope(envelope(), config);
    assert.ok(knowledgeTransferPayloadBytes(envelope()) < 100_000);
    assert.equal("raw_transcript" in envelope(), false);
    assert.throws(() => validateKnowledgeTransferEnvelope({ ...envelope(), team_ref: "team:999" }, config), /mapping rejected/);
  });
});
