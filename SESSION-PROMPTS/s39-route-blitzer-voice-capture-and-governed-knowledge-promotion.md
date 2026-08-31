# S39 — Route Blitzer Voice Capture and Governed Knowledge Promotion

Start a fresh Hermes session in:

`/root/projects/route-blitzer`

This is the bounded implementation session for Erica knowledge capture, selected Route Blitzer media promotion, and a safe revision of the existing rep voice-capture workflow.

The agreed architecture is:

```text
Normal Route Blitzer work
  -> visit/media remains authoritative in Route Blitzer
  -> selected media may be promoted as a knowledge source
  -> minimized/sanitized source package is transferred server-to-server
  -> MindVault receives a staging submission
  -> human review/edit/approval
  -> approved content enters governed sales knowledge
```

Do not turn every recording into knowledge. Do not copy Route Blitzer’s media library into MindVault. Do not automatically publish LLM output.

## Mission

Implement and verify:

1. A standalone Erica knowledge-recording workflow that does not require a residential visit.
2. Erica-specific Speko transcription and structured knowledge-draft generation.
3. Preservation of the original recording and immutable raw transcript.
4. Explicit draft, review, approval, rejection, and supersession states.
5. A controlled path to promote selected media captured during normal Route Blitzer business into a knowledge draft.
6. A privacy-aware, server-to-server transfer contract from Route Blitzer to MindVault.
7. A MindVault staging/review boundary so only approved content enters coach retrieval.
8. A failure-safe revision of the existing rep voice-capture workflow.
9. Focused tests and synthetic end-to-end verification for the recording, transcription, draft, transfer, approval, and failure paths.

This is an implementation and verification session. It is not production deployment authorization, live connector activation, broad team rollout, or authorization to copy raw recordings into MindVault.

## Required reading before editing

### Route Blitzer

Read all of these before changing code:

- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/replit.md`
- `/root/projects/route-blitzer/docs/decisions/2026-08-20-speko-router-erica-knowledge-capture.md`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/speko-transcription.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/media.ts`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s15-return-visits-and-closer-handoff.md`
- `/root/projects/route-blitzer/artifacts/api-server/src/app.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/index.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/middlewares/local-auth.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/visit-access.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/media-payload.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/home-visits.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/appointments.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/coaching-runner.ts`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/components/visit-form.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/return-visit.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/rep-board.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/lib/api.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/media.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/home-visits.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/users.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/workspaces.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/teams.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/team-memberships.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/index.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/media-data-url.test.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/return-visit-authorization.test.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/agent-coaching-context.test.ts`

### Existing Route Blitzer ↔ MindVault boundary

Read and preserve the existing S32 design:

- `/root/projects/route-blitzer/artifacts/api-server/src/lib/mindvault-connector.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/middlewares/mindvault-integration-auth.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/mindvault-integration.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/mindvault-integration-auth.test.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/mindvault-integration-contract.test.ts`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-connector-contract-allowlist.json`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-erica-pilot-config.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`

### MindVault governed knowledge

Inspect the existing MindVault implementation before choosing the receiver shape:

