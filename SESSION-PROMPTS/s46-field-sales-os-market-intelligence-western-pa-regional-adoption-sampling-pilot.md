# New Session Prompt — Field Sales OS Market Intelligence Western PA Regional Adoption Sampling Pilot

Copy everything inside the block below into a new Hermes session.

---

OBJECTIVE

Implement and verify a bounded Western Pennsylvania Regional Adoption Sampling Pilot inside the existing Field Sales OS Market Intelligence module.

Western Pennsylvania is already Erica's selected destination market. The purpose of this revised slice is not to estimate one Western PA solar-penetration rate and not to identify individual target homes. It is to determine which ZIP/ZCTA-based subregions inside the approved Western PA market show the strongest credible combination of:

- current visible rooftop-solar adoption evidence;
- sufficient residential-building context;
- useful geographic concentration/compactness;
- current, reviewable imagery;
- honest source coverage and uncertainty;
- exact overlap with current official energy-community geography.

The Stage 1 result should help a sales leader decide which candidate ZIP regions deserve deeper neighborhood and campaign-readiness research. It must not create a Route Blitzer campaign, home list, rep route, exact remaining-unsolarized inventory, customer propensity score, or homeowner marketing output.

This is an implementation session for Stage 1 only. Do not continue into Stage 2 finalist confirmation, Slice C, production deployment, or Route Blitzer handoff.

OWNER DECISIONS AND AUTHORIZATION

John approved the following revised product direction on 2026-08-21:

1. Run the pilot for one destination market only: Western Pennsylvania.
2. Define the candidate universe through current official energy-community overlap.
3. Use twelve ZIP/ZCTA-based candidate regions for initial screening.
4. Sample thirty reviewable residential roof-bearing buildings per candidate region: 360 Stage 1 reviewable observations total.
5. Stop after Stage 1 for owner evaluation before spending resources on a fresh finalist confirmation sample.
6. Use the sampling output to evaluate how regional visible-adoption evidence fits the Solar Intelligence product.
7. Shelve further permit-study development for solar sales-team use. Preserve the existing permit implementation as contextual evidence and a possible future installer-intelligence capability, but do not expand it in this slice.
8. The intended use is aggregate regional/ZIP-level feasibility and adoption research, not direct marketing to sampled individual homes.

This authorization does not itself authorize paid Google Solar API calls, production configuration, a Google contract, individual-home targeting, a campaign, Route Blitzer mutation, or Stage 2. Any Google call remains gated below.

APPROVED BASELINE

Read these completely before changing code:

