# Session 50 Prompt — Route Blitzer End-to-End Acceptance and Operational Analysis Read Model v1

Use this prompt after JB's 2026-08-24 decision to prioritize the real Route Blitzer → MindVault → owner-analysis pipeline. Fixture UX and additional Market Intelligence research may continue later as the system is tested, but they are not the priority in this bounded phase.

---

You are continuing the Field Sales OS build after the S27/S28 decision contracts and S32 connector implementation.

## Mission

Build and verify the first trustworthy end-to-end Route Blitzer operational-analysis path:

```text
synthetic Route Blitzer source records
  → real Route Blitzer connector HTTP endpoints
  → real MindVault RouteBlitzerFieldSalesClient
  → normalized tenant-safe read model
  → deterministic operational analysis inputs
  → source-linked owner decision briefs
  → authenticated read-only Field Sales OS seam
```

This is a connector-contract correction, disposable end-to-end acceptance, and operational analysis read-model phase.

It is not:

- production deployment or live connector activation;
- an Erica pilot activation;
- a broad team rollout;
- a recurring worker, scheduler, notification system, or unattended Chief of Staff agent;
- a Route Blitzer write connector;
- additional fixture UX development;
- additional Market Intelligence source research, adoption sampling, Slice C, or scenario expansion;
- a production owner-disposition write path;
- an autonomous campaign, route, staffing, territory, appointment, coaching, content, or advancement actor.

Keep the connector disabled outside a newly verified disposable synthetic environment.

## Owner decision

JB approved this priority on 2026-08-24:

- proceed with the Route Blitzer Connector End-to-End Acceptance and Operational Analysis Read Model v1;
- defer additional fixture UX and additional Market Intelligence research as primary work;
- allow fixture UX and Market Intelligence to be refined during later system testing;
- prioritize a trustworthy real-data integration and analysis output over additional representative presentation.

## Authoritative documents

