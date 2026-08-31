# Phased development plan

Date: 2026-08-20
Status: Ready for implementation planning approval; implementation not started

## 1. Delivery strategy

Build narrow, testable vertical slices in the MindVault platform. Do not add the full analysis workflow to Route Blitzer. Do not begin with broad empty tables or a polished fixture dashboard.

Each slice must deliver:

- a real source or governed user input;
- normalized storage with provenance;
- deterministic transformation;
- a useful Field Sales OS surface;
- unavailable/conflict/error behavior;
- tenant/role tests;
- source/version/checksum verification;
- explicit production-readiness gate.

## 2. Worktree and repository safety

Current Route Blitzer branch `feat/blitz-campaign-builder-foundation` has extensive pre-existing tracked and untracked work. MindVault also has extensive existing work.

Before implementation:

1. record `git status --short --branch` for both repositories;
2. list exact intended paths;
3. do not reset, clean, stash, rebase, pull, switch branches, or overwrite unrelated files;
4. do not create a new worktree until the owner approves a strategy that preserves current untracked Field Sales OS source;
5. do not run production migrations or connect mutation tests to canonical/shared databases;
6. use an isolated disposable database for migration/authorization tests;
7. keep `DISABLE_BACKGROUND_WORKERS=true` for any local MindVault server touching a shared database;
8. no production deployment or Route Blitzer connector activation without separate authorization.

Recommended implementation location:

- schemas/migrations, source ingestion, market API and decision services: `/root/business/mindvault-platform/server`
- Market Intelligence route/components/models: `/root/business/mindvault-platform/ui`
- planning/contracts only in Route Blitzer until the future package connector slice.

## 3. Recommended first implementation slice

### Slice A — Real-data market evidence spine

#### Goal

Prove that Field Sales OS can ingest current authoritative geographic evidence and present an honest, useful market portfolio for Western PA, Buffalo and Rochester without placeholder facts or unsupported revenue claims.

#### Real inputs

- Treasury `EC_MSA_FFE_U2025_AllCounties.xlsx`;
- Treasury `EC_AllTracts_V5.xlsx`;
- OMB Bulletin 23-01 / canonical CBSA county delineations;
- Census TIGER/Line county and tract geometries for one pinned vintage;
- Southwestern Pennsylvania Commission ten-county definition;
- source-license/effective-date metadata.

#### End-to-end interface

`/field-sales/market-intelligence` (or the accepted dedicated-shell route) shows:

- command brief with recommended research/readiness action;
- the three saved markets;
- synchronized ranked/readiness list and map;
- official Statistical Area and Coal Closure layers;
- exact tract counts and current effective period;
- source/effective-date panel;
- explicit “designation is not homeowner incentive or commission” guardrail;
- missing utility, inventory, installer, compliance and economics evidence as blockers;
- no revenue output until verified economics exists.

#### Why this proves value

- It turns the user’s DOE/NETL map hypothesis into current IRS/Treasury evidence.
- It immediately distinguishes broad Western PA opportunity from the much smaller designation footprint in Buffalo/Rochester.
- It proves canonical geography, temporal versioning, provenance, map/list UX and honest recommendation behavior.
- It is reusable for future states without hard-coded market logic.

#### Narrow schema

Only the source/geography/market/designation/run entities needed by Slice A:

- `mi_sources`
- `mi_source_versions`
- `mi_geographies`
- `mi_geography_versions`
- `mi_geography_crosswalks`
- `mi_target_markets`
- `mi_target_market_versions`
- `mi_energy_community_designations`
- `mi_ingestion_runs` or equivalent

Do not create utility, installer, scenario, property, package and outcome tables in Slice A.

#### Ingestion behavior

- explicit operator-triggered import, not a recurring worker;
- allowlisted official URLs;
- content-length/type/timeouts;
- artifact checksum and immutable source version;
- schema/header validation;
- FIPS values normalized as zero-padded strings;
- row-count/duplicate/effective-date validation;
- transaction per source version;
- dry-run summary before commit;
- idempotent re-import by checksum/version;
- invalid release leaves current version untouched;
- import audit contains no secrets.

