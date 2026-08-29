# S50 Security, Privacy, and Owner-Review Remediation

Remediation time: 2026-08-24
Authorization: JB authorized remediation of the S50 review blockers. This work does not authorize an Erica pilot, production activation, live credentials, shared-data changes, DNS/tunnel changes, or deployment.
Source review: `docs/field-sales-os/s50-security-privacy-owner-review.md`

## Result

Technical remediation and disabled/synthetic isolated deployment QA are complete for the code-and-test portions of the review. The connector remains disabled outside disposable tests. The production/pilot gate remains closed because live owner mapping, approved live transport, operational ownership/retention, secret lifecycle, and volume/continuation gates still require separate review.

## Remediated controls and evidence

### S50-SEC-001 — transport endpoint and redirects

- The MindVault Go client now parses and validates its server-owned endpoint before construction.
- Non-loopback endpoints require HTTPS; loopback HTTP remains available only for disposable acceptance.
- Embedded credentials, query state, fragments, malformed URLs, and non-loopback HTTP are rejected.
- Redirects are disabled with `http.ErrUseLastResponse`; the original 3xx is rejected and bearer material is not forwarded to another host or scheme.
- Focused tests cover malformed, credential-bearing, HTTP downgrade, alternate-host redirect, loopback acceptance, and HTTPS acceptance.

### S50-SEC-002 — rate/concurrency and abuse backstop

- Each integration has explicit owner-configurable `rate_limit_per_minute` and `concurrency_limit` values in the server-owned integration JSON, with bounded defaults of 60/minute and 4 concurrent reads.
- The Route Blitzer middleware enforces a process-local rate/concurrency backstop and returns 429 with `Retry-After` without logging credentials or payloads.
- Rejected authentication/scope/rate requests emit only correlation, endpoint, status, and code metadata.
- The production deployment still needs equivalent edge/proxy enforcement and owner-visible alert routing; the in-process limiter is not presented as a multi-instance substitute.

### S50-PRIV-001 — durable minimized access audit

- Added `mindvault_connector_access_events`, with integration ID, workspace/team mapping references, endpoint, scope, request ID, result class, status, response byte count, duration, and timestamp.
- The table has no bearer, credential hash, response body, contact data, notes, media, transcript, or geometry columns.
- Authorized connector responses register a post-response durable audit write; persistence failures are logged as an operational error without logging request/response bodies.
- `scripts/s50/run-e2e.sh` applies the migration and reads the audit table back before cleanup. The acceptance verified at least four successful `s50-main` reads, scoped mapping references, request IDs/endpoints, and zero sensitive audit columns.
- Retention, access control, rotation/export, incident ownership, and proxy/application/database log review remain production-owner gates.

### S50-PRIV-002 — explicit no-store behavior

- Route Blitzer connector capabilities, health, snapshot, and auth failure responses set `Cache-Control: no-store` plus no-cache/expiry defenses.
- MindVault normalized read-model and decision-brief handlers set the same no-store policy before authorization or response generation.
- Focused handler/auth tests and the disposable HTTP acceptance re-passed the policy.
- The approved deployed proxy/tunnel, browser storage, and screenshot checks remain unexercised until an isolated deployment is separately authorized.

### S50-OPS-002 — canonical UI build lint blocker

- Removed the two unused imports (`AlertTriangle`, `Database`) from the unrelated MindVault preview file:
  `/root/business/mindvault-platform/ui/app/field-sales-preview/regional-adoption-section.tsx`
- The normal production build is re-run as part of the closeout evidence below.

## Verification executed

1. Route Blitzer API typecheck and focused connector tests:

   - `pnpm --filter @workspace/api-server run typecheck` — PASS
   - `NODE_ENV=test pnpm exec tsx --test tests/mindvault-integration-auth.test.ts tests/mindvault-integration-contract.test.ts tests/mindvault-integration-golden.test.ts tests/mindvault-knowledge-transfer.test.ts` — 18 passed, 0 failed

2. MindVault focused tests:

   - `gofmt` on changed Go files — PASS
   - `go test -count=1 ./internal/routeblitzeradapter ./internal/handler` — PASS

3. Disposable cross-repository acceptance:

   - `/root/projects/route-blitzer/scripts/s50/run-e2e.sh` — PASS
   - real Route Blitzer HTTP endpoints, database-backed synthetic reads, MindVault client normalization, role enforcement, failure cases, rate/audit/no-store controls, and kill switch exercised;
   - audit rows read back before disposal;
   - disposable database dropped and temporary API stopped;
   - connector disabled outside the test.

4. Isolated deployed QA:

   - `docs/field-sales-os/s50-isolated-deployment-qa.md` — PASS;
   - isolated MindVault/UI and Route Blitzer processes ran on ports 18180 and 18199 with separate disposable databases;
   - deployed desktop/mobile browser QA passed with zero unexpected console errors, no horizontal overflow, no fixture fallback, no redirects, and role denial;
   - connector remained disabled and no live source request was made.

## Remaining gates

- `S50-OWN-001`: owner must record and approve exactly one live Erica workspace/team/member mapping and field allowlist.
- `S50-OPS-001`: disabled/synthetic isolated deployment and authenticated browser QA passed. Live-source topology QA remains open for the approved HTTPS endpoint, production proxy/tunnel behavior, browser storage, source-link host, cache behavior, timeout, and rollback/read-back under the live mapping.
- `S50-DATA-001`: prove the approved live window stays below all collection bounds or implement/test continuation before it can exceed them.
- `S50-SEC-003`: owner-controlled secret issuance, secure storage, rotation overlap, revocation, compromise response, and recovery runbook.
- Production operations must define audit retention/access/incident ownership and edge rate-limit/alert behavior.
- The original conditional review decision remains unchanged: no Erica pilot or production activation is approved by this remediation.