Read before editing:

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-implementation-report.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-erica-pilot-config.md`
- `/root/projects/route-blitzer/docs/plans/2026-08-18-route-blitzer-mindvault-field-sales-connector-v1.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s28-field-sales-os-chief-of-staff-field-sales-decision-intelligence.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s32-route-blitzer-field-sales-connector-implementation.md`

Inspect actual current source before planning edits.

Route Blitzer:

- `artifacts/api-server/src/lib/mindvault-connector.ts`
- `artifacts/api-server/src/middlewares/mindvault-integration-auth.ts`
- `artifacts/api-server/src/routes/mindvault-integration.ts`
- `artifacts/api-server/src/routes/index.ts`
- `artifacts/api-server/tests/mindvault-integration-auth.test.ts`
- `artifacts/api-server/tests/mindvault-integration-contract.test.ts`
- relevant Drizzle schemas for workspaces, teams, memberships, campaigns, routes, visits, appointments, deals, participants, and job stages

MindVault:

- `server/internal/routeblitzeradapter/adapter.go`
- `server/internal/routeblitzeradapter/adapter_test.go`
- `server/internal/routeblitzeradapter/client_test.go`
- `server/internal/handler/sales_route_blitzer_adapter.go`
- `server/internal/fieldsalesdecision/models.go`
- `server/internal/fieldsalesdecision/adapter_input.go`
- `server/internal/fieldsalesdecision/engine.go`
- `server/internal/fieldsalesdecision/growth.go`
- `server/internal/fieldsalesdecision/decision_test.go`
- `server/internal/handler/sales_field_decision.go`
- `server/internal/handler/sales_field_decision_test.go`
- `server/cmd/server/main.go`
- `ui/app/field-sales-preview/chief-of-staff-view.tsx`
- `ui/app/field-sales-preview/reports-view.tsx`
- `ui/lib/field-sales-preview/`

## Verified starting state

On 2026-08-24, fresh focused verification returned:

- MindVault `go test -count=1 ./internal/routeblitzeradapter ./internal/fieldsalesdecision ./internal/handler`: PASS;
- Route Blitzer focused connector authentication and helper contract tests: 10 passed, 0 failed;
- all connector/source/mapping environment variables in the current shell: unset;
- the connector therefore remains disabled and fail-closed.

Do not reinterpret these focused unit results as a proven database-backed cross-repository HTTP integration.

## Mandatory repository safety

Before editing:

1. Record `git status --short --branch` in both repositories.
2. Record the current branches and HEADs.
3. Preserve all unrelated tracked and untracked work.
4. Do not pull, reset, clean, stash, rebase, switch branches, or overwrite unrelated files.
5. Do not commit or push unless separately authorized.
6. Do not use `mindvault`, `route_blitzer`, an existing client database, or any shared/canonical database for tests.
7. Do not read or print production credentials, cookies, JWTs, bearer values, passwords, database URLs, or session artifacts.
8. Use synthetic identities and credentials only.
9. Do not alter production/shared tunnels, DNS, stable hostnames, `/opt/mindvault`, or live Route Blitzer services.

The repositories are substantially dirty. Limit edits to the exact connector, analysis, test, and bounded UI seam paths required for this phase.

## Product and data boundary

Route Blitzer remains authoritative for:

- workspaces, teams, memberships, and operational rep identity;
- campaigns, territories, neighborhoods, routes, and homes;
- field visits and visit outcomes;
- callbacks and appointments;
- setter and closer assignment/attribution;
- deals and job stages;
- maps, geometry, addresses, homeowner records, media, recordings, transcripts, notes, and operational changes.

MindVault consumes only normalized, source-linked facts for:

- current and comparison reporting;
- manager Command and Reports;
- representative-scoped summaries;
- funnel leakage analysis;
- campaign pace/capacity analysis;
- setter-to-closer exception analysis;
- source quality/freshness analysis;
- evidence-backed owner decision briefs.

MindVault must not copy Route Blitzer operational tables, maps, geometry, home lists, homeowner contact data, media, recordings, transcripts, or appointment notes. Operational actions must remain authoritative Route Blitzer links.

## Workstream A — freeze and correct the connector contract

Create one explicit, versioned JSON contract and shared golden fixtures that are exercised by both repositories.

At minimum resolve these known current mismatches:

1. Route Blitzer currently serializes campaign rows under `campaigns`, while the MindVault HTTP client expects `campaign_facts`. Choose one canonical v1 field and use it consistently in producer, consumer, tests, and documentation.
2. Source record identity is inconsistent. Route Blitzer references may carry `1` while fact IDs carry `visit:1` or `appointment:2`; MindVault validation requires source observation identity and source-reference identity to match. Define one exact canonical identity format per fact type.
3. Route Blitzer server scope is based on team-membership IDs, while visit/appointment facts currently use user IDs. Define one canonical member identity reference and preserve explicit user/membership mapping only where required. Do not authorize by display name or email.
4. Nullable lifecycle timestamps must be explicitly nullable in the wire contract. A missing closed timestamp, scheduled timestamp, or completion timestamp must not make valid JSON impossible to decode.
5. Preserve actual appointment handoff acceptance and preparation/completeness states. Do not replace them with generic `source_observed`/`unavailable` values if Route Blitzer has authoritative states.
6. Define and preserve source revision/correction identity. Do not hard-code revision zero when a source update/revision exists.
7. `completeness=complete` must be truthful. If any fact collection is truncated, cursor-incomplete, or bounded by a hit limit, return `partial` plus safe continuation metadata or reject the snapshot as incomplete. Do not call a bounded first page complete.
8. Health `data_as_of` must represent the analytical source watermark, not merely the time `select 1` succeeded.
9. Keep source links server-built from an approved base URL and relative path. Reject absolute/browser-supplied URLs.
10. Keep all endpoint scopes read-only.

The frozen contract must define:

- exact field names;
- exact identifier prefixes and identity type;
- nullability;
- source states;
- completeness states;
- correction/revision semantics;
- freshness/watermark semantics;
- bounded window and pagination semantics;
- authoritative link shape;
- excluded sensitive/operational fields.

Add producer and consumer golden-contract tests. A fixture that only matches the consumer's assumptions is insufficient; the same serialized fixture must be generated/validated from the Route Blitzer producer contract and decoded by MindVault.

## Workstream B — disposable schema-complete end-to-end environment

Before any database write:

1. Inspect local PostgreSQL read-only.
2. Create a uniquely named disposable database for this run.
3. Verify and record non-secret database name, owner, connection role, server identity, and drop authority.
4. Verify no production/shared application points to it.
5. Verify it is not `mindvault`, `route_blitzer`, or another existing client/shared database.
6. Determine and apply the actual deterministic Route Blitzer migration chain.
7. If a small disposable MindVault database is required for authenticated handler testing, provision it independently and apply the deterministic MindVault chain; do not couple the applications through direct database access.
8. Use generated synthetic IDs and names only.

Seed enough synthetic Route Blitzer data to exercise:

- one workspace and one team;
- one manager and at least two field members representing setter/closer lineage;
- active, paused, and unmapped membership states where needed;
- one campaign with server-owned product, date, timezone, target, and capacity facts;
- route/field-day summaries;
- visits representing doors/attempts, conversations, booking, callback, and not-interested outcomes;
- appointments including unassigned, pending, accepted, incomplete, completed, no-show, lost, and closed-won states as supported by the real schema;
- setter attribution preserved through closer assignment and closed won;
- deals and job-stage outcomes;
- current and comparison windows;
- duplicate and revised/corrected facts;
- stale, partial, unavailable, rejected, and unmapped cases.

Use a synthetic dedicated connector credential. Store only its hash in the Route Blitzer test configuration and never print the bearer value in logs or reports.

## Workstream C — real cross-repository HTTP acceptance

Exercise the real path, not a mocked consumer-only server:

1. Start the Route Blitzer API against only the verified disposable Route Blitzer database.
2. Enable the Route Blitzer MindVault integration only in that process.
3. Call capabilities and health with the dedicated synthetic integration credential.
4. Have the real MindVault `RouteBlitzerFieldSalesClient` call the real snapshot endpoint.
5. Normalize the response through `NormalizeSnapshot`.
6. Build decision input through `InputFromReadModel`.
7. Generate owner decision output through `Analyze`.
8. Verify the kill switch returns `UnavailableSourceClient` immediately when disabled.
9. Stop all temporary processes and drop the disposable database(s).
10. Verify cleanup.

Required failure injection:

- missing/malformed/invalid/revoked/expired credential;
- wrong read scope;
- browser-supplied workspace/team/member/source/version/URL selectors;
- cross-workspace and cross-team mapping;
- unmapped member in any collection;
- wrong contract or source version;
- malformed and oversized JSON;
- timeout and non-2xx response;
- partial/truncated snapshot;
- stale watermark;
- duplicate fact;
- newer correction replacement;
- older correction rejection;
- nullable lifecycle fields;
- source-reference mismatch;
- connector feature flag off.

## Workstream D — operational analysis read model v1

Build deterministic server-side transformations from normalized Route Blitzer facts. Do not make the LLM authoritative for calculations or facts.

### D1. Current and comparison funnel

Produce source-linked metrics for:

- doors/attempts;
- conversations;
- booked appointments;
- completed appointment outcomes;
- closed won;
- source-authoritative gross value.

Requirements:

- current and equal-length comparison windows;
- target only when source-authoritative or owner-governed;
- pending outcomes remain pending, not losses;
- unavailable dimensions remain unavailable, not zero;
- stable stage definitions and rule IDs;
- deterministic aggregation and sorting;
- duplicate/correction-safe totals;
- every aggregate links to supporting source facts or an authoritative report reference.

### D2. Campaign pace and capacity

Produce:

- campaign identity and label;
- elapsed workable days and total workable days;
- planned units;
- observed units;
- remaining units;
- selected/verified capacity per day;
- required remaining units per day;
- capacity gap;
- source health and campaign reference.

Absent capacity is unavailable, never zero. Do not infer workable days from calendar days if the source contract does not support that assumption; disclose the assumption or return insufficient data.

### D3. Setter-to-closer handoff risk

Produce direct exception facts for:

- missing closer assignment;
- pending/unaccepted handoff;
- incomplete preparation;
- overdue callback/next action where approved by the normalized contract;
- outcome state;
- setter attribution preserved through closer and closed-won state.

Do not include homeowner notes or contact details. Every exception must link to the authoritative Route Blitzer appointment/handoff surface.

### D4. Source and assignment quality

Produce explicit analysis for:

- stale source;
- partial snapshot;
- missing member mapping;
- rejected fact;
- correction replay;
- duplicate suppression;
- last successful read;
- data-as-of and requested windows;
- selected source version.

Rejected or stale facts must not be aggregated into current recommendations.

### D5. Verification promotion policy

Define a deterministic policy for moving a connector fact from `source_observed` to `verified` for analysis.

At minimum require:

- validated contract and source version;
- authenticated server-owned workspace/team/member scope;
- complete or explicitly acceptable bounded snapshot;
- acceptable freshness;
- valid source reference;
- valid revision/correction identity;
- no cross-tenant or unmapped identity;
- no unresolved conflict.

If the policy is not satisfied, keep the fact source-observed, pending, stale, partial, conflicted, or rejected. Do not relabel all authenticated transport as verified automatically.

## Workstream E — real analysis output

The authenticated owner output should lead with decisions rather than raw charts.

### E1. Command brief

Return and, if a bounded UI seam is implemented, render:

- best supported next action;
- what changed;
- why the system believes it;
- likely outcome if unchanged, only when evidence supports it;
- confidence and confidence reason;
- assumptions, missing data, conflicts, and freshness;
- approval required;
- data-as-of/source health;
- authoritative drill-through links;
- explicit no-automatic-execution state.

### E2. Initial decision queue

Generate these families from real normalized synthetic HTTP data:

1. Funnel leakage.
2. Campaign pace/capacity.
3. Setter-to-closer handoff risk.
4. Source/assignment quality.

Conditional revenue-growth probability remains gated unless the real source supplies sufficient comparable historical cohorts, mature outcomes, stable product/geography attribution, and verified revenue. If not, return `insufficient_data`; do not reconstruct the representative growth fixture.

### E3. Reports

Feed the authenticated normalized read model into the manager report contracts for the supported dimensions:

- funnel/revenue;
- representative performance;
- campaign pace;
- setter-to-closer attribution;
- source health.

Territory/neighborhood and product-interest dimensions remain unavailable if the connector contract does not safely provide them. Do not copy maps, homes, or operational rows to fill the gap.

## Workstream F — authenticated read-only UI seam

The current Chief of Staff static acceptance view explicitly uses representative fixtures and never calls the backend. Add only the minimum bounded seam needed to prove authenticated output from the disposable environment.

Requirements:

- consume `/api/sales/route-blitzer/read-model` and `/api/sales/chief-of-staff/decision-briefs` through the existing authenticated API boundary;
- derive company/member/role from the authenticated MindVault session;
- owner/admin/manager can access owner briefs;
- representative receives 403/no owner briefs and cannot select another rep;
- show connector health, data-as-of, requested window, completeness, and source version;
- render ready, source-observed/pending, stale, partial, unavailable, correction, conflict, and rejected states;
- no fixture fallback in authenticated mode;
- fixtures remain only in an unmistakable `representative_preview` mode if preserving the static preview is necessary;
- `Open in Route Blitzer` links are server-built and contain no credentials;
- no POST, database disposition write, or Route Blitzer mutation;
- mobile and desktop have no page-level horizontal overflow or browser errors.

Do not expand general fixture UX in this phase. The purpose is to prove the real authenticated data and analysis seam.

## Required tests

### Route Blitzer

- integration credential auth and scope matrix;
- exact golden connector JSON contract;
- database-backed capabilities/health/snapshot endpoints;
- identity and tenant scope;
- nullability;
- completeness/pagination;
- correction/revision;
- source link allowlist;
- field exclusion/allowlist serialization;
- no write methods/routes in connector namespace;
- typecheck and build.

### MindVault

- real producer golden fixture decoding;
- contract/source/workspace/team/member mismatch rejection;
- timeout, malformed, oversized, non-2xx, partial, stale, and feature-off behavior;
- correction/idempotency;
- verification promotion policy;
- current/comparison funnel aggregates;
- campaign pace/capacity inputs;
- handoff exception inputs with setter attribution;
- source-quality brief;
- decision family state and stable IDs;
- no growth probability when cohort/maturity gates are absent;
- owner/admin/manager access and representative denial;
- no fixture fallback;
- focused race tests, vet, and server build;
- UI typecheck, focused model tests, production build, and isolated browser QA if UI changes are made.

### End-to-end assertions

The disposable HTTP acceptance must prove:

- Route Blitzer producer response is accepted by the real MindVault client without test-only field renaming;
- current and comparison totals match seeded synthetic facts;
- a newer correction replaces rather than double-counts;
- a stale correction cannot overwrite current state;
- setter attribution survives closer assignment and closed won;
- a partial snapshot does not produce a ready recommendation;
- an unmapped member rejects safely;
- authoritative links point only to the configured Route Blitzer host;
- disabling either side returns a visible unavailable state;
- no Route Blitzer write occurs;
- no sensitive excluded fields appear in the payload, browser, logs, or reports.

## Verification commands

Discover commands from the actual manifests and migration tooling. At minimum run and report exact results for:

Route Blitzer:

- focused connector tests;
- database-backed connector endpoint tests against the disposable database;
- `pnpm run typecheck`;
- `pnpm run build`;
- targeted whitespace checks.

MindVault:

- focused adapter, decision, handler, middleware, and new integration tests;
- focused race tests;
- focused `go vet`;
- `go build ./cmd/server`;
- UI `npx tsc --noEmit`;
- focused UI model tests;
- production UI build if UI changed;
- isolated desktop/mobile browser QA if UI changed;
- targeted whitespace checks.

Run broader tests only when their database and repository prerequisites are valid. Do not count blocked, skipped, cancelled, environment-failed, or historical tests as passes.

## Required deliverables

Create:

- a frozen connector contract/golden fixture used by producer and consumer tests;
- corrected Route Blitzer connector producer and tests;
- corrected MindVault connector consumer and tests;
- disposable database provisioning/migration/seed/cleanup workflow;
- cross-repository real HTTP acceptance test or executable harness;
- operational analysis read model v1 and deterministic tests;
- authenticated read-only UI seam and QA evidence if implemented;
- implementation report at:
  `/root/projects/route-blitzer/docs/field-sales-os/s50-route-blitzer-e2e-operational-analysis-report.md`;
- updated:
  `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`.

The report must state:

- exact files changed;
- exact contract corrections;
- disposable database identity and verified cleanup without credentials;
- actual HTTP path exercised;
- seeded synthetic fact definitions;
- expected versus actual aggregates;
- decision briefs generated and source states;
- tests passed, failed, skipped, or blocked;
- whether the connector remains disabled, isolated-test-only, or ready for a separately authorized Erica-only pilot;
- rollback/kill-switch behavior;
- remaining security, privacy, production, and pilot prerequisites.

## Hard boundaries

Do not:

- enable the connector against live Route Blitzer or MindVault;
- request or use real connector credentials;
- use representative cookies, browser JWTs, or the existing global agent key;
- write to shared/canonical databases;
- copy Route Blitzer maps, homes, addresses, media, recordings, transcripts, notes, or operational tables into MindVault;
- add a Route Blitzer write scope or endpoint;
- add a recurring refresh worker;
- add production owner-disposition persistence;
- activate an Erica pilot or add reps;
- begin additional Market Intelligence research, S46 human review, Stage 2, Slice C, or Route Blitzer draft-package handoff;
- expand fixture UX beyond what is required to preserve explicit preview behavior;
- deploy, change tunnels/DNS/shared ingress, replace production artifacts, commit, or push without separate authorization.

## Stop conditions

Stop and report honestly if:

- the migration chain cannot be made deterministic in a disposable database;
- workspace/team/member identity cannot be canonicalized safely;
- producer and consumer cannot agree on one exact v1 contract without breaking an existing authorized live integration;
- completeness cannot be established for the requested window;
- the real HTTP path requires a production credential or shared database;
- nullable/correction/source identity cannot be represented truthfully;
- unrelated dirty work makes a result ambiguous;
- UI integration would require production deployment;
- any proposed fallback would use representative fixtures as authenticated facts.

## Definition of done

This phase is complete only when:

1. One exact versioned connector contract is frozen and shared across producer/consumer acceptance.
2. Known field, source-record, member-identity, nullability, handoff, completeness, correction, and freshness mismatches are fixed.
3. A real Route Blitzer API process and real MindVault client complete the HTTP path against a newly verified disposable schema-complete synthetic environment.
4. The disposable database is dropped and cleanup verified.
5. Current/comparison funnel, campaign pace/capacity, handoff risk, and source-quality inputs are deterministic, source-linked, correction-safe, and tested.
6. The Chief of Staff engine generates honest briefs from the real synthetic connector response without fixture substitution.
7. Growth probability remains unavailable unless its actual evidence gates pass.
8. The authenticated read-only seam visibly preserves health, freshness, completeness, source state, and role isolation.
9. The kill switch is exercised and returns explicit unavailable state.
10. No production/live connector, shared data mutation, Route Blitzer write, recurring worker, additional Market Intelligence research, broad fixture UX work, deployment, or pilot activation occurs.
11. The report and handoff are updated from actual verified output.

Stop after this definition of done. A separately reviewed phase must decide whether the result is ready for an Erica-only read-only pilot.
