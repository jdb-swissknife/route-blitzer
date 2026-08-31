# S50 Security, Privacy, and Owner Review

Review time: 2026-08-24T21:12:34Z
Review scope: S50 Route Blitzer -> MindVault read-only connector, normalized read model, deterministic owner-analysis seam
Review authorization: JB authorized this review as the next S50 gate. This authorization does not authorize pilot activation, production deployment, live credentials, or broader rollout.

## Decision

Status: CONDITIONAL PASS FOR ISOLATED SYNTHETIC ACCEPTANCE; NOT APPROVED FOR ERICA PILOT OR PRODUCTION ACTIVATION

The S50 implementation is suitable to retain as an isolated-test-only connector and review artifact. The evidence demonstrates a real disposable HTTP path with synthetic data and a fail-closed design. The production/Erica gate remains closed because transport hardening, operational controls, exact live mapping approval, audit/retention, and deployed-environment verification are not complete.

No live connector was enabled by this review. No production/shared database, credential, tunnel, DNS record, stable hostname, or live Route Blitzer service was changed.

## Evidence executed

1. Disposable cross-repository S50 acceptance:
   - Command: `/root/projects/route-blitzer/scripts/s50/run-e2e.sh`
   - Result: PASS
   - Real Route Blitzer HTTP endpoints, real MindVault client, normalized read model, deterministic analysis, role enforcement, failure cases, and kill switch were exercised.
   - Synthetic disposable database: `s50_route_blitzer_e2e_20260824_211033_10084`
   - Cleanup: verified dropped
   - Temporary API process: stopped
   - Connector state after test: disabled outside test
   - The result is recorded in `/tmp/s50-route-blitzer-e2e-result.json`.

2. Focused Route Blitzer connector tests:
   - Command: `NODE_ENV=test SESSION_SECRET='s50-focused-test-secret' pnpm exec tsx --test tests/mindvault-integration-auth.test.ts tests/mindvault-integration-contract.test.ts tests/mindvault-integration-golden.test.ts tests/mindvault-knowledge-transfer.test.ts`
   - Result: 17 passed, 0 failed, 0 cancelled.

3. MindVault focused tests:
   - Command: `go test -count=1 ./internal/routeblitzeradapter ./internal/fieldsalesdecision ./internal/handler`
   - Result: PASS for all three packages.

4. Static checks:
   - `go vet ./internal/routeblitzeradapter ./internal/fieldsalesdecision ./internal/handler`: PASS.
   - `pnpm --filter @workspace/api-server run typecheck`: PASS.
   - `git diff --check` in both repositories: PASS.

5. Post-test state:
   - Port 18099 was not listening.
   - No S50 disposable databases remained.
   - The temporary S50 process was stopped.

The broad `pnpm --filter @workspace/api-server test` suite was not treated as an S50 gate. In the already-dirty repository it encountered missing normal test environment/schema prerequisites (`SESSION_SECRET`, missing relations, and unrelated test setup failures); the focused S50 tests and the disposable cross-repository harness are the relevant evidence for this review.

## Controls verified

### Authorization and tenant scope

- Connector configuration is server-owned and fail-closed when absent.
- Credentials are bearer tokens matched against SHA-256 hashes using timing-safe comparison; raw bearer values are not placed in the configuration JSON.
- Active, revoked, and expired integration states are handled.
- Snapshot and health scopes are separate; the focused acceptance exercised wrong-scope rejection.
- Workspace, team, and membership scope come from server configuration, not browser selectors.
- Browser-supplied workspace/team/member/source/version selectors are rejected.
- Cross-team, unmapped-member, and unsafe mapping cases are rejected.
- MindVault decision briefs are owner/admin/manager-only; representative access receives 403.
- The MindVault request context is derived from the authenticated session and server-owned mapping.

### Data minimization and privacy

- The frozen S50 contract excludes addresses, homeowner contact data, home records, maps, geometry, media, recordings, transcripts, notes, and credentials.
- The harness recursively checked that the snapshot did not contain contact names/phones, addresses, notes, password hashes, credential hashes, transcripts, recordings, or geometry.
- Member facts use typed Route Blitzer membership/user references and do not copy display names or email addresses.
- MindVault consumes normalized facts and source links rather than copying Route Blitzer operational tables.
- There is no Route Blitzer write endpoint or MindVault owner-disposition write in S50.
- No automatic campaign, route, appointment, staffing, coaching, content, or advancement action exists in the exercised path.

### Integrity and fail-closed behavior

