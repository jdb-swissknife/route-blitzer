# New Session Prompt — Field Sales OS Market Intelligence Slice A

Copy everything inside the block below into a new Hermes session.

---

OBJECTIVE

Implement and verify Slice A of the approved Field Sales OS Market Intelligence product: a narrow, real-data market evidence spine for Western Pennsylvania, Buffalo, and Rochester.

This is an implementation session. Do not stop after planning, creating migrations, or writing scaffolding. Produce a working, source-backed local/isolated Market Intelligence interface and exercise it with real official data.

Do not continue into Slice B or later work.

APPROVED PRODUCT BASELINE

Read these files completely before changing code:

1. `/root/projects/route-blitzer/docs/plans/2026-08-20-field-sales-os-market-intelligence-objective.md`
2. `/root/projects/route-blitzer/docs/market-intelligence/README.md`
3. `/root/projects/route-blitzer/docs/market-intelligence/01-research-report.md`
4. `/root/projects/route-blitzer/docs/market-intelligence/02-source-registry.md`
5. `/root/projects/route-blitzer/docs/market-intelligence/03-geography-and-utility-brief.md`
6. `/root/projects/route-blitzer/docs/market-intelligence/05-expert-scenario-model-v0.md`
7. `/root/projects/route-blitzer/docs/market-intelligence/06-data-architecture-and-handoff.md`
8. `/root/projects/route-blitzer/docs/market-intelligence/07-market-intelligence-ux-ia.md`
9. `/root/projects/route-blitzer/docs/market-intelligence/08-phased-development-plan.md`
10. `/root/projects/route-blitzer/docs/market-intelligence/09-risk-register.md`
11. `/root/projects/route-blitzer/docs/market-intelligence/10-objective-traceability.md`

Treat those files as the approved baseline. Do not reopen settled product decisions unless implementation exposes a material contradiction, security issue, source change, or blocker.

PRODUCT BOUNDARY

Market Intelligence is a separate module inside MindVault Field Sales OS.

MindVault Field Sales OS owns:

- source registry and source versions;
- canonical market/geography evidence;
- energy-community designation evidence;
- market portfolio and readiness analysis;
- command brief, list, map, source panel, and leader review.

Route Blitzer remains campaign execution.

For Slice A:

- do not modify Route Blitzer code, schema, API, data, campaigns, homes, maps, routes, or deployment;
- do not create a Route Blitzer handoff connector;
- do not create or activate a campaign;
- do not add utility, installer, property, solar-detection, scenario, economics, package, outcome, or return-campaign schemas.

REPOSITORIES AND CURRENT SAFETY STATE

Primary implementation repository:

`/root/business/mindvault-platform`

Planning/reference repository:

`/root/projects/route-blitzer`

At prompt creation, MindVault is on `master`, ahead 3 and behind 12, with extensive tracked and untracked work, including the dedicated Field Sales OS preview, normalized adapter, and decision-intelligence source. Route Blitzer is on `feat/blitz-campaign-builder-foundation` with extensive tracked and untracked work.

Before editing:

1. run `git status --short --branch` in both repositories;
2. inspect the current Field Sales OS shell, preview, server routes, authentication, migrations, tests, package scripts, and data-access conventions;
3. trace actual symbols and interfaces rather than assuming file names or architecture;
4. state the exact intended implementation paths in the working notes before writing.

Safety rules:

- do not pull, push, commit, reset, clean, stash, rebase, switch branches, or create a worktree;
- do not overwrite or reformat unrelated dirty files;
- preserve all untracked Field Sales OS work;
- make targeted edits only;
- do not run any migration against production, canonical, shared, or unknown databases;
- use an isolated disposable database for migration and mutation tests;
- keep `DISABLE_BACKGROUND_WORKERS=true` for any local MindVault server that could see a shared database;
- no production deployment, no `app.trustmvs.com` replacement, and no shared tunnel/DNS/configuration change;
- no new external-system writes other than downloading public official source artifacts;
- never request, print, commit, or expose credentials, cookies, tokens, or database secrets.

CURRENT FIELD SALES OS FOUNDATION TO PRESERVE

Inspect and reuse where appropriate:

