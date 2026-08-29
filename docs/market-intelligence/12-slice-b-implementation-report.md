# Field Sales OS Market Intelligence — Slice B implementation report

Date: 2026-08-21
Status: Implemented and verified in a local/isolated environment; ready for owner review
Product boundary: MindVault Field Sales OS Market Intelligence only

## 1. Result

Slice B now extends the authenticated Market Intelligence interface with a lawful public-first solar-adoption, permit, property-class, source-rights, retention, and benchmark evidence baseline for Western Pennsylvania, Buffalo, and Rochester.

The implementation uses real official public records and preserves source-specific uncertainty. It does not produce campaign-ready homes or remaining actionable-home inventory.

Verified market evidence:

| Market | Adoption/project evidence | Property evidence | Remaining actionable inventory |
|---|---|---|---|
| Western Pennsylvania v0 | 1,841 City of Pittsburgh solar-keyword permit records: 1,417 Completed, 352 Issued, 47 Expired, 20 Revoked, 3 Application Finalization, 1 Stop Work, 1 Amendment Requested | Exactly one selected SPC county: Allegheny. 584,999 current assessment records; 523,741 source-classified Residential. Parcel points limited; parcel polygons rejected by license gate. | Withheld |
| Buffalo-Cheektowaga MSA | 1,357 Buffalo permit keyword rows; 1,354 candidates after three false-keyword exclusions. NYSERDA Erie residential projects: 3,628 Complete and 49 Pipeline. Buffalo permits are city-only. | Erie 2025 public parcel records: 370,424; 296,186 in the NYS 200-series residential property classes. | Withheld |
| Rochester MSA | No usable official DataROC permit dataset found. Approved alternate: NYSERDA Monroe residential projects, 2,547 Complete and 25 Pipeline. | Monroe's official parcel service exposes 267,717 rows technically, but item license/terms are blank; ingestion is rejected as `prohibited_use`. | Withheld |

Slice A remains intact and reproducible: 786/283, 327/15, 309/3 and the Western PA Statistical Area county result remain in the same portfolio/map surface.

## 2. Safety and product boundary

Implementation code was confined to `/root/business/mindvault-platform`.

Planning/handoff changes are confined to:

- this report;
- one appended dated section in `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`;
- one bounded owner-review prompt.

No Route Blitzer implementation, schema, API, data, campaign, home, visit, media, territory, zone, route, map, deployment, or connector path was modified.

No production/shared database was migrated. No public tunnel, DNS, production deployment, recurring worker, campaign, paid source, Google Solar/Maps dependency, utility/tariff work, installer onboarding, economics, scenario, Slice C schema, or external business-record write occurred.

## 3. Architecture and exact implementation paths

### Acquisition and minimized fixture generation

Created:

- `server/scripts/acquire_market_intelligence_slice_b.py`
- `server/scripts/test_acquire_market_intelligence_slice_b.py`
- `server/scripts/generate_market_intelligence_slice_b_fixture.py`
- `server/scripts/test_generate_market_intelligence_slice_b_fixture.py`
- `server/scripts/extend_market_intelligence_slice_b_nrel.py`
- `server/scripts/test_extend_market_intelligence_slice_b_nrel.py`
- `server/internal/marketintelligence/testdata/slice_b_public_evidence_fixture.json`
- `server/internal/marketintelligence/testdata/slice_b_acquisition_manifest.json`

The Buffalo adapter accepts only server-owned source key `buffalo-permits-9p2d-f3yt`. It does not accept a URL. It verifies dataset ID, license, content type, size bounds, required schema, count response, deterministic ordering, 500-row paging, total completeness, stable permit identity, duplicate rejection, and 11-digit string tract GEOIDs. It writes atomically only after all pages validate.

Live dry-run result:

- rows: 1,357;
- pages: 3;
- page size: 500;
- first permit ID: `101568`;
- last permit ID: `USE21-9536723`;
- upstream metadata response SHA-256: `01065dffd6e9cd99995aeea06322c8dccb2f73526329d5422169a259b305b5fe`;
- database mutated: false;
- raw working set written: false.

