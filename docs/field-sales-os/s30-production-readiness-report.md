# S30 Field Sales OS Production-Readiness Gate

Date: 2026-08-18
Authorization: JB explicitly approved S29 and authorized S30 in-session.
Decision: NOT READY for a separately authorized production deployment.
Scope: review and verification only; no deployment authorization was granted or exercised.

## Executive decision

S29 remains accepted as an isolated representative preview. S30 confirms that the decision model, source boundary, role boundary, and preview behavior are coherent, but production readiness is not established because the authenticated Route Blitzer connector is still unavailable, the database-backed isolated verification environment is not provisioned, the legacy WebSocket path still puts JWTs in query strings, and the full Go repository test is blocked by unrelated duplicate root `main` functions.

No production replacement, connector activation, database migration, production database write, Route Blitzer request, shared ingress change, public URL change, credential use, commit, push, reset, rebase, or stash occurred.

## Findings

### S30-001 — BLOCKER — authenticated Route Blitzer connector is not production-ready

Owner: platform integration / CTO

The S27 adapter currently uses `UnavailableSourceClient`. The S28 handler correctly fails closed with `unavailable_source` and does not substitute representative fixtures, but there is no active service-to-service Route Blitzer client, verified source health/sync, production source allowlist deployment, retry/replay transport, or connector credential design exercised in S30.

Evidence:

- `/root/business/mindvault-platform/server/internal/handler/sales_route_blitzer_adapter.go` explicitly states the source client is not installed and returns unavailable status.
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/adapter.go` returns `ErrSourceUnavailable` through `UnavailableSourceClient`.
- Authenticated decision responses remain recommendation-free when the source is unavailable.

Disposition: keep the source unavailable. Do not activate a connector as part of this gate. A future connector requires a separately reviewed service-to-service authentication design, allowlist, health/freshness contract, correction/replay behavior, privacy review, and isolated acceptance tests.

### S30-002 — HIGH — legacy WebSocket authentication exposes JWTs in query strings

Owner: platform auth / CTO

The existing chat WebSocket path authenticates using `/ws?token=...` in `ui/lib/api.ts` and `server/internal/handler/chat.go`. Query-string credentials can enter browser history, referrer metadata, proxy/access logs, screenshots, and copied URLs. This violates the S30 requirement to avoid secret-bearing client artifacts.

The general API middleware was hardened during S30 so API routes no longer accept query-string tokens, and JWT validation now accepts only the issued HS256 algorithm. Regression tests cover both changes. The WebSocket path remains a separate unresolved legacy issue and must move to a short-lived handshake ticket, secure cookie/session, or another reviewed transport before production.

Disposition: production blocked until the WebSocket auth design is replaced and tested. This does not activate or redesign COS chat during S30.

### S30-003 — HIGH — isolated database verification environment is not provisioned

Owner: platform operations / CTO

Read-only inspection found the local PostgreSQL database `mindvault_connected_os_test`. It contains base `companies`, `company_members`, and `users` tables but not the Field Sales OS tables or the controlled June Bug fixture row expected by the integration test. The database-backed test was run against that isolated database without writes and stopped at the controlled fixture lookup with `no rows in result set`.

No migration, seed, fixture insertion, or canonical/shared database access was performed. The existing test itself skips when `MINDVAULT_INTEGRATION_DATABASE_URL` is absent; S30 supplied the isolated test URL through the command environment only.

Disposition: provision a disposable, isolated, schema-complete test database through an approved test setup process, then rerun authorization, tenant-isolation, and mutation tests. Do not use `mindvault`, Route Blitzer, or any canonical/shared database for this purpose.

### S30-004 — MEDIUM — full repository Go test remains blocked by duplicate root programs

Owner: platform maintenance / CTO

`go test ./...` still fails before the full root package can build because both `server/reset_pass.go` and `server/clear_tasks.go` declare `main`. All relevant Field Sales OS internal packages pass, but the repository-wide result cannot be reported as green.

Disposition: isolate utility programs into separate commands or apply an owner-approved repository cleanup in a later focused maintenance change. No unrelated cleanup was performed during S30.

## Security and authorization result

PASS:

- Missing, malformed, and expired JWTs return 401 on both Field Sales API paths in middleware tests.
- Representative access to COS briefs returns 403.
- Owner/admin/manager role boundary is enforced by the decision handler and decision context validation.
- Cross-tenant mapping returns 403 with no decision briefs.
- Invalid source/workspace query values do not select a browser-controlled source; server-owned source version and identity mapping remain authoritative.
- Unknown or missing configured source versions fail closed.
- Absolute client-supplied deep-link URLs are rejected by adapter tests.
- Rejected, stale, pending, correction, and unavailable source states are preserved or fail closed.
- API query-string JWT fallback was removed during S30.
- JWT algorithm validation was narrowed to HS256, the algorithm issued by this service.

REMAINING BLOCKER:

- WebSocket chat still uses a query-string token and requires a separately designed secure handshake before production.

## Connector and data boundary result

The current connector decision is: **remain unavailable**.

The reviewed boundary remains correct:

- Route Blitzer owns operational territories, campaigns, homes, visits, appointments, media, recordings, source transcripts, and field execution.
- MindVault consumes normalized source-linked facts and owns decision explanation, governed content, coaching, training, and human review.
- The adapter model carries source references and does not copy media, maps, homes, visits, or operational workflow tables.
- Setter attribution and closer handoff identity remain represented in normalized types and decision claims.
- Unsupported product-interest dimensions remain unavailable rather than becoming zero.

## Mutation and rollback result

PASS for non-mutation behavior:

- S29 local dispositions are pure preview transformations.
- S28 decision handler has no disposition write or option execution route.
- No campaign, territory, staffing, assignment, appointment, content, coaching, advancement, or Route Blitzer mutation was executed.
- No database write was performed during S30.

NOT EXECUTED:

- Database-backed mutation and authorization tests could not complete because the isolated database lacks the required migrated schema and controlled fixtures.

Rollback status:

- No deployment occurred, so no rollback was required.
- Any future production deployment must use a clean merged checkout, an artifact digest, an identified recovery owner, a reversible rollout, and a separately authorized deployment decision.

## Verification evidence

UI:

- `npx tsc --noEmit`: PASS.
- `pnpm run build`: PASS; `/field-sales-preview` exported at 55.2 kB / 161 kB first load.
- Existing build warnings remain in `app/dashboard/voices/page.tsx`, `lib/auth-context.tsx`, and the static-export rewrite warning.

Go:

- Focused S27/S28/S30 tests: PASS.
- Focused race tests for auth, adapter, decision, handler, middleware, and server command packages: PASS.
- Focused `go vet`: PASS.
- `go build ./cmd/server`: PASS.
- Full `go test ./...`: FAILS only at the pre-existing duplicate root `main` declarations described in S30-004; relevant internal packages pass.
- Isolated database integration test: EXECUTED read-only against `mindvault_connected_os_test`; BLOCKED by missing controlled June Bug fixture/schema state before mutation coverage could run.

Browser:

- Dev-server QA URL: `http://127.0.0.1:3000/field-sales-preview/`.
- Desktop and mobile Chief of Staff QA: PASS.
- Four decision families: PASS.
- Growth product/geography detail, periods, probability/range, source identity, non-causal wording, and approval boundary: PASS.
- Local disposition, reset, authenticated-unavailable mode, and no-fixture-fallback behavior: PASS.
- Pending, stale, correction-replayed, conflicted, deferred, and empty states: PASS.
- Manager/representative privacy boundary: PASS.
- Mobile drawer, bottom navigation, and no horizontal overflow: PASS.
- Browser console/page errors: 0.

Screenshots:

- `/tmp/s30-owner-chief-of-staff-desktop.png` — 1425 × 2273 RGB.
- `/tmp/s30-owner-chief-of-staff-mobile.png` — 390 × 4469 RGB.
- `/tmp/s30-representative-privacy-mobile.png` — 390 × 5096 RGB.

Machine-readable browser result:

- `/root/projects/route-blitzer/docs/field-sales-os/s30-browser-qa.json`
- live output: `/tmp/s30-browser-qa.json`

## Recommendation

**Not ready for production deployment.**

S29 should remain accepted as a representative preview. Before any production deployment decision, the owners must:

1. resolve the secure WebSocket authentication design;
2. decide whether and how to build the authenticated Route Blitzer service connector;
3. provision a disposable schema-complete isolated integration database and run authorization/mutation tests;
4. resolve or explicitly isolate the duplicate root Go utility programs;
5. rerun the S30 gate and obtain a new explicit production deployment authorization if the gate becomes green.

A future realtime COS chat phase should not begin as a production connector or action system. It should first reuse the S29 decision brief contract in a read-only conversational surface, with secure authentication and explicit owner approval boundaries preserved.

S30 stops here. This report is not permission to deploy production.