- the dedicated Field Sales OS shell under `/root/business/mindvault-platform/ui/app/field-sales-preview/`;
- typed frontend models under `/root/business/mindvault-platform/ui/lib/field-sales-preview/`;
- authenticated server patterns under `/root/business/mindvault-platform/server/internal/handler/`;
- tenant/source-state conventions under `/root/business/mindvault-platform/server/internal/routeblitzeradapter/`;
- deterministic decision/evidence conventions under `/root/business/mindvault-platform/server/internal/fieldsalesdecision/`;
- current migration conventions under `/root/business/mindvault-platform/server/migrations/`;
- the dedicated preview’s mobile/desktop navigation, source truth states, and production-not-connected labeling.

Do not weaken authentication or tenant isolation to make the preview work. Do not silently replace current representative preview fixtures across unrelated Field Sales OS destinations. Market Intelligence must clearly identify its official source-backed evidence and its local/isolated implementation status.

SLICE A GOAL

Prove that Field Sales OS can:

1. acquire and validate current authoritative geography/designation data;
2. store normalized, versioned source and geography evidence with provenance;
3. deterministically construct the three approved pilot markets;
4. present an honest, useful command brief, market list, map, and source/readiness panel;
5. preserve unavailable downstream factors as blockers rather than zero;
6. keep historical source versions queryable;
7. remain reusable for future markets without hard-coded UI-only logic.

REAL OFFICIAL INPUTS

Required source families:

1. Treasury `EC_MSA_FFE_U2025_AllCounties.xlsx`
   - official URL: `https://home.treasury.gov/system/files/131/EC_MSA_FFE_U2025_AllCounties.xlsx`
   - previously verified SHA-256: `60e27818264533ad4983a5271251de40f6a94fc96c865f870d3e9b5ada443307`
2. Treasury `EC_AllTracts_V5.xlsx`
   - official URL: `https://home.treasury.gov/system/files/131/EC_AllTracts_V5.xlsx`
   - previously verified SHA-256: `95148f860ea2e3e3e58b2a8221e7f91259c2adaa2cab0ab8e6c3e573b4eee376`
3. IRS Notice 2026-39
   - `https://www.irs.gov/pub/irs-drop/n-26-39.pdf`
   - previously verified SHA-256: `7d99b2c52f04f128d17488f523ab4571ce268ecc1f28aea9c1ec31366d42f22a`
4. OMB Bulletin 23-01 / official CBSA county delineations
   - `https://www.whitehouse.gov/wp-content/uploads/2023/07/OMB-BULLETIN-23-01.pdf`
   - previously verified SHA-256: `88f9dd4e8715dc1fcfee40b4ef0d49d717047bd90e9e59b155e897702af51d3d`
5. Census TIGER/Line county and tract geometries for one explicitly pinned Census vintage
6. Southwestern Pennsylvania Commission ten-county definition
   - `https://www.spcregion.org/about/the-region-we-serve/`
7. source authority, publication, effective date, retrieval date, license/use, schema, and checksum metadata from the approved source registry.

Before the first DeepAPI call, read:

`~/.agents/skills/deepapi/SKILL.md`

Use DeepAPI for web research or scraping if implementation needs updated source discovery or terms verification. Official dataset downloads may use their exact allowlisted URLs. Do not use a general browser-supplied URL importer.

SOURCE CHANGE BEHAVIOR

Re-download the official artifacts needed for implementation rather than assuming `/tmp` survives.

- verify content type, size, workbook/PDF readability, schema, and checksum;
- if an artifact matches the recorded checksum, pin that exact source version;
- if it differs, do not silently force the old checksum or counts;
- inspect the official publication/version, determine whether this is a legitimate new source version or a retrieval problem, update source metadata/tests only with evidence, and report the difference;
- preserve downloaded raw artifacts only in an approved local test/source-fixture location consistent with repository policy and licensing;
- do not commit unnecessary nationwide raw data if a deterministic minimized fixture plus acquisition manifest is sufficient;
- any minimized fixture must be generated from the official artifact by a tested script and retain source checksum/version and exact selected rows.

GEOGRAPHIC CONTRACT

Implement these versioned pilot definitions:

### Western Pennsylvania v0

Southwestern Pennsylvania Commission ten-county region:

- Allegheny — 42003
- Armstrong — 42005
- Beaver — 42007
- Butler — 42019
- Fayette — 42051
- Greene — 42059
- Indiana — 42063
- Lawrence — 42073
- Washington — 42125
- Westmoreland — 42129

Suggested key: `western_pa_spc_v0`.

### Buffalo portfolio

OMB 2023 Buffalo-Cheektowaga MSA:

- Erie — 36029
- Niagara — 36063

Suggested key: `buffalo_cheektowaga_msa_2023_v0`.

