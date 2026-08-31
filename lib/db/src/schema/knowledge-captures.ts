import { createInsertSchema } from "drizzle-zod";
import { index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { workspacesTable } from "./workspaces";
import { teamsTable } from "./teams";
import { mediaTable } from "./media";
import { homeVisitsTable } from "./home-visits";

export const KNOWLEDGE_CAPTURE_ORIGINS = ["standalone_recording", "existing_route_blitzer_media"] as const;
export const KNOWLEDGE_CAPTURE_STATES = [
  "recorded", "transcribing", "transcribed", "screening", "blocked", "drafting", "draft_ready",
  "in_review", "approved", "rejected", "superseded", "transcription_error", "analysis_error", "transfer_failed",
] as const;
export const KNOWLEDGE_SOURCE_KINDS = [
  "training_explanation", "field_coaching", "company_policy", "customer_conversation", "customer_observation", "unknown",
] as const;
export const KNOWLEDGE_PRIVACY_STATES = ["not_reviewed", "review_required", "reviewed", "consent_confirmed", "redaction_required"] as const;
export const KNOWLEDGE_TRANSFER_STATES = ["none", "queued", "transferring", "received", "in_review", "failed", "dead_letter"] as const;
export const KNOWLEDGE_SOURCE_STATES = ["available", "deleted", "withdrawn", "unavailable", "privacy_review_required", "superseded"] as const;

export type KnowledgeCaptureOrigin = (typeof KNOWLEDGE_CAPTURE_ORIGINS)[number];
export type KnowledgeCaptureState = (typeof KNOWLEDGE_CAPTURE_STATES)[number];
export type KnowledgeSourceKind = (typeof KNOWLEDGE_SOURCE_KINDS)[number];
export type KnowledgePrivacyState = (typeof KNOWLEDGE_PRIVACY_STATES)[number];
export type KnowledgeTransferState = (typeof KNOWLEDGE_TRANSFER_STATES)[number];
export type KnowledgeSourceState = (typeof KNOWLEDGE_SOURCE_STATES)[number];

export const knowledgeCapturesTable = pgTable("knowledge_captures", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspacesTable.id, { onDelete: "cascade" }),
  teamId: integer("team_id").notNull().references(() => teamsTable.id, { onDelete: "cascade" }),
  createdByUserId: integer("created_by_user_id").notNull().references(() => usersTable.id, { onDelete: "restrict" }),
  originType: text("origin_type").notNull().default("standalone_recording"),
  sourceMediaId: integer("source_media_id").references(() => mediaTable.id, { onDelete: "set null" }),
  sourceVisitId: integer("source_visit_id").references(() => homeVisitsTable.id, { onDelete: "set null" }),
  recordingDate: timestamp("recording_date", { withTimezone: true }).notNull().defaultNow(),
  sourceKind: text("source_kind").notNull().default("unknown"),
  privacyState: text("privacy_state").notNull().default("not_reviewed"),
  privacyFindings: jsonb("privacy_findings"),
  consentState: text("consent_state"),
  targetCorpus: text("target_corpus"),
  originalUrl: text("original_url"),
  originalStorageKey: text("original_storage_key"),
  originalFilename: text("original_filename"),
  originalMimeType: text("original_mime_type"),
  originalSizeBytes: integer("original_size_bytes"),
  rawTranscript: text("raw_transcript"),
  rawTranscriptHash: text("raw_transcript_hash"),
  cleanedTranscript: text("cleaned_transcript"),
  sanitizedTranscript: text("sanitized_transcript"),
  structuredDraft: jsonb("structured_draft"),
  editedDraft: jsonb("edited_draft"),
  approvedDocument: jsonb("approved_document"),
  transcriptionStatus: text("transcription_status").notNull().default("recorded"),
  analysisStatus: text("analysis_status").notNull().default("pending"),
  approvalState: text("approval_state").notNull().default("draft"),
  reviewerUserId: integer("reviewer_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  reviewerNotes: text("reviewer_notes"),
  revision: integer("revision").notNull().default(1),
  supersedesCaptureId: integer("supersedes_capture_id"),
  spekoMetadata: jsonb("speko_metadata"),
  analysisModel: text("analysis_model"),
  mediaHash: text("media_hash"),
  transferStatus: text("transfer_status").notNull().default("none"),
  mindVaultReference: text("mindvault_reference"),
  lastError: text("last_error"),
  sourceState: text("source_state").notNull().default("available"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => [
  index("knowledge_captures_scope_idx").on(t.workspaceId, t.teamId, t.createdAt),
  index("knowledge_captures_state_idx").on(t.teamId, t.transcriptionStatus, t.approvalState),
  uniqueIndex("knowledge_captures_source_media_uq").on(t.sourceMediaId),
]);

export const knowledgeCaptureEventsTable = pgTable("knowledge_capture_events", {
  id: serial("id").primaryKey(),
  captureId: integer("capture_id").notNull().references(() => knowledgeCapturesTable.id, { onDelete: "cascade" }),
  eventType: text("event_type").notNull(),
  fromState: text("from_state"),
  toState: text("to_state"),
  actorUserId: integer("actor_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("knowledge_capture_events_capture_idx").on(t.captureId, t.createdAt)]);

export const knowledgeTransferOutboxTable = pgTable("knowledge_transfer_outbox", {
  id: serial("id").primaryKey(),
  captureId: integer("capture_id").notNull().references(() => knowledgeCapturesTable.id, { onDelete: "cascade" }),
  idempotencyKey: text("idempotency_key").notNull(),
  status: text("status").notNull().default("queued"),
  attemptCount: integer("attempt_count").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  correlationId: text("correlation_id").notNull(),
  payloadHash: text("payload_hash"),
  lastError: text("last_error"),
  receivedReference: text("received_reference"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => [
  uniqueIndex("knowledge_transfer_outbox_capture_uq").on(t.captureId),
  uniqueIndex("knowledge_transfer_outbox_idempotency_uq").on(t.idempotencyKey),
  index("knowledge_transfer_outbox_status_idx").on(t.status, t.nextAttemptAt),
]);

export const insertKnowledgeCaptureSchema = createInsertSchema(knowledgeCapturesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertKnowledgeCaptureEventSchema = createInsertSchema(knowledgeCaptureEventsTable).omit({ id: true, createdAt: true });
export const insertKnowledgeTransferOutboxSchema = createInsertSchema(knowledgeTransferOutboxTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertKnowledgeCapture = z.infer<typeof insertKnowledgeCaptureSchema>;
export type KnowledgeCapture = typeof knowledgeCapturesTable.$inferSelect;
export type KnowledgeCaptureEvent = typeof knowledgeCaptureEventsTable.$inferSelect;
export type KnowledgeTransferOutbox = typeof knowledgeTransferOutboxTable.$inferSelect;
