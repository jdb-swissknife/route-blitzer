# New Session Prompt — Field Sales OS Market Intelligence Slice B Public Solar/Property Evidence Benchmark

Copy everything inside the block below into a new Hermes session.

---

OBJECTIVE

Implement and verify Slice B of the approved Field Sales OS Market Intelligence product: a lawful, public-first rooftop-solar adoption and property-evidence benchmark for Western Pennsylvania, Buffalo, and Rochester.

This is an implementation session. Do not stop after research, schema design, adapter scaffolding, or a fixture-only dashboard. Produce a working local/isolated extension of the Market Intelligence interface using real, source-backed public evidence, exercise the ingestion/read model, and reproduce the benchmark outputs from frozen inputs.

Do not continue into Slice C or later work.

OWNER AUTHORIZATION AND CURRENT STATE

On 2026-08-20, John confirmed that he could enter the Slice A Market Intelligence interface and see the qualifying geography/designation data. He then explicitly requested a new implementation prompt for Slice B.

This authorizes bounded Slice B implementation only. It does not authorize production deployment, paid-source purchase, Google Solar/Maps use, Route Blitzer mutation, a campaign, utility/tariff work, installer onboarding, economics, scenarios, or Slice C.

APPROVED BASELINE

Read these files completely before changing code:

1. `/root/projects/route-blitzer/docs/plans/2026-08-20-field-sales-os-market-intelligence-objective.md`
2. `/root/projects/route-blitzer/docs/market-intelligence/README.md`
3. `/root/projects/route-blitzer/docs/market-intelligence/01-research-report.md`
4. `/root/projects/route-blitzer/docs/market-intelligence/02-source-registry.md`
5. `/root/projects/route-blitzer/docs/market-intelligence/03-geography-and-utility-brief.md`
6. `/root/projects/route-blitzer/docs/market-intelligence/04-rooftop-solar-source-benchmark-plan.md`
7. `/root/projects/route-blitzer/docs/market-intelligence/06-data-architecture-and-handoff.md`
8. `/root/projects/route-blitzer/docs/market-intelligence/07-market-intelligence-ux-ia.md`
9. `/root/projects/route-blitzer/docs/market-intelligence/08-phased-development-plan.md`
10. `/root/projects/route-blitzer/docs/market-intelligence/09-risk-register.md`
11. `/root/projects/route-blitzer/docs/market-intelligence/10-objective-traceability.md`
12. `/root/projects/route-blitzer/docs/market-intelligence/11-slice-a-implementation-report.md`
13. the dated Market Intelligence continuations at the end of `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

Treat those files and the verified Slice A implementation as the approved baseline. Do not reopen settled product decisions unless implementation exposes a material contradiction, security/privacy issue, source change, rights restriction, or blocker.

PRODUCT BOUNDARY

Market Intelligence remains a separate module inside MindVault Field Sales OS. Route Blitzer remains campaign execution.

Slice B owns only the public solar/property evidence baseline and benchmark:

- source registration, rights/use decisions, and immutable source versions;
- permit/project/property/imagery/aggregate observations where lawfully usable;
- analytical parcel/building identity only where rights and privacy gates pass;
- temporal and spatial match evidence;
- existing-solar/adoption evidence kept separate from denominator and remaining inventory;
- source reconciliation states;
- benchmark protocol, frozen sample, labels/adjudication, metrics, source decisions, and deletion verification;
- owner/manager Market Intelligence UI for adoption, coverage, inventory uncertainty, and benchmark evidence.

For Slice B:

- do not modify Route Blitzer code, schema, APIs, data, campaigns, homes, visits, media, routes, maps, deployment, or connector;
- do not ingest Route Blitzer field observations;
- do not create or activate a campaign;
- do not add utility, tariff, interconnection-economics, installer/pathway, ICP, scenario, customer-economics, team-economics, package, outcome, retrospective, or return-campaign schemas;
- do not claim campaign-ready home inventory;
- do not purchase or trial a paid vendor;
- do not call Google Solar API, scrape Google Maps, store Google imagery/data, or create a Google dependency;
- do not import owner names, tax-mailing names/addresses, phone/email, credit, protected-class attributes, or other unnecessary personal fields.

REPOSITORIES AND SAFETY

Primary implementation repository:

`/root/business/mindvault-platform`

Planning/reference repository:

`/root/projects/route-blitzer`

At Slice B prompt creation, both repositories remain heavily dirty with pre-existing tracked and untracked work. MindVault is on `master`, ahead 3 and behind 12. Route Blitzer is on `feat/blitz-campaign-builder-foundation`.

Before editing:

1. run `git status --short --branch` in both repositories;
2. inspect the actual Slice A migration, source fixture generator, ingestion CLI, store/read model, authenticated handlers, UI models/components, browser review flow, tests, and current local isolated processes;
3. trace symbols/interfaces rather than assuming architecture from this prompt;
4. record exact intended implementation paths in working notes before writing.

Safety rules:

- do not pull, push, commit, reset, clean, stash, rebase, switch branches, or create a worktree;
- do not overwrite/reformat unrelated dirty files;
- preserve all untracked Field Sales OS work;
- use targeted edits only;
- do not run migrations or mutation tests against production, canonical, shared, or unknown databases;
- create a fresh disposable Slice B database or a verified disposable forward copy of the Slice A schema;
- keep `DISABLE_BACKGROUND_WORKERS=true` for every local MindVault server;
- no production deployment, `app.trustmvs.com` replacement, public tunnel, DNS, shared ingress, or configuration change;
- no external-system writes except lawful downloads/queries of public sources needed for the benchmark;
- never request, print, commit, or expose credentials, cookies, tokens, source secrets, database secrets, or restricted records;
- keep raw public artifacts and any address/parcel-level working set outside source control unless an explicitly approved minimized/deidentified fixture is lawful and necessary.

SLICE A FOUNDATION TO PRESERVE

Inspect and reuse:

- `server/migrations/045_market_intelligence_slice_a.sql`;
- `server/internal/marketintelligence/`;
- `server/cmd/market-intelligence-ingest/`;
- `server/scripts/generate_market_intelligence_fixture.py`;
- `server/internal/handler/sales_market_intelligence.go`;
- authenticated route registration in `server/cmd/server/main.go`;
- `ui/app/field-sales-preview/market-intelligence-view.tsx`;
- `ui/lib/field-sales-preview/market-intelligence-*`;
- the local/isolated owner review session, which must remain disabled by default and loopback/development-only;
- the exact Slice A source/version/truth-state and no-fixture-fallback behavior.

Do not rewrite or weaken Slice A. The existing 786/283, 327/15, 309/3 and Statistical Area results must remain reproducible and visible.

SLICE B GOAL

Prove that Field Sales OS can:

1. discover and approve/reject public solar/property sources based on authority, rights, storage, coverage, freshness, and analytical resolution;
2. ingest real public observations without turning permits, applications, source absence, or imagery age into false installation/no-solar claims;
3. establish a defensible public baseline for adoption evidence and residential/property coverage across all three pilot markets;
4. preserve exact, estimated, likely, unresolved, stale, conflict, no-result, and prohibited-use states;
5. run a reproducible frozen benchmark with pre-registered protocol/thresholds and stratified metrics;
6. display adoption evidence separately from denominator and remaining inventory;
7. withhold remaining actionable-home counts whenever source coverage or denominator evidence is insufficient;
8. remain reusable for future markets through source/geography adapters rather than hard-coded UI-only market logic.

REQUIRED SOURCE LANES

Start public-first and validate current availability/terms before implementation.

### 1. Buffalo permit evidence

Required candidate:

- City of Buffalo permits/open data, approved source-registry ID S29;
- current catalog URL: `https://data.buffalony.gov/Economic-Neighborhood-Development/Permits/9p2d-f3yt`.

Requirements:

- verify exact Socrata API/export endpoint, dataset metadata, current schema, update timestamp, paging behavior, license/terms, record identifiers, address/parcel fields, permit type taxonomy, status taxonomy, and city-only coverage;
- determine a tested solar-identification rule from real fields/values;
- keep application, issued, completed/final, canceled/expired, and unknown statuses distinct;
- never convert permit presence to installed/PTO unless the source status and approved interpretation support it;
- never convert absence to no solar.

### 2. Rochester permit/source discovery

Required candidate family:

- official DataROC/City of Rochester data, source-registry ID S30;
- `https://data.cityofrochester.gov/` and official linked datasets/APIs.

Use DeepAPI website scraping/search for source discovery and terms verification. Find the exact dataset, API/export path, schema, status/taxonomy, update date, license, and coverage.

If no usable official solar/building/electrical permit dataset exists or rights/schema/coverage fail:

- do not invent an adapter;
- register the discovery evidence and explicit unavailable/rejected decision;
- use another approved public lane for Rochester benchmark representation;
- keep the UI/source panel honest.

### 3. New York parcel/property evidence

Required candidate family:

- NYS GIS parcels, source-registry ID S23;
- Erie County public standardized parcel data;
- validate the current Monroe/Rochester availability path separately.

Requirements:

- verify exact vintage, county participation, download/service endpoint, metadata, disclaimer/license, bulk/storage/derived-use conditions, parcel/building fields, property-class definitions, geometry validity, and update date;
- acquire only the minimum fields needed for analytical parcel/building matching and residential/property-class evidence;
- omit owner names, tax-mailing names/addresses, phone/email, financial/credit fields, and unnecessary assessment/deed details;
- distinguish parcel, building, address, and roof-plane identities;
- preserve one-to-many/many-to-one/unresolved matches;
- do not call planning/general-use parcel geometry a legal survey or current roof condition.

### 4. One Western Pennsylvania county property source

Select exactly one SPC county only after rights and technical review. Do not assume Allegheny or any other county is approved merely because a GIS site is public.

The selected source must have:

- official county/local authority;
- explicit bulk/API access or documented lawful acquisition;
- commercial/internal analytical use and storage posture documented;
- current metadata/vintage;
- sufficient parcel/building/property-class fields without importing owner PII;
- reproducible acquisition and deletion/retention behavior.

If no county source passes after testing the documented paths, stop and report the licensing/access blocker rather than weakening the source or using an unofficial scraper.

### 5. Aggregate adoption context

Required source families:

- EIA Form 861, source-registry ID S21;
- Berkeley Lab distributed-solar/Tracking the Sun releases, S20, only after release-specific data-use/redistribution review.

Requirements:

- pin exact release/year/revision/checksum;
- preserve utility/state/area resolution and suppression/coverage limits;
- use aggregate data only as market context/validation;
- never turn utility/area totals into home observations or target inventory;
- if the LBNL release terms or access path do not permit retained Slice B artifacts, reject/defer it explicitly.

### 6. Public imagery/roof-potential benchmark lane

Candidate families:

- NAIP/USGS/state/local orthophoto, S28;
- NREL PV Rooftop Database, S22, where pilot coverage/vintage exists.

Before retaining anything:

- verify exact item/resource license and required credits;
- record acquisition/image date, resolution, geography, source checksum/item ID, and permitted use;
- retain source references/derived benchmark labels rather than committing bulk imagery;
- label visible array presence only as of imagery date;
- preserve tree cover, obstruction, snow, roof angle, image age, and no-result states;
- do not present roof potential as existing solar, current roof condition, or actionable eligibility.

RESEARCH TOOLING

Before the first DeepAPI call, read completely:

`~/.agents/skills/deepapi/SKILL.md`

Use DeepAPI:

- `POST /v1/search/web` for open-web source discovery/terms queries, with multiple materially different query variants;
- `POST /v1/scrape/website` for official site/dataset metadata and terms pages;
- `POST /v1/scrape/pdf` for public PDF terms/metadata when needed.

Use dedicated official API/download endpoints directly only after discovery confirms the exact official path. Do not use browser-supplied arbitrary URLs or a general importer.

For every source decision record:

- source authority and publisher;
- exact URL/API/dataset ID;
- publication/update/effective/observed/retrieved dates;
- geography/resolution/coverage;
- license/terms and commercial/internal analytical-use posture;
- raw storage, derived-data, redistribution, audit-retention, and deletion rules;
- schema/version/checksum;
- confidence and known error modes;
- decision: approved, limited, deferred, or rejected;
- reason and reviewer/gate.

No source enters the data path merely because it is accessible.

SOURCE CHANGE AND ACQUISITION BEHAVIOR

Extend the Slice A operator-triggered, allowlisted pattern rather than creating a recurring worker.

Required behavior:

- source key selects server-owned URL/API/configuration;
- timeout, paging/row bounds, response-size limits, content type/file signature, checksum, schema, required fields, and row-count validation;
- Socrata/API pagination completeness and stable record identity;
- immutable acquisitions/source versions;
- exact raw record ID retained without logging unnecessary address/PII;
- FIPS/GEOID/parcel IDs remain strings;
- duplicate, correction, conflict, temporal, and spatial-match checks;
- dry-run summary before commit;
- one transaction per committed source version/batch according to the verified Slice A convention;
- checksum/version idempotency;
- invalid/partial acquisition leaves current accepted data untouched;
- acquisition error produces explicit unavailable/degraded source state;
- prior versions remain queryable;
- source-specific retention/deletion policy is executable and tested;
- no recurring worker in Slice B.

Any minimized fixture must be generated by a tested script from a checksummed official acquisition and retain the exact selected public rows/fields. Do not commit raw addresses, owner fields, restricted imagery, or nationwide parcel files.

NARROW SLICE B DATA MODEL

Inspect actual Slice A names/conventions before selecting final names. Add only entities required by accepted Slice B sources and benchmark execution.

Conceptual needs:

- source-use/license decision and retention/deletion metadata, extending Slice A source records where appropriate;
- sparse source observations for permit/project/aggregate facts;
- minimal analytical parcel/building/property identity only after rights/privacy gate;
- source identity links and explicit spatial/temporal match method/quality;
- property/area factor observations;
- immutable reconciled classifications that preserve every underlying observation;
- benchmark protocol/version;
- frozen deidentified sample/stratum membership;
- reference labels, independent reviews, disagreement/adjudication, and label as-of interval;
- benchmark run/source-version manifest;
- confusion-matrix, coverage, matching, temporal-error, and cost/latency outputs;
- source approval/rejection decision;
- deletion/retention execution evidence.

Reuse approved conceptual entities from `06-data-architecture-and-handoff.md` where justified:

- `mi_source_observations`;
- `mi_properties`;
- `mi_property_identity_links`;
- `mi_property_factor_observations`;
- narrowly named benchmark protocol/sample/label/run/result tables.

Required characteristics:

- every tenant-owned row carries `company_id`;
- global public-source records remain explicit global/read-only rows;
- raw address/parcel fields, if temporarily required for lawful matching, are access-restricted and excluded from ordinary APIs, logs, fixtures, screenshots, and exports;
- no owner names, tax-mailing identities, phone/email, credit, or protected attributes;
- every observation pins source version/record, observed/effective time, geography resolution, match method/quality, evidence class, confidence, permitted use, expiry/revalidation, and correction/supersession lineage;
- absence/no-result is a state, not `false`;
- permit/project milestone is explicit;
- prior observations/classifications/benchmark runs remain queryable;
- reconciliation creates a new immutable derived record and never overwrites source evidence;
- deletion policy can remove restricted/time-limited raw data without destroying permitted audit metadata.

Do not create the broader Slice C–I schema.

CANONICAL OBSERVATION AND RECONCILIATION RULES

Follow `04-rooftop-solar-source-benchmark-plan.md`.

Minimum evidence states:

- confirmed existing solar;
- no visible/recorded solar as of date—confirmed to benchmark standard;
- likely existing solar;
- likely no solar;
- indeterminate;
- nonresidential/not in denominator;
- parcel/building match unresolved;
- source no-result/unavailable;
- stale;
- conflict;
- prohibited use.

Required invariants:

- permit application alone is not installed or PTO;
- issued permit alone is not installed or PTO unless the official status contract explicitly proves a later milestone;
- absence from a permit/project/imagery source is not no solar;
- visible array evidence proves only visible presence as of image date, not PTO, ownership, age, savings, or customer eligibility;
- aggregate adoption context never excludes a home;
- property class is source/date-specific and may be stale;
- existing solar excludes only a future new-solar pathway; it does not erase battery/roof/replacement/service possibilities;
- conflicting direct observations remain conflict until reviewed;
- corrections and removals create temporal/superseding observations rather than deleting history;
- an LLM may explain deterministic evidence but may not create labels, source facts, matches, statuses, counts, thresholds, or interpretations.

BENCHMARK PROTOCOL

Implement the approved benchmark protocol as a real, reproducible harness—not prose only.

Before examining candidate benchmark results:

1. define the decision question separately for existing-solar detection and residential-roof denominator;
2. define the lawful source candidates actually available;
3. pre-register sample-frame logic, strata, reference-label guide, minimum source coverage, error metrics, and decision thresholds;
4. calculate/document sample-size rationale using an explicit statistical method and tool output;
5. freeze the sample manifest and source-version manifest;
6. ensure all three pilot markets are represented;
7. blind reviewers to candidate/provider confidence where applicable.

Required strata where supportable:

- market;
- urban/suburban/rural;
- energy-community/non-energy-community tract;
- city/suburban jurisdiction;
- tree-cover/roof-size/housing-age/image-vintage bands;
- likely positive/negative/indeterminate solar candidates;
- likely residential/obvious nonresidential;
- source-coverage bands.

Reference evidence order:

1. official PTO/interconnection/program final record where lawfully available;
2. permit history/final status;
3. most recent legally usable imagery;
4. older imagery for temporal interval;
5. parcel/building match;
6. limited lawful field confirmation only if separately authorized—none is authorized by this prompt;
7. independent second review for positives, conflicts, and a preselected random negative subset;
8. blinded adjudication.

Do not force indeterminate cases into negatives. Do not use invented labels. If a legally supportable real labeled sample cannot be created, stop and report that blocker rather than substituting synthetic labels as benchmark truth.

BENCHMARK METRICS

Compute only metrics supported by the frozen labels/source lane. Preserve denominators and strata.

Existing-solar detection:

- TP, FP, TN, FN;
- precision;
- recall/sensitivity;
- specificity;
- negative predictive value;
- supplemental F1;
- indeterminate rate;
- no-result/coverage rate;
- evidence-age distribution;
- confidence-band calibration where available;
- temporal mismatch separate from classifier error;
- error taxonomy.

Parcel/address/building matching:

- exact canonical match rate where lawful;
- parcel-point/geometry match rate;
- one-to-many/many-to-one rates;
- unit ambiguity;
- cross-boundary mismatch;
- median/tail spatial offset;
- unresolved rate;
- false exclusion caused by matching.

Denominator/property evidence:

- residential and detached-home precision/recall where labels support them;
- roof-plane coverage where available;
- property-class staleness;
- multi-building handling;
- exact/direct versus estimate/proxy contribution;
- no-result and prohibited-use contribution.

Operational/source measures:

- API latency/rate-limit behavior;
- acquisition/refresh cost (public/free still records operational cost class);
- manual review time;
- permitted stored coverage;
- deletion/refresh deadline;
- incremental evidence/decision change versus the public baseline.

Do not calculate or display unsupported metrics. A source can be approved only for market/area context while rejected for neighborhood/home use.

BACKEND/API REQUIREMENTS

Follow current authenticated tenant patterns. The browser must not select company, source URL, source version, filesystem path, raw artifact, sample manifest path, or provider credential.

Extend the smallest coherent read model needed for:

- market adoption/property evidence summary;
- source coverage/readiness by market and source;
- permit/project milestone summaries;
- denominator state and withheld remaining-inventory reason;
- benchmark protocol/version and source decisions;
- benchmark metrics by market/stratum/source;
- aggregate map/table layers at the legally permitted resolution;
- immutable source/observation/benchmark history;
- operator dry-run/commit/deletion verification if routes are used instead of CLI.

