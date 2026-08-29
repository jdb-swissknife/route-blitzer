# S50 Route Blitzer end-to-end acceptance and operational-analysis report

Date: 2026-08-24

Status: implemented and verified in a disposable synthetic environment; connector remains disabled outside that environment. Not approved for an Erica pilot, production deployment, or broad rollout.

## Result

S50 completed the real bounded path:

```text
synthetic Route Blitzer PostgreSQL facts
  -> real Route Blitzer Express connector endpoints
  -> real MindVault RouteBlitzerFieldSalesClient
  -> NormalizeSnapshot
  -> InputFromReadModel
  -> Analyze
  -> authenticated owner/admin/manager read-only handlers
  -> authenticated UI GET seam
```

The repeatable executable acceptance harness passed and cleaned itself up:

```json
{"status":"PASS","database":"s50_route_blitzer_e2e_20260824_210039_22003","owner":"root","cleanup":"verified_dropped","remote_process":"stopped","connector_state":"disabled_outside_test"}
```

Machine-readable result: `/tmp/s50-route-blitzer-e2e-result.json`.

## Post-review correction pass

The 2026-08-24 review findings were implemented and re-exercised before this packet was finalized:

- MindVault now consumes wire source states instead of promoting every authenticated fact; pending, stale, rejected, and unmapped values remain non-ready or rejected and do not enter verified aggregates;
- appointment, deal, and job-stage collections are selected by their own lifecycle/update timestamps, including a current delayed close whose originating visit predates the wire window;
- legacy `assigned_unconfirmed`/`unavailable` and declined handoffs are explicit exceptions rather than safe states;
- mutable producer facts carry monotonic source-update revisions with exact correction identities, and the process-scoped consumer replay ledger proves newer replacement and stale rejection across successive reads;
- the strict consumer now validates enums, typed references, capacity-member scope, attribution hosts, exact correction identities, source states, trailing JSON, and duplicate appointment identities;
- current-window upper endpoints are inclusive while the adjacent comparison upper endpoint is exclusive, preventing both endpoint loss and period overlap;
- campaign capacity includes only active selected team memberships and discloses selected-but-inactive exclusions;
- the appointment API accepts explicit validated handoff acceptance/preparation updates from authorized managers/closers;
- the disposable harness now sends a separate invalid credential and reports its exact failure line without exposing credentials.

## Repository safety

Starting repository identities were recorded before edits:

- Route Blitzer branch `feat/blitz-campaign-builder-foundation`, HEAD `a834d3a56fbc4ac390cbf5df9fc507191b0845b7`;
- MindVault branch `master`, HEAD `f7614c4ccdd692d67389ec3816958099f9525ee7`, ahead 3 and behind 12.

Both repositories already contained substantial tracked and untracked work. No pull, reset, clean, stash, rebase, branch switch, commit, or push occurred. No production/shared database, credential, tunnel, DNS, stable hostname, `/opt/mindvault`, live Route Blitzer service, or production artifact was changed.

## Exact S50 files changed

### Route Blitzer

- `artifacts/api-server/src/lib/mindvault-connector-contract.ts` — exact producer contract, identity helpers, corrections, source/completeness states, exclusions, and strict validation;
- `artifacts/api-server/src/lib/mindvault-connector.ts` — shared contract version and stricter relative-link guard;
- `artifacts/api-server/src/routes/appointments.ts` — validated authorized writes for the explicit Route Blitzer handoff source fields;
- `artifacts/api-server/src/routes/mindvault-integration.ts` — corrected database-backed producer, analytical watermark, truthful completeness, canonical identities, explicit DTOs, correction lineage, and read-only endpoints;
- `artifacts/api-server/tests/mindvault-integration-golden.test.ts` — producer golden-contract and exclusion tests;
- `lib/db/src/schema/appointments.ts` — nullable explicit handoff acceptance/preparation source fields;
- `lib/db/src/schema/route-plans.ts` — route update watermark used by monotonic correction identity;
- `scripts/migrations/2026-08-24-appointment-handoff-states.sql` — additive handoff-state columns and checks;
- `scripts/s50/seed-synthetic.sql` — guarded schema-complete synthetic source seed;
- `scripts/s50/run-e2e.sh` — disposable provision/migrate/seed/start/failure-inject/client/analyze/cleanup harness;
- `scripts/s50/browser-qa.py` — isolated Chrome CDP authenticated-seam QA;
- `docs/field-sales-os/route-blitzer-field-sales-v1.golden.json` — shared exact producer fixture consumed directly by the MindVault test;
- `docs/field-sales-os/s50-connector-contract-v1.md` — frozen human-readable contract;
- `docs/field-sales-os/s50-browser-qa.json` — browser QA evidence;
- `docs/field-sales-os/s50-route-blitzer-e2e-operational-analysis-report.md` — this report;
- `FIELD-SALES-OS-HANDOFF.md` — S50 continuation.

