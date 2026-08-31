import { Router, type IRouter } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import crypto from "node:crypto";
import { z } from "zod/v4";
import {
  db,
  knowledgeCapturesTable,
  knowledgeCaptureEventsTable,
  knowledgeTransferOutboxTable,
  mediaTable,
  homeVisitsTable,
  type KnowledgeCapture,
  type KnowledgeCaptureState,
  type KnowledgeSourceKind,
} from "@workspace/db";
import { canAccessVisit } from "../lib/visit-access";
import { decodeBase64Payload } from "../lib/media-payload";
import {
  analyzeEricaKnowledgeTranscript,
  transcribeEricaAudio,
  type AudioInput,
} from "../lib/speko-transcription";
import {
  assertCaptureTransition,
  buildKnowledgePromotionEnvelope,
  screenKnowledgeTranscript,
  sha256,
  sourceCanApprove,
  sourceCanDraft,
  sourceRequiresReview,
  cleanKnowledgeTranscript,
  transferBackoffMs,
} from "../lib/knowledge-capture";
import {
  hashTransferEnvelope,
  makeTransferIdempotencyKey,
  knowledgeTransferEnabled,
  submitKnowledgeToMindVault,
} from "../lib/mindvault-knowledge-transfer";

const router: IRouter = Router();
const UPLOAD_DIR = join(process.cwd(), "data", "uploads");
if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const SERVER_TARGET_CORPUS = process.env.ROUTE_BLITZER_KNOWLEDGE_TARGET_CORPUS?.trim() || "field_sales";
function ericaKnowledgeAnalysisEnabled(): boolean {
  return ["1", "true", "yes", "on"].includes((process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED ?? "false").toLowerCase());
}
const SOURCE_KINDS = ["training_explanation", "field_coaching", "company_policy", "customer_conversation", "customer_observation", "unknown"] as const;
const CAPTURE_STATES = ["recorded", "transcribing", "transcribed", "screening", "blocked", "drafting", "draft_ready", "in_review", "approved", "rejected", "superseded", "transcription_error", "analysis_error", "transfer_failed"] as const;

const DraftPatch = z.object({
  sourceKind: z.enum(SOURCE_KINDS).optional(),
  consentState: z.string().trim().max(80).nullable().optional(),
  privacyState: z.enum(["not_reviewed", "review_required", "reviewed", "consent_confirmed", "redaction_required"]).optional(),
  sanitizedTranscript: z.string().trim().max(100_000).nullable().optional(),
  editedDraft: z.record(z.string(), z.unknown()).nullable().optional(),
  targetCorpus: z.string().trim().max(160).nullable().optional(),
  reviewerNotes: z.string().trim().max(4_000).nullable().optional(),
});