- `/root/business/mindvault-platform/server/migrations/035_knowledge_base.sql`
- `/root/business/mindvault-platform/server/internal/handler/knowledge.go`
- `/root/business/mindvault-platform/server/migrations/042_field_sales_os_advancement.sql`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement.go`
- `/root/business/mindvault-platform/ui/types/api.ts`
- `/root/business/mindvault-platform/ui/lib/api.ts`

The generic `knowledge_entries` endpoint is not an automatic ingestion destination. The field-sales `sales_knowledge_records` model, with draft/approved/retired states and leader approval, is the closer final destination for coaching knowledge. Preserve company/tenant isolation.

## Worktree and safety rules

Before editing:

```text
git status --short --branch
git branch --show-current
git diff --stat
```

The Route Blitzer tree contains extensive intentional uncommitted work, including modifications to the exact media and Speko files this session will touch. Preserve all unrelated changes.

Do not:

- reset, clean, checkout-all, discard, overwrite, stash, commit, push, pull, rebase, or open a PR;
- broad-format unrelated files;
- delete or rename existing files under `data/uploads`;
- read, print, copy, or expose real credentials, cookies, JWTs, bearer tokens, database URLs, or API keys;
- put `SPEKO_ROUTER_API_KEY` in browser code, frontend bundles, browser storage, logs, tests, screenshots, or JSON responses;
- activate the existing MindVault connector against a live workspace;
- deploy or change Cloudflare/shared tunnel routing;
- run migrations or schema pushes against production or a shared canonical database;
- copy real customer recordings, transcripts, addresses, phone numbers, or homeowner details into fixtures or reports.

Use only synthetic audio, synthetic identities, and an isolated disposable database for automated verification. If a real secret or live integration setting is needed, stop at the configuration boundary and report that owner-controlled setup is required.

## Product and ownership boundary

Route Blitzer remains authoritative for:

- workspaces, teams, members, homes, visits, appointments, and operational history;
- visit media, original recordings, raw transcripts, and field coaching output;
- customer/property context and source timestamps;
- authoritative source references and protected media playback.

MindVault owns:

- governed knowledge submissions;
- source provenance and review history;
- draft/review/approved/retired knowledge state;
- approved sales-coaching content and coach retrieval.

MindVault must not copy Route Blitzer’s operational tables, media library, maps, homes, full visit records, homeowner contacts, or appointment notes.

The Phase 1 knowledge transfer must send a minimized source package, not the original binary recording. The original recording remains in Route Blitzer.

## Model distinction

There are two independent analysis contracts.

### Rep field-visit coaching

Preserve the existing output contract:

```json
{
  "summary": "",
  "score": 0,
  "strengths": [],
  "improvements": [],
  "objections": [],
  "nextStep": "",
  "keyInsight": "",
  "closerHandoff": "",
  "escalation": ""
}
```

Do not replace this with the Erica knowledge-document prompt.

Do not change the rep model policy to Erica’s automatic routing policy without actual quality/cost measurements. Keep the current rep defaults initially, while instrumenting route, failover, duration, and provider metadata for later comparison.

### Erica knowledge capture

Use a dedicated prompt and function. The structured draft contract is:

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

The draft must clearly separate:

- observed/source-supported guidance;
- generalization made by the model;
- unknowns;
- compliance or current-policy review requirements.

AI output is never approved automatically.

## Workstream A — Standalone Erica capture and source promotion model

Add a standalone knowledge-capture domain. Do not force a standalone recording into `home_visits`.

The model must support two origins:

```text
standalone_recording
existing_route_blitzer_media
```

For an existing media promotion, reference the existing media and visit. Do not duplicate the original file into a second Route Blitzer media row.

For a standalone recording, store a new original recording owned by the knowledge capture.

Use the smallest robust schema consistent with the repository, but preserve at least:

- stable capture ID;
- workspace ID;
- team ID;
- creator user ID;
- origin type;
- source media ID, nullable for standalone captures;
- source visit ID, nullable;
- recording date;
- source kind;
- raw transcript, immutable;
- sanitized transcript or selected excerpt;
- structured draft document;
- transcription status;
- analysis status;
- approval state;
- reviewer user ID;
- reviewer notes;
- edit/revision information;
- Speko route metadata;
- analysis model;
- transcript/media hashes where available;
- transfer status and MindVault reference;
- last error;
- created/updated timestamps.

Use an append-only audit/event record or equivalent durable event metadata for important state transitions and transfer attempts. State transitions must be validated rather than arbitrary client-side string updates.

Recommended lifecycle:

```text
recorded
transcribing
transcribed
screening
blocked
drafting
draft_ready
in_review
approved
rejected
superseded
transcription_error
analysis_error
transfer_failed
```

The exact schema names may follow repository conventions, but the ownership and lifecycle semantics are required.

## Workstream B — Erica Speko integration

Use Speko Router through:

```text
https://api.speko.ai/v1
```

Use only the server-side:

```text
SPEKO_ROUTER_API_KEY
```

For Erica transcription use:

```text
model=auto
X-Speko-Objective: balanced
X-Speko-Language: en-US
X-Speko-Max-Price: 0.008
```

For Erica structured analysis use:

```text
model=openai:gpt-5-mini
```

Do not use `openai:gpt-5.6-luna` for the Erica knowledge-draft path.

Capture response metadata when available:

```text
X-Route
X-Route-Reason
X-Speko-Failover-Count
```

Header access must be case-insensitive. Missing metadata should be represented as missing/null, not fabricated.

Refactor low-level request handling only as needed. Keep Erica and rep configuration visibly separate. Avoid module-level configuration that makes focused tests dependent on import order; use injectable request helpers or test-safe configuration where practical.

## Workstream C — Failure-safe processing

The processing order must be:

```text
recording saved
  -> capture/source row saved
  -> transcription starts
  -> raw transcript persisted immediately
  -> structured Erica analysis starts
  -> draft persisted
  -> transfer queued
