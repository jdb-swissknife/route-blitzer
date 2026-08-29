# S40 — Complete Erica Knowledge Capture, Governed Promotion, and Staging Receiver

Start a fresh Hermes session in:

`/root/projects/route-blitzer`

This is the completion and verification session for S39. Do not assume S39 is complete merely because TypeScript and builds pass. Finish the remaining implementation, verify it against an isolated disposable database, and either implement the coordinated MindVault staging receiver or document the exact owner-controlled activation prerequisite if it cannot be safely completed.

## Current implementation state

S39 added a Route Blitzer Erica knowledge-capture slice with:

- `lib/db/src/schema/knowledge-captures.ts`
- `lib/db/src/schema/media.ts` with `transcriptionMetadata`
- `artifacts/api-server/src/lib/speko-transcription.ts`
- `artifacts/api-server/src/lib/knowledge-capture.ts`
- `artifacts/api-server/src/lib/mindvault-knowledge-transfer.ts`
- `artifacts/api-server/src/routes/knowledge-captures.ts`
- `artifacts/api-server/tests/erica-knowledge-speko.test.ts`
- `artifacts/api-server/tests/knowledge-capture-contract.test.ts`
- `artifacts/api-server/tests/mindvault-knowledge-transfer.test.ts`
- frontend Route Blitzer `/knowledge-captures` page and media-promotion controls
- migration `scripts/migrations/2026-08-20-erica-knowledge-capture.sql`
- contract docs:
  - `docs/field-sales-os/s39-knowledge-transfer-contract.json`
  - `docs/field-sales-os/s39-knowledge-capture.md`

The working tree contains extensive intentional uncommitted work from earlier sessions. Preserve unrelated changes and the existing `data/uploads` files.

Do not reset, clean, stash, checkout-all, discard, overwrite unrelated files, commit, push, deploy, activate live connectors, or mutate production/shared databases.

## Verification already completed

The following passed after the S39 implementation and latest local fixes:

- `pnpm --filter @workspace/api-server exec tsx --test tests/erica-knowledge-speko.test.ts tests/knowledge-capture-contract.test.ts tests/mindvault-knowledge-transfer.test.ts tests/media-data-url.test.ts`
  - 12 tests passed, 0 failed.
- `pnpm --filter @workspace/api-server run typecheck`
- `pnpm --filter @workspace/sales-outreach run typecheck`
- `pnpm run typecheck:libs`
- `pnpm run typecheck`
- `pnpm --filter @workspace/api-server run build`
- `pnpm --filter @workspace/sales-outreach run build`

The frontend build passed with non-fatal existing warnings about sourcemaps, large chunks, and stale Browserslist data.

The full API suite was not a valid clean acceptance result. It attempted to use a database where the expected Route Blitzer schema was not provisioned and produced unrelated existing failures such as missing `workspaces`, `products`, and `neighborhoods` relations, missing test session configuration, and one existing missing `callback-cron` module reference. Do not report the full suite as passing until the test database is correctly prepared and the failures are classified.

## Required reading before editing

Read the S39 prompt and current relevant implementation:

- `/root/projects/route-blitzer/SESSION-PROMPTS/s39-route-blitzer-voice-capture-and-governed-knowledge-promotion.md`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/knowledge-captures.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/knowledge-capture.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/mindvault-knowledge-transfer.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/speko-transcription.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/knowledge-captures.ts`
- `/root/projects/route-blitzer/scripts/migrations/2026-08-20-erica-knowledge-capture.sql`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/knowledge-captures.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/components/visit-form.tsx`
- `/root/projects/route-blitzer/artifacts/sales-outreach/src/lib/api.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/erica-knowledge-speko.test.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/knowledge-capture-contract.test.ts`
- `/root/projects/route-blitzer/artifacts/api-server/tests/mindvault-knowledge-transfer.test.ts`

Read the existing S32 connector and MindVault governed knowledge implementation before touching the receiver:

- `/root/projects/route-blitzer/artifacts/api-server/src/lib/mindvault-connector.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/middlewares/mindvault-integration-auth.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/mindvault-integration.ts`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-connector-contract-allowlist.json`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-erica-pilot-config.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s40-knowledge-transfer-contract.json` if present; otherwise use `docs/field-sales-os/s39-knowledge-transfer-contract.json`
- `/root/business/mindvault-platform/server/migrations/042_field_sales_os_advancement.sql`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_route_blitzer_adapter.go`
- `/root/business/mindvault-platform/server/cmd/server/main.go`
- `/root/business/mindvault-platform/server/internal/middleware/middleware.go`
- `/root/business/mindvault-platform/README.md`

## Completion workstream A — fix and verify Route Blitzer storage

1. Confirm the standalone recording path is correct:
   - the binary is written before processing starts;
   - the capture row stores a server-owned storage key separate from the playback URL;
   - `/api/knowledge-captures/:id/recording` serves the correct file only to an authorized workspace/team member;
   - no permanent public media URL is created;
   - playback uses `private, no-store` behavior.
2. Confirm existing-media promotion reads the original Route Blitzer media without duplicating the media row or changing `media.aiStructured`, transcript, URL, or coaching result.
3. Confirm retry-analysis never creates a duplicate capture or duplicate media row.
4. Add or update focused tests for the standalone storage-key path and existing-media promotion idempotency.

## Completion workstream B — processing and failure safety

Exercise the actual database-backed path with synthetic audio and mocked Speko:

1. Insert a synthetic authenticated user, workspace, team, membership, and capture using an isolated disposable database.
2. POST a synthetic `audio/webm;codecs=opus` data URL.
3. Verify the capture row and binary exist before background processing finishes.
4. Mock successful Erica STT and analysis.
5. Verify:
   - raw transcript is persisted before analysis completion;
   - raw transcript hash is stored;
   - structured draft is persisted;
   - route metadata is stored without credentials;
   - analysis model is `openai:gpt-5-mini`;
   - status reaches `draft_ready`.
6. Mock analysis failure after successful transcription.
7. Verify the recording and raw transcript survive, status becomes `analysis_error`, and retry-analysis is possible.
8. Mock missing Speko key and provider failure.
9. Verify the source remains durable, status is explicit, no fake transcript/draft is created, and retry is possible.
10. Verify rep media processing still preserves its existing report contract and saves the successful transcript before analysis/publication.
11. Verify failed `agent_runs` do not remain `running`.

Do not use a real Speko key or real recordings.

## Completion workstream C — lifecycle, privacy, and approval gates

Verify state transitions are server-controlled and invalid jumps are rejected.

Required scenarios:

- `recorded -> transcribing -> transcribed -> drafting -> draft_ready`
- `draft_ready -> in_review`
- `in_review -> approved`
- `in_review -> rejected`
- rejected/analysis-error retry paths
- supersession/source-unavailable visibility

Verify:

- `unknown` cannot draft or approve automatically;
- `customer_conversation` requires confirmed consent and human review;
- `company_policy` requires reviewer notes/policy-owner review;
- `customer_observation` requires generalization and review;
- invalid/unknown `sourceConfidence` never becomes trusted approval;
- raw transcript is never overwritten by sanitized text;
- raw transcript is omitted from list responses and inaccessible to unauthorized users;
- managers/reviewers see only their authorized workspace/team;
- representatives cannot approve by changing a request-body field;
- approval records authenticated reviewer ID and timestamp;
- approved document is distinct from structured draft and edited draft.

Automated privacy screening must be clearly labeled as assistance and must not be represented as perfect redaction.

## Completion workstream D — transfer outbox and receiver boundary

The current Route Blitzer transfer implementation is disabled by default and includes:

- separate scope `field_sales.knowledge:submit`;
- allowlisted envelope;
- no raw audio or raw transcript in Phase 1;
- idempotency key;
- correlation ID;
- timeout;
- retry/backoff helper;
- durable outbox statuses.

Complete and verify:

1. Confirm the transfer worker is invoked asynchronously after local queue creation when the feature is explicitly enabled. Browser responses must not depend on MindVault availability.
2. Verify a receiver timeout or rejection changes the outbox and capture to durable failure state, preserves the original source, and allows retry.
3. Verify bounded attempts/dead-letter behavior.
4. Verify duplicate idempotency submissions do not create duplicate receiver records.
5. Verify transfer logs never contain bearer tokens, credential hashes, raw transcript, raw audio, customer contact details, or full payloads.
6. Verify the envelope contains only the fields in:
   - `docs/field-sales-os/s39-knowledge-transfer-contract.json`
7. Verify server-owned workspace/team/corpus mappings cannot be overridden by browser request data.

## Completion workstream E — MindVault staging receiver

Implement the minimal coordinated receiver in `/root/business/mindvault-platform` only after inspecting its routing, middleware, database, and migration conventions.

The receiver must:

- use a distinct authenticated server-to-server endpoint;
- accept only `field_sales.knowledge:submit` scope;
- derive company/tenant mapping from server-side configuration;
- reject browser-controlled tenant/workspace/team/source URL selectors;
- validate contract version and maximum payload size;
- reject raw audio and raw transcript fields;
- enforce idempotency;
- create a non-searchable staging submission;
- preserve source media ID, source visit ID, Route Blitzer reference, recording date, hashes, draft revision, route metadata, analysis model, consent/privacy state, and provenance;
- remain excluded from approved coach retrieval;
- require human approval before creating/updating an approved `sales_knowledge_records` row;
- preserve correction/supersession lineage;
- expose source-unavailable/privacy-review state visibly and audibly;
- never claim a successful receiver write if the isolated receiver test was not actually executed.

Use a new migration and focused Go tests. Do not apply the migration to production or a shared canonical database.

If the MindVault receiver cannot be safely implemented because the repository’s isolated database or required tenant mapping is unavailable, implement and test the contract boundary locally, keep the receiver disabled, and report the exact activation prerequisite. Do not fake a cross-repository success.

## Completion workstream F — frontend and UX verification

Verify the Route Blitzer UI supports:

- standalone record/start/stop;
- visible elapsed state;
- browser blob retained until server confirmation;
- upload, transcription, draft, review, transfer, and approval states;
- retry for analysis and transfer failure;
- raw transcript versus sanitized excerpt separation;
- privacy findings and review warning;
- explicit source classification and target corpus;
- media promotion from an authorized visit media view;
- no silent approval;
- no Speko key or connector token in browser source, bundle, local storage, logs, or JSON responses.

Use the existing data-URL test and add browser/data contract coverage if needed.

## Database safety

Before any database command:

1. Verify `DATABASE_URL` is local/disposable without printing credentials.
2. Use a newly verified isolated database such as `route_blitzer_blitz_test` or another synthetic database.
3. Apply only the relevant migrations to that isolated target.
4. Run database-mutating tests serially.
5. Do not use production/shared databases.
6. Do not run schema pushes against a canonical or live database.

## Verification commands

Run narrow focused checks first:

```bash
cd /root/projects/route-blitzer
pnpm --filter @workspace/api-server exec tsx --test tests/erica-knowledge-speko.test.ts tests/knowledge-capture-contract.test.ts tests/mindvault-knowledge-transfer.test.ts tests/media-data-url.test.ts
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/sales-outreach run typecheck
pnpm run typecheck:libs
pnpm run typecheck
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/sales-outreach run build
```

Then run the new synthetic database-backed capture/approval/transfer tests serially.

Run the existing API suite only after its database/auth prerequisites are explicitly prepared. Report unrelated pre-existing failures separately rather than masking them.

If MindVault files are changed, run from `/root/business/mindvault-platform`:

```bash
cd /root/business/mindvault-platform/server
go test ./internal/handler ./internal/routeblitzeradapter ./internal/middleware
go build ./cmd/server
```

Use the repository’s documented UI/typecheck/build commands if UI files are changed.

## Definition of done

Do not report complete unless all of the following have real evidence:

- standalone recording is stored without a visit;
- standalone binary playback uses the correct server storage key;
- selected existing audio promotes to a separate capture without changing or duplicating source media;
- original audio and immutable raw transcript survive analysis failure;
- Erica uses automatic balanced STT routing and `openai:gpt-5-mini` analysis;
- rep coaching remains independent and compatible;
- privacy classification, consent, review, and approval gates are enforced server-side;
- invalid transitions and unauthorized cross-team/workspace access are rejected;
- transfer is durable, asynchronous, idempotent, bounded, retryable, and secret-safe;
- raw audio and raw transcript are not sent to MindVault in Phase 1;
- MindVault receiver either creates a non-searchable staging submission in an isolated verified test or remains explicitly disabled with a documented activation prerequisite;
- staging content is excluded from approved coach retrieval;
- only authenticated human approval creates approved governed knowledge;
- provenance and source lifecycle state are visible and auditable;
- synthetic end-to-end recording, transcription, draft, failure, promotion, transfer, and approval scenarios pass;
- focused tests, typechecks, and builds pass with real command output.

## Required final report

Report:

1. Route Blitzer files changed;
2. MindVault files changed, if any;
3. migrations added and where they were/weren’t applied;
4. API and UI behavior;
5. exact Erica Speko routing and metadata behavior;
6. rep workflow preservation;
7. privacy and redaction limitations;
8. transfer envelope, scopes, idempotency, retries, and security boundary;
9. MindVault staging receiver status;
10. synthetic end-to-end scenarios with actual results;
11. focused tests, full-suite results, typechecks, and builds;
12. live-provider verification status;
13. unresolved blockers and owner-controlled activation prerequisites;
14. confirmation that original media, raw transcripts, unrelated dirty work, and the existing S32 read-only connector were preserved.

Do not claim production readiness, live integration activation, or complete governed knowledge promotion without isolated receiver verification and human review evidence.