const UploadBody = z.object({
  base64: z.string().min(1),
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().regex(/^audio\//),
  recordingDate: z.iso.datetime().optional(),
  sourceKind: z.enum(SOURCE_KINDS).default("training_explanation"),
  consentState: z.string().trim().max(80).optional(),
  targetCorpus: z.string().trim().max(160).default("field_sales"),
});

function isManager(req: Express.Request): boolean {
  return req.userRole === "manager" || req.teamMembershipRole === "leader" || req.teamMembershipRole === "manager";
}

function requireScope(req: Express.Request): { workspaceId: number; teamId: number } | null {
  if (!req.workspaceId || !req.teamId) return null;
  return { workspaceId: req.workspaceId, teamId: req.teamId };
}

function targetCorpusIsServerOwned(value: string | null | undefined): boolean {
  return value === undefined || value === null || value === SERVER_TARGET_CORPUS;
}

function publicCapture(capture: KnowledgeCapture, includeRaw: boolean): Record<string, unknown> {
  const value: Record<string, unknown> = { ...capture };
  // Storage keys are server implementation details, never browser data.
  delete value.originalStorageKey;
  if (!includeRaw) {
    delete value.rawTranscript;
    delete value.originalUrl;
  }
  return value;
}

function captureAllowed(req: Express.Request, capture: KnowledgeCapture, write = false): boolean {
  const scope = requireScope(req);
  if (!scope || capture.workspaceId !== scope.workspaceId || capture.teamId !== scope.teamId) return false;
  if (isManager(req)) return true;
  return capture.createdByUserId === req.userId && (!write || capture.approvalState !== "approved");
}

async function recordEvent(captureId: number, eventType: string, fromState: string | null, toState: string | null, actorUserId: number | undefined, metadata?: unknown): Promise<void> {
  await db.insert(knowledgeCaptureEventsTable).values({ captureId, eventType, fromState, toState, actorUserId: actorUserId ?? null, metadata: metadata ?? null });
}

async function setCaptureState(capture: KnowledgeCapture, next: KnowledgeCaptureState, actorUserId?: number, metadata?: unknown): Promise<KnowledgeCapture> {
  const current = capture.transcriptionStatus as KnowledgeCaptureState;
  assertCaptureTransition(current, next);
  const [updated] = await db.update(knowledgeCapturesTable)
    .set({ transcriptionStatus: next, updatedAt: new Date(), lastError: null })
    .where(eq(knowledgeCapturesTable.id, capture.id)).returning();
  await recordEvent(capture.id, "state_transition", current, next, actorUserId, metadata);
  return updated ?? { ...capture, transcriptionStatus: next };
}

function audioForFile(filePath: string, filename: string, mimeType: string): AudioInput {
  return { buffer: Buffer.from([]), filename, mimeType };
}

async function storedAudioForCapture(capture: KnowledgeCapture): Promise<AudioInput | null> {
  const filename = capture.originalStorageKey ?? (capture.originType === "existing_route_blitzer_media" && capture.originalUrl ? basename(capture.originalUrl) : "");
  if (!filename || filename !== basename(filename) || filename.includes("..")) return null;
  const filePath = join(UPLOAD_DIR, filename);
  if (!existsSync(filePath)) return null;
  return { buffer: await readFile(filePath), filename: capture.originalFilename ?? filename, mimeType: capture.originalMimeType ?? "audio/webm" };
}

async function processKnowledgeCapture(captureId: number, audioOverride?: AudioInput): Promise<void> {
  let [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, captureId)).limit(1);
  if (!capture) return;
  try {
    let transcript = capture.rawTranscript?.trim() ?? "";
    let metadata: Record<string, unknown> = (capture.spekoMetadata as Record<string, unknown> | null) ?? {};
    if (!transcript) {
      capture = await setCaptureState(capture, "transcribing");
      const audio = audioOverride ?? await storedAudioForCapture(capture);
      if (!audio) throw new Error("Stored recording is unavailable for transcription");
      const result = await transcribeEricaAudio(audio);
      transcript = result.transcript;
      metadata = { ...metadata, transcription: result.metadata };
      const findings = screenKnowledgeTranscript(transcript);
      [capture] = await db.update(knowledgeCapturesTable).set({ rawTranscript: transcript, rawTranscriptHash: sha256(transcript), cleanedTranscript: cleanKnowledgeTranscript(transcript), privacyFindings: findings, spekoMetadata: metadata, transcriptionStatus: "transcribed", analysisStatus: "pending", privacyState: findings.reviewRequired || sourceRequiresReview(capture.sourceKind as KnowledgeSourceKind, capture.consentState) ? "review_required" : capture.privacyState, lastError: null, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, captureId)).returning();
      await recordEvent(captureId, "raw_transcript_persisted", "transcribing", "transcribed", undefined, { transcriptHash: sha256(transcript) });
    }
    if (!capture) return;
    if (!capture.privacyFindings) {
      const findings = screenKnowledgeTranscript(transcript);
      [capture] = await db.update(knowledgeCapturesTable).set({ privacyFindings: findings, privacyState: findings.reviewRequired || sourceRequiresReview(capture.sourceKind as KnowledgeSourceKind, capture.consentState) ? "review_required" : capture.privacyState, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, captureId)).returning();
    }
    if (!capture.cleanedTranscript) {
      [capture] = await db.update(knowledgeCapturesTable).set({ cleanedTranscript: cleanKnowledgeTranscript(transcript), updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, captureId)).returning();
    }
    if (!sourceCanDraft(capture.sourceKind as KnowledgeSourceKind, capture.consentState)) {
      capture = await setCaptureState(capture, "screening");
      await setCaptureState(capture, "blocked", undefined, { reason: "Source classification or consent requires human review before drafting" });
      await db.update(knowledgeCapturesTable).set({ privacyState: "review_required", lastError: "Source is blocked pending human classification/consent review", updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, captureId));
      return;
    }
    if (!ericaKnowledgeAnalysisEnabled()) {
      await db.update(knowledgeCapturesTable).set({ analysisStatus: "skipped", lastError: null, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, captureId));
      await recordEvent(captureId, "transcript_cleaned", capture.transcriptionStatus, capture.transcriptionStatus, undefined, { cleanup: "deterministic_internal", analysis: "not_requested" });
      return;
    }
    if (capture.transcriptionStatus === "transcribed") capture = await setCaptureState(capture, "drafting");
    if (capture.transcriptionStatus !== "drafting") throw new Error(`Capture is not ready for Erica analysis (${capture.transcriptionStatus})`);
    const analysis = await analyzeEricaKnowledgeTranscript(transcript);
    metadata = { ...metadata, analysis: analysis.metadata };
    [capture] = await db.update(knowledgeCapturesTable).set({ structuredDraft: analysis.draft, spekoMetadata: metadata, analysisModel: "openai:gpt-5-mini", analysisStatus: "complete", transcriptionStatus: "draft_ready", privacyState: sourceRequiresReview(capture.sourceKind as KnowledgeSourceKind, capture.consentState) ? "review_required" : capture.privacyState, updatedAt: new Date(), lastError: null }).where(eq(knowledgeCapturesTable.id, captureId)).returning();
    await recordEvent(captureId, "draft_persisted", "drafting", "draft_ready", undefined, { analysisModel: "openai:gpt-5-mini" });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
    const [current] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, captureId)).limit(1);
    const failedState: KnowledgeCaptureState = current?.rawTranscript ? "analysis_error" : "transcription_error";
    if (current && current.transcriptionStatus !== failedState) {
      const canMove = (current.transcriptionStatus as KnowledgeCaptureState) === "recorded" || (current.transcriptionStatus as KnowledgeCaptureState) === "transcribing" || (current.transcriptionStatus as KnowledgeCaptureState) === "transcribed" || (current.transcriptionStatus as KnowledgeCaptureState) === "drafting";
      if (canMove) await db.update(knowledgeCapturesTable).set({ transcriptionStatus: failedState, analysisStatus: failedState === "analysis_error" ? "error" : "pending", lastError: message, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, captureId));
    }
    await recordEvent(captureId, "processing_failed", current?.transcriptionStatus ?? null, failedState, undefined, { error: message });
  }
}