The minimized fixture omits raw addresses, parcel IDs, owner names, mailing addresses, applicant/contractor identities, phone/email, latitude/longitude, financial/credit data, and restricted imagery.

Final fixture:

- SHA-256: `dee2a7ff5b9a3c19d2604bdd6d3b0c35ca4fc2a10b95fd70c163ea4143360fb5`;
- 13 source-use decisions;
- three market snapshots;
- 168 deidentified source-backed sample/observation rows;
- 168 reference labels;
- 96 property-class sample rows.

Acquisition manifest SHA-256:

- `08b617d1b556a7955e8084ff79cac12a5a78c98e5b1cb3b778426cafa4a677f7`.

A full generator run before raw deletion reproduced the committed fixture byte-for-byte. The committed fixture and reproduced fixture both had SHA-256 `7d080a5c4adc7bcd5bb989ee32bac50078909f5d67f2c3b7654ea4189ab1d156` before the later reviewed NREL source decision was deterministically added. The NREL extension then produced the final checksum above and is covered by a focused test.

### Narrow additive schema

Created:

- `server/migrations/046_market_intelligence_slice_b.sql`

Tables added:

- `mi_source_use_decisions`
- `mi_source_observations`
- `mi_properties`
- `mi_property_identity_links`
- `mi_reconciled_classifications`
- `mi_market_evidence_snapshots`
- `mi_benchmark_protocols`
- `mi_benchmark_samples`
- `mi_benchmark_labels`
- `mi_benchmark_runs`
- `mi_benchmark_results`
- `mi_retention_executions`

Constraints enforce:

- explicit global versus company scope;
- `company_id` on tenant-owned rows;
- 64-character deidentified analytical/source references;
- source/match/evidence/truth-state separation;
- absence/no-result, stale, conflict and prohibited-use states;
- benchmark protocol/sample/label/run/result checksums;
- immutable source observations, decisions, reconciliations, benchmark rows and retention evidence;
- no update/delete of accepted evidence/version rows.

No utility, tariff, interconnection-economics, installer/pathway, ICP, scenario, campaign package, outcome, retrospective, return-campaign, customer-economics, or team-economics tables were added.

### Ingestion/store/read model

Created:

- `server/internal/marketintelligence/slice_b.go`
- `server/internal/marketintelligence/slice_b_readmodel.go`
- `server/internal/marketintelligence/slice_b_test.go`
- `server/internal/marketintelligence/slice_b_integration_test.go`

Targeted modifications:

- `server/internal/marketintelligence/catalog.go`
- `server/internal/marketintelligence/readmodel.go`
- `server/cmd/market-intelligence-ingest/main.go`
- `server/cmd/market-intelligence-ingest/main_test.go`

The existing operator CLI now accepts source key `slice-b-public-evidence` and a frozen minimized fixture. It retains explicit dry-run/commit modes, requires an explicit database URL/company/operator for commit, verifies owner/admin/manager membership, uses one serializable transaction, and is idempotent by frozen protocol/source checksums.

Final isolated ingestion:

- dry run: `validated`, `database_mutated=false`;
- first commit: `committed`;
- second commit: `idempotent`, `current_unchanged=true`.

Final read-model database counts:

| Entity | Rows |
|---|---:|
| source-use decisions/source versions | 13 / 13 |
| market evidence snapshots | 3 |
| source observations | 168 |
| analytical properties | 96 |
| property identity links | 96 |
| reconciled classifications | 168 |
| benchmark samples/labels | 168 / 168 |
| benchmark runs/results | 1 / 2 |
| retention rows | 26: initial no-raw verification plus executed raw-deletion verification for 13 source lanes |

### Authenticated API

Targeted modifications:

- `server/internal/handler/sales_market_intelligence.go`
- `server/internal/handler/sales_market_intelligence_test.go`
- `server/cmd/server/main.go`

