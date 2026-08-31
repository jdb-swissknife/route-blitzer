import { eq } from "drizzle-orm";
import {
  db,
  homeVisitsTable,
  mediaTable,
  agentSuggestionsTable,
  agentRunsTable,
} from "@workspace/db";
import { suggestionBus } from "./suggestion-bus";
import { logger } from "./logger";

const DEFAULT_SPEKO_BASE_URL = "https://api.speko.ai/v1";
const DEFAULT_REP_TRANSCRIPTION_MODEL = "openai:gpt-4o-transcribe";
const DEFAULT_REP_ANALYSIS_MODEL = "openai:gpt-5.6-luna";
const TIMEOUT_MS = 120_000;

export const ERICA_TRANSCRIPTION_MODEL = "auto";
export const ERICA_ANALYSIS_MODEL = "openai:gpt-5-mini";

function spekoBaseUrl(): string {
  return (process.env.SPEKO_ROUTER_BASE_URL ?? DEFAULT_SPEKO_BASE_URL).replace(/\/$/, "");
}

function repTranscriptionModel(): string {
  return process.env.SPEKO_TRANSCRIPTION_MODEL ?? DEFAULT_REP_TRANSCRIPTION_MODEL;
}

function repAnalysisModel(): string {
  return process.env.SPEKO_ANALYSIS_MODEL ?? DEFAULT_REP_ANALYSIS_MODEL;
}

export interface StructuredVisitReport {
  summary: string;
  score: number | null;
  strengths: string[];
  improvements: string[];
  objections: string[];
  nextStep: string;
  keyInsight: string;
  closerHandoff: string;
  escalation: string;
}

export interface AudioInput {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}

export interface SpekoRouteMetadata {
  route: string | null;
  routeReason: string | null;
  failoverCount: number | null;
  durationMs: number;
}

export interface EricaKnowledgeDraft {
  title: string;
  topic: string;
  principle: string;
  situation: string;
  rules: string[];
  goodExamples: string[];
  badExamples: string[];
  triggerPhrases: string[];
  aiShouldDo: string[];
  aiShouldNeverDo: string[];
  complianceNotes: string;
  sourceConfidence: "high" | "medium" | "low" | "unknown";
  governance: {
    observedGuidance: string[];
    modelGeneralizations: string[];
    unknowns: string[];
    reviewRequirements: string[];
  };
}

function getRouterApiKey(): string | null {
  // Keep this separate from SPEKO_API_KEY, which is used by the existing
  // platform voice-agent integration and is not necessarily a Router key.
  return process.env.SPEKO_ROUTER_API_KEY ?? null;
}