async function processKnowledgeTransfer(outboxId: number): Promise<void> {
  if (!knowledgeTransferEnabled()) return;
  const [row] = await db.select({ outbox: knowledgeTransferOutboxTable, capture: knowledgeCapturesTable }).from(knowledgeTransferOutboxTable).innerJoin(knowledgeCapturesTable, eq(knowledgeTransferOutboxTable.captureId, knowledgeCapturesTable.id)).where(eq(knowledgeTransferOutboxTable.id, outboxId)).limit(1);
  if (!row || row.outbox.status === "received" || row.outbox.status === "in_review" || row.outbox.status === "dead_letter") return;
  const attemptCount = row.outbox.attemptCount + 1;
  await db.update(knowledgeTransferOutboxTable).set({ status: "transferring", attemptCount, updatedAt: new Date(), lastError: null }).where(eq(knowledgeTransferOutboxTable.id, outboxId));
  try {
    const baseUrl = process.env.ROUTE_BLITZER_SOURCE_BASE_URL ?? "http://localhost";
    const envelope = buildKnowledgePromotionEnvelope(row.capture, {
      idempotencyKey: row.outbox.idempotencyKey,
      correlationId: row.outbox.correlationId,
      sourceEnvironment: process.env.ROUTE_BLITZER_SOURCE_ENVIRONMENT ?? "local",
      sourceVersion: process.env.ROUTE_BLITZER_SOURCE_VERSION ?? "route-blitzer-knowledge.v1",
      authoritativeSourceReference: `${baseUrl.replace(/\/$/, "")}/api/knowledge-captures/${row.capture.id}`,
    });
    await db.update(knowledgeTransferOutboxTable).set({ payloadHash: hashTransferEnvelope(envelope), updatedAt: new Date() }).where(eq(knowledgeTransferOutboxTable.id, outboxId));
    const received = await submitKnowledgeToMindVault(envelope);
    await db.update(knowledgeTransferOutboxTable).set({ status: received.status, receivedReference: received.reference, updatedAt: new Date(), lastError: null }).where(eq(knowledgeTransferOutboxTable.id, outboxId));
    await db.update(knowledgeCapturesTable).set({ transferStatus: received.status, mindVaultReference: received.reference, lastError: null, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, row.capture.id));
    await recordEvent(row.capture.id, "transfer_received", row.capture.transcriptionStatus, row.capture.transcriptionStatus, undefined, { correlationId: row.outbox.correlationId, receiverStatus: received.status });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Knowledge transfer failed";
    const deadLetter = attemptCount >= 5;
    const nextAttemptAt = new Date(Date.now() + transferBackoffMs(attemptCount));
    await db.update(knowledgeTransferOutboxTable).set({ status: deadLetter ? "dead_letter" : "failed", nextAttemptAt: deadLetter ? null : nextAttemptAt, lastError: message, updatedAt: new Date() }).where(eq(knowledgeTransferOutboxTable.id, outboxId));
    if (!deadLetter && row.capture.transcriptionStatus === "in_review") {
      await setCaptureState(row.capture, "transfer_failed", undefined, { attemptCount });
    }
    await db.update(knowledgeCapturesTable).set({ transferStatus: deadLetter ? "dead_letter" : "failed", lastError: message, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, row.capture.id));
    await recordEvent(row.capture.id, "transfer_failed", row.capture.transcriptionStatus, row.capture.transcriptionStatus, undefined, { attemptCount, deadLetter });
  }
}