New leader-only read route:

- `GET /api/sales/market-intelligence/public-evidence`

The browser cannot select company, source URL, source version, provider credential, database, filesystem path, artifact, or sample manifest path. Company comes from JWT context. Rep access returns HTTP 403 `permission_denied`. POST, PUT and DELETE to the public-evidence route return HTTP 405.

Final authenticated API read-back:

- truth state: `ready`;
- markets: 3;
- source decisions: 13;
- benchmark samples/labels: 168/168;
- retention source lanes: 13;
- remaining actionable-home inventory: `null`.

### UI

Targeted modifications:

- `ui/lib/field-sales-preview/market-intelligence-models.ts`
- `ui/lib/field-sales-preview/market-intelligence-model.ts`
- `ui/lib/field-sales-preview/market-intelligence-model.test.ts`
- `ui/app/field-sales-preview/market-intelligence-view.tsx`
- `ui/app/field-sales-preview/preview.css`

The existing dedicated Market Intelligence route now includes:

- separate adoption-evidence and property-denominator panels;
- all three pilot markets and explicit source gaps;
- source record counts labeled as source records, not unique actionable homes;
- permit/project milestone drilldown;
- exact/likely/indeterminate/stale/conflict/unavailable/prohibited-use language;
- prominent remaining-inventory withholding;
- 13 source decision cards with permitted resolution, license/use, dates, checksum, retention and deletion behavior;
- benchmark protocol/sample/label/result cards;
- `Unavailable` rather than zero/NaN for unsupported precision/recall/specificity/NPV/F1;
- temporal explanation of permit, NYSERDA, EIA, NAIP and NREL differences;
- existing Slice A map and table, with no address/home points;
- explicit permit ≠ installed/PTO, absence ≠ no solar, nearby solar is adoption evidence, and no campaign-ready inventory guardrails;
- no fixture fallback.

## 4. Source decisions