#### Slice A acceptance criteria

1. Western PA v0 resolves to the exact ten SPC counties.
2. Buffalo resolves to Erie/Niagara; Rochester to Livingston/Monroe/Ontario/Orleans/Wayne.
3. Pinned official fixture reproduces:
   - Western PA: 786 total tracts and 283 Coal Closure eligible;
   - Buffalo: 327 and 15;
   - Rochester: 309 and 3.
4. Current Statistical Area fixture identifies Greene, Indiana and Lawrence under one/both accepted vintages and no Buffalo/Rochester MSA county.
5. UI shows source, retrieval/publication/effective dates, category and confidence.
6. No designation creates customer-benefit, installer-economics or commission output.
7. Missing downstream factors appear as blockers/unavailable, not zero.
8. Prior source version remains queryable after importing a synthetic later fixture.
9. tenant/role tests prevent cross-company market mutations; public source rows remain immutable through UI.
10. map and table provide equivalent information and pass desktop/mobile/accessibility checks.
11. unit, ingestion, API, UI model, typecheck and production build pass.
12. no Route Blitzer file/data/API is changed.

#### Slice A stop condition

Stop after verified local/isolated preview and owner review. Do not continue into rooftop, utility or installer schema without acceptance.

## 4. Slice B — Public solar/property evidence benchmark

### Goal

Create a defensible adoption and inventory evidence baseline without yet claiming campaign-ready home inventory.

### Scope

- source registry/license review workflow;
- Buffalo permit adapter;
- Rochester exact permit-dataset discovery/adapter if usable;
- NYS Erie parcel adapter and validated Rochester/Monroe source path;
- one selected Western PA county parcel adapter after rights review;
- EIA/LBNL aggregate context;
- source observations and reconciliation states;
- benchmark protocol/artifacts from `04-rooftop-solar-source-benchmark-plan.md`;
- adoption versus remaining-inventory UI.

### Migrations

Add property identity/observation tables only after privacy and license approval. Do not import restricted owner fields by default.

### Acceptance

- permit/project statuses do not become installed/PTO without evidence;
- source absence does not become no-solar;
- temporal and spatial match states visible;
- precision/recall/coverage/error metrics reproduce from frozen labeled sample;
- public baseline established before any vendor purchase;
- data deletion/retention rules tested;
- no Google bulk scraping or unauthorized storage.

### Gate

Approve or reject each source/vendor; define whether data supports market, neighborhood or home-level use.

## 5. Slice C — Utility, tariff, homeowner-economics kernel

### Goal

For one controlled geography in each pilot, resolve utility and produce transparent homeowner-economics ranges under explicit assumptions.

### Scope

- utility/service territory identity and address-match evidence;
- Duquesne Light, applicable FirstEnergy PA district(s), National Grid Upstate NY, RG&E adapters;
- exact tariff/effective-version storage;
- PA/NY export/interconnection rule versions;
- NY-Sun block capture;
- deterministic tariff/production/finance scenario service;
- homeowner bill/usage replacement contract;
- customer-benefit panel.

### Tests

- tariff golden fixtures and effective-date boundary tests;
- full bill components are not confused with PTC/supply only;
- unknown service blocks final home analysis;
- section 25D is not applied after 2025;
- energy-community designation adds no homeowner value without approved pathway interpretation;
- zero-escalation/lower-production sensitivity;
- no savings output when required inputs absent;
- utility and installer stage clocks remain separate.

### Gate

Finance/tax/compliance reviewer approves claims language and one scenario against manual calculation before wider use.

## 6. Slice D — Installer and partnership-pathway onboarding

### Goal

Create the actual recommendation unit without inventing Erica’s roster or terms.

### Scope

- installer legal identity and standing;
- broker/direct pathway records and agreement versions;
- market/utility/product/finance capability;
- cancellation/fallout and realization cohort imports;
- quality/warranty/customer-experience evidence;
- trust/history input with provenance;
- restricted economics fields;
- onboarding questionnaire and review workflow;
- pathway comparison UI.

### Tests