router.post("/knowledge-captures/upload", async (req, res): Promise<void> => {
  const scope = requireScope(req);
  if (!req.userId || !scope) { res.status(403).json({ error: "Canonical team membership is required" }); return; }
  const parsed = UploadBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  if (!targetCorpusIsServerOwned(parsed.data.targetCorpus)) { res.status(422).json({ error: "Target corpus is server-owned" }); return; }
  const buf = decodeBase64Payload(parsed.data.base64);
  if (buf.length === 0 || buf.length > MAX_AUDIO_BYTES) { res.status(400).json({ error: "Audio payload is empty or exceeds the 15MB limit" }); return; }
  const ext = extname(parsed.data.filename) || ".webm";
  const uniqueName = `knowledge-${Date.now()}-${crypto.randomBytes(5).toString("hex")}${ext}`;
  const filePath = join(UPLOAD_DIR, uniqueName);
  await writeFile(filePath, buf);
  const [capture] = await db.insert(knowledgeCapturesTable).values({
    workspaceId: scope.workspaceId, teamId: scope.teamId, createdByUserId: req.userId, originType: "standalone_recording", recordingDate: parsed.data.recordingDate ? new Date(parsed.data.recordingDate) : new Date(), sourceKind: parsed.data.sourceKind, consentState: parsed.data.consentState ?? null, targetCorpus: SERVER_TARGET_CORPUS, originalUrl: `/api/knowledge-captures/pending/${uniqueName}`, originalStorageKey: uniqueName, originalFilename: parsed.data.filename, originalMimeType: parsed.data.mimeType, originalSizeBytes: buf.length, mediaHash: sha256(buf), transcriptionStatus: "recorded", approvalState: "draft", sourceState: "available",
  }).returning();
  if (!capture) { res.status(500).json({ error: "Knowledge capture could not be stored" }); return; }
  await db.update(knowledgeCapturesTable).set({ originalUrl: `/api/knowledge-captures/${capture.id}/recording` }).where(eq(knowledgeCapturesTable.id, capture.id));
  await recordEvent(capture.id, "recording_saved", null, "recorded", req.userId, { originType: "standalone_recording", mediaHash: sha256(buf) });
  void processKnowledgeCapture(capture.id, { buffer: buf, filename: parsed.data.filename, mimeType: parsed.data.mimeType });
  res.status(201).json(publicCapture(capture, false));
});

