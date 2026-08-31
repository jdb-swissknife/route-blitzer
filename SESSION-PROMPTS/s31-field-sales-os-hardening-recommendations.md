# Session 31 Prompt — Field Sales OS Hardening Recommendations

Use this prompt only after JB explicitly authorizes S31 in the current session.

## Mission

Produce and, only where explicitly safe and bounded, validate hardening recommendations for the Field Sales OS after the S30 production-readiness gate. S31 is a security, test-environment, repository-health, and connector-readiness hardening phase. It is not production deployment authorization and it is not the realtime COS chat build phase.

The S30 decision was **NOT READY for production deployment**. Start from the actual S30 report rather than assuming any blocker is resolved.

## Required starting context

Read first:

- `/root/projects/route-blitzer/docs/field-sales-os/s30-production-readiness-report.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s30-browser-qa.json`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s30-field-sales-os-production-readiness-gate.md`
- `/root/business/mindvault-platform/server/internal/auth/`
- `/root/business/mindvault-platform/server/internal/middleware/`
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/`
- `/root/business/mindvault-platform/server/internal/handler/`
- `/root/business/mindvault-platform/ui/lib/api.ts`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/`

Re-check both repositories with `git status --short` and `git branch --show-current`. Preserve all unrelated dirty work. Do not assume the S30 worktree snapshot is still current.

## Known S30 findings to resolve or clarify

1. **BLOCKER — authenticated Route Blitzer connector unavailable.** The S27 adapter still uses `UnavailableSourceClient`. Keep it unavailable unless a separately reviewed service-to-service connector design is approved.
2. **HIGH — WebSocket authentication uses `/ws?token=...`.** API query-string JWT fallback was removed and HS256-only validation was added during S30, but the legacy WebSocket path still places JWTs in URLs.
3. **HIGH — isolated database verification environment is unprovisioned.** `mindvault_connected_os_test` exists locally but lacks the Field Sales OS schema and the controlled June Bug fixture expected by the integration test.
4. **MEDIUM — full Go test is blocked by duplicate root utility programs.** `server/reset_pass.go` and `server/clear_tasks.go` both declare `main`.

## Hard authorization and safety gates

- Confirm that JB explicitly authorized S31 before implementation or database setup.
- Do not deploy, replace, tunnel, publish, or alter production.
- Do not activate Route Blitzer or request service credentials.
- Do not use representative browser cookies, JWTs, bearer tokens, passwords, or production session artifacts.
- Do not read, print, store, or copy secrets. Use `[REDACTED]` in all notes.
- Do not connect to `mindvault`, Route Blitzer, or another canonical/shared database for testing.
- Any database write must target a newly verified disposable test database and requires an explicit S31 action boundary. Read-only discovery is preferred.
- Do not copy operational Route Blitzer tables, media, maps, homes, visits, recordings, transcripts, or appointment notes into MindVault.
- Do not accept browser-supplied tenant, workspace, team, source version, source URL, or identity values as authorization.
- Do not add a worker, scheduler, recurring job, autonomous COS action, notification system, or production connector.
- Do not start realtime COS chat implementation. S31 must leave the S29 decision-brief contract intact.
- Do not commit, push, pull, reset, rebase, stash, or rewrite unrelated work unless separately authorized.

## Workstream A — WebSocket authentication hardening recommendation

Trace the complete browser-to-server WebSocket authentication flow:

- `/root/business/mindvault-platform/ui/lib/api.ts`;
- `/root/business/mindvault-platform/server/internal/handler/chat.go`;
- route mounting in `/root/business/mindvault-platform/server/cmd/server/main.go`;
- auth validation and any Cloudflare/proxy behavior documented in the repository.

Produce a threat model for query-string JWT exposure and compare at least three options:

1. short-lived, single-use WebSocket handshake ticket obtained over an authenticated API request;
2. secure HttpOnly session cookie with explicit SameSite/origin/CSRF review;
3. another browser-compatible mechanism with equivalent or stronger properties.

For each option document:

- token lifetime and replay behavior;
- tenant/member binding;
- revocation and logout behavior;
- proxy/log/referrer exposure;
- browser implementation constraints;
- Cloudflare/tunnel compatibility;
- migration and rollback path;
- tests required before adoption.

Recommend one option. Do not implement a new handshake architecture unless the current S31 instruction explicitly authorizes that exact option. It is acceptable to add threat-model tests or narrowly scoped regression tests without changing production transport.

## Workstream B — disposable isolated database hardening

Inspect local PostgreSQL read-only first. Identify whether a disposable database can be created or whether an existing isolated database can be safely migrated without touching canonical/shared data.

Determine:

- how MindVault migrations are applied;
- how the Field Sales OS schema is versioned;
- how the controlled June Bug test fixture should be represented without real credentials or production data;
- how to run `MINDVAULT_INTEGRATION_DATABASE_URL` safely;
- how authorization, tenant isolation, unavailable-source, rejection, and mutation tests can run inside the disposable database;
- how the database is destroyed or reset after the test.

If an isolated database setup is permitted, verify the database identity before any write. Never reuse `mindvault`, `route_blitzer`, a production database, or a shared client database. Do not seed real users, passwords, tokens, recordings, or operational records.

Required test coverage proposal:

- missing/malformed/expired JWT;
- owner/admin/manager versus representative access;
- cross-tenant member and source mapping rejection;
- browser query values cannot select a source or tenant;
- unavailable source does not generate options or impact;
- rejected/stale/correction states do not aggregate;
- local disposition cannot execute a Route Blitzer action;
- any approved test mutation rolls back and leaves no persistent test residue.

## Workstream C — repository and test-health hardening

Investigate the duplicate root `main` declarations without changing unrelated dirty work:

- determine whether `reset_pass.go` and `clear_tasks.go` are one-off utilities or intended commands;
- recommend a clean `cmd/<utility>/main.go` layout or build-tag strategy;
- state whether the fix belongs in S31 or a separate maintenance change;
- preserve the ability to run each utility deliberately without making it part of the server package.

Also review:

- `go test ./...` versus focused package coverage;
- `go vet` and race-test scope;
- UI build warnings and whether any are S31-relevant;
- temporary test artifacts and cache isolation;
- tracked/new-file whitespace and reproducibility checks.

Do not silently “fix” unrelated warnings or refactor broad code during this bounded phase.

## Workstream D — connector readiness recommendation

Keep `UnavailableSourceClient` active and fail closed. Do not request or use credentials.

Document the minimum reviewed design required before activation:

- service-to-service authentication and secret storage;
- server-owned source allowlist and source-version selection;
- company/member/workspace/team mapping;
- least privilege and role enforcement;
- health, freshness, retry, and last-successful-sync state;
- idempotency key and correction/replay behavior;
- rejected tenant/authorization observations;
- setter/closer attribution preservation;
- source deep-link authority;
- privacy, recording consent, retention, and audit requirements;
- kill switch and rollback behavior;
- isolated acceptance fixtures and failure-injection tests.

Explicitly recommend whether the connector should remain unavailable after S31. No “temporary” fixture fallback is allowed in authenticated mode.

## Verification requirements

Run only commands appropriate to the verified environment:

- UI `npx tsc --noEmit`;
- UI production build;
- focused S27/S28/S30 model, handler, middleware, adapter, and auth tests;
- focused race tests;
- focused `go vet`;
- `go build ./cmd/server`;
- full `go test ./...`, reporting the duplicate-root-`main` result honestly;
- isolated database tests only if the database is confirmed disposable and schema-complete;
- browser QA only against an isolated local UI server;
- tracked and new-file whitespace checks;
- repository status before and after.

Do not report skipped, blocked, or environment-failed tests as passes.

## Deliverables

Create:

- `/root/projects/route-blitzer/docs/field-sales-os/s31-hardening-recommendations.md`

The report must include:

- current S31 authorization and scope;
- findings with severity, evidence, owner, and recommended treatment;
- WebSocket auth threat model and chosen recommendation;
- isolated database provisioning decision and test plan;
- duplicate-root-`main` cleanup recommendation;
- connector readiness recommendation;
- tests actually run with exact pass/fail/blocked results;
- explicit production-readiness status;
- rollback and safety notes;
- actions required before rerunning S30.

Update:

- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

with actual S31 results, preserving prior S29/S30 history. If a later bounded implementation phase is genuinely needed, create a new prompt from verified findings; do not begin that phase in S31.

## Stop condition

Stop after the hardening report, bounded safe tests, and handoff update are complete. The expected outcome is a clear recommendation and a safer path to rerun S30—not a production deployment, connector activation, database migration against shared data, or realtime COS chat build.