```

If transcription succeeds and analysis fails:

- preserve the recording;
- preserve the raw transcript;
- set analysis failure state;
- make analysis retryable;
- do not create a duplicate recording;
- do not lose the source media reference.

If Speko is unavailable or the key is missing:

- preserve the recording/source record;
- set an explicit error state;
- do not claim that a transcript or draft exists;
- allow a later retry.

For the existing rep media path, correct the current behavior so a successful transcript is persisted before analysis completion. Preserve the existing field-report output contract and existing coaching publication behavior.

If `publishVoiceCoachingCard` opens an `agent_runs` row, ensure failures mark the run failed rather than leaving it permanently running. Keep publication idempotent by media ID.

## Workstream D — Route Blitzer APIs and authorization

Add a separate authenticated route family for knowledge captures. Use existing local-auth/session context and workspace/team membership. Do not trust a client-supplied rep name as the accountability identity.

The route shape may follow repository conventions, but it should provide equivalent operations to:

```text
POST  /api/knowledge-captures/upload
POST  /api/knowledge-captures/from-media/:mediaId
GET   /api/knowledge-captures
GET   /api/knowledge-captures/:id
PATCH /api/knowledge-captures/:id/draft
POST  /api/knowledge-captures/:id/submit
POST  /api/knowledge-captures/:id/approve
POST  /api/knowledge-captures/:id/reject
POST  /api/knowledge-captures/:id/retry-analysis
POST  /api/knowledge-captures/:id/retry-transfer
```

Required authorization behavior:

- creator can view and edit their own eligible capture according to team rules;
- authorized managers/knowledge reviewers can view team submissions and approve/reject;
- a representative cannot approve merely by changing a request body field;
- cross-team/workspace access returns not-found or forbidden according to existing conventions;
- source media promotion uses `canAccessVisit`-compatible authorization;
- managers do not receive unrestricted access to another workspace;
- all approval actions record the authenticated reviewer ID.

For a source media promotion:

- validate that the media is audio or an explicitly supported type;
- validate that it belongs to an accessible visit;
- preserve the existing `media.aiStructured` field and rep coaching result;
- reuse an existing raw transcript when available without overwriting it;
- transcribe with the Erica route only when a usable transcript is not present;
- create a new Erica draft separately from the field coaching report.

## Workstream E — Privacy and minimization

Before transfer or approval, classify the source:

```text
training_explanation
field_coaching
company_policy
customer_conversation
customer_observation
unknown
```

Recommended minimum policy:

- `training_explanation`: eligible for draft generation;
- `field_coaching`: eligible after authorized selection;
- `company_policy`: requires policy-owner review;
- `customer_conversation`: requires consent state and redaction/review;
- `customer_observation`: must be generalized before approval;
- `unknown`: blocked pending review.

The screening/review surface must identify possible:

- names;
- addresses;
- phone numbers and email addresses;
- financial, credit, utility, or account information;
- sensitive personal information;
- equipment serial numbers;
- customer-specific promises;
- unverified pricing, financing, rebate, warranty, safety, code, or availability claims.

Do not claim that automated redaction is perfect. Treat it as assistance for human review.

Preserve separate fields for:

```text
raw transcript
sanitized transcript/excerpt
edited draft
approved document
```

Never overwrite the raw transcript with the sanitized version.

Phase 1 does not copy raw audio to MindVault. If a reviewer needs to inspect the source, provide a short-lived, server-authorized playback reference only after the integration boundary is approved. Do not create permanent public media URLs.

## Workstream F — Reliable server-to-server knowledge transfer

The existing S32 connector is read-only and explicitly excludes media, recordings, and transcripts. Do not modify its read-only contract to silently add knowledge writes.

Add a separate disabled-by-default transfer scope and contract, using the existing connector security design as a pattern. Candidate scopes include:

```text
field_sales.knowledge:submit
field_sales.source:read
field_sales.source:play
```

Only enable scopes that are implemented and tested completely.

The browser may request promotion by internal media ID, but the browser must not select or authorize:

- company/tenant;
- workspace;
- team;
- source URL;
- source version;
- destination corpus outside the authorized mapping.

The Route Blitzer side must create a minimized promotion envelope containing, as applicable:

- contract version;
- idempotency key;
- source system/environment/version;
- server-owned workspace/team references;
- target corpus;
- source kind;
- media reference;
- visit reference;
- recording date;
- consent/privacy state;
- transcript/media hashes;
- sanitized transcript or excerpt;
- structured draft;
- transcription route metadata;
- analysis model;
- authoritative source reference.

Do not include unnecessary customer/property data. Do not include raw audio in Phase 1.

Use a durable outbox/transfer record:

```text
local promotion created
  -> queued
  -> transferring
  -> received
  -> in_review