Erie is the future default campaign core, but Slice A does not create a campaign boundary or campaign.

### Rochester portfolio

OMB 2023 Rochester MSA:

- Livingston — 36051
- Monroe — 36055
- Ontario — 36069
- Orleans — 36073
- Wayne — 36117

Suggested key: `rochester_msa_2023_v0`.

Monroe is the future default campaign core, but Slice A does not create a campaign boundary or campaign.

Keep county, tract, CBSA, portfolio boundary, and future campaign boundary distinct. ZIP is not part of Slice A’s analytical authority.

EXPECTED OFFICIAL FIXTURE RESULTS

The pinned source fixture must reproduce programmatically:

### Western PA v0

- 786 total 2020 Census tracts;
- 283 Coal Closure eligible tracts;
- current Statistical Area qualification under at least one accepted vintage for Greene, Indiana, and Lawrence;
- no implication that all homes in an eligible county/tract are economically or operationally eligible.

### Buffalo MSA

- 327 total tracts;
- 15 Coal Closure eligible tracts;
- no current Statistical Area qualifying county.

### Rochester MSA

- 309 total tracts;
- 3 Coal Closure eligible tracts;
- the three are in Orleans County;
- no current Statistical Area qualifying county.

Use zero-padded FIPS/GEOID strings as keys. Do not join on county/tract display names. The Treasury workbook can contain display-name irregularities; names are presentation only.

NARROW SLICE A DATA MODEL

Implement only the entities required for the real evidence spine, adapting names to verified repository conventions:

- source registry;
- immutable source versions/acquisitions;
- ingestion runs and validation results;
- canonical geography identities;
- immutable geography versions/geometries;
- geography containment/crosswalks;
- tenant target markets;
- immutable target-market versions;
- energy-community designations with category/effective period/source version.

The approved conceptual names are:

- `mi_sources`
- `mi_source_versions`
- `mi_ingestion_runs`
- `mi_geographies`
- `mi_geography_versions`
- `mi_geography_crosswalks`
- `mi_target_markets`
- `mi_target_market_versions`
- `mi_energy_community_designations`

Required design characteristics:

- tenant-owned rows carry `company_id` and follow existing isolation conventions;
- approved global public-source records are explicitly global/read-only;
- source versions are immutable and checksummed;
- every designation has official category, qualification status, effective interval, source version, geography version, and observed/retrieved dates;
- 11-digit tract GEOIDs remain strings;
- prior versions remain queryable;
- current pointers move only after a fully validated transaction;
- geometry records carry authority, vintage, checksum, and source version.

POSTGIS / GEOMETRY GATE

Inspect the actual MindVault database and deployment capabilities before choosing geometry storage.

Preferred: PostGIS geometry with appropriate SRID and GiST indexes, but only if:

- extension availability is verified in the isolated environment;
- migrations, backup/restore, and deployment support are proven;
- geometry validation and performance tests pass.

If that is not safely available in Slice A:

- store canonical GEOIDs and versioned GeoJSON/source-artifact references;
- perform deterministic bounded joins for the three pilots;
- render validated GeoJSON in the UI;
- document the PostGIS follow-up gate.

Do not pretend lat/lng centroids are authoritative tract/county boundaries.

INGESTION REQUIREMENTS

Build an explicit operator-triggered ingestion path. It may be a reviewed CLI plus internal service or an admin/operator route, following existing repository conventions.

Required behavior:

- source key selects a server-owned allowlisted URL/configuration;
- no browser-supplied arbitrary URL;
- download timeout, size bound, content-type and file-signature validation;
- immutable artifact checksum/source version;
- workbook sheet/header/schema validation;
- FIPS/GEOID normalization and validation;
- duplicate/conflict/row-count/effective-date checks;
- dry-run summary before commit;
- one transaction per committed source version;
- idempotent re-import by checksum/version;
- invalid/partial source leaves the current accepted version untouched;
- audit output contains no secrets;
- source acquisition error produces explicit unavailable/degraded state;
- no recurring worker in Slice A.

Create deterministic minimized fixtures from the official source for tests if appropriate. The generation process must itself be reproducible and tested.

BACKEND/API REQUIREMENTS

Follow current authenticated server/tenant patterns. The browser must not choose company, source URL, source version, filesystem path, or geometry provider.

Provide the smallest coherent API/read-model needed for:

- command brief;
- market portfolio list;
- one market detail;
- map geometry/layers;
- source/readiness panel;
- source-version history;
- operator dry-run/commit if implemented as routes.