| Source key | Decision | Permitted analytical resolution | Version/acquisition SHA-256 | Effective/vintage | Reason |
|---|---|---|---|---|---|
| `buffalo_permits_9p2d_f3yt` | limited | City permit record and tract aggregate | `1720be9b94cf21440d601b49c5d708c6b3a3d42475b9efedb1b3a941373e4180` | 2000-present; retrieved 2026-08-21 | Public-domain label and official daily Socrata API. Dataset excludes pending permits and has no completed/PTO status. All retained candidates are permit-issued evidence only. |
| `nyserda_solar_projects_3x8r_34rs` | approved | Project/county/state adoption evidence; addresses excluded | `8a101b403e4a133c1790dfb226e315ada29d0cf22b39419e1597073c39c23b36` | beginning 2000; retrieved 2026-08-21 | OPEN-NY permits lawful reuse. Complete/Pipeline remain distinct. NYSERDA says the statewide map is based on interconnection data and represents installed capacity; it is not current roof condition or customer eligibility. |
| `nys_tax_parcels_2025_erie` | approved | Erie parcel/property class without owner/address fields | `e5991d4bcae5477e19c6d40fa0d97f254705132b74bb802a1c04ed2796f51da0` | 2025 roll/spatial year | Erie explicitly authorized public redistribution. Planning/general-use data, variable geometry accuracy, not a legal survey. |
| `monroe_parcels_public` | rejected | prohibited use | `20205b1fb3fa9cc5e7e8fdc81d218884aeb2105e69ec1ee24f5293fae3ec04ff` | service created 2024-06-09 | Official service and 267,717-row count validated, but `licenseInfo` and terms are blank. Internal commercial storage/derived/display rights fail closed. |
| `allegheny_property_assessments_2026` | approved | Property class/building factors without owner/address fields | `b8b020be41dd1330e585082d8435a73098e9722ef66af76ff3e6d4f6680045f1` | as of 2026-08-01 | CC0. Official package explicitly excludes owner names/contact information. Dynamic assessments are not current roof condition. |
| `allegheny_parcel_centroids_2025` | limited | Parcel-point matching only | `0f87062d71d7f364e52272523c651648534d8b89a80266eb9685723bf2234449` | March 2025 | CC0. Centroid-within-parcel caveat; no parcel-boundary/legal-survey claim. |
| `allegheny_parcel_boundaries_202607` | rejected | prohibited use | `d699910a287071ff4352add3632a9e563662908bf6d610e79fee2cca75b96317` | July 2026 | Current technical path exists, but WPRDC package says `License not specified`. |
| `pittsburgh_pli_permits` | limited | City permit record/aggregate | `73a01197f8a9cab137e717e5b1768ffddcd2cc053b1f4fd5070d6c2059fcd12a` | 2019-06-01-present | CC BY. Status preserved. Completed means permit-final/likely evidence, not PTO or independently verified physical installation. |
| `eia_form_861_2024` | approved | State/utility aggregate context only | `77ce49c60ac5a6bad50c442fc401aad5404a21da875dc5cbaba353af5ede54de` | final 2024; file updated 2025-12-03 | U.S. government public domain; acknowledgment requested. Never creates a property observation or exclusion. |
| `lbnl_distributed_solar_2026` | deferred | unavailable | `f23e500cfc0bb31b8fadb691d2cf5de84b492c08f746f4d2ba390a032360fe6d` | guide dated 2026-08-07 | Current public file exists, but release-specific retained-artifact redistribution/storage terms and acquisition were not completed. |
| `usgs_naip_image_service` | limited | Benchmark image references only | `b366ed805aa7d4fadee33def15c3e952a763134c4c9c2d07f4ad1bfabd033172` | service metadata 2025-01-09 | The National Map is public domain with requested acknowledgment. No bulk image or LLM-created roof label retained. |
| `nrel_pvrdb` | limited | Roof-plane technical-potential benchmark only | `ef391b2804f7d2ec2bb5d806832348fb10879050e5eab9c8bb3a834af5d01f6d` | Buffalo 2008; Pittsburgh 2004/2012; Rochester 2008/2014 | OEDI resource CC BY 4.0. All pilots have coverage, but vintages are stale and establish neither existing solar nor current roof condition. |
| `rochester_dataroc_permits` | rejected/unavailable | unavailable | `6e786abd3fd23b31f42e07e5332c2cb90ce78890622338a8ae68e20f89f3ca46` | discovery 2026-08-21 | Official ArcGIS Hub OGC catalog searches found no usable permit/building/electrical/solar dataset. NYSERDA Monroe is the approved alternate adoption lane. |

DeepAPI provenance included:

- official source-page batch: `013946f1-3162-4f93-b045-db20d99b2af3`;
- terms/source batch: `c0a592ae-39e5-4953-be4b-5c08959868ef`;
- OPEN-NY terms PDF: `59466997-d96f-4290-95a3-014d4f1492f8`;
- LBNL user guide PDF: `f988014e-787b-4650-967e-a883ba9dbc02`;
- NREL OEDI page: `53c9c74c-5beb-4d4d-acb9-f9e24e104584`;
- NREL GitHub documentation: `d7ec2888-3d4f-4e9f-8014-15808024f7b2`.

## 5. Observation and reconciliation contract

Every retained observation pins:

- immutable source version and SHA-256;
- deidentified source-record reference;
- market and source resolution;
- evidence class;
- observed/effective date;
- milestone;
- truth state;
- match method/quality;
- permitted use;
- deterministic reconciliation version and manifest checksum.

Rules implemented and tested:

