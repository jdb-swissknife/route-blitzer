import crypto from "node:crypto";
import type {
  KnowledgeCapture,
  KnowledgeCaptureState,
  KnowledgeSourceKind,
  KnowledgeTransferState,
} from "@workspace/db";

const TRANSITIONS: Record<KnowledgeCaptureState, readonly KnowledgeCaptureState[]> = {
  recorded: ["transcribing", "transcription_error"],
  transcribing: ["transcribed", "transcription_error"],
  transcribed: ["screening", "drafting", "analysis_error", "in_review"],
  screening: ["blocked", "drafting", "in_review"],
  blocked: ["screening", "rejected"],
  drafting: ["draft_ready", "analysis_error"],
  draft_ready: ["in_review", "drafting", "rejected"],
  in_review: ["approved", "rejected", "drafting", "superseded", "transfer_failed"],
  approved: ["superseded"],
  rejected: ["drafting", "superseded"],
  superseded: [],
  transcription_error: ["transcribing"],
  analysis_error: ["drafting", "transcribing", "transcribed"],
  transfer_failed: ["in_review"],
};

export function canTransitionCapture(from: KnowledgeCaptureState, to: KnowledgeCaptureState): boolean {
  return from === to || TRANSITIONS[from]?.includes(to) === true;
}

export function assertCaptureTransition(from: KnowledgeCaptureState, to: KnowledgeCaptureState): void {
  if (!canTransitionCapture(from, to)) throw new Error(`Invalid knowledge capture transition: ${from} -> ${to}`);
}

export function transferBackoffMs(attemptCount: number): number {
  const attempt = Math.max(0, Math.min(12, Math.floor(attemptCount)));
  return Math.min(60 * 60 * 1000, 1_000 * 2 ** attempt);
}