### MindVault

- `server/internal/routeblitzeradapter/adapter.go` — strict v1 decoder, canonical membership identity, nullable lifecycle decoding, verification promotion policy, replay ledger application, current/comparison aggregation, campaign/rep/read-model metadata, source-host validation, and kill switch;
- `server/internal/routeblitzeradapter/adapter_test.go` — positive-revision and verification-promotion coverage;
- `server/internal/routeblitzeradapter/client_test.go` — direct decoding of the Route Blitzer shared golden fixture plus schema, tenant, partial, stale, malformed, unknown-field, oversized, non-2xx, and timeout failures;
- `server/internal/routeblitzeradapter/s50_http_integration_test.go` — real producer HTTP/client/normalize/input/analyze/kill-switch acceptance;
- `server/internal/fieldsalesdecision/models.go` — source-quality analysis input;
- `server/internal/fieldsalesdecision/adapter_input.go` — current handoff filtering, source-enumerated workable dates, campaign observations/capacity, and source-quality input;
- `server/internal/fieldsalesdecision/engine.go` — source-quality family, five honest family states, explicit workable-date assumption, and truthful below-threshold capacity shortfall language;
- `server/internal/fieldsalesdecision/decision_test.go` — updated unavailable-family contract plus legacy/unavailable/declined handoff regression coverage;
- `server/internal/handler/sales_field_decision_test.go` — updated unavailable-family handler contract;
- `server/internal/handler/s50_route_blitzer_http_test.go` — real synthetic connector through owner/admin/manager handlers and representative 403;
- `ui/app/field-sales-preview/authenticated-field-sales-view.tsx` — authenticated read-only GET view with source truth, decision briefs, role denial, and no fixture fallback;
- `ui/app/field-sales-preview/chief-of-staff-view.tsx` — explicit switch between representative fixture preview and authenticated GET mode;
- `ui/lib/field-sales-preview/authenticated-field-sales.test.ts` — UI seam/no-fallback/no-write contract test.

No other path is claimed as an S50 change.

## Frozen connector corrections

The exact frozen contract is `route_blitzer_field_sales.v1` and is documented in `s50-connector-contract-v1.md`.

Corrections completed:

1. Canonical campaign collection is `campaign_facts`; `campaigns` is rejected.
2. Fact and authoritative-source IDs use the same exact typed prefix, such as `visit:7`; bare `7` is invalid.
3. Canonical operational member identity is `membership:<id>` in every fact; `user:<id>` is metadata only.
4. Lifecycle fields decode explicit JSON nulls. Missing scheduled/completed/closed times do not make JSON impossible.
5. Appointment handoff acceptance and preparation are explicit source fields. Legacy assignment becomes `assigned_unconfirmed`, not `accepted`; missing preparation becomes `unavailable`, not `complete`.
6. Every fact has positive exact revision/correction identity. Visit revisions use append-only source history; mutable current-row facts use monotonic update-watermark revisions; appointment/attribution revisions also include assignment lineage. Revision zero and mismatched correction identity are invalid.
7. Any hit-limit collection produces `partial` plus named `truncated_collections`; MindVault rejects it and produces no ready recommendation.
8. Health `data_as_of` is a scoped analytical watermark across campaign, visit, appointment, deal, and job-stage source updates—not `select 1` time.
9. Links are server-built from approved base URL plus relative path. Consumer validates scheme and host against server-owned source configuration.
10. Connector namespace remains GET-only. No Route Blitzer write scope, method, or mutation was added.
11. The strict decoder rejects unknown response fields.
12. Explicit `excluded_fields` and golden serialization prove no addresses, contacts, home rows, maps/geometry, media, recordings, transcripts, notes, passwords, credentials, or hashes are payload fields.
13. Wire source states participate in promotion and aggregation; stale/rejected/unmapped facts cannot become verified by transport alone.
14. Appointment, deal, and job-stage lifecycle windows are independent of originating visit time.
15. Campaign capacity excludes paused/deactivated selected memberships.

