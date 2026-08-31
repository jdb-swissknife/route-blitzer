import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { eq } from "drizzle-orm";
import {
  agentRunsTable,
  agentSuggestionsTable,
  db,
  homeVisitsTable,
  knowledgeCapturesTable,
  mediaTable,
  neighborhoodsTable,
  teamMembershipsTable,
  teamsTable,
  usersTable,
  workspacesTable,
} from "@workspace/db";
import { processKnowledgeCapture, publicCapture } from "../src/routes/knowledge-captures";
import { processMediaTranscription } from "../src/lib/speko-transcription";
import { sha256 } from "../src/lib/knowledge-capture";

const databaseTest = process.env.DATABASE_URL ? describe : describe.skip;
const originalFetch = globalThis.fetch;
const originalSpekoKey = process.env.SPEKO_ROUTER_API_KEY;
const originalSpekoBase = process.env.SPEKO_ROUTER_BASE_URL;
const originalEricaAnalysisEnabled = process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED;
const uploadDir = join(process.cwd(), "data", "uploads");

before(() => {
  process.env.SPEKO_ROUTER_BASE_URL = "https://speko.synthetic.test/v1";
  process.env.SPEKO_ROUTER_API_KEY = "synthetic-speko-key";
  process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED = "true";
});

after(() => {
  globalThis.fetch = originalFetch;
  if (originalSpekoKey === undefined) delete process.env.SPEKO_ROUTER_API_KEY;
  else process.env.SPEKO_ROUTER_API_KEY = originalSpekoKey;
  if (originalSpekoBase === undefined) delete process.env.SPEKO_ROUTER_BASE_URL;
  else process.env.SPEKO_ROUTER_BASE_URL = originalSpekoBase;
  if (originalEricaAnalysisEnabled === undefined) delete process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED;
  else process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED = originalEricaAnalysisEnabled;
});