```

Failure behavior:

```text
transferring
  -> failed
  -> manual retry or bounded automatic retry
```

The transfer must support:

- bounded timeout;
- exponential backoff;
- idempotency;
- duplicate submission detection;
- request/correlation IDs;
- safe retry;
- maximum payload size;
- dead-letter/manual retry state;
- secret-safe logs;
- no deletion of the original Route Blitzer source on transfer failure.

A transfer must not be performed synchronously in a browser request in a way that loses the local promotion if MindVault is unavailable.

## Workstream G — MindVault staging receiver

Because MindVault owns governed knowledge, implement or extend the minimal receiving boundary in the MindVault repository only if required by the agreed contract. Inspect current routing and authorization before editing.

Do not use the generic `/api/knowledge` create endpoint as the automatic receiver.

The receiver should create a non-searchable staging submission with:

- company/tenant mapping derived from the server-side integration;
- target corpus;
- source system and source references;
- sanitized transcript/excerpt;
- structured draft;
- provenance;
- transfer/idempotency key;
- source state;
- review state;
- submitter and reviewer metadata;
- effective/review dates where applicable.

The staging submission must not be returned by approved coach retrieval.

Only human approval may create or update an approved `sales_knowledge_records` row. Approval must preserve:

- source media ID;
- source visit ID;
- Route Blitzer source reference;
- transcript/draft version;
- analysis model;
- reviewer;
- approval time;
- review-after date;
- correction/supersession lineage.

If a coordinated MindVault receiver cannot safely be implemented in this session without production credentials or a verified disposable database, implement and test the contract boundary locally, keep the integration disabled, and report the exact remaining activation prerequisite. Do not fake a successful cross-repository transfer.

## Workstream H — Optional source lifecycle handling

Implement the minimum source lifecycle fields needed to detect:

- source deleted;
- source withdrawn;
- source unavailable;
- privacy review required;
- source superseded.

Do not silently leave an approved record claiming valid provenance when the source is unavailable. The first implementation may mark the governed record for review rather than automatically deleting it, but the state must be visible and auditable.

Do not implement raw binary copying in this session. Future binary transfer, if approved, must use encrypted object storage, short-lived upload credentials, checksum validation, retention metadata, and no public object URLs.

## Frontend requirements

Add the smallest usable authenticated UI for the Route Blitzer side:

### Standalone Erica capture

- explicit record/start/stop controls;
- visible recording state and elapsed time;
- preserve the blob until server storage is confirmed;
- upload status;
- transcription status;
- draft status;
- approval/review state;
- retry when appropriate;
- no Speko key or server secret in browser code.

### Existing-media promotion

From an authorized visit media view, allow:

- selecting an eligible audio recording;
- viewing transcript preview;
- selecting source classification;
- selecting target corpus/category;
- optionally selecting a transcript excerpt;
- seeing privacy warnings;
- submitting a draft request;
- seeing transfer/review/approval state.

Do not make “promote” silently approve content. Do not merge the Erica knowledge document into the rep coaching card UI.

## Tests required

Add focused tests using synthetic data and mocked Speko/receiver behavior.

### Speko request tests

Verify:

- Erica transcription sends `model=auto`;
- Erica transcription sends balanced objective;
- Erica transcription sends `en-US`;
- Erica transcription sends the `0.008` max-price header;
- Erica analysis sends `openai:gpt-5-mini`;
- response route metadata is captured case-insensitively;
- the API key is not returned or logged;
- rep requests retain their independent model/prompt contract.

### Structured output tests

Verify:

- valid Erica JSON is accepted;
- required fields are normalized safely;
- invalid arrays do not crash processing;
- invalid confidence values do not become trusted approval;
- fenced JSON is handled if supported;
- field coaching JSON remains compatible.

### Storage/failure tests

Verify:

- standalone recording is stored before background processing;
- existing media promotion creates no duplicate media row;
- original media remains unchanged;
- successful transcription persists raw transcript before analysis;
- analysis failure preserves recording and transcript;
- missing Speko key preserves source and sets an explicit error;
- retry does not create duplicate source records;
- rep visit/media remains saved when Speko fails;
- failed agent coaching runs do not remain stuck as running.

### Privacy/authorization tests

Verify:

- unauthorized user cannot promote another team’s media;
- cross-workspace access is rejected;
- representative cannot approve unless explicitly authorized;
- source classification and consent/privacy gates are enforced;
- customer-specific source is not automatically searchable;
- raw transcript is not returned to an unauthorized reviewer;
- browser cannot select destination tenant/workspace/team/source URL.

### Transfer tests

Verify:

- local promotion is created before transfer;
- transfer envelope contains only allowlisted fields;
- idempotency prevents duplicate MindVault submissions;
- timeout/retry behavior works;
- receiver rejection leaves a durable failure state;
- original Route Blitzer source survives transfer failure;
- staging submissions are excluded from approved coach retrieval;
- only explicit approval makes a record coach-eligible;
- correction/source-unavailable state is visible.

### Browser/data URL tests

Preserve and run coverage for:

```text
data:audio/webm;codecs=opus;base64,...
```

The full payload must decode correctly. Do not regress the existing media upload path.

## Verification commands

Run the narrowest focused checks first, then the project checks:

```bash
cd /root/projects/route-blitzer
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/api-server test
pnpm run typecheck
pnpm run build
```

Use focused test commands where the full API suite is database-dependent. Do not mask failures with pipelines or `|| true`.

If MindVault files are changed, run its focused server tests, typechecks, and build using that repository’s documented commands. Do not use a production or shared database.

For database-backed verification:

- verify `DATABASE_URL` is local before any command;
- use only a newly verified disposable database such as `route_blitzer_blitz_test` or a newly created synthetic database;
- apply migrations only to that isolated target;
- run database-mutating tests serially;
- do not run production schema pushes.

If a live Speko key is unavailable, use a deterministic mocked Speko transport for the full application test and report that live-provider verification was not performed. Never fabricate provider output.

## Definition of done

This session is complete only when:

- standalone Erica recording can be stored without a visit;
- selected existing Route Blitzer audio can become a separate promotion/source record without duplicating or altering the original media;
- original recording and raw transcript are preserved;
- Erica uses balanced automatic STT routing and `openai:gpt-5-mini` analysis;
- rep field coaching keeps its own prompt and output contract;
- rep failures preserve the visit, recording, and successful transcript;
- structured Erica draft output is validated;
- privacy/source classification and authorization are enforced;
- transfer is queued, idempotent, retryable, and server-to-server;
- raw audio is not copied to MindVault in Phase 1;
- MindVault receives a non-searchable staging submission;
- human approval is required before coach retrieval;
- provenance includes source media/visit IDs, recording date, transcript/draft versions, route metadata, analysis model, reviewer, approval state, and source status;
- transfer and approval failure paths have been exercised with synthetic data;
- focused tests pass with real command output;
- relevant typechecks/builds pass;
- no production deployment, live connector activation, shared database mutation, credential handling, or unrelated worktree destruction occurred.

## Required final report

Report:

1. files changed in Route Blitzer;
2. files changed in MindVault, if any;
3. schema/migration changes;
4. API and UI behavior;
5. exact Speko routing behavior;
6. transfer contract and security boundary;
7. privacy/redaction limitations;
8. tests/typechecks/builds with actual results;
9. synthetic end-to-end result;
10. live-provider verification status;
11. unresolved blockers and activation prerequisites;
12. confirmation that original media, raw transcripts, rep workflow, and unrelated dirty work were preserved.

Do not report “complete” if the only evidence is a typecheck or HTTP 200. Exercise recording, transcription, structured output, promotion/transfer, approval gating, and failure behavior.