export function isSpekoTranscriptionConfigured(): boolean {
  return Boolean(getRouterApiKey());
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function spekoFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function responseRouteMetadata(response: Response, startedAt: number): SpekoRouteMetadata {
  const rawFailover = response.headers.get("X-Speko-Failover-Count");
  const failoverCount = rawFailover === null ? NaN : Number(rawFailover);
  return {
    route: response.headers.get("X-Route"),
    routeReason: response.headers.get("X-Route-Reason"),
    failoverCount: Number.isInteger(failoverCount) && failoverCount >= 0 ? failoverCount : null,
    durationMs: Date.now() - startedAt,
  };
}

async function requestTranscription(
  audio: AudioInput,
  apiKey: string,
  options: { model: string; objective?: string; language?: string; maxPrice?: string },
): Promise<{ transcript: string; metadata: SpekoRouteMetadata }> {
  const startedAt = Date.now();
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio.buffer)], { type: audio.mimeType }), audio.filename);
  form.append("model", options.model);
  form.append("response_format", "json");
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` };
  if (options.objective) headers["X-Speko-Objective"] = options.objective;
  if (options.language) headers["X-Speko-Language"] = options.language;
  if (options.maxPrice) headers["X-Speko-Max-Price"] = options.maxPrice;
  const response = await spekoFetch(`${spekoBaseUrl()}/audio/transcriptions`, {
    method: "POST",
    headers,
    body: form,
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300);
    throw new Error(`Speko transcription failed (${response.status}): ${body}`);
  }
  const payload = (await response.json()) as { text?: unknown };
  const transcript = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!transcript) throw new Error("Speko returned an empty transcript");
  return { transcript, metadata: responseRouteMetadata(response, startedAt) };
}

async function transcribeAudio(audio: AudioInput, apiKey: string): Promise<string> {
  const result = await requestTranscription(audio, apiKey, { model: repTranscriptionModel() });
  return result.transcript;
}

function parseJsonContent(content: string): Partial<StructuredVisitReport> | null {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed: unknown = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" ? (parsed as Partial<StructuredVisitReport>) : null;
  } catch {
    return null;
  }
}

function normalizeReport(value: Partial<StructuredVisitReport> | null, fallback: string): StructuredVisitReport {
  const score = Number(value?.score);
  return {
    summary: typeof value?.summary === "string" && value.summary.trim() ? value.summary.trim() : fallback,
    score: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null,
    strengths: Array.isArray(value?.strengths) ? value.strengths.filter((item): item is string => typeof item === "string").slice(0, 5) : [],
    improvements: Array.isArray(value?.improvements) ? value.improvements.filter((item): item is string => typeof item === "string").slice(0, 5) : [],
    objections: Array.isArray(value?.objections) ? value.objections.filter((item): item is string => typeof item === "string").slice(0, 5) : [],
    nextStep: typeof value?.nextStep === "string" ? value.nextStep : "",
    keyInsight: typeof value?.keyInsight === "string" ? value.keyInsight : "",
    closerHandoff: typeof value?.closerHandoff === "string" ? value.closerHandoff : "",
    escalation: typeof value?.escalation === "string" ? value.escalation : "",
  };
}

async function publishVoiceCoachingCard(
  mediaId: number,
  visit: typeof homeVisitsTable.$inferSelect,
  report: StructuredVisitReport,
  transcript: string | null,
): Promise<void> {
  const [run] = await db
    .insert(agentRunsTable)
    .values({
      eventType: "voice_coaching",
      eventId: `voice-coaching:${mediaId}`,
      status: "running",
      startedAt: new Date(),
    })
    .returning();

  try {
  const body = [
    report.summary,
    report.strengths.length > 0 ? `Strength: ${report.strengths[0]}` : "",
    report.improvements.length > 0 ? `Coach next: ${report.improvements[0]}` : "",
    report.nextStep ? `Next step: ${report.nextStep}` : "",
    report.keyInsight ? `Key insight: ${report.keyInsight}` : "",
    report.escalation ? `Leader judgment: ${report.escalation}` : "",
  ].filter(Boolean).join("\n\n");

  const [suggestion] = await db
    .insert(agentSuggestionsTable)
    .values({
      type: "coaching",
      title: "Voice note coaching",
      body,
      repName: visit.repName,
      priority: report.escalation ? "high" : "normal",
      dedupeKey: `voice-coaching:${mediaId}`,
      agentRunId: run.id,
      actionLabel: "Open Coaching",
      actionUrl: "/coaching",
      source: "agent",
      data: {
        mediaId,
        visitId: visit.id,
        outcome: visit.outcome,
        streetAddress: visit.streetAddress,
        transcript,
        summary: report.summary,
        strengths: report.strengths,
        improvements: report.improvements,
        objections: report.objections,
        nextStep: report.nextStep,
        keyInsight: report.keyInsight,
        closerHandoff: report.closerHandoff,
        escalation: report.escalation,
      },
    })
    .onConflictDoUpdate({
      target: agentSuggestionsTable.dedupeKey,
      set: {
        title: "Voice note coaching",
        body,
        repName: visit.repName,
        priority: report.escalation ? "high" : "normal",
        agentRunId: run.id,
        actionLabel: "Open Coaching",
        actionUrl: "/coaching",
        status: "unread",
        readAt: null,
        dismissedAt: null,
        data: {
          mediaId,
          visitId: visit.id,
          outcome: visit.outcome,
          streetAddress: visit.streetAddress,
          transcript,
          summary: report.summary,
          strengths: report.strengths,
          improvements: report.improvements,
          objections: report.objections,
          nextStep: report.nextStep,
          keyInsight: report.keyInsight,
          closerHandoff: report.closerHandoff,
          escalation: report.escalation,
        },
      },
    })
    .returning();

  suggestionBus.publish(suggestion);
  await db
    .update(agentRunsTable)
    .set({ status: "completed", finishedAt: new Date(), output: report })
    .where(eq(agentRunsTable.id, run.id));
  } catch (error) {
    await db
      .update(agentRunsTable)
      .set({ status: "failed", finishedAt: new Date(), error: errorMessage(error).slice(0, 500) })
      .where(eq(agentRunsTable.id, run.id))
      .catch((updateError) => logger.error({ err: updateError, mediaId }, "Could not persist failed voice coaching run"));
    throw error;
  }
}

export async function publishExistingVoiceCoaching(mediaId: number): Promise<boolean> {
  const [record] = await db
    .select({ media: mediaTable, visit: homeVisitsTable })
    .from(mediaTable)
    .innerJoin(homeVisitsTable, eq(mediaTable.homeVisitId, homeVisitsTable.id))
    .where(eq(mediaTable.id, mediaId))
    .limit(1);
  if (!record || record.media.type !== "audio" || record.media.transcriptionStatus !== "done" || !record.media.aiStructured) return false;
  const report = normalizeReport(record.media.aiStructured as Partial<StructuredVisitReport>, record.media.transcript ?? "Voice note analyzed.");
  await publishVoiceCoachingCard(mediaId, record.visit, report, record.media.transcript);
  return true;
}

async function analyzeTranscript(
  transcript: string,
  visit: {
    repName: string | null;
    streetAddress: string | null;
    contactName: string | null;
    outcome: string;
    hvacAge: string | null;
    hvacBrand: string | null;
    hvacCondition: string | null;
    hasGas: boolean | null;
    notes: string | null;
  },
  apiKey: string,
): Promise<StructuredVisitReport> {
  const prompt = `You are the Route Blitzer field-sales coach. Analyze this rep's field-visit voice note using only the supplied context and transcript. Do not invent facts. Separate observed evidence from recommendations. Return JSON only with this exact shape:
{
  "summary": "1-2 sentence evidence-based report",
  "score": 0,
  "strengths": ["specific observed strengths"],
  "improvements": ["specific coaching moves"],
  "objections": ["objections explicitly raised"],
  "nextStep": "single highest-value next action",
  "keyInsight": "one concise teaching insight",
  "closerHandoff": "brief for the closer, or empty string if not warranted",
  "escalation": "leader judgment needed, or empty string"
}
Score conversation quality from 0 to 100. If a fact is unknown, say so rather than guessing.