databaseTest("isolated Route Blitzer Erica capture processing", () => {
  it("stores source before processing, preserves raw transcript on analysis failure, and reports provider failure", async () => {
    let analysisFails = false;
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.url.endsWith("/audio/transcriptions")) {
        return new Response(JSON.stringify({ text: "Synthetic Erica transcript: ask permission and label unknown policy details." }), {
          status: 200,
          headers: { "X-Route": "synthetic-balanced-stt", "X-Route-Reason": "synthetic quality", "X-Speko-Failover-Count": "1" },
        });
      }
      if (request.url.endsWith("/chat/completions")) {
        if (analysisFails) return new Response("synthetic analysis failure", { status: 503 });
        const requestBody = await request.json() as { model?: string };
        if (requestBody.model === "openai:gpt-5.6-luna") {
          return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ summary: "Synthetic rep coaching report", score: 88, strengths: ["Asked a clear discovery question"], improvements: ["Label policy unknowns"], objections: [], nextStep: "Confirm the next step", keyInsight: "Evidence beats assumptions", closerHandoff: "", escalation: "" }) } }] }), { status: 200, headers: { "X-Route": "synthetic-rep-analysis" } });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ title: "Permission opener", topic: "Opening", principle: "Ask permission", rules: ["Do not guess policy"], sourceConfidence: "high", governance: { observedGuidance: ["Ask permission"], modelGeneralizations: [], unknowns: ["Current policy"], reviewRequirements: ["Human policy review"] } }) } }] }), { status: 200, headers: { "X-Route": "synthetic-erica-analysis" } });
      }
      throw new Error(`unexpected synthetic Speko URL ${request.url}`);
    };

    const [workspace] = await db.insert(workspacesTable).values({ name: "Synthetic Erica Workspace", slug: `synthetic-erica-${Date.now()}` }).returning();
    const [user] = await db.insert(usersTable).values({ username: `synthetic-erica-${Date.now()}`, firstName: "Synthetic", lastName: "Erica", role: "rep", mustReset: false }).returning();
    const [team] = await db.insert(teamsTable).values({ workspaceId: workspace.id, name: "Synthetic Erica Team", slug: `synthetic-erica-${Date.now()}`, leaderUserId: user.id }).returning();
    await db.insert(teamMembershipsTable).values({ teamId: team.id, userId: user.id, role: "leader", status: "active" });

    const createdCaptureIds: number[] = [];
    const fileNames: string[] = [];
    let repMediaId: number | null = null;
    let repVisitId: number | null = null;
    let repNeighborhoodId: number | null = null;
    let repRunId: number | null = null;
    try {
      const audio = Buffer.from("synthetic-audio-webm-opus");
      const successFile = `knowledge-synthetic-success-${Date.now()}.webm`;
      fileNames.push(successFile);
      await writeFile(join(uploadDir, successFile), audio);
      const [successCapture] = await db.insert(knowledgeCapturesTable).values({
        workspaceId: workspace.id,
        teamId: team.id,
        createdByUserId: user.id,
        originType: "standalone_recording",
        recordingDate: new Date("2026-08-20T12:00:00Z"),
        sourceKind: "training_explanation",
        targetCorpus: "field_sales",
        originalUrl: "/api/knowledge-captures/1/recording",
        originalStorageKey: successFile,
        originalFilename: "synthetic.webm",
        originalMimeType: "audio/webm;codecs=opus",
        originalSizeBytes: audio.length,
        mediaHash: sha256(audio),
        transcriptionStatus: "recorded",
        approvalState: "draft",
        sourceState: "available",
      }).returning();
      createdCaptureIds.push(successCapture.id);
      assert.equal(existsSync(join(uploadDir, successFile)), true, "binary exists before processing");
      const hidden = publicCapture(successCapture, false);
      assert.equal("originalStorageKey" in hidden, false);
      assert.equal("rawTranscript" in hidden, false);
      await processKnowledgeCapture(successCapture.id);
      const [success] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, successCapture.id));
      assert.equal(success.transcriptionStatus, "draft_ready");
      assert.equal(success.analysisStatus, "complete");
      assert.equal(success.rawTranscript, "Synthetic Erica transcript: ask permission and label unknown policy details.");
      assert.equal(success.cleanedTranscript, "Synthetic Erica transcript: ask permission and label unknown policy details.");
      assert.equal(success.rawTranscriptHash, sha256(success.rawTranscript!));
      assert.equal(success.analysisModel, "openai:gpt-5-mini");
      assert.deepEqual((success.spekoMetadata as { transcription: { route: string; routeReason: string; failoverCount: number } }).transcription, { route: "synthetic-balanced-stt", routeReason: "synthetic quality", failoverCount: 1, durationMs: (success.spekoMetadata as { transcription: { durationMs: number } }).transcription.durationMs });
      assert.equal((success.structuredDraft as { title: string }).title, "Permission opener");

      analysisFails = true;
      const failureFile = `knowledge-synthetic-analysis-failure-${Date.now()}.webm`;
      fileNames.push(failureFile);
      await writeFile(join(uploadDir, failureFile), audio);
      const [failureCapture] = await db.insert(knowledgeCapturesTable).values({ workspaceId: workspace.id, teamId: team.id, createdByUserId: user.id, originType: "standalone_recording", sourceKind: "training_explanation", targetCorpus: "field_sales", originalStorageKey: failureFile, originalFilename: "failure.webm", originalMimeType: "audio/webm", originalSizeBytes: audio.length, mediaHash: sha256(audio), transcriptionStatus: "recorded", approvalState: "draft", sourceState: "available" }).returning();
      createdCaptureIds.push(failureCapture.id);
      await processKnowledgeCapture(failureCapture.id);
      const [failed] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, failureCapture.id));
      assert.equal(failed.transcriptionStatus, "analysis_error");
      assert.equal(failed.rawTranscript, "Synthetic Erica transcript: ask permission and label unknown policy details.");
      assert.equal(failed.structuredDraft, null);
      assert.equal(existsSync(join(uploadDir, failureFile)), true, "binary survives analysis failure");

      analysisFails = false;
      await db.update(knowledgeCapturesTable).set({ transcriptionStatus: "drafting", analysisStatus: "pending" }).where(eq(knowledgeCapturesTable.id, failureCapture.id));
      await processKnowledgeCapture(failureCapture.id);
      const [retried] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, failureCapture.id));
      assert.equal(retried.transcriptionStatus, "draft_ready", "analysis retry does not duplicate the capture");

      const [neighborhood] = await db.insert(neighborhoodsTable).values({ name: "Synthetic Rep Neighborhood", city: "Synthetic City", zip: "00000" }).returning();
      repNeighborhoodId = neighborhood.id;
      const [visit] = await db.insert(homeVisitsTable).values({ neighborhoodId: neighborhood.id, repUserId: user.id, repName: "Synthetic Rep", outcome: "callback", notes: "Synthetic rep context" }).returning();
      repVisitId = visit.id;
      const [repMedia] = await db.insert(mediaTable).values({ homeVisitId: visit.id, type: "audio", url: "/api/media/file/synthetic-rep.webm", filename: "synthetic-rep.webm", mimeType: "audio/webm", sizeBytes: audio.length, transcriptionStatus: "none" }).returning();
      repMediaId = repMedia.id;
      await processMediaTranscription(repMedia.id, { buffer: audio, filename: "synthetic-rep.webm", mimeType: "audio/webm" });
      const [repMediaAfter] = await db.select().from(mediaTable).where(eq(mediaTable.id, repMedia.id));
      assert.equal(repMediaAfter.transcriptionStatus, "done");
      assert.equal(repMediaAfter.transcript, "Synthetic Erica transcript: ask permission and label unknown policy details.");
      assert.equal((repMediaAfter.aiStructured as { summary: string }).summary, "Synthetic rep coaching report");
      const [repSuggestion] = await db.select().from(agentSuggestionsTable).where(eq(agentSuggestionsTable.dedupeKey, `voice-coaching:${repMedia.id}`));
      assert.ok(repSuggestion, "rep coaching card remains independently published");
      repRunId = repSuggestion.agentRunId;
      const [repRun] = await db.select().from(agentRunsTable).where(eq(agentRunsTable.id, repSuggestion.agentRunId!));
      assert.equal(repRun.status, "completed");

      delete process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED;
      const [cleanupCapture] = await db.insert(knowledgeCapturesTable).values({ workspaceId: workspace.id, teamId: team.id, createdByUserId: user.id, originType: "standalone_recording", sourceKind: "training_explanation", targetCorpus: "field_sales", rawTranscript: "Um, ask the the homeowner, you know, about goals.", rawTranscriptHash: sha256("Um, ask the the homeowner, you know, about goals."), transcriptionStatus: "transcribed", analysisStatus: "pending", approvalState: "draft", sourceState: "available" }).returning();
      createdCaptureIds.push(cleanupCapture.id);
      await processKnowledgeCapture(cleanupCapture.id);
      const [cleaned] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, cleanupCapture.id));
      assert.equal(cleaned.transcriptionStatus, "transcribed");
      assert.equal(cleaned.analysisStatus, "skipped");
      assert.equal(cleaned.rawTranscript, "Um, ask the the homeowner, you know, about goals.");
      assert.equal(cleaned.cleanedTranscript, "ask the homeowner, about goals.");
      process.env.ROUTE_BLITZER_ERICA_ANALYSIS_ENABLED = "true";

      const previousKey = process.env.SPEKO_ROUTER_API_KEY;
      delete process.env.SPEKO_ROUTER_API_KEY;
      const missingKeyFile = `knowledge-synthetic-missing-key-${Date.now()}.webm`;
      fileNames.push(missingKeyFile);
      await writeFile(join(uploadDir, missingKeyFile), audio);
      const [missingKeyCapture] = await db.insert(knowledgeCapturesTable).values({ workspaceId: workspace.id, teamId: team.id, createdByUserId: user.id, originType: "standalone_recording", sourceKind: "training_explanation", targetCorpus: "field_sales", originalStorageKey: missingKeyFile, originalFilename: "missing-key.webm", originalMimeType: "audio/webm", originalSizeBytes: audio.length, mediaHash: sha256(audio), transcriptionStatus: "recorded", approvalState: "draft", sourceState: "available" }).returning();
      createdCaptureIds.push(missingKeyCapture.id);
      await processKnowledgeCapture(missingKeyCapture.id);
      const [missingKey] = await db.select().from(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.id, missingKeyCapture.id));
      assert.equal(missingKey.transcriptionStatus, "transcription_error");
      assert.equal(missingKey.rawTranscript, null);
      assert.equal(missingKey.structuredDraft, null);
      assert.equal(existsSync(join(uploadDir, missingKeyFile)), true, "binary survives provider configuration failure");
      if (previousKey === undefined) delete process.env.SPEKO_ROUTER_API_KEY;
      else process.env.SPEKO_ROUTER_API_KEY = previousKey;
    } finally {
      if (repMediaId) await db.delete(agentSuggestionsTable).where(eq(agentSuggestionsTable.dedupeKey, `voice-coaching:${repMediaId}`));
      if (repRunId) await db.delete(agentRunsTable).where(eq(agentRunsTable.id, repRunId));
      if (repMediaId) await db.delete(mediaTable).where(eq(mediaTable.id, repMediaId));
      if (repVisitId) await db.delete(homeVisitsTable).where(eq(homeVisitsTable.id, repVisitId));
      if (repNeighborhoodId) await db.delete(neighborhoodsTable).where(eq(neighborhoodsTable.id, repNeighborhoodId));
      await db.delete(knowledgeCapturesTable).where(eq(knowledgeCapturesTable.workspaceId, workspace.id));
      await db.delete(teamMembershipsTable).where(eq(teamMembershipsTable.teamId, team.id));
      await db.delete(teamsTable).where(eq(teamsTable.id, team.id));
      await db.delete(usersTable).where(eq(usersTable.id, user.id));
      await db.delete(workspacesTable).where(eq(workspacesTable.id, workspace.id));
      for (const fileName of fileNames) await unlink(join(uploadDir, fileName)).catch(() => undefined);
    }
    assert.equal(createdCaptureIds.length, 4);
  });
});
