# Session 32 Prompt — Route Blitzer Field Sales Connector Implementation

Use this prompt for the bounded implementation phase after S31. JB has directed that the recommended Route Blitzer connection be implemented. Erica is the named first individual pilot after the implementation passes all technical, security, privacy, and isolated acceptance gates.

This prompt is for implementation and verification. It is not automatic production-deployment authorization, credential authorization, or broad-team rollout authorization.

## Mission

Implement a secure, read-only, server-to-server Route Blitzer Field Sales Connector v1 for the MindVault Field Sales OS.

The connector must give MindVault dependable access to normalized field-sales facts while preserving Route Blitzer as the operational system of record.

The connector must support field-sales realities:

- representatives may be mobile and intermittently connected;
- managers need reliable current visibility into campaigns, routes, visits, appointments, and outcomes;
- setter/closer handoffs must remain attributable;
- stale, partial, unavailable, rejected, and corrected data must never look like current complete data;
- the rep must always be able to return to Route Blitzer for operational work;
- the pilot must be safe to disable without taking Route Blitzer offline.

## Required starting context

Read first:

### Route Blitzer

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s30-production-readiness-report.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s31-hardening-recommendations.md`
- `/root/projects/route-blitzer/docs/plans/2026-08-18-route-blitzer-mindvault-field-sales-connector-v1.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/artifacts/api-server/src/app.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/index.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/middlewares/local-auth.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/middlewares/agent-auth.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/agent.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/blitz-campaigns.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/home-visits.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/appointments.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/routes/job-stages.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/blitz-campaigns.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/blitz-campaign-routes.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/index.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/workspaces.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/teams.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/team-memberships.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/blitz-campaigns.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/blitz-campaign-targets.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/appointments.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/deals.ts`

### MindVault

- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/adapter.go`
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/adapter_test.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_route_blitzer_adapter.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement.go`
- `/root/business/mindvault-platform/server/internal/handler/sales_advancement_integration_test.go`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/`
- `/root/business/mindvault-platform/server/internal/auth/`
- `/root/business/mindvault-platform/server/internal/middleware/`
- `/root/business/mindvault-platform/server/cmd/server/main.go`
- `/root/business/mindvault-platform/ui/lib/api.ts`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/`

Re-check both repositories before editing:

```text
git status --short --branch
git branch --show-current
```

Preserve all unrelated dirty work. Do not commit, push, pull, reset, rebase, stash, or rewrite unrelated changes.

## Hard authorization and safety boundaries

- JB authorized this bounded implementation prompt by directing the work to proceed.
- This prompt does not authorize production deployment, production replacement, tunnel changes, or broad team rollout.
- Do not request, read, print, store, copy, or expose real passwords, cookies, JWTs, bearer credentials, integration secrets, database URLs, or production session artifacts.
- Use synthetic test credentials and placeholders only in fixtures and documentation.
- If a real secret must be installed for a later owner-controlled environment, stop at the configuration boundary and have the authorized human perform that step outside the code changes.
- Never include secret values in reports, test output, screenshots, logs, commits, or session summaries. Replace any encountered value with `[REDACTED]`.
- Do not use representative browser cookies, rep passwords, `rb_session`, Clerk credentials, or the existing global `AGENT_API_KEY` as the connector credential.
- Do not connect to `mindvault`, `route_blitzer`, a production database, or a shared client database for testing.
- Any database write must target a newly verified disposable database and must be explicitly bounded, synthetic, reversible, and cleaned up.
- Keep `UnavailableSourceClient` as the default and kill state until all activation gates pass.
- Do not copy Route Blitzer operational tables, media, recordings, transcripts, maps, homes, full visit rows, homeowner contact data, or appointment notes into MindVault.
- Do not create a second route editor, map, home database, appointment editor, campaign editor, or operational workflow in MindVault.
- Do not implement WebSocket chat, a recurring worker, autonomous Chief of Staff actions, notifications, or production sync scheduling in this session.
- Do not activate a connector against a live workspace during implementation.

## Product boundary

Route Blitzer remains authoritative for:

- workspace, team, membership, and rep status;
- campaigns, territories, zones, neighborhoods, routes, and homes;
- door visits and outcomes;
- callbacks and appointments;
- setter/closer handoffs;
- deals and job stages;
- operational records, maps, media, recordings, transcripts, and notes.

MindVault consumes normalized, source-linked facts for:

- manager reporting;
- rep scorecards and field-day summaries;
- campaign pace and capacity analysis;
- setter-to-closer handoff analysis;
- coaching and governed playbook context;
- Chief of Staff decision support with explicit freshness and source state.

MindVault must send the user back to Route Blitzer for operational actions through server-built authoritative links.

## Target architecture

```text
Erica or another authorized field-sales user
              |
              | normal MindVault authentication
              v