- same installer can have multiple pathways;
- capability/economics effective dates are enforced;
- unauthorized manager/rep cannot read restricted terms;
- public registration/QSI never substitutes for quality/capacity/fallout;
- unknown private facts do not receive neutral values;
- higher nominal compensation cannot bypass customer/quality/fallout/trust guardrails.

### Gate

Erica/owner approves at least one real pathway record per pilot or explicitly marks unavailable. No scenario recommendation until service and agreement evidence passes.

## 7. Slice E — ICP and expert scenario model v0

### Goal

Produce conservative/expected/aggressive recommendations for all three pilots from real evidence and explicit assumptions.

### Scope

- product catalog/pathways;
- ICP templates/manual/conversational interpretation;
- rule/weight approval and versioning;
- hard eligibility;
- inventory cases;
- expert rank and coverage;
- capacity/attempt accounting;
- funnel scenario arithmetic;
- customer/team economics separation;
- confidence/readiness/override;
- sensitivity and explanations;
- recommendation disposition.

### Tests

All acceptance tests in `05-expert-scenario-model-v0.md`, plus:

- deterministic snapshot checksum;
- role-specific serialization;
- no LLM-authored facts/weights;
- conversational ICP cannot apply before approval;
- missing historical data keeps coefficients labeled assumptions;
- outputs do not use “probability” language.

### Gate

Owner reviews factor definitions, weights, assumptions, all three market explanations, and withheld outputs. This slice achieves the working real-data interface acceptance criterion only when the interface is useful across Western PA, Buffalo and Rochester—not merely populated.

## 8. Slice F — Compliance readiness and advanced capacity

### Goal

Move from market recommendation to campaign-readiness assessment.

### Scope

- jurisdiction hierarchy and exact municipal source records;
- registration/permit/hours/no-solicitation/offer disclosure checklist;
- reviewer and effective/expiry dates;
- hard versus overridable rules;
- quick/advanced team capacity;
- NOAA/weather/daylight inputs;
- retry policy by disposition;
- unique homes versus attempts/reserve.

### Gate

Legal/compliance owner approves rule classification for the exact selected municipalities and offers. Product labels legal information, not advice.

## 9. Slice G — Saved-market monitoring

### Goal

Alert only on material decision changes.

### Scope

- explicit operator-triggered refresh first;
- source diff and impact calculation;
- saved monitor policies;
- tariff/designation/program/pathway/data-freshness changes;
- alert recommendation/disposition;
- later bounded scheduler only after explicit authorization.

### Tests

- no alert for checksum-equivalent refresh;
- effective-date change creates version, not rewrite;
- alert states affected scenario and business impact;
- stale/failed refresh preserves last-known version with warning;
- kill switch and source-specific cadence.

## 10. Slice H — Route Blitzer draft handoff

This is the milestone after the real-data interface proves useful.

### Dependencies

- approved package contract;
- accepted Route Blitzer integration auth/write scope;
- canonical team/product/property/geography mappings;
- isolated cross-repository fixture environment;
- rollback/security/privacy review.

### Scope

- immutable approved package;
- dedicated write credential/scope, not rep cookie or existing read-only token;
- create draft only;
- read-back verification;
- package deep link/status;
- no auto-activation.

### Tests

- idempotent duplicate package;
- cross-tenant/member/property rejects;
- mapping mismatch does not create wrong home/territory;
- restricted economics excluded;
- unknown dates/team/capacity remain null/blocking;
- resulting Route Blitzer state is exactly draft;
- active/historical campaigns cannot be mutated;
- connector disable/rollback.

### Gate

Separate owner authorization to activate the connector for one named workspace/team. Route Blitzer activation remains a human action.

## 11. Slice I — Outcomes, calibration, and return markets

### Goal

Close the decision loop without premature probability claims.

### Scope

- package/scenario/campaign identity;
- immediate execution retrospective;
- mature realized-outcome retrospective;
- outcome maturity and time-to-event;
- forecast versus actual;
- market quality versus execution quality;
- recommendation disposition/outcome;
- remaining inventory and linked return campaigns;
- model calibration only after sample/stability gate.

### Tests