Every response must carry relevant:

- truth state;
- source/version/checksum/record class;
- publication/effective/observed/retrieved/as-of dates;
- geography resolution and match method/quality;
- evidence class;
- confidence/coverage/indeterminate/no-result rates;
- permitted use and retention/expiry;
- blockers/conflicts;
- exact/estimated/likely/unresolved contributions.

No ordinary API may return:

- owner names or tax-mailing identities;
- raw address/parcel identifiers unless a separate restricted reviewer endpoint is strictly necessary and explicitly tested;
- restricted imagery/provider payloads;
- eligible-home or remaining-actionable-home count without complete approved denominator/detection coverage;
- homeowner benefit, savings, revenue, commission, solar propensity, close probability, installer/utility support, opaque score, or campaign readiness.

FIELD SALES OS UI REQUIREMENTS

Extend Market Intelligence inside the existing dedicated Field Sales OS shell. Preserve Slice A and the local isolated review boundary.

The Slice B interface must include:

1. adoption evidence and remaining-inventory evidence as separate panels/concepts;
2. market-level evidence for all three pilots, including explicit source gaps;
3. permit/project observations grouped by real milestone/status—not one “solar” count;
4. public property/parcel coverage and resolution without owner PII;
5. exact, likely, indeterminate, no-result, stale, conflict, and prohibited-use states;
6. denominator state and a prominent withheld reason when remaining inventory is unsupported;
7. source coverage/freshness/rights/retention panel;
8. benchmark protocol version, frozen sample coverage, labels/adjudication state, and reproducible metrics;
9. per-source decision: approved, limited, deferred, or rejected, with permitted analytical resolution;
10. map layers only at permitted resolution, with table equivalent and no address/home points by default;
11. temporal/source drilldown showing why permit, imagery, and aggregate evidence differ;
12. explicit guardrails that permit ≠ installed/PTO, absence ≠ no solar, nearby solar is adoption evidence, and no campaign-ready inventory exists;
13. no fixture fallback when the real source/read model is unavailable;
14. owner/admin/authorized-manager controls only; reps receive no benchmark controls, property evidence, or restricted source detail;
15. desktop/mobile accessibility, no page-level overflow, keyboard interaction, labels, and color-independent cues.

Do not rank markets by installed-solar/permit count alone. Preserve the approved market sequence. Do not add a saturation penalty.

PRIVACY, LICENSE, AND RETENTION GATES

Before importing parcel/address/imagery/project data:

- document purpose and minimum fields;
- document source rights for internal commercial analysis, bulk/API use, storage, derived facts, audit retention, display, and deletion;
- classify personal/restricted fields;
- exclude owner and unnecessary address fields;
- define role access and API serialization;
- define retention/expiry and deletion behavior;
- test deletion while preserving permitted source/version/aggregate audit evidence;
- verify no restricted raw record appears in logs, fixtures, screenshots, Git, API errors, or browser storage.

A source with unclear rights is `blocked_by_license`/rejected, not an overridable warning.

TEST REQUIREMENTS

Use actual repository Go/TypeScript/Python tools and isolated PostgreSQL workflow.

At minimum implement and run:

### Source/acquisition tests

- allowlisted source key and rejection of arbitrary URLs;
- exact source metadata/version/checksum;
- content type/schema/required-field validation;
- API paging completeness, limits, timeout, partial/failure behavior;
- duplicate/correction/conflict handling;
- permit/project status taxonomy;
- FIPS/GEOID/parcel IDs preserved as strings;
- dry-run versus commit;
- idempotent re-import;
- invalid/partial acquisition preserves current accepted version;
- synthetic later version preserves history;
- license/prohibited source fails closed;
- deletion/retention behavior.

### Observation/reconciliation tests