MindVault Field Sales OS
              |
              | server-to-server HTTPS only
              | dedicated scoped integration credential
              v
Route Blitzer Field Sales Connector API
              |
              | server-owned workspace/team authorization
              v
Route Blitzer canonical operational data
```

The first implementation is pull-based and read-only. It should support explicit manager/test-triggered reads. Do not add a recurring sync worker in this session.

## Workstream A — Route Blitzer integration authentication

Add a dedicated integration-auth boundary in Route Blitzer. Inspect the existing schema and migration conventions before choosing the exact storage shape, but the implementation must provide the following properties:

- a stable integration identifier;
- a hash of the credential, never plaintext credential storage;
- active/revoked/expired state;
- server-owned workspace mapping;
- server-owned team mapping;
- explicit read-only scopes;
- created/rotated/revoked timestamps;
- last-used metadata that does not contain the credential;
- an owner or audit reference without exposing secrets.

The integration identity must not be represented as a normal rep or manager user and must not receive a browser session.

Recommended minimum scopes:

- `field_sales.snapshot:read`;
- `field_sales.health:read`.

No write scope is allowed in v1.

The credential verification middleware must:

- accept only the dedicated integration authentication mechanism;
- use constant-time comparison against a stored hash or equivalent safe verifier;
- reject missing, malformed, revoked, expired, and unknown credentials;
- derive workspace/team/member scope from server-owned configuration;
- ignore or reject browser-supplied authorization selectors;
- attach a typed integration context to the request;
- emit safe request/correlation metadata without secret values;
- enforce a bounded request time window if timestamp/signature headers are used;
- support safe rotation and revocation;
- default to disabled when integration configuration is absent.

Do not reuse `requireAgentKey` as the production connector middleware. The existing `/api/agent/*` routes and global agent key remain a separate compatibility surface.

Add focused tests for:

- valid scoped integration credential;
- missing credential;
- malformed credential;
- invalid credential;
- revoked credential;
- expired credential;
- wrong scope;
- disabled integration;
- missing workspace/team mapping;
- cross-team request rejection;
- attempted browser-supplied workspace/team/member/source override;
- log redaction;
- rotation overlap and old-credential revocation if rotation is implemented in this phase.

## Workstream B — versioned connector API

Add the following read-only, versioned endpoints under a dedicated integration namespace. Use the repository’s actual routing conventions after inspection; do not invent a second server or bypass the existing API.

```text
GET /api/integrations/mindvault/v1/capabilities
GET /api/integrations/mindvault/v1/health
GET /api/integrations/mindvault/v1/field-sales/snapshot
```

A changes/cursor endpoint may be added only if it is implemented completely and tested. Do not add a placeholder endpoint.

### Capabilities

Return:

- contract version;
- source system;
- source environment label without secret infrastructure details;
- server-owned workspace/team references suitable for correlation but not authorization;
- enabled read scopes;
- supported normalized fact types;
- explicit limitations, including no writes and no media/transcript transfer.

Do not return credentials, database identity, private user data, or operational records.

### Health

Return safe health state and freshness metadata:

- `healthy`;
- `degraded`;
- `stale`;
- `disabled`;
- `unauthorized`.

Include checked-at, source version, data-as-of, and safe detail. Do not expose stack traces, secrets, database URLs, or internal credentials.

### Snapshot

Accept only bounded reporting parameters:

- `from`;
- `to`;
- opaque cursor if implemented;
- bounded page size/limit.

Do not accept workspace, team, tenant, member, rep name, source version, source URL, or identity values as authorization inputs.

The response must be a normalized contract containing, as appropriate:

- `contract_version`;
- `source_system`;
- `source_version`;
- generated timestamp;
- data-as-of timestamp;
- completeness state;
- next cursor if implemented;
- member facts;
- campaign facts;
- route/field-day summary facts;
- visit facts;
- appointment facts;
- setter/closer attribution facts;
- deal/job-stage facts;
- authoritative source references.

Do not return full operational rows by simply serializing database tables. Build an explicit response DTO and test its field allowlist.

## Required normalized fact contract

The contract must support the field-sales chain:

```text
Rep → Visit → Appointment → Setter → Closer → Outcome → Closed Won
```

### Member facts

Use stable source IDs, never display names as identity keys:

- Route Blitzer member reference;
- mapped MindVault member reference only if a reviewed mapping exists;
- leader/manager/rep role;
- active/paused/deactivated state;
- effective membership dates where available;
- explicit unmapped/rejected state.

### Campaign facts

Include:

- campaign reference;
- status;
- reporting dates and timezone;
- approved product references;
- target doors per rep day;
- selected-member/capacity summary;
- source freshness;
- authoritative deep link.

Campaign creation, editing, activation, pausing, and completion remain Route Blitzer actions.

### Route and field-day facts

Include summaries only:

- route reference;
- campaign and territory references;
- member reference;
- route date and status;
- planned stop count;
- completion summary;
- freshness;
- authoritative deep link.

Do not copy maps, geometry, address lists, homes, or route-editor payloads.

### Visit facts

Include only approved reporting/coaching fields:

- visit reference;
- member reference;
- neighborhood/territory reference;
- observed timestamp;
- normalized outcome;
- callback/next-action timestamp where approved;
- appointment reference;
- approved product disposition;
- source state;
- correction revision;
- authoritative deep link.

Unknown or not-captured values must remain unavailable, not converted to zero, false, or negative.

Do not transfer recordings, transcripts, media, appointment notes, homeowner contact details, or full home records.

### Appointment and attribution facts

Include:

- appointment reference;
- originating visit reference;
- setter member reference;
- closer member reference;
- handoff acceptance/completeness state;
- scheduled, rescheduled, completed, no-show, lost, and closed-won state;
- source-authoritative closed-won value where approved;
- correction/replay lineage;
- observation timestamp;
- authoritative deep link.

Setter attribution must survive closer assignment and closed-won reporting.

### Deal and job-stage facts

Include only normalized lifecycle facts:

- source deal/job-stage reference;
- appointment reference;
- owner/closer reference;
- stage and transition timestamps;
- source state;
- authoritative deep link.

Do not import job documents, installation notes, media, or customer records.

## Workstream C — MindVault connector implementation

Implement a new production-shaped client behind an explicit feature flag, defaulting to unavailable:

`RouteBlitzerFieldSalesClient`

Use the existing adapter seam rather than creating a parallel integration architecture. Preserve the current `UnavailableSourceClient` behavior when:

- the feature flag is off;
- the endpoint is not configured;
- the credential is absent;
- the connector is disabled;
- authentication fails;
- the response fails validation;
- tenant/team/member mapping is unsafe;
- the source is stale or unavailable.

The client must:

1. obtain configuration only from server-side environment/secret configuration;
2. never accept a browser-supplied Route Blitzer URL, tenant, workspace, team, member, rep name, or source version;
3. send bounded date and pagination values;
4. send a correlation/request ID;
5. enforce timeout and bounded response size;
6. validate the response contract before normalization;
7. reject source-system, contract-version, workspace, team, and member mismatches;
8. preserve unavailable, stale, rejected, pending, and correction states distinctly;
9. preserve setter/closer attribution;
10. store only normalized source-linked facts and required freshness/cursor metadata;
11. build deep links from server-owned configuration;
12. never execute a Route Blitzer action;
13. fail closed on any authorization, tenant, schema, or integrity mismatch.

Add tests for:

- successful snapshot normalization;
- health normalization;
- invalid response schema;
- wrong contract version;
- wrong source system;
- cross-tenant response;
- unmapped member;
- duplicate facts;
- correction replacement;
- stale correction rejection;
- timeout;
- non-2xx response;
- malformed JSON;
- oversized response;
- unavailable-source fallback;
- feature flag off;
- no browser request can select source/team/member scope.

Do not remove or weaken existing adapter tests that prove unavailable behavior.

## Workstream D — data storage and correction semantics

Inspect the existing MindVault Field Sales tables and adapter contract before adding schema. Add only the minimum tables/columns required to store normalized source-linked facts, connector health, cursor/freshness, and correction lineage.

Every stored source observation must have a stable idempotency key based on source system, fact type, source record ID, and source revision/event identity.

Required behavior:

- duplicate delivery is an idempotent no-op;
- a newer correction replaces the current normalized observation while preserving lineage;
- an older correction cannot overwrite newer state;
- stale data is labeled and excluded from current recommendations where required;
- unavailable is not zero;
- rejected is not success;
- partial snapshots are not labeled complete;
- cross-tenant responses are rejected as a whole before persistence;
- source references remain authoritative and server-built.

If the existing schema cannot safely support this without broad migration risk, keep the connector in read-through/preview mode and document the minimum follow-up migration instead of inventing a partial persistence model.

## Workstream E — disposable integration environment

Before any database-backed integration test:

1. inspect local PostgreSQL read-only;
2. provision a newly named disposable database through the approved local process;
3. verify owner, connection role, database name, server identity, and that no application or production process points to it;
4. verify it is not `mindvault`, `route_blitzer`, or another shared database;
5. apply the deterministic migration chain required by both repositories;
6. seed synthetic workspace, team, members, campaign, route, visit, appointment, setter, closer, deal, correction, and unavailable-source fixtures;
7. do not use real names, email addresses, passwords, tokens, recordings, media, homeowner data, or production Route Blitzer rows;
8. run integration tests only against that database;
9. roll back approved mutation tests;
10. drop the database and verify cleanup.

Replace any real-identity-shaped fixture lookup with generated synthetic IDs. Do not use a hardcoded real company UUID or real email address as an integration-test contract.

If the database cannot be verified as disposable and schema-complete, stop database work and report the blocker. Do not use the existing incomplete test database for writes.

## Workstream F — field-sales UI and pilot readiness

Do not build a second operational Route Blitzer UI. Add only the minimum MindVault presentation needed to make the connector useful:

- source health and freshness indicator;
- current/stale/unavailable/rejected state treatment;
- manager summary of campaigns, routes, visits, appointments, attribution, and outcomes;
- rep-specific field-day summary scoped by authenticated identity;
- setter-to-closer handoff visibility;
- authoritative `Open in Route Blitzer` links;
- explicit disclosure when a value is unavailable, stale, corrected, or incomplete.

Every rep-specific view must derive identity from the authenticated MindVault session. Do not allow a browser query parameter to select another rep or tenant.

Preserve the existing decision-brief contract and owner-decision language. MindVault recommendations remain advisory and must not directly mutate Route Blitzer.

## Erica pilot plan

Erica is the first individual pilot after implementation. She is not authorization to roll out to the rest of the team.

### Pilot prerequisites

Before Erica receives the connector-enabled experience:

- Route Blitzer connector authentication tests pass;
- MindVault adapter and handler tests pass;
- tenant/team/member isolation tests pass;
- correction/idempotency tests pass;
- disposable database tests pass or are explicitly documented as not applicable to the tested path;
- Route Blitzer typecheck/build pass;
- MindVault focused tests, typecheck, and production build pass;
- isolated desktop/mobile QA passes;
- source health and freshness states are visible;
- kill switch has been exercised in an isolated environment;
- no secrets appear in logs or browser storage;
- Erica’s pilot identity is mapped by stable server-side identity, not by display name alone;
- pilot scope is restricted to one approved workspace/team and Erica’s member mapping.

### Pilot experience

Erica should be able to:

1. authenticate normally into MindVault;
2. see her own current field-day/route summary when the source is healthy;
3. see the exact freshness timestamp and source state;
4. open the authoritative Route Blitzer route or appointment link;
5. see setter/closer attribution accurately where applicable;
6. see unavailable or stale states without misleading totals;
7. use MindVault coaching and governed sales context without the connector being able to write operational data;
8. continue using Route Blitzer normally if MindVault or the connector is unavailable;
9. report a discrepancy with a correlation ID and source reference without exposing secrets or private data in the report.

### Pilot acceptance checklist

Record actual pass/fail results for:

- Erica can sign in without a new credential flow;
- Erica sees only her permitted team/member-scoped data;
- Erica cannot select another rep by changing a URL/query parameter;
- manager-only data is not exposed to Erica;
- current route/visit/appointment facts match the approved synthetic or explicitly authorized pilot source;
- setter/closer handoff attribution is preserved;
- stale and unavailable states are understandable;
- links return Erica to Route Blitzer without embedding credentials;
- no Route Blitzer write is possible from MindVault;
- mobile viewport is usable in field conditions;
- intermittent connector failure leaves Route Blitzer unaffected;
- disabling the feature flag returns the safe unavailable state;
- no secret-bearing browser, server, proxy, or tunnel logs are produced.

After Erica’s pilot, stop and collect owner feedback. Do not automatically add additional reps or activate a broader team rollout.

## Rollout and rollback

Use staged flags:

1. disabled/unavailable;
2. isolated synthetic environment;
3. internal owner verification;
4. Erica-only pilot;
5. explicit broader rollout authorization.

Rollback must be a configuration/feature-flag disable that returns the MindVault adapter to `UnavailableSourceClient`. Rollback must not require a Route Blitzer schema rollback, production data deletion, tunnel replacement, or restoration of browser-token authentication.

Do not restore any long-lived JWT-in-URL or representative-cookie connector path as a fallback.

## Required verification

Run commands from the actual repository manifests and report exact results:

### Route Blitzer

- `pnpm run typecheck`;
- `pnpm run build`;
- focused connector middleware/API/schema tests;
- route authorization and response-contract tests;
- duplicate/correction/idempotency tests;
- tracked and new-file whitespace checks;
- repository status before and after.

### MindVault

- focused adapter, handler, auth, middleware, and Field Sales decision tests;
- focused race tests;
- focused `go vet`;
- `go build ./cmd/server`;
- UI `npx tsc --noEmit`;
- UI production build;
- isolated browser QA only against a successful isolated build;
- full `go test -count=1 ./...`, reporting any remaining root utility blocker honestly;
- tracked and new-file whitespace checks;
- repository status before and after.

Do not report skipped, blocked, environment-failed, or historical tests as passes.

## Required deliverables

Create or update only the files necessary for the implementation. At minimum produce:

- Route Blitzer integration-auth implementation and tests;
- Route Blitzer versioned connector API and explicit DTO/contract tests;
- MindVault `RouteBlitzerFieldSalesClient` and adapter/handler integration;
- safe feature flag and unavailable fallback;
- synthetic disposable integration fixtures/tests;
- pilot configuration/documentation that identifies Erica by stable server-side mapping without exposing secrets;
- implementation report at:
  `/root/projects/route-blitzer/docs/field-sales-os/s32-connector-implementation-report.md`
- updated:
  `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

The report must include:

- exact files changed;
- architecture implemented;
- authentication and authorization behavior;
- endpoint contract;
- data/privacy boundary;
- feature-flag state;
- disposable database identity and cleanup result without credentials;
- test commands and exact pass/fail/blocked outcomes;
- Erica pilot readiness and remaining prerequisites;
- rollback procedure;
- explicit statement on whether the connector remains unavailable, is enabled only in isolated testing, or is approved for Erica-only pilot;
- explicit statement that broader rollout and production deployment require separate authorization.

## Stop conditions

Stop and report a blocker if:

- implementation requires a real credential that has not been separately supplied by an authorized human;
- workspace/team scope cannot be derived server-side;
- a response includes cross-tenant or unmapped data that cannot be rejected safely;
- the disposable database cannot be verified;
- the current dirty worktree makes a build result ambiguous;
- the connector would need to write to Route Blitzer;
- the UI would need to duplicate operational route/map/home functionality;
- a proposed fallback would reuse browser cookies or JWTs in URLs;
- production deployment, tunnel changes, or broader rollout would be required to continue.

The session is complete only when the implementation is exercised in an isolated environment, the result is documented, Erica’s pilot gate is explicit, and the connector remains safely disabled or is enabled only within the separately approved pilot boundary.
