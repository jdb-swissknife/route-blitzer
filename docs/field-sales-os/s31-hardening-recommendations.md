# S31 Field Sales OS Hardening Recommendations

Date: 2026-08-18
Authorization: JB explicitly authorized S31 in-session by directing the work to proceed.
Scope: hardening review, read-only environment discovery, bounded verification, and recommendations only.
Decision: NOT READY for production deployment.

## Executive summary

S31 started from the actual S30 report and did not assume any blocker was resolved. The Route Blitzer connector remains unavailable and fail-closed. No Route Blitzer request, connector credential, production request, deployment, tunnel change, shared/canonical database write, migration, seed, browser session artifact, commit, push, reset, rebase, or stash occurred.

The principal S31 conclusions are:

1. Replace the legacy WebSocket JWT query-string path with a short-lived, single-use, server-issued WebSocket handshake ticket obtained over the existing authenticated API channel. Do not implement that architecture in S31.
2. Do not use the existing `mindvault_connected_os_test` for integration writes. Read-only inspection confirms it is not schema-complete: it contains only `companies`, `company_members`, and `users`, with zero of the ten required Field Sales OS tables.
3. Keep the full Go repository test blocked until the two root utility programs are isolated as separate commands. The utilities also need a separate security review because one contains hardcoded password-reset behavior and prints the password, while the other performs a hardcoded destructive deletion.
4. Keep `UnavailableSourceClient` active. No authenticated Route Blitzer connector should be activated after S31.
5. The current MindVault UI production build is not green in the current dirty tree. `npx tsc --noEmit` passes, but `npm run build` fails during static prerendering with `useContext` null on client-authenticated routes. The current diff shows a Clerk provider/root-layout migration; this needs a separate focused frontend/auth maintenance change.

S31 therefore does not produce a production authorization or a green rerun of S30. The next step is owner-reviewed implementation of the selected hardening items, followed by a fresh S30 gate.

## Authorization and safety boundary

- S31 was authorized in-session by JB.
- This was not production deployment authorization.
- No production infrastructure, stable hostname, ingress, tunnel, Route Blitzer source, or shared database was changed.
- No representative browser cookie, JWT, bearer token, password, credential, or production session artifact was read, printed, stored, or copied.
- PostgreSQL discovery was read-only. No database was migrated, seeded, reset, or written.
- The Route Blitzer source client remains `UnavailableSourceClient`.
- No realtime COS chat implementation was started.
- Unrelated dirty work in both repositories was preserved.

## Findings

### S31-001 — BLOCKER — authenticated Route Blitzer connector remains unavailable

Owner: platform integration / CTO

Evidence:

- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/adapter.go` defines `UnavailableSourceClient`, which returns `ErrSourceUnavailable`.
- `/root/business/mindvault-platform/server/internal/handler/sales_route_blitzer_adapter.go` installs that unavailable client for the authenticated read-model seam.
- The adapter tests verify empty, explicit unavailable state and no fixture fallback.
- No service-to-service transport, health/sync state, retry/replay transport, or production connector credentials are installed.

Treatment: keep unavailable. This is an intentional fail-closed state, not a temporary authenticated fixture mode. A future connector requires the reviewed design in Workstream D and a separately authorized implementation phase.

### S31-002 — HIGH — WebSocket authentication still exposes a long-lived JWT in the URL

Owner: platform auth / CTO

Evidence:

- `/root/business/mindvault-platform/ui/lib/api.ts` builds `/ws?token=${token}`.
- `/root/business/mindvault-platform/ui/app/chat/page.tsx` builds `/ws?token=${encodeURIComponent(token)}`.
- `/root/business/mindvault-platform/server/internal/handler/chat.go` reads `r.URL.Query().Get("token")` and validates the JWT itself.
- `/root/business/mindvault-platform/server/cmd/server/main.go` mounts `/ws` outside the normal API auth middleware because the handler authenticates independently.
- `/root/business/mindvault-platform/server/internal/auth/auth.go` issues JWTs with a 30-day TTL and validates the issued HS256 method.
- `/root/business/mindvault-platform/server/internal/handler/handler.go` currently sets Gorilla `CheckOrigin` to always return true.
- The existing Next rewrite proxies `/ws` to the backend, and the WebSocket handler contains keepalive behavior intended to prevent tunnel timeouts.

Risk: an opaque URL can be captured by browser history or diagnostics, reverse-proxy/access logs, tunnel logs, screenshots, copied URLs, and operational telemetry. A captured 30-day JWT is a reusable company-scoped bearer credential. The WebSocket handler also trusts the validated JWT company claim directly rather than using the normal API middleware context.

Treatment: adopt the handshake-ticket recommendation below in a separately authorized implementation phase. Until then, production remains blocked and the existing path must not be described as hardened.

### S31-003 — HIGH — no schema-complete disposable database is available

Owner: platform operations / CTO

Read-only PostgreSQL evidence:

- PostgreSQL is accepting local connections.
- `mindvault_connected_os_test` exists and reports database owner `root`; the read-only connection used for inspection was `postgres`.
- Its public schema contains `companies`, `company_members`, and `users`.
- It contains zero of the following required Field Sales OS tables: `sales_motions`, `sales_advancement_tracks`, `sales_advancement_requirements`, `sales_advancement_metrics`, `sales_rep_advancement`, `sales_training_modules`, `sales_training_submissions`, `sales_practice_scenarios`, `sales_knowledge_records`, and `sales_coaching_escalations`.
- The database lifecycle/reset/disposal process is not documented or verified.

The database is therefore not confirmed disposable and is not schema-complete. No migration or seed was run. Database-backed integration coverage is blocked.

Additional fixture issue: `server/internal/handler/sales_advancement_integration_test.go` hardcodes a Twin Cities Solaris company UUID and looks up a named email address. That test contract is not suitable for the S31 no-real-identity rule. A disposable fixture must create synthetic tenant/member/user identities and return their IDs to the test without passwords, real email addresses, tokens, recordings, or operational Route Blitzer records.

Treatment: use the provisioning and test plan below. Do not reuse `mindvault`, `route_blitzer`, a shared client database, or the currently incomplete test database for writes.

### S31-004 — MEDIUM — full Go test is still blocked by duplicate root utilities

Owner: platform maintenance / CTO

Evidence:

- `server/reset_pass.go` declares `package main` and `func main()`.
- `server/clear_tasks.go` declares `package main` and `func main()`.
- Uncached `go test -count=1 ./...` fails at the root package with `main redeclared in this block`.
- The focused Field Sales OS packages and server command package pass independently.

Treatment: separate maintenance change. Move the utilities to `server/cmd/reset-pass/main.go` and `server/cmd/clear-tasks/main.go`, or use an owner-approved equivalent build-tag strategy. Preserve deliberate invocation of each utility, but keep both out of the server package and add explicit safety checks before either can target a database.

Utility-specific review is required before moving them:

- `reset_pass.go` contains hardcoded reset behavior and prints a password. Remove embedded credentials and secret output; require an explicitly supplied, non-printed mechanism with safe operational audit handling.
- `clear_tasks.go` performs destructive deletes for a hardcoded company identifier and ignores execution errors. Require an explicit target, environment guard, confirmation, and checked errors.

### S31-005 — HIGH — current MindVault UI production build fails in the dirty tree

Owner: frontend/auth maintainers

Evidence:

- `npx tsc --noEmit`: PASS.
- `npm run build`: FAIL during static prerendering with `TypeError: Cannot read properties of null (reading 'useContext')`.
- A serial rerun failed while prerendering `/dashboard/pipeline`; an earlier parallel run failed on `/chat` and `/dashboard/reports`, indicating a shared root/provider issue rather than a single page-only failure.
- The current diff adds `@clerk/clerk-react`, introduces `ui/app/providers.tsx`, and replaces the original root `AuthProvider` wrapper in `ui/app/layout.tsx` with a pathname-dependent Clerk provider.
- `npm ls` reports one installed React and React DOM pair (`19.2.5`) and Next `15.1.0`; no duplicate React package was reported by that command.
- Build warnings also remain for missing hook dependencies in `app/dashboard/voices/page.tsx` and `lib/auth-context.tsx`, plus the known static-export rewrite warning.

Treatment: separate, focused frontend/auth maintenance. Do not silently modify the Clerk migration or unrelated UI work in S31. Rerun the full static build and isolated browser QA only after the provider/prerender failure is fixed.

### S31-006 — MEDIUM — new-file whitespace checks are not reproducibly green

Owner: respective repository maintainers

Evidence:

- Tracked `git diff --check`: PASS in both repositories.
- New-file checks found one extra blank line at EOF in `ui/lib/field-sales-preview/decision-models.ts`.
- Route Blitzer new-file checks found Markdown trailing spaces in `docs/playbooks/2026-08-17-maryland-california-his-rep-onboarding.md` and `docs/research/2026-08-17-doe-netl-energy-communities-market-map.md`. These appear to be intentional Markdown hard-break formatting, but the repository check reports them.

Treatment: handle in a separate cleanup or explicitly configure the Markdown check for intentional hard breaks. Do not alter those unrelated files during S31.

### S31-007 — MEDIUM — migration process is not operationally reproducible

Owner: platform operations / CTO

Evidence:

- SQL migrations are split between `/root/business/mindvault-platform/migrations/` and `/root/business/mindvault-platform/server/migrations/`.
- The README states migrations run automatically on server startup and gives a manual `psql` example.
- The inspected `server/cmd/server/main.go` connects to the database and starts the server but contains no migration runner invocation.
- The Field Sales integration test skips when `MINDVAULT_INTEGRATION_DATABASE_URL` is absent and assumes a pre-existing controlled fixture.

Treatment: before provisioning, document and test one deterministic migration chain for a disposable database. Reconcile the root/server split and the README/code mismatch in a separate maintenance change. Do not infer that startup migration occurs from the README alone.

## Workstream A — WebSocket authentication threat model and recommendation

### Current flow

1. The browser reads `mindvault_token` from local storage.
2. `connectWebSocket` and the chat page place that JWT in `/ws?token=...`.
3. `/ws` bypasses the normal API middleware and calls `HandleChatWebSocket`.
4. The handler validates the JWT, takes `claims.CompanyID`, upgrades the connection, and broadcasts company chat events.
5. The same WebSocket remains open while chat history and messages are exchanged.

The API middleware correctly rejects query-string JWTs for ordinary API routes, and HS256-only validation is covered by tests. That hardening does not protect this separate legacy WebSocket handler.

### Threats

- URL/log exposure: query parameters can be retained by browser and intermediary diagnostics.
- Replay: the current JWT remains valid for up to 30 days and can be replayed from another client.
- Tenant impact: a leaked token carries the company claim used by the WebSocket handler.
- Logout/revocation gap: JWT validation alone does not provide immediate revocation unless the service adds a session/version check or maintains a revocation mechanism.
- Origin risk: `CheckOrigin` currently accepts every origin. A future design must validate the expected application origin and document the Cloudflare/tunnel origin behavior.
- Proxy compatibility: browser WebSocket clients cannot set an arbitrary `Authorization` header through the standard `WebSocket` constructor. The chosen mechanism must work through the existing `/ws` path and tunnel/proxy.

### Option comparison

| Option | Lifetime/replay | Binding and logout | Exposure | Browser/proxy fit | Migration/rollback | Required tests |
|---|---|---|---|---|---|---|
| 1. Authenticated API-issued, single-use handshake ticket | Random opaque ticket, target TTL 30–60 seconds, one successful consume only; replay after consume fails | Server stores only a hash and binds ticket to user, company, role/session generation, intended WebSocket use, and issued origin context. Logout invalidates the session generation or ticket namespace | URL still contains an opaque value, so proxy logs must redact the parameter and the ticket must never be a JWT or reusable API token. Exposure window is short and value is single-use | Best fit for the current browser and Cloudflare/tunnel path. Browser obtains ticket with normal `Authorization` header, then opens WebSocket with the opaque ticket | Add ticket endpoint and dual-read feature flag; rollback can temporarily accept the old path only in a tightly bounded emergency window, with telemetry and an expiry date. Preferred rollback is to disable chat rather than restore long-lived JWT URLs | Missing/malformed/expired/used ticket; wrong tenant/member/role; wrong origin; concurrent double consume; logout; timeout; proxy URL redaction; Cloudflare upgrade/ping; reconnect; no JWT accepted in query; tenant broadcast isolation |
| 2. Secure HttpOnly session cookie | Session lifetime controlled server-side; no bearer token in URL. Replay depends on cookie theft and session controls | Bind server session to user/company/role and rotation state. Logout deletes/revokes the session. SameSite, Secure, HttpOnly, CSRF, origin, and subdomain policy must be explicit | Cookie is not exposed in the URL, but browser and proxy cookie handling becomes the security boundary | Browser-compatible and same-origin friendly; requires careful Cloudflare/tunnel forwarding and cross-site policy review. It changes the broader auth model because current UI stores a local-storage JWT | Larger migration from local-storage JWT/API auth. Rollback requires retaining both auth models and carefully preventing downgrade confusion | Cookie flags; same-origin and cross-origin behavior; CSRF; origin; rotation; logout; session fixation; tenant isolation; proxy forwarding; reconnect; API compatibility |
| 3. WebSocket subprotocol carrying a short-lived ticket | Use a short-lived, one-use opaque value in `Sec-WebSocket-Protocol`; never put the JWT there. Replay controls match option 1 | Bind to user/company/role/session generation and consume once. Logout invalidates the session generation | Avoids query-string URL exposure, but request headers can still be logged by infrastructure. It must not be treated as secret-free | Browser supports `new WebSocket(url, protocols)`, but every proxy/tunnel must preserve and negotiate the selected subprotocol correctly | Smaller URL migration than cookies, but requires protocol negotiation rollout and proxy validation. Rollback can return to ticket-in-query, not JWT-in-query | Header stripping/rewrite; protocol negotiation; malformed/replayed ticket; origin; tenant isolation; reconnect; Cloudflare/tunnel compatibility; log redaction |

### Recommendation

Choose option 1: authenticated API-issued, single-use WebSocket handshake tickets.

Rationale:

- It preserves the current browser-compatible WebSocket and API shape without expanding S31 into a full session-cookie migration.
- It keeps the API JWT in the existing `Authorization` header.
- It limits URL exposure to a random, one-use value with a short lifetime rather than a 30-day bearer token.
- It is easier to operate through the existing Next `/ws` rewrite and tunnel than a new cookie/subprotocol contract, while still requiring explicit proxy tests.

Required implementation constraints for a later phase:

- Use a cryptographically random opaque ticket; store only a hash.
- Bind it to the authenticated user, company, role, current session generation, intended WebSocket purpose, and server-recognized origin context.
- Consume atomically before or during upgrade; reject reuse and concurrent reuse.
- Set a 30–60 second TTL and never accept an API JWT as the ticket.
- Redact the ticket query parameter at the application, proxy, tunnel, and access-log layers.
- Add explicit allowed-origin validation; do not retain `CheckOrigin: true`.
- Ensure logout/session revocation invalidates outstanding tickets and closes or rejects subsequent WebSocket use.
- Add an emergency kill switch that disables WebSocket chat without activating the old JWT URL path.

No option was implemented in S31.

## Workstream B — disposable database decision and test plan

### Provisioning decision

Do not write to `mindvault_connected_os_test`. It is incomplete and its disposable lifecycle is not verified.

Provision a new database through an approved local test setup in a separately bounded action. Before the first write, verify and record only non-secret identity metadata:

- database name and server identity;
- owner and connection role;
- database is not `mindvault`, `route_blitzer`, or another shared/client database;
- database name is unique to this run;
- owner is a dedicated non-production test role;
- no active application or production process points at it;
- reset/drop authority and cleanup owner are known.

The setup must be disposable and isolated. No real Twin Cities Solaris user, real email address, password, token, recording, transcript, visit, home, appointment, media, map, or operational Route Blitzer row may be inserted.

### Migration and fixture plan

1. Create the disposable database using the approved local PostgreSQL process.
2. Reconcile the repository’s split migration locations and apply the documented deterministic base chain, including the Field Sales migrations through `043_twin_cities_solaris_scope_correction.sql`. Do not assume the README’s automatic-startup statement is true until code and execution prove it.
3. Prefer a synthetic tenant fixture with generated UUIDs and synthetic names. Adapt the integration test to receive fixture IDs rather than searching for a real email or hardcoded owner identity.
4. Seed only the minimum schema and controlled Field Sales records needed for authorization and read-model tests. The Route Blitzer source remains unavailable; fixture rows must not masquerade as an authenticated Route Blitzer source.
5. Run the test suite with `MINDVAULT_INTEGRATION_DATABASE_URL` pointing only to the verified disposable database. Do not print the URL.
6. For any separately approved mutation test, wrap the mutation in a transaction, assert the expected state inside the transaction, roll back, and verify no persistent residue. Destructive cleanup must be an explicit disposable-database operation, never a shared-database cleanup.
7. Drop the database and verify it no longer appears in local database discovery. Record cleanup status without printing credentials.

### Required coverage before rerunning S30

- missing, malformed, expired, wrong-algorithm, and valid JWT behavior;
- owner/admin/manager access versus representative denial;
- cross-tenant member and source mapping rejection;
- browser query values cannot select tenant, workspace, team, source version, source URL, or identity;
- unavailable source produces no options, impact, or fixture fallback;
- rejected, stale, pending, correction, and conflict states do not aggregate incorrectly;
- local disposition cannot execute a Route Blitzer action;
- setter attribution and closer handoff identity remain intact;
- approved test mutations roll back and leave no persistent residue;
- database cleanup succeeds.

No database-backed test was run in S31 because the only discovered candidate failed the schema-complete and lifecycle checks.

## Workstream C — repository and test-health recommendation

### Go utilities

The clean layout is:

- `server/cmd/reset-pass/main.go`
- `server/cmd/clear-tasks/main.go`

Each should be a deliberately invoked command, not part of the root `server` package. Add command-level tests for argument validation and environment safety, but do not execute either destructive utility against a shared database as part of S31.

The utility cleanup belongs in a separate maintenance change because it touches operational tooling and secret/destructive behavior. After that change:

- `go test ./...` must be rerun;
- `go vet ./...` should be run;
- `go build ./cmd/server` and each utility command should build independently;
- each utility should document safe invocation and rollback/restore expectations.

### Verification observations

- Focused Go tests: PASS for `internal/auth`, `internal/middleware`, `internal/routeblitzeradapter`, `internal/fieldsalesdecision`, `internal/handler`, and `cmd/server`.
- Focused race tests: PASS for the same Field Sales/auth/handler/adapter/server-command scope.
- Focused `go vet`: PASS.
- `go build ./cmd/server`: PASS.
- Full `go test -count=1 ./...`: FAIL only at the duplicate root `main` declarations; all listed relevant internal packages passed.
- UI TypeScript: PASS with `npx tsc --noEmit`.
- UI production build: FAIL at static prerendering with the provider/auth `useContext` error described in S31-005.
- Route Blitzer `pnpm run typecheck`: PASS.
- Route Blitzer `pnpm run build`: PASS. Existing warnings include unresolved source-map locations, a large minified chunk, and stale Browserslist data; the command still exited successfully.
- Tracked whitespace checks: PASS in both repositories.
- New-file whitespace checks: FAIL on the pre-existing files listed in S31-006.
- Current repository statuses were captured before and after verification; unrelated dirty work remains preserved.

Browser QA against a current isolated UI build was not run because the current MindVault production build failed. The S30 browser result remains historical evidence for the prior successful build and must not be relabeled as a current S31 pass.

## Workstream D — connector readiness recommendation

The connector should remain unavailable after S31.

Before any activation, a separately reviewed design must provide all of the following:

- service-to-service authentication with secrets in an approved secret store; no representative browser token;
- server-owned source allowlist and source-version selection;
- canonical company/member/workspace/team mapping with cross-tenant rejection;
- least privilege and role enforcement;
- health state, freshness, retry policy, and last-successful-sync state;
- idempotency key based on source system, source record, and metric/event identity;
- correction/replay behavior that replaces rather than double-counts and rejects stale corrections;
- observations for rejected tenant/authorization attempts without leaking sensitive data;
- setter attribution and closer handoff preservation through closed-won state;
- server-built authoritative deep links; no browser-supplied source URL;
- privacy, recording consent, retention, and audit review;
- kill switch, degraded/unavailable state, and reversible rollback;
- isolated acceptance fixtures and failure-injection tests for timeout, stale source, duplicate delivery, correction, tenant mismatch, authorization mismatch, and partial sync.

The adapter must never copy Route Blitzer operational tables, maps, homes, visits, recordings, transcripts, appointment notes, or media into MindVault. It should provide normalized source-linked facts only. No temporary authenticated fixture fallback is acceptable.

## Verification log

Commands actually run in S31:

- `go test ./internal/auth ./internal/middleware ./internal/routeblitzeradapter ./internal/fieldsalesdecision ./internal/handler ./cmd/server` — PASS.
- `go test -race ./internal/auth ./internal/middleware ./internal/routeblitzeradapter ./internal/fieldsalesdecision ./internal/handler ./cmd/server` — PASS.
- `go vet ./internal/auth ./internal/middleware ./internal/routeblitzeradapter ./internal/fieldsalesdecision ./internal/handler ./cmd/server` — PASS.
- `go build ./cmd/server` — PASS.
- `go test -count=1 ./...` — FAIL at duplicate root `main`; relevant internal packages PASS.
- `npx tsc --noEmit` in `ui` — PASS.
- `npm run build` in `ui` — FAIL during static prerendering with `useContext` null.
- Focused S23–S29 UI model suite compiled and ran — 30 PASS, 0 FAIL, 0 skipped.
- `pnpm run typecheck` in Route Blitzer — PASS.
- `pnpm run build` in Route Blitzer — PASS with warnings.
- `git diff --check` in both repositories — PASS.
- New-file whitespace checks in both repositories — FAIL on the pre-existing files listed above.
- PostgreSQL discovery and `mindvault_connected_os_test` schema inspection — read-only PASS for discovery; provisioning/schema-complete gate BLOCKED.
- Browser QA — BLOCKED for the current source because the current MindVault build did not complete.

No skipped, blocked, or environment-failed test is counted as a pass.

## Production-readiness status

**NOT READY for production deployment.**

This status is stricter than “the focused code tests pass.” The unresolved production blockers are:

1. no reviewed/authenticated Route Blitzer connector;
2. legacy WebSocket JWT URL authentication and unrestricted origin check;
3. no verified disposable schema-complete database for authorization/mutation coverage;
4. full Go repository test failure from root utilities;
5. current MindVault UI production build failure in the dirty auth/provider migration;
6. unresolved utility secret/destructive-operation safety review.

S31 is not deployment authorization.

## Rollback and safety notes

- No S31 deployment occurred; no rollback was required.
- Keep `UnavailableSourceClient` as the connector kill state.
- If a future WebSocket ticket rollout fails, disable chat or route it to a safe unavailable state; do not silently restore long-lived JWTs in URLs.
- Any future database setup must be disposable, identity-verified before write, transaction-tested, and destroyed afterward.
- Any future production rollout requires a clean merged checkout, artifact digest, identified recovery owner, reversible rollout, and a new explicit production authorization.
- Preserve all unrelated dirty work in both repositories.

## Actions required before rerunning S30

1. Approve and implement the WebSocket handshake-ticket design, including origin validation, URL/log redaction, single-use/replay tests, logout/revocation tests, and tunnel/proxy tests.
2. Fix or isolate the current Clerk/root-provider UI build failure in a separate focused maintenance change; rerun `npx tsc --noEmit`, production build, and isolated desktop/mobile browser QA.
3. Provision a newly verified disposable database through an explicit S31 database action boundary; apply a deterministic schema chain; replace the real-identity-shaped fixture lookup with synthetic fixture IDs; run the full authorization and rollback test plan; destroy the database.
4. Move `reset_pass.go` and `clear_tasks.go` into separate command directories and remove hardcoded secret/destructive behavior; rerun full Go tests and vet.
5. Resolve the new-file whitespace findings in a separate cleanup or document an approved Markdown hard-break exception.
6. Keep the Route Blitzer connector unavailable until the service-to-service design, privacy review, failure injection, and isolated acceptance suite are approved.
7. Update the next session prompt from the verified results. Do not start realtime COS chat implementation or production deployment in the next bounded phase.

## Stop condition

S31 stops after this report and the handoff update. It produced hardening recommendations and bounded verification evidence; it did not deploy, activate a connector, mutate a shared database, or begin realtime COS chat.