- application/issued/final/canceled statuses remain distinct;
- permit does not become installed/PTO without evidence;
- no source record does not become no solar;
- imagery evidence respects image date;
- aggregate evidence never becomes property exclusion;
- exact/likely/indeterminate/no-result/stale/conflict/prohibited states remain distinct;
- reconciliation is deterministic and immutable;
- supersession/correction preserves prior evidence;
- cross-boundary and one-to-many parcel/building matches remain unresolved/conflicted rather than silently chosen.

### Benchmark tests

- protocol/thresholds frozen before result calculation;
- all three markets/required strata represented or explicit documented unavailable stratum;
- sample and source manifests checksummed;
- labels preserve indeterminate/temporal states;
- independent review/adjudication lineage;
- TP/FP/TN/FN and precision/recall/specificity/NPV/F1 arithmetic against golden fixtures;
- zero-denominator metrics render unavailable, not zero/NaN;
- coverage/no-result and temporal errors reproduce;
- parcel-match metrics reproduce;
- source decision follows pre-registered thresholds;
- source ordering/brand cannot alter thresholds.

### Database/auth/privacy tests

- additive migration applies in a disposable database already containing Slice A;
- constraints/indexes/immutability/current-pointer behavior;
- company isolation;
- owner/admin/manager/rep matrix;
- cross-tenant reads/writes fail closed;
- global sources remain read-only through tenant routes;
- browser company/source URL/source version/path cannot expand scope;
- restricted/raw fields cannot serialize to ordinary API/log/export;
- retention/deletion job or CLI cannot cross source/company scope;
- no production/shared database touched.

### API/read-model tests

- real source counts and metadata match committed source versions;
- adoption and denominator/remaining inventory remain separate;
- remaining inventory withheld when unsupported;
- unavailable/stale/conflict/prohibited states;
- bounded aggregate map/table response;
- no prohibited fields/claims;
- historical source/benchmark versions queryable.

### UI tests

- three markets render from real read model;
- Slice A counts/layers remain unchanged;
- permit milestones and adoption evidence render honestly;
- denominator/remaining inventory withholding;
- exact/likely/indeterminate/no-result/conflict/source-rights states;
- source decision/coverage/retention panel;
- benchmark metrics and zero-denominator handling;
- map/table synchronization;
- rep/privacy behavior;
- no score/revenue/benefit/commission/eligible-home/campaign-readiness leakage.

### Build and visual QA

- affected Go tests, race tests, vet, and builds;
- Python/adapter generator tests;
- TypeScript typecheck;
- focused UI tests;
- production UI build/export;
- real desktop/mobile browser QA against the final isolated build;
- source unavailable and prohibited-use fault injection;
- no page-level horizontal overflow;
- map/list/source/benchmark interactions;
- browser console/page errors captured;
- keyboard/labels/color-independent legend/table alternative;
- local owner review flow still works and stays development/loopback-only.

REAL-DATA VERIFICATION

Before finalizing:

- compare every declared source/market/status count directly with the pinned official source/API response;
- verify pagination totals and exact selected records programmatically;
- verify source checksums/schema/update/retrieval metadata;
- verify permit status mappings against real source values;
- verify parcel/property-class mappings against official metadata;
- verify all UI/API totals against database/read-model output;
- verify no representative fixture or invented market fact appears;
- verify source absence fault injection never becomes no solar;
- verify a synthetic later version preserves prior observations/benchmark results;
- verify restricted/raw fields are absent from Git, logs, screenshots, API, and browser storage;
- verify deletion/retention behavior with read-back;
- verify no Route Blitzer implementation path changed;
- verify no production database/deployment/external business record changed.

Do not claim visual, license, privacy, source, benchmark, or deletion verification from code review alone. Execute it.

DOCUMENTATION AND HANDOFF

Create:

`/root/projects/route-blitzer/docs/market-intelligence/12-slice-b-implementation-report.md`

It must include:

- exact architecture and paths changed;
- each candidate source and approved/limited/deferred/rejected decision;
- URLs/dataset IDs/releases/versions/checksums/schema/update/retrieval dates;
- license/use/storage/derived/audit/display/deletion review;
- raw/minimized artifact handling;
- schema/migration and recovery notes;
- observation/reconciliation contract;
- benchmark protocol, thresholds, sample rationale, strata, labels/adjudication, metrics, and actual outputs;
- real source counts with exact denominators;
- API/read-model contract;
- UI route and truth-state/privacy behavior;
- tests/build/browser commands and actual outputs;
- security/tenant/privacy review;
- known limitations and production blockers;
- local isolated review URL if running;
- explicit statement that no paid vendor/Google/Route Blitzer/production/Slice C work started.

Append one targeted dated Slice B section to:

`/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

Preserve all existing history.

If Slice B is genuinely complete, create the next bounded prompt for owner review/acceptance. Derive it from actual source decisions and benchmark results. Do not assume Slice C begins.

Run:

- `git diff --check` for tracked changes;
- equivalent final-newline/trailing-whitespace checks for all new/untracked Slice B files;
- final `git status --short --branch` in both repositories.

Report exact files created and modified.

DEFINITION OF DONE

Slice B is complete only when all are true:

1. A working local/isolated Slice B extension exists in Field Sales OS Market Intelligence.
2. All three approved markets are represented with real public source evidence or explicit source-backed unavailable/rejected states.
3. Buffalo's permit adapter is real, paginated, checksummed/versioned, schema-tested, and status-honest.
4. Rochester's exact official permit/source path is either implemented and verified or explicitly rejected/unavailable with documented evidence and an approved alternate public lane.
5. Erie parcel/property evidence and the Monroe/Rochester path are validated; exactly one Western PA county source is accepted only if rights/privacy gates pass.
6. EIA and any lawfully usable LBNL context are versioned and kept at aggregate resolution.
7. No permit/application/source absence/old imagery/aggregate fact is misrepresented as installed, PTO, no solar, or a home exclusion.
8. Adoption evidence, denominator, and remaining inventory remain separate; unsupported remaining inventory is withheld.
9. The narrow observation/property/benchmark schema is implemented and tested in an isolated database without unnecessary PII.
10. A frozen, checksummed, real benchmark protocol/sample/label/result path reproduces supported stratified metrics; unsupported metrics remain unavailable.
11. Source rights, permitted analytical resolution, retention, deletion, and approval/rejection decisions are implemented and tested—not prose only.
12. Tenant/role/privacy/source immutability and prior-version behavior are proven.
13. API/UI expose source truth, temporal/spatial match, coverage, no-result, conflict, and source-decision evidence without prohibited fields/claims.
14. Go, Python, database, API, UI model, typecheck, production build, and desktop/mobile browser verification pass for affected paths.
15. Slice A remains green and unchanged in meaning.
16. No Route Blitzer implementation/data/API, production database/deployment, recurring worker, connector, campaign, paid vendor, Google dependency, or external business record changes.
17. The Slice B implementation report records actual evidence, source decisions, limitations, and gates.
18. Work stops at Slice B for owner review.

STOP CONDITIONS

Stop and report a blocker rather than weakening the product if:

- source terms do not permit intended internal commercial analysis, storage, derived evidence, audit retention, or required display;
- a source requires unofficial scraping, credential/session reuse, CAPTCHA bypass, or browser-supplied arbitrary URLs;
- no Western PA county property source passes the rights/privacy gate after testing documented official paths;
- a real lawful frozen labeled sample cannot be built without restricted imagery/PII or invented labels;
- Rochester has no usable official source and no approved public alternate can represent it honestly;
- source pagination/schema/status semantics cannot be reconciled;
- parcel/address matching cannot be made safe without exposing or misassigning homes;
- completing the slice requires Google bulk data, a paid purchase, Route Blitzer mutation, production/shared mutation, or Slice C schema;
- tenant/role/privacy/deletion behavior cannot be proven in isolation.

Do not substitute synthetic labels presented as truth, fake metrics, invented source counts, permits presented as installations, absence presented as no solar, or prose plans for a working result.

END STATE

The session ends with a verified public-first adoption/property evidence baseline and benchmark ready for owner review. It does not end with campaign-ready inventory, a vendor purchase, Google data, Slice C economics, a Route Blitzer handoff, or production deployment.

---