Visit context:
- Rep: ${visit.repName ?? "Unknown"}
- Address: ${visit.streetAddress ?? "Unknown"}
- Contact: ${visit.contactName ?? "Unknown"}
- Outcome: ${visit.outcome}
- HVAC age: ${visit.hvacAge ?? "Unknown"}
- HVAC brand: ${visit.hvacBrand ?? "Unknown"}
- HVAC condition: ${visit.hvacCondition ?? "Unknown"}
- Gas: ${visit.hasGas === null ? "Unknown" : visit.hasGas ? "Yes" : "No"}
- Existing notes: ${visit.notes ?? "None"}

Transcript:
${transcript}`;

  const response = await spekoFetch(`${spekoBaseUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: repAnalysisModel(),
      messages: [
        { role: "system", content: "Produce concise, evidence-backed Route Blitzer coaching reports as JSON." },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300);
    throw new Error(`Speko analysis failed (${response.status}): ${body}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("Speko returned no analysis content");
  return normalizeReport(parseJsonContent(content), content);
}

export async function processMediaTranscription(mediaId: number, audio: AudioInput): Promise<void> {
  const apiKey = getRouterApiKey();
  if (!apiKey) {
    await db
      .update(mediaTable)
      .set({ transcriptionStatus: "error", transcriptionError: "Speko Router is not configured (SPEKO_ROUTER_API_KEY missing)" })
      .where(eq(mediaTable.id, mediaId));
    logger.warn({ mediaId }, "Skipping media transcription because SPEKO_ROUTER_API_KEY is missing");
    return;
  }

  try {
    const [record] = await db
      .select({ media: mediaTable, visit: homeVisitsTable })
      .from(mediaTable)
      .innerJoin(homeVisitsTable, eq(mediaTable.homeVisitId, homeVisitsTable.id))
      .where(eq(mediaTable.id, mediaId))
      .limit(1);
    if (!record) return;

    await db
      .update(mediaTable)
      .set({ transcriptionStatus: "processing", transcriptionError: null })
      .where(eq(mediaTable.id, mediaId));

    const transcript = await transcribeAudio(audio, apiKey);
    // Persist the immutable source transcript before structured analysis.
    await db
      .update(mediaTable)
      .set({ transcript, transcriptionStatus: "done", transcriptionError: null })
      .where(eq(mediaTable.id, mediaId));
    const report = await analyzeTranscript(transcript, record.visit, apiKey);

    await db
      .update(mediaTable)
      .set({
        aiStructured: report,
        transcriptionError: null,
      })
      .where(eq(mediaTable.id, mediaId));
    try {
      await publishVoiceCoachingCard(mediaId, record.visit, report, transcript);
    } catch (coachingError) {
      logger.error({ err: coachingError, mediaId }, "Voice coaching card publication failed after transcription");
    }
    logger.info({ mediaId, transcriptChars: transcript.length }, "Speko media transcription complete");
  } catch (error) {
    const message = errorMessage(error).slice(0, 500);
    await db
      .update(mediaTable)
      .set({ transcriptionStatus: "error", transcriptionError: message })
      .where(eq(mediaTable.id, mediaId))
      .catch((updateError) => logger.error({ updateError, mediaId }, "Could not persist transcription error"));
    logger.error({ err: error, mediaId }, "Speko media transcription failed");
  }
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()).slice(0, 12)
    : [];
}

export function normalizeEricaKnowledgeDraft(value: unknown, fallback = ""): EricaKnowledgeDraft {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const rawConfidence = source.sourceConfidence;
  const sourceConfidence = rawConfidence === "high" || rawConfidence === "medium" || rawConfidence === "low" ? rawConfidence : "unknown";
  const governance = source.governance && typeof source.governance === "object" ? source.governance as Record<string, unknown> : {};
  return {
    title: typeof source.title === "string" && source.title.trim() ? source.title.trim() : fallback || "Erica knowledge draft",
    topic: typeof source.topic === "string" ? source.topic.trim() : "",
    principle: typeof source.principle === "string" ? source.principle.trim() : "",
    situation: typeof source.situation === "string" ? source.situation.trim() : "",
    rules: normalizeStringArray(source.rules),
    goodExamples: normalizeStringArray(source.goodExamples),
    badExamples: normalizeStringArray(source.badExamples),
    triggerPhrases: normalizeStringArray(source.triggerPhrases),
    aiShouldDo: normalizeStringArray(source.aiShouldDo),
    aiShouldNeverDo: normalizeStringArray(source.aiShouldNeverDo),
    complianceNotes: typeof source.complianceNotes === "string" ? source.complianceNotes.trim() : "",
    sourceConfidence,
    governance: {
      observedGuidance: normalizeStringArray(governance.observedGuidance),
      modelGeneralizations: normalizeStringArray(governance.modelGeneralizations),
      unknowns: normalizeStringArray(governance.unknowns),
      reviewRequirements: normalizeStringArray(governance.reviewRequirements),
    },
  };
}

export function parseEricaKnowledgeDraft(content: string): EricaKnowledgeDraft {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return normalizeEricaKnowledgeDraft(JSON.parse(cleaned));
  } catch {
    return normalizeEricaKnowledgeDraft(null, content.slice(0, 500));
  }
}

export async function transcribeEricaAudio(audio: AudioInput, apiKey = getRouterApiKey()): Promise<{ transcript: string; metadata: SpekoRouteMetadata }> {
  if (!apiKey) throw new Error("Speko Router is not configured (SPEKO_ROUTER_API_KEY missing)");
  return requestTranscription(audio, apiKey, {
    model: ERICA_TRANSCRIPTION_MODEL,
    objective: "balanced",
    language: "en-US",
    maxPrice: "0.008",
  });
}

export async function analyzeEricaKnowledgeTranscript(
  transcript: string,
  apiKey = getRouterApiKey(),
): Promise<{ draft: EricaKnowledgeDraft; metadata: SpekoRouteMetadata }> {
  if (!apiKey) throw new Error("Speko Router is not configured (SPEKO_ROUTER_API_KEY missing)");
  const startedAt = Date.now();
  const prompt = `You are Erica's governed sales-knowledge editor. Analyze only the supplied source transcript. Return JSON only with this shape:
{
  "title":"", "topic":"", "principle":"", "situation":"", "rules":[], "goodExamples":[], "badExamples":[], "triggerPhrases":[], "aiShouldDo":[], "aiShouldNeverDo":[], "complianceNotes":"", "sourceConfidence":"high|medium|low|unknown",
  "governance": { "observedGuidance":[], "modelGeneralizations":[], "unknowns":[], "reviewRequirements":[] }
}
Keep observed guidance separate from model generalizations. Put missing facts in unknowns. Put current-policy, pricing, financing, rebate, warranty, safety, code, availability, consent, or other review needs in reviewRequirements. Never invent a company rule.

Source transcript:
${transcript}`;
  const response = await spekoFetch(`${spekoBaseUrl()}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ERICA_ANALYSIS_MODEL,
      messages: [
        { role: "system", content: "Produce a governed Erica knowledge draft as JSON. The output is never approval." },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300);
    throw new Error(`Speko Erica analysis failed (${response.status}): ${body}`);
  }
  const payload = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("Speko returned no Erica analysis content");
  return { draft: parseEricaKnowledgeDraft(content), metadata: responseRouteMetadata(response, startedAt) };
}