Every response must carry relevant:

- source truth state;
- source/version/checksum reference;
- publication/effective/retrieval dates;
- geography vintage/resolution;
- confidence/coverage;
- blockers and unavailable factors.

No API may return placeholder revenue, homeowner benefit, commission, eligible-home count, solar adoption, installer quality, utility support, or campaign readiness.

COMMAND BRIEF LOGIC

The Slice A command brief must be deterministic and source-backed. It may recommend a research/readiness action, not a campaign or revenue result.

The first view must answer:

- recommended next research/readiness action;
- expected revenue impact: explicitly withheld because verified economics is missing;
- why the action is recommended;
- confidence;
- hard blockers;
- next required approval;
- data/model/source as-of information.

Do not rank markets by energy-community tract count alone. Preserve the approved market sequence and explain that designation is one factor, not a winner-selection model.

FIELD SALES OS UI REQUIREMENTS

Implement Market Intelligence inside the dedicated Field Sales OS shell. Trace the actual route/navigation architecture before selecting the final path.

Target route may be `/field-sales/market-intelligence` or the equivalent accepted dedicated-shell preview route. Do not crowd Route Blitzer or generic `/dashboard/sales`.

The working Slice A interface must include:

1. concise command brief led by recommended action;
2. Western PA, Buffalo, and Rochester market portfolio cards/list;
3. synchronized market selection between list and map;
4. real county/tract geometry for the three pilot markets;
5. separate Statistical Area and Coal Closure layers/legend;
6. exact total and qualifying tract counts;
7. current effective period and source version;
8. source/readiness panel with authority, publication, effective, retrieval, geography and confidence;
9. blockers for utility, home inventory, roof/solar, installer/pathway, municipal compliance, customer economics and team economics;
10. explicit guardrail that designation is not a homeowner incentive or commission rule;
11. distinct ready, unavailable, stale, conflict, permission and error states;
12. no fixture fallback when the real source/read model is unavailable.

Map requirements:

- use legally permitted/public geometry;
- do not add Google Maps scraping or a paid map dependency;
- use an existing verified map library if available, or the smallest supportable open implementation after dependency/license review;
- a basemap is optional; accurate boundary rendering and layer interaction are required;
- color is not the only category cue;
- provide a table/list equivalent for accessibility;
- do not expose address/home data—Slice A has none.

Role behavior:

- owner/authorized manager can view Market Intelligence and, if authorized, run operator/admin ingestion actions;
- rep cannot mutate source/market definitions and should not receive leader research controls;
- cross-tenant access fails closed;
- public source rows are not editable through ordinary UI.

SOURCE HONESTY / PROHIBITED CLAIMS

Hard requirements:

- Energy-community status is not itself a homeowner incentive.
- The bonus in Notice 2026-39 concerns sections 45, 45Y, 48, and 48E, not section 25D.
- Current IRS guidance says section 25D is unavailable for property placed in service after December 31, 2025.
- Do not infer third-party-owner, installer, customer, or commission value from designation.
- Do not call designation tracts “eligible homes.”
- Do not produce market opportunity, solar propensity, close probability, installed-deal forecast, savings, revenue, or commission.
- Do not use an opaque score.
- Missing data is unavailable—not zero and not neutral.
- LLM output may explain deterministic evidence but may not create facts, counts, weights, or source interpretations.

TEST REQUIREMENTS

Use the repository’s actual test/build tools after inspecting package scripts and Go/TypeScript conventions.

At minimum implement and run:

### Ingestion/unit tests

- official workbook sheet/header/schema contract;
- exact checksum/source-version behavior;
- content/file validation;
- zero-padded state/county/tract GEOIDs;
- duplicate and conflict handling;
- dry-run versus commit;
- idempotent re-import;
- invalid release preserves accepted current version;
- synthetic later source version preserves prior queryability.

### Geography/designation tests

- exact ten Western PA counties;
- exact Buffalo and Rochester county membership;
- 786/283, 327/15, and 309/3 totals;
- Greene/Indiana/Lawrence Statistical Area result;
- no Buffalo/Rochester Statistical Area qualifying county;
- Rochester Coal Closure tracts located in Orleans;
- geometry/source vintage and crosswalk correctness;
- boundary/edge behavior where relevant.

### Database/auth tests