router.post("/knowledge-captures/from-media/:mediaId", async (req, res): Promise<void> => {
  const scope = requireScope(req);
  const mediaId = Number(req.params.mediaId);
  if (!req.userId || !scope || !Number.isInteger(mediaId) || mediaId <= 0) { res.status(404).json({ error: "Media not found" }); return; }
  const [source] = await db.select({ media: mediaTable, visit: homeVisitsTable }).from(mediaTable).innerJoin(homeVisitsTable, eq(mediaTable.homeVisitId, homeVisitsTable.id)).where(eq(mediaTable.id, mediaId)).limit(1);
  if (!source || source.media.type !== "audio" || !(await canAccessVisit(req, source.visit.id))) { res.status(404).json({ error: "Eligible media not found" }); return; }
  const existing = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.sourceMediaId, mediaId)).limit(1);
  if (existing[0]) { res.status(200).json({ ...publicCapture(existing[0], false), idempotent: true }); return; }
  const body = z.object({ sourceKind: z.enum(SOURCE_KINDS).default("field_coaching"), consentState: z.string().trim().max(80).nullable().optional(), sanitizedTranscript: z.string().trim().max(100_000).nullable().optional(), targetCorpus: z.string().trim().max(160).default("field_sales") }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: body.error.message }); return; }
  if (!targetCorpusIsServerOwned(body.data.targetCorpus)) { res.status(422).json({ error: "Target corpus is server-owned" }); return; }
  let rawTranscript = source.media.transcript?.trim() || null;
  const [capture] = await db.insert(knowledgeCapturesTable).values({ workspaceId: scope.workspaceId, teamId: scope.teamId, createdByUserId: req.userId, originType: "existing_route_blitzer_media", sourceMediaId: mediaId, sourceVisitId: source.visit.id, recordingDate: source.media.createdAt, sourceKind: body.data.sourceKind, consentState: body.data.consentState ?? null, sanitizedTranscript: body.data.sanitizedTranscript ?? null, targetCorpus: SERVER_TARGET_CORPUS, originalFilename: source.media.filename, originalMimeType: source.media.mimeType, originalSizeBytes: source.media.sizeBytes, rawTranscript: rawTranscript, rawTranscriptHash: rawTranscript ? sha256(rawTranscript) : null, mediaHash: null, transcriptionStatus: rawTranscript ? "transcribed" : "recorded", approvalState: "draft", privacyState: sourceRequiresReview(body.data.sourceKind, body.data.consentState) ? "review_required" : "not_reviewed", sourceState: "available" }).onConflictDoNothing({ target: knowledgeCapturesTable.sourceMediaId }).returning();
  if (!capture) {
    const [existingCapture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.sourceMediaId, mediaId)).limit(1);
    if (existingCapture) { res.status(200).json({ ...publicCapture(existingCapture, false), idempotent: true }); return; }
    res.status(500).json({ error: "Knowledge promotion could not be stored" }); return;
  }
  await recordEvent(capture.id, "source_media_promoted", null, capture.transcriptionStatus, req.userId, { sourceMediaId: mediaId, sourceVisitId: source.visit.id });
  const audio = source.media.url ? await storedAudioForCapture({ ...capture, originalUrl: source.media.url }) : null;
  if (audio) await db.update(knowledgeCapturesTable).set({ mediaHash: sha256(audio.buffer), updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, capture.id));
  void processKnowledgeCapture(capture.id, audio ?? undefined);
  res.status(201).json(publicCapture(capture, false));
});