The shared fixture is generated/validated by the Route Blitzer contract and read directly from the same file by the MindVault consumer test. No test-only field renaming occurs.

## Verification-promotion policy

`route_blitzer_fact_verification.s50.v1` promotes a fact from source-observed to verified only when all contract, source-version, authentication, tenant, team, member mapping, completeness, freshness, source-reference, positive correction, and conflict-free gates pass.

A missing gate leaves the fact source-observed, pending, stale, partial, conflicted, or rejected. Rejected and stale facts are excluded from current aggregates and recommendations. Authenticated transport alone is not verification.

## Disposable database identity and cleanup

Final successful harness database:

- name: `s50_route_blitzer_e2e_20260824_210039_22003`;
- PostgreSQL owner: `root`;
- connection role: `root`;
- local server system identifier: `7626135461584165226`;
- drop authority: verified for current role;
- pre-seed application connections: zero;
- schema method: current Drizzle schema projection using `@workspace/db push-force`, followed by the idempotent S50 handoff migration;
- tables after projection in the first recorded run: 43;
- production/shared configuration references to the unique database name: none;
- final database count for the exact name: zero;
- port 18099 listener after cleanup: none;
- temporary synthetic credential/session files: removed;
- connector/source/mapping environment variables after verification: all unset.

The harness initially exposed a cleanup defect: killing the shell wrapper did not stop its child Node process, so the first scripted drop was blocked by four sessions. This failed run was not counted as acceptance. The harness was corrected to `exec` the API process and terminate only sessions on the uniquely guarded disposable database before drop. The final harness passed, dropped the database, stopped the process, and was independently read back as clean.

No MindVault database was needed: the tested MindVault source adapter, deterministic analysis, and handlers are read-through/read-only and create no persistence.

## Synthetic source facts

The guarded seed creates only synthetic data:

- one S50 workspace and active team;
- one synthetic manager, one setter, one closer, and one paused member;
- one active campaign with two active selected capacity memberships and one selected-but-team-paused member disclosed and excluded from capacity;
- server-owned synthetic product, ZIP `00000`, synthetic territory readiness, hidden scores, and neutral unscored ordering;
- explicit 10-date workable-day list, 100 planned doors, 10 doors per selected rep per day, and 20 doors/day selected capacity;
- one completed route summary;
- 18 visits: 17 inside the equal current/comparison wire windows plus one originating visit one second before the wire lower bound;
- nine appointments covering unassigned scheduled, pending/incomplete no-show, accepted/complete closed-won, completed, lost/incomplete, rescheduled, and a current delayed legacy closed-won handoff sourced from the pre-window visit;
- three closed-won deals with setter and closer participants, including the delayed current close;
- one job-stage row with nullable completion/outcome;
- one corrected visit with append-only revision history;
- no addresses, homeowner identities, contact data, notes, media, recordings, transcripts, maps, or real credentials.

A startup backfill created an additional synthetic compatibility workspace/team/campaign inside the disposable database. The integration scope remained fixed to the S50 workspace/team, and cleanup dropped all rows with the database.

## Actual HTTP path and failure injection

The harness started the built Route Blitzer API on loopback port 18099 against only the disposable database and exercised:

- `GET /api/integrations/mindvault/v1/capabilities`;
- `GET /api/integrations/mindvault/v1/health`;
- `GET /api/integrations/mindvault/v1/field-sales/snapshot`;
- the real MindVault environment-selected `RouteBlitzerFieldSalesClient`;
- `NormalizeSnapshot`;
- `InputFromReadModel`;
- `Analyze`;
- `GetRouteBlitzerReadModel` and `GetFieldSalesDecisionBriefs` under synthetic authenticated owner/admin/manager contexts;
- representative decision-brief denial;
- feature-flag kill switch.

Actual endpoint matrix in the recorded run:

- missing credential: 401;
- invalid credential: 401;
- revoked credential: 401;
- expired credential: 401;
- wrong snapshot scope: 403;
- browser `teamId` selector: 403;
- cross-team integration mapping: 403;
- omitted closer membership/unmapped fact: 403;
- capabilities: 200;
- health: 200 healthy;
- complete snapshot: 200 complete;
- limit-one snapshot: 200 partial with `visit_facts` named truncated;
- POST attempt to connector snapshot path: non-2xx;
- representative owner-brief handler: 403 with zero briefs;
- owner/admin/manager real synthetic handler reads: 200 ready;
- disabled MindVault flag: `ErrSourceUnavailable` immediately.

