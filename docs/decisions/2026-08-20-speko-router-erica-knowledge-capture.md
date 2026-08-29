# Speko Router Decision — Erica Knowledge Capture

Date: 2026-08-20
Status: Approved direction for the Erica pilot
Owner: John / MindVault

## Decision

Use Speko Router for Erica's prerecorded sales-training and knowledge-capture recordings. Do not use Speko's `$0.09/minute` Speko-infrastructure plan for this batch capture workflow unless a later cost/quality test proves it is better.

Use:

- Speko Router through `https://api.speko.ai/v1`
- server-only `SPEKO_ROUTER_API_KEY`
- Speko automatic routing for speech-to-text
- a lower-cost OpenAI model for knowledge-document generation
- human review before content enters Erica's approved coaching knowledge base

## Why Router is the right fit

Erica's knowledge-capture workflow is primarily:

1. Speech-to-text
2. Structured knowledge-document generation
3. Human review and approval

It does not need continuous text-to-speech. Speko's `$0.09/minute` infrastructure plan is more naturally suited to a complete live voice-agent session using speech-to-text, an LLM, and text-to-speech together. Router charges the selected provider's published rate plus 5%, which is better aligned with prerecorded uploads and one-shot analysis.

Speko's pricing page currently describes:

- Router: provider published rate plus 5%
- Speko infrastructure: `$0.09/minute` all-in across speech-to-text, LLM, and text-to-speech
- No commitment for the preview Router/infrastructure options

These prices must be rechecked before making a production pricing promise.

## Current Route Blitzer implementation

The active integration is:

`/root/projects/route-blitzer/artifacts/api-server/src/lib/speko-transcription.ts`

Current gateway and key behavior:

```text
SPEKO_ROUTER_API_KEY
https://api.speko.ai/v1
```

Current defaults at the time of this decision:

```text
Transcription: openai:gpt-4o-transcribe
Analysis:      openai:gpt-5.6-luna
```

Important: using the Speko Router gateway does not automatically mean Speko is choosing the model. A provider/model value pins the route.

## Target model policy for Erica knowledge capture

### Speech-to-text

Prefer automatic routing rather than permanently pinning one provider:

```text
model = auto
X-Speko-Objective = balanced
X-Speko-Language = en-US
X-Speko-Max-Price = 0.008
```

The price ceiling is a guardrail, not a promise that every request will cost that amount. It excludes candidates whose published benchmark price is above the ceiling.

Use `balanced` rather than pure `cost` because Erica's recordings are valuable source material. The system should favor a good accuracy/cost tradeoff for names, HVAC terminology, objection phrases, numbers, and sales language.

Always capture the response routing metadata when available:

```text
X-Route
X-Route-Reason
X-Speko-Failover-Count
```

The selected route should be stored with the media or analysis record so quality and cost can be evaluated using real Erica recordings.

### Knowledge-document generation

Use a cheaper structured-output model rather than `openai:gpt-5.6-luna`.

The currently verified routable candidate is:

```text
openai:gpt-5-mini
```

Recommended configuration:

```env
SPEKO_TRANSCRIPTION_MODEL=auto
SPEKO_ANALYSIS_MODEL=openai:gpt-5-mini
```

The knowledge-capture analysis must use a dedicated Erica prompt. Do not reuse the Route Blitzer field-visit coaching prompt, which produces scores, strengths, improvements, closer handoffs, and escalations.

## Knowledge-capture output contract

The analysis should return JSON shaped like:

```json
{
  "title": "",
  "topic": "",
  "principle": "",
  "situation": "",
  "rules": [],
  "goodExamples": [],
  "badExamples": [],
  "triggerPhrases": [],
  "aiShouldDo": [],
  "aiShouldNeverDo": [],
  "complianceNotes": "",
  "sourceConfidence": "high"
}
```

The original audio and raw transcript must be preserved. The generated document is a draft until Erica reviews it and John approves it for the production coaching corpus.

## Required review boundary

Do not automatically add a generated document to Erica's approved knowledge base.

The workflow is:

```text
Erica records
  -> Speko Router transcribes
  -> lower-cost LLM creates a draft
  -> Erica edits/approves
  -> John reviews when needed
  -> approved document enters governed knowledge
```

The document must keep source provenance, including:

- original media ID
- recording date
- transcript
- selected transcription route
- analysis model
- reviewer and approval state
- any Erica edits

Separate Erica's personal coaching style from current company/product rules. Time-sensitive or regulated claims about pricing, financing, rebates, warranties, safety, code, utility rules, and availability require source-backed review and escalation boundaries.

## Cost reference

Speko benchmark pages currently show approximately:

- Modulate Velma 2: `$0.001/minute`, but it was not routable in the checked account model list
- OpenAI GPT-4o-mini Transcribe: `$0.003/minute`
- OpenAI GPT-4o Transcribe: `$0.006/minute`
- AssemblyAI Universal-3.5 Pro: `$0.0075/minute`
- Speko infrastructure: `$0.09/minute` all-in

Router adds 5% to the selected provider's published rate. LLM token charges are additional on Router and depend on input/output token volume.

These are planning references only. Log actual Speko route and usage data before making a customer-facing cost claim.

## Build guidance

When implementing Erica Knowledge Capture in Route Blitzer:

- Reuse the existing server-side media storage and asynchronous processing pattern.
- Add a standalone knowledge-capture entity or route; do not force an Erica training recording to belong to a residential visit.
- Keep the existing field-visit coaching path working.
- Add a dedicated analysis function and prompt for knowledge documents.
- Keep Speko keys server-side; never put them in browser code or browser storage.
- Preserve the audio and transcript if Speko fails.
- Store route metadata for later quality/cost comparison.
- Make the approval state explicit: draft, edited, approved, rejected, or superseded.
- Do not blend Erica source material with Chance source material without clear provenance and approval.

## Source references

- Speko pricing: https://speko.ai/pricing
- Speko routing documentation: https://speko.ai/docs
- Speko benchmarks: https://benchmarks.speko.ai/
- Route Blitzer implementation: `/root/projects/route-blitzer/artifacts/api-server/src/lib/speko-transcription.ts`
- Erica coach handoff: `/root/business/planning/home-service-kb/hvac/chance-digital-twin/ERICA-COACH-HANDOFF.md`
- Erica coaching playbook: `/root/projects/sales-visit-log/docs/playbooks/2026-06-26-erica-sales-leader-ai-coaching-tool-playbook.md`