1. `/root/projects/route-blitzer/docs/plans/2026-08-20-field-sales-os-market-intelligence-objective.md`
2. `/root/projects/route-blitzer/docs/market-intelligence/README.md`
3. `/root/projects/route-blitzer/docs/market-intelligence/03-geography-and-utility-brief.md`
4. `/root/projects/route-blitzer/docs/market-intelligence/04-rooftop-solar-source-benchmark-plan.md`
5. `/root/projects/route-blitzer/docs/market-intelligence/06-data-architecture-and-handoff.md`
6. `/root/projects/route-blitzer/docs/market-intelligence/07-market-intelligence-ux-ia.md`
7. `/root/projects/route-blitzer/docs/market-intelligence/08-phased-development-plan.md`
8. `/root/projects/route-blitzer/docs/market-intelligence/09-risk-register.md`
9. `/root/projects/route-blitzer/docs/market-intelligence/11-slice-a-implementation-report.md`
10. `/root/projects/route-blitzer/docs/market-intelligence/12-slice-b-implementation-report.md`
11. `/root/projects/route-blitzer/SESSION-PROMPTS/s44-field-sales-os-market-intelligence-slice-b-public-solar-property-evidence-benchmark.md`
12. `/root/projects/route-blitzer/SESSION-PROMPTS/s45-field-sales-os-market-intelligence-slice-b-owner-review.md`
13. the dated Market Intelligence continuations at the end of `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

Also inspect the actual Slice A/B implementation completely before selecting final names or paths:

- `server/migrations/045_market_intelligence_slice_a.sql`;
- `server/migrations/046_market_intelligence_slice_b.sql`;
- `server/internal/marketintelligence/`;
- `server/cmd/market-intelligence-ingest/`;
- `server/scripts/*market_intelligence*`;
- `server/internal/handler/sales_market_intelligence.go`;
- authenticated route registration in `server/cmd/server/main.go`;
- `ui/app/field-sales-preview/market-intelligence-view.tsx`;
- `ui/lib/field-sales-preview/market-intelligence-*`;
- `ui/app/field-sales-preview/preview.css`;
- focused Go/Python/TypeScript tests;
- the local isolated review workflow and processes.

Treat the approved objective, verified Slice A/B implementation, and the owner decisions above as settled. Do not reopen product boundaries unless implementation exposes a material contradiction, source-rights issue, privacy/security problem, or statistical blocker.

PRODUCT BOUNDARY

Market Intelligence remains the leader decision layer inside MindVault Field Sales OS. Route Blitzer remains campaign execution.

This revised slice owns only:

- Western PA energy-community-overlap candidate-region construction;
- lawful building/roof sampling-frame discovery and acquisition;
- exact ZCTA/tract/county/municipality/designation intersections;
- a frozen two-stage sampling protocol, with Stage 1 executed now;
- twelve Stage 1 candidate ZIP/ZCTA regions;
- 360 reviewable residential-building visual observations;
- restricted imagery-review and adjudication workflow;
- aggregate ZIP-region visible-adoption estimates and uncertainty;
- evidence-quality, imagery-age, reviewability, no-result and match metrics;
- Stage 1 candidate dispositions;
- owner/manager aggregate Market Intelligence UI;
- source-specific deletion verification;
- Stage 1 product-fit and decision-improvement evaluation.

Do not:

- modify Route Blitzer code, schema, APIs, data, campaigns, homes, visits, routes, territories, maps, media, deployment, or connector;
- create or activate a campaign;
- create a sampled-home marketing list;
- expose sampled addresses, coordinates, roof points, or imagery to ordinary leader/manager/rep APIs;
- ingest Route Blitzer field observations;
- add utility, tariff, installer/pathway, customer-economics, team-economics, scenario, ICP, campaign-package, outcome, retrospective, or return-campaign schemas;
- claim exact installed/PTO status from visual evidence;
- calculate remaining actionable/unsolarized homes;
- apply a saturation penalty;
- rank candidate regions by permit count alone;
- expand permit acquisition, permit-status research, or permit UI in this slice;
- purchase or trial a paid vendor;
- scrape Google Maps;
- call Google Solar API without passing the explicit gate below;
- continue into the Stage 2 fresh finalist sample.

REPOSITORIES AND SAFETY

Primary implementation repository:

`/root/business/mindvault-platform`

Planning/reference repository:

`/root/projects/route-blitzer`

At prompt creation both repositories remain heavily dirty with pre-existing tracked and untracked work. MindVault is on `master`, ahead 3 and behind 12. Route Blitzer is on `feat/blitz-campaign-builder-foundation`.

Before editing:

1. run `git status --short --branch` in both repositories;
2. inspect the actual Slice A/B migration, acquisition, fixture, store, read model, API, UI, tests and local processes;
3. trace current symbols/interfaces instead of assuming architecture from this prompt;
4. record exact intended implementation paths in `/tmp` working notes before writing.

Safety rules:

- do not pull, push, commit, reset, clean, stash, rebase, switch branches, or create a worktree;
- do not overwrite/reformat unrelated dirty files;
- preserve every existing untracked Field Sales OS path;
- use targeted edits only;
- do not run migrations or mutation tests against production, canonical, shared, or unknown databases;
- create a fresh disposable database already containing the Slice A/B schema, or a verified disposable forward copy;
- keep `DISABLE_BACKGROUND_WORKERS=true` for every local server;
- no production deployment, public tunnel, DNS, shared ingress, Cloudflare, or configuration changes;
- never print, log, commit, screenshot, or expose credentials, API keys, raw addresses, source secrets, database secrets, sampled coordinates, or restricted imagery;
- raw imagery/location/building working sets stay outside Git and browser storage;
- no external-system writes except lawful public-source reads and explicitly approved Google/test calls;
- use HMAC/secret-backed opaque analytical references for temporary sample identities, not an enumerable unsalted hash of a public address/building ID;
- keep the HMAC key in environment/secret storage and out of source control.

SLICE A/B FOUNDATION TO PRESERVE

The following must remain true:

- Western PA remains the ten-county Southwestern Pennsylvania Commission portfolio: Allegheny, Armstrong, Beaver, Butler, Fayette, Greene, Indiana, Lawrence, Washington and Westmoreland;
- Slice A remains reproducible: 786/283, 327/15, 309/3 and Statistical Area county results;
- Slice B adoption/property/source-rights evidence remains queryable and unchanged in meaning;
- permit application/issue/final states remain separate from installed/PTO;
- adoption, denominator and remaining inventory remain separate;
- unsupported remaining inventory remains withheld;
- no fixture fallback;
- owner/admin/authorized manager role behavior and rep denial remain intact;
- source versions, reconciliations, benchmark outputs and deletion evidence remain immutable;
- no address/home points appear in ordinary map/API output.

REVISED STAGE 1 DECISION QUESTION

The pilot must answer:

> Among twelve energy-community-overlap ZIP/ZCTA-based candidate regions inside the approved Western PA destination, which regions show sufficiently credible visible rooftop-solar adoption, residential-building scale, geographic concentration and evidence quality to advance to deeper neighborhood validation?

It must not answer:

- What percentage of all Western PA homes have solar?
- Which individual homes have or lack solar?
- Which homes should Erica knock?
- How many unsolarized actionable homes remain?
- Which ZIP is definitively campaign-ready?
- What homeowner or team economics apply?

ANALYTICAL GEOGRAPHY CONTRACT

ZIP is the leader-facing operational label, not the authoritative analytical geometry.

The candidate analytical region is:

> The residential-building area inside current official qualifying energy-community geometry, grouped under an operational ZIP/ZCTA label.

Required geography behavior:

- use exact current Treasury/IRS qualifying geometry and effective/source version;
- use Census ZCTA geometry for analysis/display when a ZIP-like polygon is needed;
- retain USPS ZIP only as an operational/display input where available;
- preserve exact county, municipality and Census tract intersections;
- keep Coal Closure and Statistical Area categories distinct;
- preserve accepted Statistical Area vintage;
- exclude Brownfield unless a separately approved parcel/site record exists;
- do not label an entire ZIP qualifying because it touches one tract;
- do not use land-area overlap alone as the adoption sampling frame;
- calculate residential-building-weighted overlap where the frame supports it;
- if one ZIP contains noncontiguous qualifying residential pockets, preserve separate analytical clusters under the same ZIP label;
- do not silently merge different municipalities, tracts, source vintages or source-rights states.

ENERGY-COMMUNITY CANDIDATE UNIVERSE

Energy-community overlap is the leader-selected universe constraint. It is not an additional rank score and must not be double-counted.

Build the complete Western PA candidate universe by:

1. intersecting all current qualifying Coal Closure tracts and Statistical Area geography with Western PA ZCTAs;
2. intersecting those exact qualifying portions with the approved building sampling frame;
3. calculating candidate building-frame size, tract/county/municipality membership and fragmentation;
4. identifying imagery availability/vintage at an aggregate or metadata-only stage;
5. retaining every candidate's source/version/effective date and overlap method;
6. rejecting or marking unavailable any candidate with prohibited source use or no defensible sampling frame.

Every candidate-universe row must expose:

- candidate region ID/version;
- ZCTA and display ZIP label;
- county/municipality;
- exact qualifying tract/geography IDs;
- designation category and accepted vintage;
- source version/checksum/effective period;
- qualifying residential-building frame count where supportable;
- total ZCTA residential-building frame count where supportable;
- residential-building overlap share;
- number and compactness of qualifying clusters;
- imagery availability/vintage/quality summary;
- source coverage/confidence;
- prohibited/unavailable states;
- reason when excluded from the twelve-candidate screen.

Do not infer homeowner incentive, tax benefit, installer compensation, utility support, or campaign readiness from energy-community status.

TWELVE-CANDIDATE SELECTION PROTOCOL

Pre-register the deterministic selection protocol before viewing any visual-adoption labels.

The twelve candidates must be balanced across supportable dimensions such as:

- urban, suburban, small-city and rural conditions;
- Coal Closure, Statistical Area, or both;
- county diversity;
- residential density/scale bands;
- compact versus somewhat fragmented qualifying geometry;
- tree-cover or imagery-review difficulty bands;
- imagery vintage/quality bands;
- building-frame/source-coverage bands.

Selection rules:

- no permit count as a hard filter or primary ordering factor;
- no visual solar label or provider confidence may influence candidate selection;
- no arbitrary 25% energy-overlap or solar-penetration threshold;
- no opaque score;
- no selection of only easy, current, unobstructed imagery;
- preserve reasons for candidates included, excluded, unavailable or held;
- if fewer than twelve defensible candidates pass the source/frame gate, do not invent candidates; stop or present the smaller explicit set for owner decision;
- if more than twelve pass, use the frozen stratified selection method and preserve the full candidate universe.

BUILDING SAMPLING FRAME

A statistically valid pilot requires a lawful population frame of roof-bearing buildings across the selected candidates.

Research and validate current candidate sources before implementation. Candidate families may include official federal/state/local building footprints, approved county GIS, or another lawfully licensed reusable footprint source. Public accessibility alone is insufficient.

Minimum source review:

- publisher/authority;
- exact URL/API/download/item ID;
- publication, update and effective dates;
- Western PA and candidate coverage;
- building versus parcel identity;
- geometry resolution and validity;
- occupancy/residential fields, if any;
- commercial/internal analytical use;
- bulk/API access;
- raw storage;
- derived labels/aggregates;
- internal display;
- attribution;
- audit retention;
- refresh/deletion requirements;
- known omissions, duplicates and stale buildings;
- decision: approved, limited, deferred or rejected.

Minimum sampling-frame fields:

- opaque source building identity;
- building footprint or approved center/geometry;
- source/version/date;
- ZCTA, tract, county and municipality intersection;
- energy-community intersection;
- approximate footprint/roof-size band where permitted;
- residential/nonresidential source class where lawfully supportable;
- duplicate/multi-building/unresolved state;
- sample inclusion probability/weight;
- no owner, mailing, phone/email, credit, protected attributes or unnecessary assessment/deed fields.

The statistical unit is a roof-bearing building, not a parcel, address, household, homeowner or accessory structure.

If only a general building frame is available, the review protocol may classify sampled buildings as residential, nonresidential, accessory or unresolved. It must preserve nonresponse and inclusion probabilities and must not silently replace difficult cases with convenient houses.

Do not present Allegheny-only coverage as the entire ten-county market. If a lawful frame cannot support the selected Western PA candidates outside Allegheny, stop and report the sampling-frame blocker or explicitly propose an Allegheny-limited pilot for owner approval. Do not silently narrow scope.

IMAGERY SOURCE GATE

Build the imagery adapter/provider boundary so the sampling/review workflow is not hard-coded to Google.

### Google Solar API

Current reviewed documentation says:

- Building Insights `solarPanels[]` are panels placed by Google's layout algorithm; they are modeled potential placements, not detected installed panels;
- Data Layers can return RGB aerial/satellite imagery;
- Solar API use is limited to energy-system feasibility for an address/geographic area, design/installation, or a defined downstream transaction;
- downstream marketing materials require user opt-in;
- Building Insights/Data Layers may be cached for up to 30 consecutive days and then must be deleted unless incorporated into fixed media for an allowed downstream transaction;
- attribution is required;
- standard Solar API is not a documented persistent bulk prospecting export.

Do not make any Google Solar API call unless all are true:

1. written Google/product/legal confirmation covers this exact workflow: bounded internal regional feasibility/adoption sampling, aggregate output only, no individual marketing or targeting;
2. owner approves a hard query/cost cap for the named Stage 1 pilot;
3. attribution is implemented;
4. a 30-day maximum raw-data deletion policy is executable and tested;
5. no standard API bulk prefetch or persistent market inventory is created;
6. sample locations are associated only with the approved regional research protocol;
7. provider credentials remain server-side;
8. the browser cannot select provider URL, key, radius, raw location or cache policy.

If any Google gate is missing, do not call it. Use an approved public imagery lane or stop with the exact blocker.

### Public imagery

Validate current lawful alternatives such as USGS/NAIP or state/local orthophoto items. For every retained imagery reference record:

- exact item/tile/resource ID;
- publisher;
- license and attribution;
- acquisition/image date;
- pixel resolution/quality;
- geography/coverage;
- raw storage/derived-label rights;
- checksum/reference;
- retrieval date;
- deletion/retention behavior;
- obstruction/tree/snow/no-result limitations.

Do not commit imagery files to Git.

SAMPLING PROTOCOL

Pre-register and freeze the Stage 1 protocol before retrieving/reviewing sampled imagery.

Per candidate region:

- target thirty reviewable residential roof-bearing buildings;
- total target: 360 reviewable observations;
- use a seeded, reproducible, spatially balanced probability sample;
- distribute draws across the candidate's underlying qualifying tracts/clusters/grid cells;
- preserve inclusion probabilities and any analysis weights;
- avoid selecting many adjacent roofs from one subdivision;
- preserve housing/footprint/tree-cover/image-vintage/source-coverage strata where supportable;
- freeze an ordered reserve draw list before labels are visible;
- define replacement only for pre-registered reviewability/eligibility failures, never because a roof appears negative, difficult or inconvenient;
- report all draws, exclusions, replacements, no-results and unresolved cases;
- do not force a candidate to thirty if the lawful frame or imagery cannot support it; mark the candidate insufficient.

Statistical rationale:

- with thirty reviewable simple-random observations, the worst-case approximate 95% margin is ±17.9 percentage points;
- Stage 1 is screening/triage, not a precise final estimate;
- do not show false decimal precision;
- preserve sample denominators and intervals;
- account for weights/stratification/nonresponse with an appropriate documented interval method;
- do not rank candidates whose uncertainty materially overlaps as if their order were certain;
- do not reuse Stage 1 as a Stage 2 confirmation sample without a separately approved analysis method.

REFERENCE/REVIEW LABEL CONTRACT

The visible-adoption label states are:

- visible rooftop array as of imagery date;
- likely visible rooftop array;
- no visible array as of imagery date;
- likely no visible array as of imagery date;
- indeterminate;
- image unavailable/no-result;
- nonresidential/not in denominator;
- accessory structure;
- building/parcel/frame match unresolved;
- source use prohibited;
- stale beyond protocol threshold.

Required invariants:

- visible evidence proves visible presence only as of imagery date;
- no visible array is not timeless no-solar;
- modeled Google/NREL panel placement is never existing-solar evidence;
- old imagery cannot contradict a later installation without temporal analysis;
- aggregate permit/project/EIA evidence never creates or removes a sample-unit label;
- source/provider confidence cannot create a reference label;
- an LLM may explain deterministic results but may not inspect imagery to create labels, reviewer decisions, adjudications, counts, thresholds, matches or source facts;
- no synthetic labels presented as truth.

Human review requirements:

- reviewers are blinded to permit/project candidate state and provider confidence;
- all visible/likely positives receive an independent second review;
- all conflicts and unresolved likely positives receive an independent second review;
- a seeded preselected random negative subset receives an independent second review;
- disagreement is preserved;
- a blinded adjudicator resolves disagreement;
- reviewer/adjudicator identity, timestamps and label lineage are retained;
- imagery date and label-as-of date/interval are mandatory;
- if independent human reviewers are unavailable, do not claim Stage 1 complete and do not substitute agent/LLM labels.

ESTIMAND AND METRICS

For each candidate region, estimate:

> The share of sampled, reviewable residential roof-bearing buildings with a clearly visible rooftop array as of the available imagery dates.

This is not household penetration, installed/PTO penetration, eligible-home penetration, or remaining-unsolarized inventory.

Required candidate metrics:

### Sampling/frame

- full candidate building-frame count;
- selected draw count;
- reviewable residential denominator;
- nonresidential/accessory/unresolved count;
- replacement/reserve usage;
- inclusion-weight distribution;
- spatial/stratum coverage;
- residential-frame coverage and known omissions.

### Visual adoption

- visible arrays;
- likely arrays;
- no visible array as of date;
- likely no visible array as of date;
- indeterminate;
- no-result/unavailable/prohibited;
- visible-array estimate;
- confidence/uncertainty interval;
- estimate contribution by image vintage/quality/stratum;
- no forced negative labels.

### Evidence quality

- imagery-date range, median and tail age;
- imagery quality/resolution distribution;
- tree/obstruction/snow/shadow/error taxonomy;
- building/frame match quality;
- reviewer agreement and disagreement;
- adjudication rate;
- manual review time;
- source/API latency and cost class;
- permitted stored coverage;
- deletion deadline and verification.

### Context, not sample labels

- exact energy-community category/overlap;
- current public permit/project aggregate context already available from Slice B;
- EIA aggregate context where relevant;
- no permit-driven candidate ranking;
- no utility/installer/economics claims.

CANDIDATE DISPOSITIONS

Stage 1 does not declare a final winner. Produce deterministic explainable dispositions:

- `advance_to_confirmation`;
- `more_sampling_or_research_required`;
- `hold_insufficient_evidence`;
- `source_or_imagery_unavailable`;
- `prohibited_use`.

Disposition should consider separately:

- visible-adoption estimate and uncertainty;
- residential-building scale;
- qualifying-cluster compactness;
- imagery reviewability/age;
- sample/frame coverage;
- indeterminate/no-result/match rates;
- source rights and freshness.

Do not:

- add an arbitrary saturation penalty;
- subtract visible arrays from a gross building frame and call the remainder actionable;
- use an opaque 0–100 score as the primary decision;
- double-count energy-community status after it defines the universe;
- declare small observed percentage differences meaningful when intervals overlap;
- claim a ZIP is campaign-ready.

NARROW DATA MODEL

Inspect actual Slice A/B names and reuse existing benchmark/source/property entities where coherent. Add only the narrow entities necessary for candidate universe, Stage 1 sampling, review/adjudication and aggregate result snapshots.

Conceptual needs:

- sampling protocol/version and frozen thresholds;
- candidate-region universe and selection decision;
- exact candidate geography/source manifest;
- building sampling frame/source identity;
- ordered frozen draw/reserve manifest;
- restricted temporary sample-unit identity/location reference;
- imagery source/item/date/quality/reference;
- reviewability/eligibility decision;
- independent reviews;
- disagreement/adjudication lineage;
- immutable candidate result snapshot;
- Stage 1 product-fit evaluation;
- source-specific retention/deletion execution.

Required characteristics:

- every tenant-owned row carries `company_id`;
- global source rows remain explicit global/read-only;
- raw location/address/building-provider IDs are restricted and absent from ordinary APIs/logs/fixtures/screenshots/exports/browser storage;
- ordinary analytical refs use a keyed HMAC/opaque server identity;
- source/version/checksum/effective/imagery dates are mandatory;
- prior protocols/samples/reviews/results remain queryable;
- accepted reviews and result snapshots are immutable;
- corrections/supersession preserve history;
- deletion can remove raw/time-limited imagery/location data while preserving permitted aggregate/source audit evidence;
- no broader Slice C–I schema.

ACQUISITION AND SOURCE BEHAVIOR

Extend the existing operator-triggered allowlisted pattern. Do not create a recurring worker.

Required behavior:

- source key selects server-owned configuration;
- no arbitrary URL/provider/path from browser or operator payload;
- timeout, response-size, content type/signature and schema bounds;
- deterministic paging/object-ID completeness where applicable;
- source metadata before/after acquisition; reject if the source changes mid-snapshot;
- immutable source versions/checksums;
- dry-run summary before commit;
- transactional commit;
- checksum/version idempotency;
- invalid/partial acquisition preserves the accepted current version;
- prior versions remain queryable;
- source-specific retention/deletion policy;
- bounded provider cost/query accounting without exposing credentials;
- no recurring scheduler.

REVIEWER WORKFLOW

Build a real restricted reviewer workflow if no existing suitable pattern exists.

Reviewer UI may show only what is required to label a sampled building:

- provider/public imagery through an approved server-owned retrieval/proxy path;
- opaque sample ID;
- imagery date/quality/attribution;
- residential/accessory/nonresidential/unresolved classification controls;
- visible-array label controls;
- obstruction/no-result/error taxonomy;
- reviewer confidence with clear meaning;
- submit/next;
- no permit/project status, provider confidence or candidate ZIP ranking while blinded.

Adjudicator UI must show:

- both independent reviews;
- disagreement fields;
- imagery/source/date;
- no candidate rank/provider confidence;
- final adjudication and reason.

Permissions:

- owner/admin and explicitly authorized reviewer only;
- manager sees aggregate progress/results only unless granted reviewer role;
- rep receives no sample units, imagery, labels, coordinates or benchmark controls;
- cross-tenant sample/review access fails closed.

BACKEND/API REQUIREMENTS

Follow authenticated tenant patterns. The browser must not select company, provider URL/key, raw artifact, source version, filesystem path, sample manifest path, candidate universe, seed, or cost cap.

Minimum ordinary aggregate read model:

- Western PA pilot status/protocol version;
- full candidate universe summary;
- twelve selected candidate regions and reasons;
- candidate geography/designation overlap;
- sampling progress/denominators;
- aggregate visible-adoption and evidence-quality metrics;
- uncertainty intervals;
- candidate disposition/reasons;
- source rights/freshness/retention;
- Stage 1 product-fit evaluation;
- no individual sampled location or imagery.

Restricted reviewer routes, if needed, must:

- derive tenant/reviewer/provider/sample scope server-side;
- return one authorized sample at a time;
- avoid raw provider URL/credential exposure;
- enforce blind-review state;
- reject completed/unauthorized/cross-tenant sample mutation;
- preserve immutable review lineage;
- verify write effects by read-back.

Every response carries relevant truth state, source/version/checksum, dates, permitted resolution/use, sample denominator, coverage, no-result/indeterminate rates, uncertainty and blockers.

FIELD SALES OS UI REQUIREMENTS

Add a clear Market Intelligence section such as `Regional Adoption Sampling` inside the existing dedicated shell.

Required aggregate interface:

1. Western PA destination context and Stage 1-only boundary;
2. explicit objective: compare candidate ZIP regions, not characterize all Western PA;
3. full energy-community-overlap candidate-universe summary;
4. twelve candidate ZIP/ZCTA cards/table rows;
5. exact tract/category/accepted-vintage and residential-weighted overlap;
6. screening sample progress and reviewable denominator;
7. visible/likely/indeterminate/no-result counts;
8. visible-array estimate and confidence interval;
9. imagery age/quality and review agreement;
10. residential frame size and qualifying-cluster compactness;
11. explainable candidate disposition;
12. map at permitted aggregate ZCTA/tract/cluster resolution plus table equivalent;
13. no sampled address/building points in ordinary map/API;
14. methodology/protocol/source/retention drilldown;
15. explicit “visible as of imagery date ≠ PTO/current operation” guardrail;
16. explicit “no visible array ≠ timeless no solar” guardrail;
17. explicit “energy-community designation ≠ homeowner benefit/commission” guardrail;
18. no remaining actionable-home count;
19. no permit expansion or permit-led rank;
20. no saturation penalty;
21. no fixture fallback;
22. owner/admin/authorized-manager aggregate access; rep denial;
23. desktop/mobile accessibility, keyboard operation, color-independent states and no page-level overflow.

STAGE 1 PRODUCT-FIT EVALUATION

Before closeout, compare the sampling result with the pre-sampling public baseline.

Required evaluation questions:

- Did visual sampling materially change which candidate ZIP regions should advance compared with designation, building-frame and source-readiness evidence alone?
- Did candidate estimates differ enough to be useful given uncertainty?
- Was imagery sufficiently current/reviewable?
- Were indeterminate/no-result/match rates manageable?
- Was the reviewer/adjudication burden acceptable?
- What was cost/latency/manual time per usable review?
- Did leaders understand the result without interpreting it as home targeting?
- Is the workflow provider-neutral and reusable in Buffalo/Rochester?
- Is a fresh Stage 2 confirmation sample worth the additional resource spend?

Do not answer these with invented business outcomes. Record actual Stage 1 evidence and owner-review questions.

PERMIT STUDY SHELVING

Preserve existing Slice B permit source versions, observations, UI context and tests. Do not delete or weaken them.

For this sales-team pilot:

- permit evidence may appear only as secondary aggregate context;
- permit counts do not choose the candidate universe;
- permit counts do not select the twelve candidates;
- no permit acquisition expansion;
- no final-inspection discovery;
- no new permit schemas or installer workflow;
- no property/permit identity matching for sampled homes.

Document a future installer-intelligence backlog concept only if useful; do not implement it.

TEST REQUIREMENTS

Use actual Go/TypeScript/Python tools and a fresh isolated PostgreSQL workflow.

At minimum implement and run:

### Geography/candidate tests

- exact ten-county Western PA boundary preserved;
- current qualifying Coal Closure/Statistical Area geometry/version;
- ZCTA/tract/county/municipality intersections;
- no whole-ZIP qualification from minimal touch alone;
- building-weighted overlap distinct from land-area overlap;
- noncontiguous qualifying clusters preserved;
- Brownfield not inferred;
- energy-community status not double-counted in disposition;
- twelve-candidate protocol frozen before visual labels;
- candidate selection independent of permit count/visual labels/provider confidence;
- fewer-than-twelve explicit unavailable behavior.

### Sampling tests

- seeded reproducibility;
- spatial balance/stratum coverage;
- exact thirty-reviewable target and ordered reserve rules;
- replacement cannot depend on solar label;
- inclusion probabilities/weights preserved;
- duplicate building/sample rejection;
- accessory/nonresidential/unresolved/no-result preserved;
- no silent convenience substitution;
- sample and reserve manifests checksummed;
- source update creates a new manifest/version;
- no broad Western PA rate derived from candidate samples.

### Review/adjudication tests

- LLM/provider confidence cannot create labels;
- blind review hides permit/project/candidate rank/provider confidence;
- positives/conflicts/preselected negatives require second review;
- disagreement preserved;
- adjudication lineage immutable;
- imagery date mandatory;
- visible/no-visible/likely/indeterminate/no-result/nonresidential/unresolved/prohibited distinct;
- no visual label becomes PTO/current operation;
- no negative label becomes timeless no-solar.

### Statistical tests

- candidate denominator and estimate against golden fixtures;
- interval arithmetic and zero-denominator unavailable handling;
- weighted/unweighted method matches protocol;
- no false decimal precision;
- overlapping intervals do not create deterministic rank certainty;
- dispositions follow frozen thresholds/rules;
- source/provider brand/order cannot alter thresholds;
- Stage 1 result does not become Stage 2 confirmation.

### Source/acquisition tests

- allowlisted source keys and arbitrary URL rejection;
- exact metadata/version/checksum;
- content type/schema/required fields;
- paging/object-ID completeness;
- timeout/size/partial failure;
- source changed mid-acquisition rejection;
- dry-run/commit/idempotency;
- invalid later release preserves accepted current version;
- license/prohibited source fails closed;
- cost/query cap;
- source-specific deletion verification.

### Database/auth/privacy tests

- additive migration on disposable Slice A/B schema;
- constraints/indexes/immutability/current pointers;
- company isolation;
- owner/admin/manager/reviewer/rep matrix;
- cross-tenant sample/review reads and writes fail closed;
- global sources read-only through tenant routes;
- browser inputs cannot expand company/provider/source/sample scope;
- restricted location/provider fields cannot serialize to ordinary API/log/export/browser storage;
- HMAC/opaque refs are not enumerable raw IDs;
- deletion cannot cross source/company scope;
- raw deletion preserves aggregate/source audit evidence;
- no production/shared database touched.

### API/UI tests

- full candidate universe and twelve selected candidates from real read model;
- sample progress/denominators match database;
- candidate metrics/dispositions reproduce;
- map/table synchronization;
- unavailable/prohibited/indeterminate/no-result/stale/conflict states;
- no home points or prohibited claims;
- rep/reviewer privacy behavior;
- no permit-led rank or saturation penalty;
- no fixture fallback;
- Slice A/B existing results unchanged.

### Build/browser QA

- affected Go tests/race/vet/build;
- Python source/sampling/statistics tests;
- TypeScript typecheck and focused UI tests;
- production UI build/export;
- real desktop/mobile browser QA against final isolated build;
- keyboard/labels/color-independent cues/table alternative;
- no page-level horizontal overflow;
- no console/page errors;
- source unavailable/prohibited fault injection;
- local owner review remains development/loopback-only;
- restricted reviewer flow exercised with authorized and denied roles.

REAL-DATA VERIFICATION

Before finalizing:

- compare candidate-universe counts/intersections with pinned official source versions;
- verify all twelve candidate reasons and source coverage;
- verify sample manifests and exact draw/reserve rows programmatically;
- verify 360 reviewable denominator or explicit candidate insufficiency;
- verify all reviews/adjudications are genuine authorized human actions;
- verify imagery dates/quality/item IDs;
- verify API/UI totals against database/read model;
- verify no representative fixture/invented solar label appears;
- verify no sample address/coordinate/building-provider ID appears in Git, ordinary API, logs, screenshots, exports or browser storage;
- verify deletion with read-back;
- verify raw Google data age never exceeds 30 days if Google is used;
- verify no Route Blitzer implementation/data/API or production state changed;
- verify existing Slice A/B official results and source history remain queryable.

Do not claim visual, statistical, license, privacy, deletion, reviewer or product-fit verification from code review alone. Execute it.

DOCUMENTATION AND HANDOFF

Create:

`/root/projects/route-blitzer/docs/market-intelligence/13-western-pa-regional-adoption-sampling-pilot.md`

It must include:

- owner decisions and revised objective;
- exact architecture/paths changed;
- building-frame and imagery source decisions;
- Google gate result and exact terms/use decision;
- candidate universe/intersection method;
- all candidate-universe counts;
- deterministic twelve-candidate selection protocol and selected candidates;
- sampling protocol, seed/version, reserve/replacement rules and statistical rationale;
- genuine reviewer/adjudication workflow and lineage;
- per-candidate real sample denominators/labels/intervals/quality metrics/dispositions;
- product-fit and decision-improvement comparison;
- source URLs/IDs/versions/checksums/dates/rights;
- privacy/HMAC/restricted-access posture;
- raw artifact handling and deletion read-back;
- schema/migration/recovery notes;
- API/read-model/UI contracts;
- tests/build/browser commands and actual outputs;
- known limitations and production/Stage 2 blockers;
- local isolated review URL if running;
- explicit statement that permit expansion, Stage 2, Slice C, Route Blitzer, campaign, Google marketing, paid vendor and production work did not start.

Append one targeted dated continuation to:

`/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

If Stage 1 is genuinely complete, create the next bounded prompt for owner evaluation/acceptance only. Do not create a Stage 2 implementation prompt unless John explicitly authorizes Stage 2 after seeing Stage 1.

Run:

- `git diff --check` in both repositories;
- equivalent whitespace/final-newline checks for every new/untracked file;
- final `git status --short --branch` in both repositories.

Report exact files created and modified.

DEFINITION OF DONE

This revised slice is complete only when all are true:

1. A working local/isolated Western PA Regional Adoption Sampling interface exists.
2. The complete candidate universe is derived from current official energy-community overlap and a lawful building frame.
3. ZIP/ZCTA is display/operational geography; exact tract/category/county/municipality geometry is preserved.
4. Energy-community status defines the universe but is not double-counted or interpreted as homeowner benefit/commission.
5. Twelve candidates are selected through a frozen balanced protocol independent of permits/visual labels/provider confidence.
6. A real seeded spatially balanced sample/reserve manifest exists for every candidate.
7. Stage 1 contains thirty reviewable residential buildings per candidate, or explicit source-backed insufficiency; no invented completion.
8. All visual labels are genuine authorized human reviews; LLM/provider output creates none.
9. Independent review/adjudication requirements are satisfied and queryable.
10. Candidate estimates, intervals, indeterminate/no-result/image-age/match/reviewer metrics reproduce from frozen inputs.
11. Stage 1 produces explainable dispositions without an opaque score, saturation penalty, permit-led ranking, home targets or campaign readiness.
12. Ordinary APIs/UI contain aggregate candidate evidence only and no sampled points/addresses/coordinates/raw provider IDs/imagery.
13. Source rights, permitted use/resolution, retention and deletion are implemented/tested.
14. Google is either explicitly approved under the exact gated workflow and deleted on time, or not called; no ambiguous Google dependency.
15. Tenant/role/privacy/immutability/prior-version behavior is proven in isolation.
16. Go, Python, database, API, UI model, typecheck, production build and desktop/mobile browser verification pass.
17. Slice A/B remain green and unchanged in meaning.
18. Stage 1 product-fit evaluation records actual decision improvement, cost/time/coverage and owner-review questions.
19. Raw artifacts are deleted with read-back while permitted audit evidence remains.
20. No Route Blitzer, campaign, permit expansion, paid vendor, production, recurring worker, Stage 2, Slice C or external business-record work occurs.
21. The implementation report records actual evidence, limitations and blockers.
22. Work stops for owner evaluation after Stage 1.

STOP CONDITIONS

Stop and report rather than weaken the product if:

- no lawful building sampling frame covers the intended Western PA candidates;
- completing the frame would silently limit the pilot to Allegheny;
- fewer than twelve defensible candidates exist and owner has not approved a smaller set;
- imagery rights do not permit the approved aggregate analytical workflow, labels, audit retention or required deletion;
- Google use remains ambiguous and no approved public alternative passes;
- Google calls would occur without written confirmation and owner cost cap;
- a real 360-reviewable Stage 1 sample cannot be built without convenience selection, invented units or prohibited data;
- independent human reviewers/adjudicator are unavailable;
- labels would require the LLM/provider to create reference truth;
- sampled locations/imagery cannot be kept out of ordinary APIs/logs/screenshots/browser storage;
- source update/paging cannot produce a complete frozen snapshot;
- HMAC/restricted identity/deletion behavior cannot be proven;
- completing the slice requires Route Blitzer mutation, campaign activation, production/shared mutation, paid purchase, permit expansion, Stage 2 or Slice C;
- tenant/role/privacy/deletion behavior cannot be proven in isolation.

Do not substitute synthetic labels, fake candidate ZIPs, modeled Google panel layouts presented as installed solar, source absence presented as no solar, broad Western PA prevalence, prose-only plans, fixture dashboards, or unsupported “best ZIP” claims.

END STATE

The session ends with a real, source-backed Stage 1 comparison of twelve energy-community-overlap ZIP/ZCTA candidate regions inside Western Pennsylvania, ready for owner evaluation of decision usefulness and Solar Intelligence product fit.

It does not end with a final campaign, sampled-home marketing list, individual target inventory, remaining-unsolarized count, Stage 2 confirmation, permit expansion, economics, Route Blitzer handoff, Google bulk dependency, paid vendor, or production deployment.

---