router.get("/knowledge-captures", async (req, res): Promise<void> => {
  const scope = requireScope(req);
  if (!scope) { res.status(403).json({ error: "Canonical team membership is required" }); return; }
  const rows = await db.select().from(knowledgeCapturesTable).where(and(eq(knowledgeCapturesTable.workspaceId, scope.workspaceId), eq(knowledgeCapturesTable.teamId, scope.teamId))).orderBy(desc(knowledgeCapturesTable.updatedAt)).limit(100);
  res.json(rows.map((row) => publicCapture(row, false)));
});

router.get("/knowledge-captures/:id/recording", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture)) { res.status(404).json({ error: "Recording not found" }); return; }
  const audio = await storedAudioForCapture(capture);
  if (!audio) { res.status(404).json({ error: "Recording unavailable" }); return; }
  res.setHeader("Content-Type", capture.originalMimeType ?? "audio/webm");
  res.setHeader("Cache-Control", "private, no-store");
  res.send(audio.buffer);
});

router.get("/knowledge-captures/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture)) { res.status(404).json({ error: "Knowledge capture not found" }); return; }
  res.json(publicCapture(capture, isManager(req) || capture.createdByUserId === req.userId));
});

router.patch("/knowledge-captures/:id/draft", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture, true)) { res.status(404).json({ error: "Knowledge capture not found" }); return; }
  const parsed = DraftPatch.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  if (!targetCorpusIsServerOwned(parsed.data.targetCorpus)) { res.status(422).json({ error: "Target corpus is server-owned" }); return; }
  const nextKind = (parsed.data.sourceKind ?? capture.sourceKind) as KnowledgeSourceKind;
  const nextConsent = parsed.data.consentState === undefined ? capture.consentState : parsed.data.consentState;
  if (!sourceCanDraft(nextKind, nextConsent)) { res.status(422).json({ error: "Source classification or consent does not permit drafting" }); return; }
  const [updated] = await db.update(knowledgeCapturesTable).set({ ...parsed.data, targetCorpus: SERVER_TARGET_CORPUS, sourceKind: nextKind, consentState: nextConsent, privacyState: parsed.data.privacyState ?? capture.privacyState, updatedAt: new Date(), revision: capture.revision + 1, lastError: null }).where(eq(knowledgeCapturesTable.id, id)).returning();
  await recordEvent(id, "draft_edited", capture.transcriptionStatus, updated?.transcriptionStatus ?? capture.transcriptionStatus, req.userId, { revision: capture.revision + 1 });
  res.json(updated ? publicCapture(updated, true) : publicCapture(capture, true));
});

