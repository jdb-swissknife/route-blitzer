import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertCaptureTransition,
  buildKnowledgePromotionEnvelope,
  screenKnowledgeTranscript,
  cleanKnowledgeTranscript,
  sourceCanApprove,
  sourceCanDraft,
  transferBackoffMs,
} from "../src/lib/knowledge-capture";

const syntheticCapture = {
  id: 7,
  workspaceId: 11,
  teamId: 22,
  originType: "existing_route_blitzer_media",
  sourceMediaId: 33,
  sourceVisitId: 44,
  recordingDate: new Date("2026-08-20T12:00:00Z"),
  sourceKind: "field_coaching",
  consentState: null,
  privacyState: "reviewed",
  sourceState: "available",
  rawTranscriptHash: "raw-hash",
  mediaHash: "media-hash",
  sanitizedTranscript: "Ask permission, label unknown policy details, and document the next step.",
  structuredDraft: { title: "Permission", sourceConfidence: "medium" },
  spekoMetadata: { transcription: { route: "synthetic" } },
  analysisModel: "openai:gpt-5-mini",
  targetCorpus: "field_sales",
  reviewerNotes: "",
} as const;

describe("knowledge capture lifecycle and privacy gates", () => {
  it("rejects arbitrary state jumps", () => {
    assertCaptureTransition("recorded", "transcribing");
    assertCaptureTransition("transcribed", "in_review");
    assert.throws(() => assertCaptureTransition("recorded", "approved"), /Invalid knowledge capture transition/);
  });

  it("requires consent/classification and a reviewed sanitized source before approval", () => {
    assert.equal(sourceCanDraft("training_explanation", null), true);
    assert.equal(sourceCanDraft("unknown", null), false);
    assert.equal(sourceCanApprove(syntheticCapture), true);
    assert.equal(sourceCanApprove({ ...syntheticCapture, structuredDraft: { title: "Permission", sourceConfidence: "unknown" } }), false);
    assert.equal(sourceCanApprove({ ...syntheticCapture, sanitizedTranscript: null }), false);
  });

  it("screens synthetic PII and claims as review assistance", () => {
    const result = screenKnowledgeTranscript("My name is Alex at 123 Main Street. Call 404-555-1212. We guarantee a rebate and exact price.");
    assert.equal(result.names, true);
    assert.equal(result.addresses, true);
    assert.equal(result.phonesOrEmails, true);
    assert.equal(result.unverifiedClaims, true);
    assert.equal(result.reviewRequired, true);
  });

  it("cleans filler words and repeated words without changing the raw source contract", () => {
    assert.equal(cleanKnowledgeTranscript("Um, um, ask the the homeowner, you know, about goals."), "ask the homeowner, about goals.");
    assert.equal(cleanKnowledgeTranscript("Uh"), "Uh");
  });

  it("builds an allowlisted envelope without raw transcript or audio", () => {
    const envelope = buildKnowledgePromotionEnvelope(syntheticCapture, {
      idempotencyKey: "capture-7-v1",
      correlationId: "synthetic-correlation",
      sourceEnvironment: "isolated-synthetic",
      sourceVersion: "route-blitzer.synthetic.v1",
      authoritativeSourceReference: "https://route.example.test/visits/44/media",
    });
    assert.equal(envelope.source_media_ref, "media:33");
    assert.equal(envelope.source_visit_ref, "visit:44");
    assert.equal("raw_transcript" in envelope, false);
    assert.equal("original_url" in envelope, false);
    assert.equal("audio" in envelope, false);
    assert.equal(envelope.sanitized_transcript.includes("Ask permission"), true);
  });

  it("uses bounded exponential transfer backoff", () => {
    assert.equal(transferBackoffMs(0), 1000);
    assert.equal(transferBackoffMs(3), 8000);
    assert.equal(transferBackoffMs(99), 60 * 60 * 1000);
  });
});