Consumer tests separately injected wrong contract/source/tenant/member, source identity mismatch, stale watermark, partial response, malformed JSON, unknown/oversized JSON, non-2xx, and timeout. Replay tests cover duplicate no-op, newer correction replacement, same-revision conflict, and stale correction rejection.

## Expected versus actual deterministic aggregates

Current window: 2026-08-10 00:00:00Z through 2026-08-17 23:59:59Z.

| Metric | Expected | Actual |
|---|---:|---:|
| Doors/attempts | 12 | 12 |
| Conversations | 8 | 8 |
| Booked appointments | 6 | 6 |
| Completed appointment outcomes | 6 | 6 |
| Closed won | 2 | 2 |
| Source-authoritative gross value | 170000 cents | 170000 cents |

Equal-length comparison window: 2026-08-02 00:00:01Z through 2026-08-10 00:00:00Z.

| Metric | Expected | Actual |
|---|---:|---:|
| Doors/attempts | 5 | 5 |
| Conversations | 4 | 4 |
| Booked appointments | 2 | 2 |
| Completed appointment outcomes | 2 | 2 |
| Closed won | 1 | 1 |
| Source-authoritative gross value | 100000 cents | 100000 cents |

Pending scheduled appointments were not counted as completed outcomes or losses. Complete supported zeroes remain zero; unsupported dimensions remain unavailable.

Campaign input matched:

- elapsed source-enumerated workable days: 6;
- total source-enumerated workable days: 10;
- planned doors: 100;
- current observed doors: 12;
- remaining doors: 88;
- selected verified capacity: 20/day;
- required remaining pace: 22/day;
- capacity gap: -2/day.

The -2/day shortfall is below the 10% intervention materiality threshold. The brief now says exactly that; it does not falsely say capacity covers required pace.

## Decision briefs and truth states

The real synthetic normalized HTTP response produced five honest family states:

1. Funnel leakage — ready. Largest current verified loss is appointment outcomes to closed won; source-linked, comparison-aware, and owner-controlled.
2. Campaign pace/capacity — ready. Discloses 22/day required, 20/day capacity, and a -2/day below-threshold shortfall.
3. Setter-to-closer handoff risk — ready. Four current direct assignment/acceptance/preparation exceptions, including the delayed legacy `assigned_unconfirmed`/`unavailable` close; setter lineage preserved.
4. Source/assignment quality — ready. Complete watermark/read state plus rejected, duplicate, accepted-correction, and stale-correction counts; rejected/stale values excluded.
5. Revenue growth opportunity — `insufficient_data`. No probability, expected impact, or options because mature comparable product/geography cohorts are absent.

Every consequential option requires owner approval and has `executes_automatically=false`. No action is executed. Links point only to the configured Route Blitzer loopback host in acceptance.

## Authenticated UI seam and browser QA

Authenticated mode now sends only:

- `GET /api/sales/route-blitzer/read-model`;
- `GET /api/sales/chief-of-staff/decision-briefs`.

It renders source state, completeness, data-as-of, requested window, source version, last successful read, correction/duplicate quality, family state, confidence, missing/conflicting data, approval boundary, no-automatic-execution, and server-returned Route Blitzer links. Loading, 401, 403, and other errors render no fixture values.

Chrome CDP QA passed at desktop and 390px mobile:

- five authenticated family cards;
- zero fixture markers in authenticated ready mode;
- zero fixture markers and zero briefs on representative 403;
- no desktop or mobile page-level horizontal overflow;
- source links restricted to configured synthetic Route Blitzer host;
- zero unexpected console/page errors;
- one expected browser network entry for the deliberately injected 403;
- nonblank screenshots: 1425x2391, 390x3918, and 390x884.

Evidence: `docs/field-sales-os/s50-browser-qa.json`.

The browser run used CDP-intercepted synthetic authenticated GET responses to exercise rendering. It did not claim those browser responses were the real server. The real server/client/handler path is separately proven by the disposable HTTP harness.

## Verification results

### Route Blitzer

Passed:

- focused connector auth, helper, and golden suites: 15 passed, 0 failed, 0 skipped;
- disposable database projection/migration/seed and database-backed endpoint acceptance;
- real HTTP failure-injection matrix;
- root `pnpm run typecheck`;
- root `pnpm run build`, including API, sales-outreach, and PWA generation;
- targeted tracked and new-file whitespace/final-newline checks.