- migration applies in isolated disposable database;
- constraints/indexes/immutability/current-version behavior;
- company isolation for target markets;
- global source rows remain read-only through tenant routes;
- owner/manager/rep matrix;
- browser-supplied tenant/source URL/version cannot expand scope;
- no production/shared database touched.

### API/read-model tests

- exact real market counts and source metadata;
- command brief with withheld revenue and blockers;
- unavailable/stale/conflict states;
- no prohibited fields/claims;
- bounded map geometry response.

### UI tests

- three markets render from the real read model;
- list/map selection synchronization;
- source panel and effective dates;
- designation guardrail;
- missing downstream factors shown as blockers/unavailable;
- no zero/score/revenue/benefit/commission leakage;
- role/access states;
- table equivalent to map.

### Build and visual QA

- Go tests for affected packages;
- TypeScript typecheck;
- focused UI model/component tests;
- production UI build/export according to actual repository configuration;
- desktop and mobile browser QA against the final isolated build;
- no page-level horizontal overflow;
- map/list/source interactions exercised;
- browser console/page errors captured;
- accessibility checks for keyboard interaction, labels, color-independent legend, and table alternative.

Do not claim visual verification from source review alone. Run the built artifact and inspect it.

REAL-DATA VERIFICATION

Before finalizing:

- compare ingested market/county/tract totals programmatically with the official pinned source;
- verify source checksums and exact selected rows;
- verify every declared total against the rendered/API output;
- verify the final UI does not contain representative fixture market facts;
- verify source unavailable behavior by fault injection;
- verify a synthetic later version does not rewrite the prior version;
- verify no Route Blitzer path changed;
- verify no production database or deployment changed.

DOCUMENTATION AND HANDOFF

Create a Slice A implementation report under:

`/root/projects/route-blitzer/docs/market-intelligence/11-slice-a-implementation-report.md`

It must include:

- exact architecture and paths changed;
- source artifacts/versions/checksums and acquisition behavior;
- schema/migration and rollback/forward-fix notes;
- API/read-model contract;
- UI route and truth-state behavior;
- exact real-data totals;
- tests/build/browser commands and actual outputs;
- security/tenant/license review results;
- known limitations and production blockers;
- local/isolated review URL if one is running;
- explicit statement that Slice B was not started.

Update `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md` only with a targeted dated Slice A section that preserves all existing history and does not rewrite unrelated S23–S40 state.

If Slice A is genuinely complete, create the next bounded session prompt for owner review/acceptance or the approved next step. Derive it from actual verified state; do not assume Slice B automatically begins.

Run:

- `git diff --check` for tracked changes;
- per-file `git diff --no-index --check /dev/null <file>` or an equivalent whitespace check for new untracked files;
- final targeted `git status --short --branch` in both repositories.

Report exact files created and modified.

DEFINITION OF DONE

Slice A is complete only when all are true:

1. A working local/isolated Field Sales OS Market Intelligence interface exists.
2. It uses real, current, source-backed data for all three approved markets.
3. Source acquisition, checksums, versions, effective dates, and validation are implemented—not prose only.
4. The narrow normalized evidence schema is implemented and tested in an isolated database.
5. The official fixture reproduces 786/283, 327/15, and 309/3 plus the specified Statistical Area results.
6. The interface includes command brief, three-market portfolio, synchronized map/list, designation layers, and source/readiness panel.
7. Revenue is withheld and downstream factors are blockers/unavailable.
8. Designation is never presented as homeowner incentive, commission, home eligibility, or campaign readiness.
9. Tenant/role/source immutability behavior is proven.
10. Prior source-version queryability is proven.
11. Unit, ingestion, database, API, UI, typecheck, production build, and desktop/mobile browser verification pass.
12. No Route Blitzer code/data/API changed.
13. No production database, deployment, recurring worker, connector, campaign, or external business record changed.
14. The implementation report records actual evidence and known gates.
15. Work stops at Slice A for owner review.

STOP CONDITIONS

Stop and report a blocker rather than weakening the product if:

- the official source changed and cannot be reconciled to a documented version;
- source use/storage rights do not permit the implementation;
- no isolated database can be established after testing documented local workflows;
- tenant/auth boundaries cannot be proven safely;
- geometry cannot be handled accurately without an unapproved dependency;
- completing the slice would require Route Blitzer or production mutation.

Do not substitute fixtures presented as real, invented counts, fake screenshots, or prose plans for a working result.

END STATE

The session ends with a verified real-data Slice A interface ready for owner review, not with Slice B, a production deployment, or a Route Blitzer campaign.

---
