import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  ERICA_ANALYSIS_MODEL,
  ERICA_TRANSCRIPTION_MODEL,
  analyzeEricaKnowledgeTranscript,
  normalizeEricaKnowledgeDraft,
  parseEricaKnowledgeDraft,
  transcribeEricaAudio,
} from "../src/lib/speko-transcription";

const originalFetch = globalThis.fetch;
const originalBase = process.env.SPEKO_ROUTER_BASE_URL;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBase === undefined) delete process.env.SPEKO_ROUTER_BASE_URL;
  else process.env.SPEKO_ROUTER_BASE_URL = originalBase;
});

describe("Erica Speko request contract", () => {
  it("uses balanced automatic STT routing and captures mixed-case route metadata", async () => {
    let request: Request | null = null;
    process.env.SPEKO_ROUTER_BASE_URL = "https://speko.synthetic.test/v1";
    globalThis.fetch = async (input, init) => {
      request = new Request(input, init);
      return new Response(JSON.stringify({ text: "Synthetic Erica transcript" }), {
        status: 200,
        headers: { "x-route": "synthetic-stt", "x-route-reason": "balanced quality", "x-speko-failover-count": "1" },
      });
    };
    const result = await transcribeEricaAudio({ buffer: Buffer.from("synthetic-audio"), filename: "synthetic.webm", mimeType: "audio/webm" }, "synthetic-key");
    assert.equal(result.transcript, "Synthetic Erica transcript");
    assert.deepEqual(result.metadata.route, "synthetic-stt");
    assert.deepEqual(result.metadata.routeReason, "balanced quality");
    assert.equal(result.metadata.failoverCount, 1);
    assert.ok(request);
    const form = await request!.formData();
    assert.equal(form.get("model"), ERICA_TRANSCRIPTION_MODEL);
    assert.equal((request!.headers.get("X-Speko-Objective")), "balanced");
    assert.equal(request!.headers.get("x-speko-language"), "en-US");
    assert.equal(request!.headers.get("x-speko-max-price"), "0.008");
  });

  it("uses the dedicated gpt-5-mini analysis model and no client secret is returned", async () => {
    let request: Request | null = null;
    globalThis.fetch = async (input, init) => {
      request = new Request(input, init);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ title: "Permission opener", sourceConfidence: "medium", rules: ["Ask permission"], governance: { observedGuidance: ["Ask permission"], modelGeneralizations: [], unknowns: ["Current pricing"], reviewRequirements: ["Policy review"] } }) } }] }), { status: 200, headers: { "X-Route": "synthetic-llm" } });
    };
    const result = await analyzeEricaKnowledgeTranscript("Synthetic transcript", "synthetic-key");
    assert.equal(result.draft.title, "Permission opener");
    assert.equal(result.draft.sourceConfidence, "medium");
    assert.equal(result.metadata.route, "synthetic-llm");
    assert.ok(request);
    const body = await request!.json() as { model: string };
    assert.equal(body.model, ERICA_ANALYSIS_MODEL);
    assert.doesNotMatch(JSON.stringify(result), /synthetic-key/);
  });
});

describe("Erica structured draft normalization", () => {
  it("normalizes malformed arrays and refuses unknown confidence as trusted", () => {
    const draft = normalizeEricaKnowledgeDraft({ rules: ["one", 2, ""], goodExamples: "not-an-array", sourceConfidence: "certain" });
    assert.deepEqual(draft.rules, ["one"]);
    assert.deepEqual(draft.goodExamples, []);
    assert.equal(draft.sourceConfidence, "unknown");
  });

  it("accepts fenced JSON without changing the raw transcript contract", () => {
    const draft = parseEricaKnowledgeDraft("```json\n{\"title\":\"Synthetic\",\"aiShouldNeverDo\":[\"Guess pricing\"]}\n```");
    assert.equal(draft.title, "Synthetic");
    assert.deepEqual(draft.aiShouldNeverDo, ["Guess pricing"]);
  });
});