The build retained existing sourcemap, browsers-list age, and large-chunk warnings; it exited 0.

### MindVault server

Passed:

- uncached focused adapter, decision, handler, middleware, and server-command packages;
- real HTTP client/analyze integration;
- real synthetic owner/admin/manager handlers and representative denial;
- focused race tests for all named packages;
- focused `go vet`;
- `go build ./cmd/server`;
- targeted whitespace/final-newline checks.

The repository-wide root `go test ./...` was not counted or rerun because the handoff records the unrelated duplicate root utility `main` blocker. Relevant packages passed uncached and under race.

### MindVault UI

Passed:

- `npx tsc --noEmit`;
- all focused Field Sales model/seam tests: 39 passed, 0 failed;
- production Next compilation, type validation, 32-page generation, and static export using `NODE_ENV=production npx next build --no-lint`;
- `/field-sales-preview` build size: 68.1 kB, 174 kB first load;
- Chrome desktop/mobile authenticated seam QA.

Blocked canonical command:

- `NODE_ENV=production npm run build` compiled S50 successfully but stopped during lint on two pre-existing unused imports in `ui/app/field-sales-preview/regional-adoption-section.tsx` (`AlertTriangle` and `Database`). S50 did not alter that unrelated S46 file. The no-lint production build still ran full TypeScript validation and static export and passed. This blocked canonical lint result is not reported as a pass.

## Security, privacy, and no-write findings

Verified:

- synthetic high-entropy integration credentials only;
- only credential hashes in Route Blitzer process configuration;
- no credential value in connector logs or reports;
- no credential-bearing browser link;
- strict server-owned workspace/team/member scope;
- source-host allowlist;
- unknown-field and response-size rejection;
- no Route Blitzer write route or scope;
- no homeowner/contact/media/note/map/home payload fields;
- no MindVault persistence or owner-disposition write;
- no recurring worker, scheduler, notification, autonomous actor, deployment, pilot, or shared data mutation.

## Kill switch and rollback

Route Blitzer is disabled when integration configuration is absent. MindVault is disabled unless `MINDVAULT_ROUTE_BLITZER_CONNECTOR_ENABLED=true` and every server-owned URL/token/workspace/team/member setting exists. The real client test toggled the MindVault flag off and received `ErrSourceUnavailable` immediately.

Rollback is configuration-only:

1. set or remove the MindVault connector flag so it is false/unset;
2. remove the Route Blitzer integration configuration;
3. no schema rollback, Route Blitzer data deletion, browser-token fallback, or replacement binary is required for connector disablement.

Current post-test state: all connector/source/mapping variables unset, no port 18099 process, and no S50 database.

## Remaining prerequisites before any Erica-only pilot

1. Separate owner authorization for an Erica-only read-only pilot; S50 does not grant it.
2. Privacy/security review of exact one-workspace/one-team/member mappings and live field allowlist.
3. Owner-managed production secret generation, storage, rotation, revocation, rate limits, and audit retention.
4. Approved HTTPS source host and transport/infrastructure review; loopback HTTP was acceptance-only.
5. Operational adoption of explicit handoff acceptance/preparation fields so live rows do not remain legacy `assigned_unconfirmed`/`unavailable`.
6. A cursor/changes design if an authorized window can exceed 500 facts. Current v1 truthfully returns partial and refuses ready analysis.
7. Production data-volume, timeout, concurrency, observability, and incident-response testing.
8. Resolve the unrelated canonical UI lint blockers and rerun the normal `npm run build` without `--no-lint`.
9. Review the existing Route Blitzer startup backfills before any production connector process.
10. Separate authenticated browser QA against an actually deployed isolated MindVault/Route Blitzer pilot environment; S50 browser rendering used intercepted synthetic GET responses while server acceptance was tested separately.
11. Reconfirm no sensitive fields in proxy/tunnel logs and browser storage under the approved deployment topology.
12. Separate rollback drill and owner acceptance.

## Gate decision

The result is suitable for security/privacy/owner review as an isolated-test-only connector and operational-analysis implementation.

It is not yet approved for an Erica-only pilot because the remaining production transport, secret, mapping, volume/pagination, operational handoff-population, canonical UI lint, and deployed-browser gates have not passed.

Broader rollout and production deployment remain separately prohibited without explicit authorization.