router.post("/knowledge-captures/:id/submit", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture, true)) { res.status(404).json({ error: "Knowledge capture not found" }); return; }
  const parsed = DraftPatch.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  if (!targetCorpusIsServerOwned(parsed.data.targetCorpus)) { res.status(422).json({ error: "Target corpus is server-owned" }); return; }
  const nextKind = (parsed.data.sourceKind ?? capture.sourceKind) as KnowledgeSourceKind;
  const nextConsent = parsed.data.consentState === undefined ? capture.consentState : parsed.data.consentState;
  const sanitized = parsed.data.sanitizedTranscript === undefined ? capture.sanitizedTranscript : parsed.data.sanitizedTranscript;
  const privacyState = parsed.data.privacyState ?? capture.privacyState;
  try { assertCaptureTransition(capture.transcriptionStatus as KnowledgeCaptureState, "in_review"); } catch { res.status(422).json({ error: "Capture is not ready for human review" }); return; }
  const next = { ...capture, sourceKind: nextKind, consentState: nextConsent, sanitizedTranscript: sanitized, privacyState, reviewerNotes: parsed.data.reviewerNotes ?? capture.reviewerNotes, structuredDraft: parsed.data.editedDraft ?? capture.editedDraft ?? capture.structuredDraft };
  if (!sourceCanApprove(next)) { res.status(422).json({ error: "A reviewed sanitized source and valid structured draft are required before review" }); return; }
  const [updated] = await db.update(knowledgeCapturesTable).set({ sourceKind: nextKind, consentState: nextConsent, sanitizedTranscript: sanitized, editedDraft: parsed.data.editedDraft ?? capture.editedDraft, privacyState, reviewerNotes: next.reviewerNotes, approvalState: "in_review", transcriptionStatus: "in_review", transferStatus: "queued", revision: capture.revision + 1, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, id)).returning();
  const idempotencyKey = makeTransferIdempotencyKey(id, (updated?.revision ?? capture.revision + 1));
  await db.insert(knowledgeTransferOutboxTable).values({ captureId: id, idempotencyKey, status: "queued", attemptCount: 0, correlationId: crypto.randomUUID(), payloadHash: null }).onConflictDoNothing({ target: knowledgeTransferOutboxTable.captureId });
  const [queuedTransfer] = await db.select({ id: knowledgeTransferOutboxTable.id }).from(knowledgeTransferOutboxTable).where(eq(knowledgeTransferOutboxTable.captureId, id)).limit(1);
  if (queuedTransfer) void processKnowledgeTransfer(queuedTransfer.id);
  await recordEvent(id, "submitted_for_review", capture.transcriptionStatus, "in_review", req.userId, { transferStatus: "queued" });
  res.json(updated ? publicCapture(updated, true) : publicCapture(capture, true));
});

router.post("/knowledge-captures/:id/approve", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture, true) || !isManager(req)) { res.status(404).json({ error: "Knowledge capture not found" }); return; }
  try { assertCaptureTransition(capture.transcriptionStatus as KnowledgeCaptureState, "approved"); } catch { res.status(422).json({ error: "Capture is not in review" }); return; }
  if (capture.approvalState !== "in_review" || !sourceCanApprove({ ...capture, structuredDraft: capture.editedDraft ?? capture.structuredDraft })) { res.status(422).json({ error: "Capture is not eligible for human approval" }); return; }
  const notes = typeof req.body?.reviewerNotes === "string" ? req.body.reviewerNotes.trim().slice(0, 4_000) : capture.reviewerNotes;
  const [updated] = await db.update(knowledgeCapturesTable).set({ approvalState: "approved", transcriptionStatus: "approved", reviewerUserId: req.userId, reviewerNotes: notes, approvedDocument: capture.editedDraft ?? capture.structuredDraft, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, id)).returning();
  await recordEvent(id, "human_approved", capture.transcriptionStatus, "approved", req.userId, { reviewerUserId: req.userId });
  res.json(updated ? publicCapture(updated, true) : publicCapture(capture, true));
});