- pending outcomes are not failures;
- corrections replay without double count;
- two review clocks remain separate;
- return campaign is new and linked;
- historical model/source/terms remain reproducible;
- rep, zone, utility and installer effects are not conflated.

## 12. Migration and API plan

### Migration discipline

- one bounded migration per accepted entity group;
- explicit constraints/enums/checks rather than free-form critical status;
- `company_id` and indexes on every tenant domain table;
- immutable version rows;
- foreign keys use restrict/cascade intentionally;
- no large source artifact in PostgreSQL if object storage is better;
- PostGIS availability tested before geometry migration;
- forward-fix/rollback script and isolated restore test;
- no production migration in implementation session without authorization.

### API shape

Server-owned routes, for example:

- `GET /api/sales/market-intelligence/command`
- `GET /api/sales/market-intelligence/markets`
- `GET /api/sales/market-intelligence/markets/{id}`
- `GET /api/sales/market-intelligence/map`
- `POST /api/sales/market-intelligence/markets/{id}/versions`
- `POST /api/sales/market-intelligence/ingestions/{source}/dry-run`
- `POST /api/sales/market-intelligence/ingestions/{source}/commit`
- later scenario/pathway/approval endpoints.

Rules:

- browser never supplies source URL, tenant, base URL or credential;
- allowlisted source configuration and tenant context are server-owned;
- responses include source/version/effective/readiness state;
- list/map endpoints are bounded and paginated/tiled;
- no fixture fallback when source is unavailable.

## 13. Testing strategy

### Pure/unit

- FIPS/GEOID normalization;
- effective intervals;
- geography crosswalks;
- designation category logic;
- tariff/economics formulas;
- eligibility/rank/confidence/scenario/sensitivity;
- attempt/inventory reconciliation;
- role serialization.

### Ingestion contract

- frozen official workbooks/headers;
- malformed/changed schema;
- duplicate/conflicting rows;
- source checksum/idempotency;
- partial download/timeouts/oversize/content type;
- prior-version preservation.

### Database

- migration up in disposable DB;
- constraints/indexes/uniqueness;
- cross-tenant rejection;
- correction/supersession;
- restricted-field access;
- rollback/forward-fix.

### API/auth

- owner/manager/rep role matrix;
- no tenant/source URL injection;
- source unavailable/stale/conflict behavior;
- pagination/geometry bounds;
- audit and request correlation.

### UI model/component

- command brief fields;
- three market states;
- map/table synchronization;
- blocked/empty/stale/conflict/permission states;
- no score/probability/benefit overclaim;
- sensitivity and approvals;
- mobile/desktop accessibility.

### End-to-end

- import official fixture → market card/map → source drilldown;
- source update → historical snapshot preserved → material change explanation;
- later scenario approval → package → Route Blitzer draft → read-back;
- outcome correction → retrospective update without history rewrite.

## 14. Production-readiness gates

No production use until:

- security/tenant/role review passes;
- source licenses and allowed uses are approved;
- source checksums/effective dates and refresh owner are configured;
- backup/restore and migration recovery are tested;
- monitoring/alerting for ingestion and stale sources exists;
- privacy/retention/export rules exist for property/address and commercial terms;
- tax/legal/claims review approves customer-facing language;
- UX owner accepts desktop/mobile interface;
- no representative fixtures appear as production facts;
- one named tenant/pilot is explicitly authorized;
- rollback/disable plan is documented and exercised.

## 15. Definition of Version 1 complete

Version 1 is complete when:

1. all three approved markets use real, cited source versions;
2. the interface recommends campaign design/readiness/research action for each—not one winner;
3. energy-community, adoption, inventory, utility, roof/property, compliance and installer/pathway evidence are represented at honest coverage;
4. conservative/expected/aggressive assumptions and sensitivity are inspectable;
5. customer and team economics are separate and appropriately permissioned;
6. confidence/blockers/overrides are auditable;
7. no output claims calibrated probability;
8. map/list/detail/command experience meets product quality;
9. leader approval remains required;
10. Route Blitzer is unchanged unless the later separately authorized draft-handoff milestone begins.