- Unknown JSON fields, malformed JSON, trailing JSON, oversized responses, non-2xx responses, timeouts, wrong contract/source versions, stale watermarks, partial snapshots, invalid references, invalid correction identities, and invalid handoff states were exercised or covered by focused tests.
- Complete versus partial snapshots are explicit; partial/cursor-incomplete snapshots are rejected from ready analysis.
- Source links are generated from a server-owned base URL and relative server paths; alternate hosts and traversal are rejected by the exercised contract.
- Positive correction revisions, replay deduplication, newer correction replacement, and stale correction rejection are covered.
- The connector is GET-only and the feature flag kill switch returns unavailable when disabled.
- The decision result explicitly carries no automatic execution.

## Findings that keep the production gate closed

### S50-SEC-001 — MindVault transport endpoint is not pinned to approved HTTPS

Severity: HIGH / release blocker for production

`NewRouteBlitzerFieldSalesClientFromEnvironment` accepts `MINDVAULT_ROUTE_BLITZER_CONNECTOR_URL` as a non-empty string but does not validate its scheme, host, embedded credentials, or redirect behavior before constructing the HTTP client. The production boundary requires an approved HTTPS endpoint; local HTTP is appropriate only for the disposable harness.

The client also uses the default Go HTTP redirect behavior. Redirect handling is not explicitly disabled or constrained to the approved origin. A production deployment must not allow a source server or intermediary to redirect a bearer-bearing request to an unapproved or downgraded destination.

Required closure:

- parse and validate the connector URL at configuration load;
- require HTTPS for non-loopback deployments and reject embedded credentials;
- pin redirects to the approved origin, or disable redirects and reject every redirect response;
- add tests for HTTP downgrade, alternate-host redirect, malformed URL, and credential-bearing URL;
- record the approved hostname, certificate/termination boundary, and proxy behavior in deployment review.

### S50-SEC-002 — No connector rate-limit or abuse-control evidence

Severity: HIGH / release blocker for production

The S50 endpoint performs potentially expensive scoped database reads and the MindVault client can request up to 500 facts per collection. The review found no connector-specific rate limiting, concurrency cap, or owner-visible abuse alerting in the S50 path.

Required closure:

- owner-approved per-integration rate and concurrency limits;
- bounded request timeout and database workload protection in the deployed topology;
- 401/403/5xx and response-size monitoring without logging bearer values or sensitive payloads;
- documented handling for repeated invalid credentials and suspected token compromise.

### S50-PRIV-001 — Durable access audit and retention policy is not demonstrated

Severity: HIGH / release blocker for production

The Route Blitzer authorization middleware logs only correlation metadata (`integrationId`, request ID, and scope), which is appropriately non-secret, but the review found no durable, owner-approved access audit record or retention/incident policy for connector reads. The existing `audit_ref` is configuration metadata, not proof of an audit event stream.

Required closure:

- record each approved connector read with integration ID, scoped workspace/team/member mapping reference, endpoint, request ID, result class, and timestamp;
- explicitly exclude bearer values, hashes, contact data, notes, media, and full payloads;
- define retention, access control, rotation, export, and incident-response ownership;
- verify proxy, application, database, and browser logs do not retain sensitive payloads or authorization headers;
- add a read-back audit verification in the deployed isolated environment.

### S50-PRIV-002 — No-store response policy is not explicit

Severity: MEDIUM/HIGH / release blocker for production

The reviewed connector and read-model handlers do not explicitly set `Cache-Control: no-store` for authenticated analytical responses. Authorization normally reduces intermediary caching risk, but this should not rely on proxy defaults for tenant-scoped performance and attribution data.

Required closure:

- set `Cache-Control: no-store` on connector capabilities, health, snapshot, read-model, and decision-brief responses;
- verify the approved proxy/tunnel does not cache or log response bodies;
- verify browser storage and screenshots contain no sensitive fields under the actual deployment topology.

### S50-OWN-001 — Exact live Erica mapping and field allowlist remain unapproved

Severity: HIGH / owner gate

The implementation supports server-owned workspace/team/member mappings, but no live Erica mapping was supplied or approved in this review. The synthetic run used four synthetic members, including manager, setter, closer, and paused identities. That proves the mechanism, not the correctness of the intended individual pilot mapping.

Required closure:

- owner records exactly one approved workspace and team;
- owner records the exact approved Erica Route Blitzer membership reference and MindVault member/company mapping;
- privacy/security review verifies that every returned fact is necessary for the individual pilot;
- verify no second workspace, team, member, source URL, or source version can be selected by browser input;
- record explicit owner acceptance of the one-workspace/one-team/one-member boundary.

### S50-OPS-001 — Production transport and authenticated browser QA are not exercised

Severity: MEDIUM / release blocker for production