export function sha256(value: Buffer | string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/**
 * Conservative editorial cleanup only. This is not redaction, summarization,
 * or knowledge generation; the immutable raw transcript remains authoritative.
 */
export function cleanKnowledgeTranscript(transcript: string): string {
  const source = transcript.trim();
  if (!source) return "";
  let cleaned = source
    .replace(/(^|[\s([{,;:])(?:um+|uh+|er+|ah+|hmm+)(?=$|[\s)\]},;:.!?])/gi, "$1")
    .replace(/(^|[\s([{,;:])you\s+know(?=$|[\s)\]},;:.!?])/gi, "$1")
    .replace(/\b([A-Za-z][A-Za-z'-]*)\s+\1\b/gi, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]+([,.;!?])/g, "$1")
    .replace(/([,;:])(?:\s*[,;:])+/g, "$1")
    .replace(/^[,;:]\s*/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned || source;
}

export type PrivacyScreen = {
  names: boolean;
  addresses: boolean;
  phonesOrEmails: boolean;
  financialOrAccount: boolean;
  sensitivePersonal: boolean;
  serialNumbers: boolean;
  customerPromises: boolean;
  unverifiedClaims: boolean;
  reviewRequired: boolean;
};

export function screenKnowledgeTranscript(transcript: string): PrivacyScreen {
  const value = transcript.slice(0, 200_000);
  const findings = {
    names: /\b(?:my name is|i am|this is)\s+[A-Z][a-z]+/i.test(value),
    addresses: /\b\d{1,6}\s+[\w .'-]+\s+(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|way)\b/i.test(value),
    phonesOrEmails: /(?:\b\d{3}[-. )]\d{3}[-.]\d{4}\b|\b[^\s@]+@[^\s@]+\.[^\s@]+\b)/i.test(value),
    financialOrAccount: /\b(?:credit card|bank account|account number|social security|ssn|utility account|routing number|financing application)\b/i.test(value),
    sensitivePersonal: /\b(?:medical|health|disability|religion|immigration|veteran status)\b/i.test(value),
    serialNumbers: /\b(?:serial number|model number|equipment id)\s*[:#-]?\s*[A-Z0-9-]{5,}\b/i.test(value),
    customerPromises: /\b(?:i promise|we guarantee|guaranteed|you will save|we will be there on)\b/i.test(value),
    unverifiedClaims: /\b(?:rebate|tax credit|warranty|code compliant|financing|interest rate|exact price|available today|guaranteed savings)\b/i.test(value),
    reviewRequired: false,
  };
  findings.reviewRequired = Object.entries(findings)
    .filter(([key]) => key !== "reviewRequired")
    .some(([, flagged]) => flagged);
  return findings;
}

export function sourceRequiresReview(kind: KnowledgeSourceKind, consentState: string | null | undefined): boolean {
  if (kind === "unknown" || kind === "company_policy" || kind === "customer_observation") return true;
  if (kind === "customer_conversation" && consentState !== "confirmed") return true;
  return false;
}

export function sourceCanDraft(kind: KnowledgeSourceKind, consentState: string | null | undefined): boolean {
  if (kind === "unknown") return false;
  if (kind === "customer_conversation" && consentState !== "confirmed") return false;
  return true;
}

export function sourceCanApprove(
  capture: Pick<KnowledgeCapture, "sourceKind" | "consentState" | "privacyState" | "sanitizedTranscript" | "structuredDraft" | "reviewerNotes">,
): boolean {
  if (!sourceCanDraft(capture.sourceKind as KnowledgeSourceKind, capture.consentState)) return false;
  if (!capture.sanitizedTranscript?.trim()) return false;
  if (capture.privacyState !== "reviewed" && capture.privacyState !== "consent_confirmed") return false;
  if (!capture.structuredDraft || typeof capture.structuredDraft !== "object") return false;
  const confidence = (capture.structuredDraft as { sourceConfidence?: unknown }).sourceConfidence;
  if (confidence !== "high" && confidence !== "medium") return false;
  if (capture.sourceKind === "company_policy" && !capture.reviewerNotes?.trim()) return false;
  if (capture.sourceKind === "customer_observation" && !capture.reviewerNotes?.trim()) return false;
  return true;
}

export type KnowledgePromotionEnvelope = {
  contract_version: "route_blitzer_knowledge_submission.v1";
  idempotency_key: string;
  correlation_id: string;
  source_system: "route_blitzer";
  source_environment: string;
  source_version: string;
  workspace_ref: string;
  team_ref: string;
  target_corpus: string;
  source_kind: KnowledgeSourceKind;
  source_media_ref: string | null;
  source_visit_ref: string | null;
  recording_date: string;
  consent_privacy: { consent_state: string | null; privacy_state: string; source_state: string };
  transcript_hash: string | null;
  media_hash: string | null;
  sanitized_transcript: string;
  structured_draft: unknown;
  transcription_route_metadata: unknown;
  analysis_model: string | null;
  authoritative_source_reference: string;
};

export function buildKnowledgePromotionEnvelope(
  capture: Pick<KnowledgeCapture, "id" | "workspaceId" | "teamId" | "originType" | "sourceMediaId" | "sourceVisitId" | "recordingDate" | "sourceKind" | "consentState" | "privacyState" | "sourceState" | "rawTranscriptHash" | "mediaHash" | "sanitizedTranscript" | "structuredDraft" | "spekoMetadata" | "analysisModel" | "targetCorpus">,
  input: { idempotencyKey: string; correlationId: string; sourceEnvironment: string; sourceVersion: string; authoritativeSourceReference: string },
): KnowledgePromotionEnvelope {
  if (!capture.sanitizedTranscript?.trim()) throw new Error("A sanitized transcript or excerpt is required before transfer");
  if (!capture.targetCorpus?.trim()) throw new Error("A target corpus is required before transfer");
  return {
    contract_version: "route_blitzer_knowledge_submission.v1",
    idempotency_key: input.idempotencyKey,
    correlation_id: input.correlationId,
    source_system: "route_blitzer",
    source_environment: input.sourceEnvironment,
    source_version: input.sourceVersion,
    workspace_ref: `workspace:${capture.workspaceId}`,
    team_ref: `team:${capture.teamId}`,
    target_corpus: capture.targetCorpus,
    source_kind: capture.sourceKind as KnowledgeSourceKind,
    source_media_ref: capture.sourceMediaId === null ? null : `media:${capture.sourceMediaId}`,
    source_visit_ref: capture.sourceVisitId === null ? null : `visit:${capture.sourceVisitId}`,
    recording_date: capture.recordingDate.toISOString(),
    consent_privacy: { consent_state: capture.consentState, privacy_state: capture.privacyState, source_state: capture.sourceState },
    transcript_hash: capture.rawTranscriptHash,
    media_hash: capture.mediaHash,
    sanitized_transcript: capture.sanitizedTranscript,
    structured_draft: capture.structuredDraft,
    transcription_route_metadata: capture.spekoMetadata,
    analysis_model: capture.analysisModel,
    authoritative_source_reference: input.authoritativeSourceReference,
  };
}

export function transferStateIsTerminal(status: KnowledgeTransferState): boolean {
  return status === "received" || status === "in_review" || status === "dead_letter";
}