- Buffalo source records are issued permits because the dataset excludes pending permits and supplies no final/PTO contract.
- Pittsburgh `Completed` is permit-final and reconciles to `likely_existing_solar`, never PTO.
- Pittsburgh `Issued` and Buffalo permit issue remain `indeterminate` for existing-solar truth.
- Expired/Revoked become stale; Stop Work becomes conflict.
- NYSERDA Complete with completion date is interconnection-based confirmed adoption evidence as of that date; Pipeline remains indeterminate.
- No record absence becomes no-solar.
- EIA aggregates never become property observations.
- NAIP/NREL technical/image evidence never becomes current existing solar or current roof condition.
- Prior observations and frozen benchmark source manifests remain pinned after a synthetic later source version.
- Reconciliation creates immutable derived rows and does not overwrite source observations.

## 6. Benchmark protocol and outputs

Protocol:

- version: `market_intelligence.slice_b.benchmark.v1`;
- protocol SHA-256: `3065d00790f4ea74eba40afe4e0681cf4e7ebd73b55361fcc78f6c0a8d5018ef`;
- sample manifest SHA-256: `022b30ce3d177a53de3529485402c793c8d6c17ada0508ee0d205fb5e9ca6189`;
- label manifest SHA-256: `07d3380d84f4923041e59ec278bf2fbfabea5c65a682647903d5c894867dcc2c`.

Decision questions are separate:

1. existing-solar/adoption evidence;
2. residential property/roof-denominator evidence.

Sample-size rationale:

- worst-case binomial proportion method;
- `ceil(1.96² × 0.5 × 0.5 / 0.10²) = 97` for a 95% interval with ±10 percentage-point target margin;
- actual existing-solar/status sample: 72 rows because only lawful, supportable source-status labels were retained;
- actual property-class sample: 96 rows;
- all three markets are represented; unavailable/prohibited strata are explicit.

The 72 existing-solar/status labels contain:

- confirmed positive: 12;
- likely positive: 24;
- indeterminate: 36;
- indeterminate rate: 0.500000.

TP/FP/TN/FN, precision, recall, specificity, NPV and F1 are unavailable. No independent confirmed-negative/reference-imagery set exists, so the harness returns `null` and an unavailable reason instead of inventing negatives or synthetic labels.

The 96 property labels contain:

- residential: 48;
- nonresidential/not in denominator: 48;
- source-contract mapping reproduction: 1.0;
- Rochester property sample: `prohibited_use` because Monroe terms are blank.

This benchmark approves/limits the public baseline for market adoption context, permit milestones and selected property-class evidence. It does not approve independent rooftop detection, current roof condition, detached-home recall, or actionable-home inventory.

## 7. Retention and deletion verification

All 28 raw acquisition inputs listed in the acquisition manifest were outside Git and were deleted after minimized fixture verification. Final read-back showed zero raw input files present.

The database records two immutable retention events for each of 13 source lanes:

1. initial verification that no raw payload was retained in PostgreSQL;
2. `delete_raw_working_set`, with raw-before `1`, raw-after `0`, permitted audit rows preserved `1` per lane.

Final deletion read-back:

- source lanes: 13;
- raw before: 13 lane-scoped working sets;
- raw after: 0;
- permitted source/version/checksum audit rows preserved: 13.

The ordinary API, browser storage, fixture, screenshots and server logs contain no raw address/parcel/owner payload.

## 8. Verification and actual outputs

### Python

Focused suite:

- 13 tests executed;
- 11 passed and two official-input tests skipped after required raw deletion;
- the skipped tests had passed before deletion, including byte-identical frozen fixture reproduction;
- Buffalo live adapter dry-run completed against three real Socrata pages.

Coverage includes allowlist rejection, content/schema/license checks, paging completeness, duplicates, partial failure, string GEOIDs, atomic writes, checksum idempotency, permit taxonomy, no installed/PTO overclaim, deidentified refs, benchmark reproduction and deterministic NREL extension.

### Go

Passed:

- focused package tests for Market Intelligence, handler, middleware, Field Sales decision, Route Blitzer read adapter, ingestion CLI and server;
- race tests for Market Intelligence and ingestion CLI;
- `go vet` for affected packages;
- server and ingestion CLI builds.