The S50 browser evidence used CDP-intercepted synthetic authenticated GET responses. The real HTTP/client/handler path passed separately, but the deployed isolated MindVault/Route Blitzer topology was not tested with real authenticated browser requests.

Required closure:

- deploy only to an isolated, owner-approved pilot environment;
- run authenticated browser QA against that deployment;
- verify role denial, source-link host, cache behavior, proxy logs, browser storage, timeout behavior, and kill switch;
- perform a separate rollback drill and read back the disabled state.

### S50-DATA-001 — v1 has no continuation implementation

Severity: MEDIUM / operational gate

The v1 contract deliberately rejects partial snapshots and has no cursor/changes endpoint. The current bounded request is at most 15 days per current/comparison window and 500 items per collection. This is safe for the synthetic run but is not a general production-volume design.

Required closure:

- prove the authorized Erica window stays below every collection limit with monitoring, or
- implement and test continuation/changes semantics before the window can exceed the bound.

### S50-OPS-002 — Canonical production build still has an unrelated lint blocker

Severity: MEDIUM / release hygiene

The S50 report records that the normal `NODE_ENV=production npm run build` path stopped on two pre-existing unused imports in `ui/app/field-sales-preview/regional-adoption-section.tsx`. The no-lint production build and TypeScript/static export passed, but the canonical build has not been rerun cleanly.

Required closure: remove or otherwise separately resolve the unrelated lint errors and rerun the normal build without `--no-lint`.

### S50-SEC-003 — Secret lifecycle is configuration-only

Severity: MEDIUM / production operations

The configuration supports active/revoked/expired records and the kill switch, but owner-managed production secret generation, secure storage, rotation, overlap/revocation procedure, and recovery have not been exercised or documented as an operational runbook.

Required closure: owner-controlled secret issuance, storage, rotation, revocation, rate-limit response, and incident recovery with no secret committed to either repository.

## Owner decision record

The review authorization is consumed and the review is complete. The resulting owner-facing decision is:

- retain S50 as an isolated synthetic acceptance artifact;
- keep the Route Blitzer connector disabled outside disposable tests;
- do not activate an Erica-only pilot yet;
- do not deploy production credentials or a live source URL yet;
- remediate S50-SEC-001, S50-SEC-002, S50-PRIV-001, S50-PRIV-002, S50-OWN-001, and S50-OPS-001 before requesting a pilot activation decision;
- treat S50-DATA-001, S50-OPS-002, and S50-SEC-003 as explicit pre-production gates;
- require a separate owner authorization for remediation/deployment/pilot activation if that work changes external or live state.

## Files reviewed

- `/root/projects/route-blitzer/docs/field-sales-os/s50-route-blitzer-e2e-operational-analysis-report.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s50-connector-contract-v1.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-erica-pilot-config.md`
- `/root/projects/route-blitzer/scripts/s50/run-e2e.sh`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/mindvault-connector.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/middlewares/mindvault-integration-auth.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/mindvault-integration.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/mindvault-connector-contract.ts`
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/adapter.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_route_blitzer_adapter.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_field_decision.go`
- `/root/business/mindvault-platform/server/internal/handler/s50_route_blitzer_http_test.go`
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/s50_http_integration_test.go`
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/client_test.go`

This document records a review decision and does not itself authorize any live activation.

## Authorized remediation follow-up — 2026-08-24

JB separately authorized technical remediation of the review blockers and then authorized isolated deployment/deployed QA. The implementation and disposable acceptance evidence are recorded in `/root/projects/route-blitzer/docs/field-sales-os/s50-security-privacy-remediation.md`; deployed QA is recorded in `/root/projects/route-blitzer/docs/field-sales-os/s50-isolated-deployment-qa.md`.

Remediated and re-tested in the isolated path:

- S50-SEC-001 transport endpoint validation and redirect rejection;
- S50-SEC-002 server-owned rate/concurrency backstop and bounded abuse logging;
- S50-PRIV-001 minimized durable connector access-audit table, write path, migration, and disposable read-back;
- S50-PRIV-002 explicit no-store headers on Route Blitzer connector and MindVault read-model/decision responses;
- S50-OPS-002 unrelated canonical MindVault UI lint imports.

Disabled/synthetic isolated deployment and authenticated browser QA also passed. No live source request was made; the live Erica mapping, approved HTTPS endpoint/proxy boundary, and live-data activation decision remain open.

The original review decision remains unchanged for live activation. Exact live Erica mapping/field allowlist approval, live-source deployed browser QA, approved proxy/tunnel behavior, audit retention and incident ownership, owner-managed secret lifecycle, live volume/continuation proof, and pilot/production authorization remain open. No live credential, source URL, pilot, shared database, DNS, tunnel, or service was changed by remediation.
