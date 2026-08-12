import { eq } from "drizzle-orm";
import { db, homeVisitsTable, mediaTable } from "@workspace/db";
import { logger } from "./logger";

const SPEKO_BASE_URL = (process.env.SPEKO_ROUTER_BASE_URL ?? "https://api.speko.ai/v1").replace(/\/$/, "");
const TRANSCRIPTION_MODEL = process.env.SPEKO_TRANSCRIPTION_MODEL ?? "openai:gpt-4o-transcribe";
const ANALYSIS_MODEL = process.env.SPEKO_ANALYSIS_MODEL ?? "openai:gpt-5.6-luna";
const TIMEOUT_MS = 120_000;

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

async function transcribeAudio(audio: AudioInput, apiKey: string): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio.buffer)], { type: audio.mimeType }), audio.filename);
  form.append("model", TRANSCRIPTION_MODEL);
  form.append("response_format", "json");

  const response = await spekoFetch(`${SPEKO_BASE_URL}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300);
    throw new Error(`Speko transcription failed (${response.status}): ${body}`);
  }

  const payload = (await response.json()) as { text?: unknown };
  const transcript = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!transcript) throw new Error("Speko returned an empty transcript");
  return transcript;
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

  const response = await spekoFetch(`${SPEKO_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: ANALYSIS_MODEL,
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
    const report = await analyzeTranscript(transcript, record.visit, apiKey);

    await db
      .update(mediaTable)
      .set({
        transcript,
        aiStructured: report,
        transcriptionStatus: "done",
        transcriptionError: null,
      })
      .where(eq(mediaTable.id, mediaId));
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