router.post("/knowledge-captures/:id/reject", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture, true) || !isManager(req)) { res.status(404).json({ error: "Knowledge capture not found" }); return; }
  try { assertCaptureTransition(capture.transcriptionStatus as KnowledgeCaptureState, "rejected"); } catch { res.status(422).json({ error: "Capture is not in review" }); return; }
  const notes = typeof req.body?.reviewerNotes === "string" ? req.body.reviewerNotes.trim().slice(0, 4_000) : null;
  const [updated] = await db.update(knowledgeCapturesTable).set({ approvalState: "rejected", transcriptionStatus: "rejected", reviewerUserId: req.userId, reviewerNotes: notes, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, id)).returning();
  await recordEvent(id, "human_rejected", capture.transcriptionStatus, "rejected", req.userId, { reviewerUserId: req.userId });
  res.json(updated ? publicCapture(updated, true) : publicCapture(capture, true));
});

router.post("/knowledge-captures/:id/retry-analysis", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture, true) || !capture.rawTranscript) { res.status(404).json({ error: "Retryable knowledge capture not found" }); return; }
  if (capture.transcriptionStatus !== "analysis_error" && capture.transcriptionStatus !== "rejected") { res.status(422).json({ error: "Capture has no retryable analysis failure" }); return; }
  const retryState: KnowledgeCaptureState = ericaKnowledgeAnalysisEnabled() ? "drafting" : "transcribed";
  try { assertCaptureTransition(capture.transcriptionStatus as KnowledgeCaptureState, retryState); } catch { res.status(422).json({ error: "Capture cannot be retried from its current state" }); return; }
  await setCaptureState(capture, retryState, req.userId, { retry: ericaKnowledgeAnalysisEnabled() ? "analysis" : "cleanup" });
  await db.update(knowledgeCapturesTable).set({ analysisStatus: "pending", lastError: null, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, id));
  void processKnowledgeCapture(id);
  res.status(202).json({ id, status: "queued", rawTranscriptPreserved: true });
});

router.post("/knowledge-captures/:id/retry-transfer", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [capture] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, id)).limit(1);
  if (!capture || !captureAllowed(req, capture, true) || (capture.approvalState !== "in_review" && capture.transcriptionStatus !== "transfer_failed")) { res.status(404).json({ error: "Retryable transfer not found" }); return; }
  if (capture.transcriptionStatus === "transfer_failed") {
    try { assertCaptureTransition(capture.transcriptionStatus as KnowledgeCaptureState, "in_review"); } catch { res.status(422).json({ error: "Capture cannot be returned to review" }); return; }
    await setCaptureState(capture, "in_review", req.userId, { retry: "transfer" });
  }
  const existing = await db.select().from(knowledgeTransferOutboxTable).where(eq(knowledgeTransferOutboxTable.captureId, id)).limit(1);
  if (existing[0]) await db.update(knowledgeTransferOutboxTable).set({ status: "queued", attemptCount: existing[0].status === "dead_letter" ? 0 : existing[0].attemptCount, nextAttemptAt: new Date(), lastError: null, updatedAt: new Date() }).where(eq(knowledgeTransferOutboxTable.id, existing[0].id));
  else await db.insert(knowledgeTransferOutboxTable).values({ captureId: id, idempotencyKey: makeTransferIdempotencyKey(id, capture.revision), status: "queued", correlationId: crypto.randomUUID(), attemptCount: 0 });
  const [queuedTransfer] = await db.select({ id: knowledgeTransferOutboxTable.id }).from(knowledgeTransferOutboxTable).where(eq(knowledgeTransferOutboxTable.captureId, id)).limit(1);
  if (queuedTransfer) void processKnowledgeTransfer(queuedTransfer.id);
  await db.update(knowledgeCapturesTable).set({ transferStatus: "queued", lastError: null, updatedAt: new Date() }).where(eq(knowledgeCapturesTable.id, id));
  await recordEvent(id, "transfer_retry_queued", capture.transcriptionStatus, capture.transcriptionStatus, req.userId, { backoffMs: transferBackoffMs(existing[0]?.attemptCount ?? 0) });
  res.status(202).json({ id, transferStatus: "queued" });
});

export { processKnowledgeCapture, processKnowledgeTransfer, screenKnowledgeTranscript, publicCapture };
export default router;