Fresh isolated database sequence passed:

1. base schema;
2. Slice A migration;
3. Slice B migration;
4. Slice A import/immutability/history integration test;
5. Slice B tenant/privacy/history/retention integration test.

The final isolated schema contains 21 `mi_*` tables: nine Slice A plus twelve Slice B additions.

### TypeScript/UI

Passed:

- `npx tsc --noEmit`;
- four focused compiled Node tests;
- production Next.js build/export;
- 32 static pages generated;
- `/field-sales-preview`: 63.7 kB route, 169 kB first load;
- only the two pre-existing unrelated hook warnings remained.

### Browser

Headless Google Chrome exercised the final isolated build at:

- desktop 1536 × 960;
- mobile 390 × 844.

Passed:

- three adoption/property cards;
- 13 source decisions with textual approved/limited/deferred/rejected cues;
- two benchmark result groups;
- Western PA, Buffalo and Rochester selection;
- Buffalo 1,354 issued permit milestone and explicit not-installed/PTO copy;
- Rochester permit unavailable state;
- existing Slice A map/table synchronization;
- keyboard geography interaction;
- source unavailable fault injection;
- rep permission denial;
- local isolated owner bootstrap;
- no unlabeled buttons;
- no page-level horizontal overflow;
- browser console/page errors: none;
- no raw fields in browser storage.

Browser evidence:

- `/tmp/s44-mi-browser-qa.json`;
- `/tmp/s44-browser-storage-qa.json`;
- `/tmp/s44-mi-browser-desktop.png` — 1536 × 6934;
- `/tmp/s44-mi-browser-mobile.png` — 390 × 14607.

## 9. Security, tenant and privacy review

Verified:

- owner/admin/manager-only route;
- rep receives 403 and zero evidence cards;
- company comes from JWT context;
- cross-company operator/import and read behavior fail closed;
- global public source rows have no tenant mutation route;
- POST/PUT/DELETE public-evidence requests return 405;
- browser query parameters cannot select company/source URL/source version/path;
- raw IDs are SHA-256-derived analytical refs;
- no owner, applicant, contractor, address, parcel, mailing, phone/email, credit, protected-class, precise point, or imagery payload serializes;
- browser local storage contains only the local JWT during review;
- no fixture fallback on permission/source/read-model errors;
- `DISABLE_BACKGROUND_WORKERS=true` on the isolated server;
- server logs contain startup/background-worker state only and no source payload.

This is an implementation/use review, not legal, tax, survey, or roof-condition advice.

## 10. Recovery and production gates

The migration is additive. Accepted evidence/version rows are immutable. Recovery is forward-fix/new-source-version rather than rewriting accepted rows.

Production remains blocked pending:

- named-tenant authorization;
- production migration/backup/restore and forward-fix exercise;
- actual deployment PostGIS decision if parcel geometry is later needed;
- security/privacy/legal confirmation for production retention and displays;
- ongoing source freshness/error monitoring;
- a lawful independently adjudicated negative/imagery benchmark before home-level solar-detection approval;
- explicit Monroe terms or another approved Rochester denominator source;
- utility, roof-currentness, municipal compliance and other later-slice evidence before actionable inventory.

## 11. Local owner review

While the isolated processes remain running:

- UI: `http://127.0.0.1:3015/field-sales-preview/`
- API: `http://127.0.0.1:18082`
- database: disposable `s44_mi_test` on `/tmp/s42-mi-pgsocket`, port `55442`

The first no-token visit presents `Start isolated owner review`. The bootstrap is development-only, loopback-only, disabled by default, and verifies the server-configured leader identity.

No public tunnel exists.

## 12. Explicit non-started work

No paid vendor trial/purchase, Google Solar API, Google Maps scrape, Route Blitzer mutation, connector, campaign, production deployment, recurring worker, utility/tariff/economics work, installer/pathway onboarding, scenario, Slice C, or external business record was started.

Work stops at Slice B for owner review.
