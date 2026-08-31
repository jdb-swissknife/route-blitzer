# New Session Prompt — Field Sales OS Market Intelligence Western PA Regional Adoption Sampling Pilot Owner Review

Copy everything inside the block below into a new Hermes session.

---

OBJECTIVE

Conduct a bounded owner review and acceptance gate for the completed Western Pennsylvania Regional Adoption Sampling Pilot described by S46.

This is a review/acceptance session. It is not permission to implement Stage 2, add a fresh finalist sample, begin Slice C, create a Route Blitzer campaign, identify homes, purchase a vendor, call Google Solar API, deploy to production, or expand the permit study.

The review must determine whether the completed Stage 1 evidence is real, source-backed, privacy-safe, statistically honest, understandable to a sales leader, and useful enough to justify a future owner decision. The review must not manufacture an acceptance result when the S46 implementation report, data, human review lineage, or deletion evidence is absent.

The approved product question remains:

> Among the selected energy-community-overlap ZIP/ZCTA-based candidate regions inside the approved Western Pennsylvania destination, which regions show sufficiently credible visible rooftop-solar evidence, residential-building scale, geographic concentration, imagery reviewability, and source quality to justify deeper research?

This remains a regional research question. It is not a household penetration estimate, installed/PTO estimate, current roof-condition claim, remaining-unsolarized inventory, homeowner propensity, campaign-ready ranking, route plan, or marketing list.

PRECONDITION AND HONEST-STOP RULE

Before presenting any owner review, establish whether S46 is genuinely complete.

The expected implementation report is:

`/root/projects/route-blitzer/docs/market-intelligence/13-western-pa-regional-adoption-sampling-pilot.md`

The expected handoff continuation is a dated Stage 1 implementation section at the end of:

`/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

If the implementation report is absent, incomplete, clearly marked as a plan rather than an executed result, or does not contain actual evidence for the candidate universe, source decisions, sample manifests, human reviews, aggregate outputs, and deletion verification, do not present a completed Stage 1 review.

In that case:

1. state that S46 has not reached owner-review readiness;
2. record the exact missing evidence in a temporary review note or terminal output without claiming acceptance;
3. do not invent candidate IDs, ZIPs, counts, visual labels, intervals, reviewer actions, or product-fit outcomes;
4. do not create a Stage 2 implementation prompt;
5. do not silently implement missing S46 work under this review prompt;
6. stop after reporting the blocker and exact next bounded decision.

If S46 is complete, continue only with the verification and owner-review protocol below.

OWNER AUTHORIZATION AND DECISION BOUNDARY

John approved the following S46 direction on 2026-08-21:

1. one destination market: Western Pennsylvania;
2. the existing ten-county Southwestern Pennsylvania Commission portfolio;
3. candidate-universe construction from current official energy-community overlap;
4. twelve ZIP/ZCTA-based initial-screen candidates, if twelve defensible candidates exist;
5. a target of thirty reviewable residential roof-bearing buildings per candidate, or an explicit source-backed insufficiency;
6. Stage 1 only, followed by owner evaluation;
7. aggregate regional research rather than direct sampled-home marketing;
8. no further sales-team permit-study expansion in this slice.

That authorization does not approve:

- paid Google or other vendor calls;
- Google Solar API or Google Maps use;
- production configuration or deployment;
- persistent bulk imagery or market inventory;
- individual-home targeting;
- a campaign, route, home list, or rep handoff;
- Stage 2 confirmation sampling;
- Slice C or later schemas;
- Route Blitzer mutation;
- homeowner economics, installer economics, utility claims, or commission claims.

APPROVED BASELINE

Read these files completely before changing anything:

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
11. `/root/projects/route-blitzer/docs/market-intelligence/13-western-pa-regional-adoption-sampling-pilot.md`, if present
12. `/root/projects/route-blitzer/SESSION-PROMPTS/s44-field-sales-os-market-intelligence-slice-b-public-solar-property-evidence-benchmark.md`
13. `/root/projects/route-blitzer/SESSION-PROMPTS/s45-field-sales-os-market-intelligence-slice-b-owner-review.md`
14. `/root/projects/route-blitzer/SESSION-PROMPTS/s46-field-sales-os-market-intelligence-western-pa-regional-adoption-sampling-pilot.md`
15. the dated Market Intelligence continuations at the end of `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`.

Inspect the actual S46 implementation in `/root/business/mindvault-platform`, not merely the report. At minimum inspect:

- `server/migrations/045_market_intelligence_slice_a.sql`;
- `server/migrations/046_market_intelligence_slice_b.sql`;
- any S46 migration added after Slice B;
- `server/internal/marketintelligence/`;
- `server/cmd/market-intelligence-ingest/`;
- `server/scripts/*market_intelligence*`;
- any building-frame, candidate-selection, sampling, imagery, review, adjudication, deletion, or product-fit scripts;
- `server/internal/handler/sales_market_intelligence.go`;
- authenticated route registration in `server/cmd/server/main.go`;
- `ui/app/field-sales-preview/market-intelligence-view.tsx`;
- `ui/lib/field-sales-preview/market-intelligence-*`;
- `ui/app/field-sales-preview/page.tsx`;
- `ui/app/field-sales-preview/preview.css`;
- focused Go, Python, database, API, TypeScript, and UI tests;
- the documented isolated review scripts and running processes.

Treat Slice A and Slice B as accepted foundations only to the extent their existing reports and read-back still verify them. Do not weaken or reinterpret them during S47.

REPOSITORIES AND SAFETY

Primary implementation repository:

`/root/business/mindvault-platform`

Planning/reference repository:

`/root/projects/route-blitzer`

At prompt creation both repositories are heavily dirty with unrelated and earlier Field Sales OS work. Before any action:

1. run `git status --short --branch` in both repositories;
2. identify whether any S46 report or S46 implementation files already exist;
3. inspect actual symbols, routes, migrations, scripts, tests, and local processes;
4. write exact intended review artifacts and any proposed corrective paths to `/tmp` working notes before editing.

Safety rules:

- do not pull, push, commit, reset, clean, stash, rebase, switch branches, or create a worktree;
- do not overwrite or reformat unrelated dirty files;
- preserve all existing untracked Field Sales OS and Market Intelligence paths;
- do not run migrations or mutation tests against production, canonical, shared, or unknown databases;
- use a fresh disposable database or a verified disposable forward copy containing Slice A/B and the accepted S46 schema;
- keep `DISABLE_BACKGROUND_WORKERS=true` for every local server;
- keep review services loopback-only and development-only unless a previously approved isolated URL is explicitly documented;
- no production deployment, public tunnel, DNS, shared ingress, Cloudflare configuration, or configuration change;
- never print, log, commit, screenshot, export, or expose credentials, API keys, raw addresses, owner data, parcel IDs, building-provider IDs, sampled coordinates, restricted imagery, or source secrets;
- raw imagery/location/building working sets remain outside Git and browser storage;
- do not use an enumerable unsalted public-address hash as a sample identity;
- use the S46 HMAC/opaque identity contract and keep the HMAC key out of source control;
- no external-system writes except lawful public-source reads or explicitly approved isolated test calls;
- do not ask the owner to approve a result before the exact underlying evidence has been read back.

S46 CONTRACT TO VERIFY

The review must verify the following contract rather than merely restate it.

Geography:

- Western Pennsylvania is the ten-county Southwestern Pennsylvania Commission portfolio: Allegheny, Armstrong, Beaver, Butler, Fayette, Greene, Indiana, Lawrence, Washington, and Westmoreland;
- the current official qualifying energy-community source/version/effective period is pinned;
- Coal Closure and Statistical Area categories remain distinct;
- accepted Statistical Area vintage is explicit;
- Brownfield is not inferred without a separately approved parcel/site record;
- exact ZCTA, tract, county, and municipality intersections are preserved;
- ZIP is an operational/display label, not the authoritative analytical geometry;
- minimal land-area touch does not qualify an entire ZIP;
- qualifying residential-building overlap is distinct from land-area overlap;
- noncontiguous qualifying residential pockets remain separate analytical clusters;
- the full candidate universe is preserved, including excluded, unavailable, and held candidates.

Candidate selection:

- selection protocol/version and seed or deterministic ordering are frozen before visual labels are available;
- selection is independent of visual-adoption labels, provider confidence, imagery convenience, and permit count;
- candidate selection is explainable through registered strata and tie-break rules rather than an opaque score;
- twelve candidates are present only if twelve defensible candidates actually passed the source and frame gates;
- if fewer than twelve passed, the interface says so and preserves the explicit insufficiency;
- urban/suburban/small-city/rural, county, designation, scale, fragmentation, tree/imagery difficulty, and source-coverage balance are represented where supportable;
- no arbitrary energy-overlap threshold, solar threshold, permit threshold, or saturation penalty was added;
- the selection was not narrowed silently to Allegheny because other counties were harder to source.

Building frame:

- the frame publisher/authority, URL or item ID, version, update/effective date, coverage, rights, storage, derived-label use, internal display, retention, deletion, and omissions are recorded;
- the statistical unit is a roof-bearing building, not a parcel, address, household, homeowner, or accessory structure;
- source building identity is restricted and not returned by ordinary aggregate routes;
- residential/nonresidential/accessory/unresolved source classes are distinct;
- duplicate, multi-building, and unresolved states are preserved;
- inclusion probabilities, sample weights, spatial cells, strata, and frame coverage are retained;
- owner, mailing, phone/email, credit, protected attributes, and unnecessary assessment/deed fields are absent;
- Allegheny-only coverage is not presented as ten-county Western Pennsylvania coverage.

Imagery and source rights:

- the provider boundary is server-owned and provider-neutral;
- every retained imagery reference has item/tile/resource ID, publisher, license/attribution, image date, resolution/quality, coverage, rights, checksum/reference, retrieval date, and retention/deletion state;
- imagery files are not committed to Git;
- no Google Solar API call occurred unless the exact written legal/product confirmation, owner cost cap, attribution, 30-day deletion control, and non-bulk workflow were all documented and verified;
- if any Google gate was absent, Google was not called and the report states the exact blocker;
- public imagery lanes are not used beyond their permitted resolution/use;
- old imagery is labeled old and cannot be presented as current roof condition;
- modeled panel placement is never presented as existing installed solar.

Sampling:

- the Stage 1 protocol is frozen before sampled imagery labels were reviewed;
- each selected candidate has a seeded, reproducible, spatially balanced draw and ordered reserve manifest;
- draws are distributed across qualifying tracts, clusters, grid cells, and supportable strata;
- adjacent roofs from a single subdivision were not silently overrepresented;
- replacement rules are pre-registered and are based only on eligibility/reviewability failures, never on a negative or difficult visual label;
- every draw, exclusion, replacement, reserve use, no-result, unresolved match, and nonresponse is accounted for;
- a candidate is marked insufficient rather than forced to thirty when the frame or imagery cannot support it;
- no Stage 1 manifest is reused as a Stage 2 confirmation sample;
- sample/reserve manifests and source versions are checksummed.

Review and adjudication:

- visible rooftop array evidence is interpreted only as of the available imagery date;
- no visible array is not timeless no-solar;
- the labels remain distinct: visible array, likely visible array, no visible array as of date, likely no visible array as of date, indeterminate, unavailable/no-result, nonresidential, accessory, unresolved match, prohibited use, and stale;
- permit/project status and provider confidence were hidden from blinded reviewers;
- an LLM or provider confidence did not create a reference label, reviewer decision, adjudication, count, threshold, source fact, or match;
- all positives, conflicts, unresolved likely positives, and preselected random negatives have an independent second review;
- disagreements are retained;
- a blinded adjudicator resolved disagreements where required;
- reviewer/adjudicator identity, timestamps, label lineage, imagery date, and label-as-of interval are retained;
- if independent human reviewers or an adjudicator were unavailable, Stage 1 is not complete.

Estimand and statistics:

- the displayed estimand is the share of sampled, reviewable residential roof-bearing buildings with a clearly visible rooftop array as of the available imagery dates;
- it is not household penetration, installed/PTO penetration, eligible-home penetration, or remaining inventory;
- reviewable residential denominators exclude nonresidential, accessory, unresolved, prohibited, unavailable, and indeterminate cases according to the frozen protocol rather than silently recoding them;
- inclusion weights and stratification are incorporated according to a documented interval method;
- zero-denominator and unavailable cases are explicit;
- intervals do not use false decimal precision;
- overlapping intervals are not described as certain rank order;
- thirty simple-random reviewable observations have an approximate worst-case 95% margin of ±17.9 percentage points, but the actual displayed interval must reflect the implemented method and denominator;
- Stage 1 is screening/triage, not a precise final estimate and not a final winner declaration.

Candidate dispositions:

- dispositions are one of `advance_to_confirmation`, `more_sampling_or_research_required`, `hold_insufficient_evidence`, `source_or_imagery_unavailable`, or `prohibited_use`;
- reasons expose separate evidence dimensions: adoption estimate/uncertainty, residential scale, qualifying-cluster compactness, imagery freshness/reviewability, frame/sample coverage, indeterminate/no-result/match rates, and source rights/freshness;
- energy-community status defines the universe but is not double-counted as a rank score;
- permit counts are secondary aggregate context only;
- no disposition claims campaign readiness, homeowner benefit, commission, customer propensity, or remaining actionable homes;
- no opaque 0–100 score or saturation penalty is used as the primary decision.

ORDINARY API/UI PRIVACY CONTRACT

Verify the ordinary aggregate API and UI contain only permitted aggregate evidence:

- pilot status and protocol version;
- complete candidate-universe summary;
- selected candidate labels and deterministic reasons;
- exact designation category/vintage and tract/county/municipality summary;
- residential-weighted overlap and cluster compactness at permitted resolution;
- frame/sample progress and denominators;
- visible/likely/indeterminate/no-result counts;
- visible-array estimate and uncertainty interval;
- imagery age/quality and reviewer-agreement metrics;
- source rights/freshness/retention/deletion state;
- Stage 1 product-fit evaluation and limitations.

Ordinary leader/manager routes must not serialize:

- sampled addresses;
- raw coordinates or roof points;
- raw provider/building/parcel IDs;
- imagery payloads or restricted artifact URLs;
- owner or occupant data;
- individual sample labels or reviewer notes;
- a home list, eligible-home count, remaining-unsolarized count, route, campaign, or marketing output.

Verify role behavior:

- owner/admin can see aggregate Stage 1 evidence;
- an explicitly authorized manager can see only the aggregate scope granted by the implementation;
- a reviewer can access only the restricted review workflow and authorized tenant/sample scope;
- a manager without reviewer authorization cannot obtain sample units or imagery;
- a representative receives no sample unit, imagery, label, coordinate, benchmark control, or restricted source detail;
- cross-tenant sample, review, aggregate, and deletion access fails closed;
- browser inputs cannot select company, provider URL/key, source version, seed, sample path, raw artifact, HMAC key, or cost cap.

OWNER REVIEW PREPARATION

If the preconditions pass, reconstruct or verify the documented loopback-only isolated environment. Do not use production or a shared database.

The review environment must have:

- the accepted Slice A/B schema and S46 additive schema;
- a disposable database with committed S46 source/sample/result data;
- `DISABLE_BACKGROUND_WORKERS=true`;
- server-owned local review configuration;
- no live Google, vendor, Route Blitzer, or production dependency unless explicitly documented as an approved isolated test and not a source of claimed Stage 1 truth;
- a stable local review URL recorded in the implementation report or generated during this session.

Use a fresh no-token browser context at least once. If local owner bootstrap exists, verify it is loopback-only, development-only, disabled by default, and restricted to the server-configured isolated owner/admin/manager identity. Do not weaken production authentication to make the review work.

Review the interface in this order:

1. Western PA destination context and Stage 1-only boundary;
2. explicit objective and non-objective guardrails;
3. full candidate-universe count and source/readiness summary;
4. selected candidate table/cards;
5. exact designation/tract/county/municipality and accepted-vintage detail;
6. residential-weighted energy overlap and cluster compactness;
7. frame size, draw count, reserve usage, reviewable denominator, and coverage;
8. visible/likely/no-visible/likely-no-visible/indeterminate/no-result/prohibited counts;
9. interval and uncertainty explanation;
10. imagery date/age/quality and match-quality evidence;
11. reviewer agreement, conflict, adjudication, and manual-time metrics;
12. candidate disposition and reason detail;
13. methodology, source, rights, retention, and deletion drilldown;
14. aggregate map and table alternative;
15. all explicit guardrails against PTO/current-operation, timeless no-solar, homeowner benefit, commission, campaign readiness, and remaining inventory claims;
16. owner/manager aggregate access and representative denial.

The interface must remain usable on desktop and mobile, with keyboard operation, color-independent states, accessible labels, table-equivalent information, and no page-level horizontal overflow.

REQUIRED READ-BACK VERIFICATION

Perform actual read-back checks against the disposable database, authenticated API, and final UI. Do not infer these from source code alone.

Candidate and geography:

- count the complete Western PA candidate universe;
- verify all source/version/effective-date/checksum references;
- verify selected versus excluded/unavailable/held candidates;
- verify exact tract/category/county/municipality intersections;
- verify no whole-ZIP qualification from minimal geometry touch;
- verify residential-building-weighted overlap is not land-area overlap;
- verify clusters and fragmentation are preserved;
- verify Brownfield is not silently included;
- verify fewer-than-twelve behavior if applicable.

Sampling:

- programmatically read every ordered draw and reserve row or an approved aggregate proof plus restricted manifest checksum;
- verify candidate counts and target/shortfall status;
- verify seed/protocol/source-manifest checksums;
- verify spatial/stratum coverage;
- verify inclusion probabilities and weights;
- verify replacement reasons do not depend on solar labels;
- verify duplicate rejection and no convenience substitution;
- verify no Stage 2 label or confirmation state is present.

Reviews:

- verify the number of genuine authorized human reviews and second reviews;
- verify positive/conflict/random-negative second-review coverage;
- verify disagreement and adjudication lineage;
- verify imagery dates and label-as-of intervals;
- verify reviewers were blinded to prohibited context;
- verify no LLM/provider-generated label has been accepted as reference truth;
- verify no synthetic label or representative fixture is being shown as a Stage 1 result.

Metrics:

- reproduce each candidate's counts from frozen input rows;
- reproduce denominator, numerator, no-result, indeterminate, match, stale, and prohibited rates;
- reproduce the documented interval method and rounding;
- verify overlapping intervals do not produce certainty language;
- verify dispositions from deterministic rules and reasons;
- verify source/provider order and brand cannot change outcomes;
- verify aggregate metrics never become an all-Western-PA prevalence claim.

Privacy and retention:

- inspect JSON responses, API errors, browser storage, screenshots, exports, local server logs, Git-tracked files, and new/untracked files for raw addresses, coordinates, raw IDs, imagery, owner data, and restricted source payloads;
- verify HMAC/opaque analytical references are not enumerable raw identifiers;
- verify source-specific deletion read-back removes raw/time-limited location and imagery artifacts;
- verify permitted aggregate/source audit evidence remains queryable;
- verify deletion cannot cross company or source scope;
- verify no raw Google data exceeds 30 days if Google was used under an approved gate;
- verify no Route Blitzer, production, canonical, shared, or external business record changed.

API/UI:

- compare API totals to database totals;
- compare UI totals to API/read-model totals;
- verify table/map synchronization only at permitted aggregate resolution;
- verify source-unavailable, prohibited, stale, no-result, indeterminate, conflict, and insufficient states;
- verify representative denial;
- verify no fixture fallback on aggregate source/read-model errors;
- verify no permit-led rank, saturation penalty, home target, remaining inventory, or campaign-ready language leaks into the result.

OWNER REVIEW QUESTIONS

Present actual evidence and ask the owner to decide each question separately:

1. Is the candidate universe faithful to current official energy-community overlap and the approved Western PA boundary?
2. Is ZIP/ZCTA useful as the leader-facing label while exact tract/category/county/municipality geometry remains visible?
3. Are the selected candidates balanced enough across geography, density, designation, fragmentation, imagery difficulty, and source coverage?
4. Is the building frame lawful, sufficiently complete, and appropriately restricted for aggregate regional research?
5. Is the thirty-reviewable-building target achieved per candidate, or are documented insufficiencies understandable and acceptable?
6. Are the imagery dates, source rights, resolution, and retention/deletion controls sufficient for this bounded use?
7. Does “visible array as of imagery date” remain clearly distinct from installed/PTO/current operation?
8. Does “no visible array as of imagery date” remain clearly distinct from timeless no-solar?
9. Are uncertainty, indeterminate cases, no-results, stale imagery, and unresolved matches understandable without false precision?
10. Are the candidate dispositions useful as research triage without being interpreted as campaign readiness?
11. Did the visual sample materially change the pre-sampling evidence-based view of which candidates deserve deeper research?
12. If it changed the view, is the change supported by enough evidence given overlapping intervals?
13. Was reviewer/adjudication burden acceptable for the quality obtained?
14. Were latency, cost class, and manual time acceptable for a bounded Stage 1 pilot?
15. Did leaders understand the output as regional research rather than home targeting?
16. Is this workflow sufficiently provider-neutral to reuse in Buffalo/Rochester later?
17. Is a fresh Stage 2 confirmation sample worth additional resource spend?
18. What exact evidence must exist before any Stage 2 authorization would be considered?

OWNER DECISION STATES

For each review area, record one of:

- `accepted`;
- `accepted_with_documented_limitation`;
- `requires_bounded_corrective_fix`;
- `rejected_with_reason`;
- `not_reviewable_missing_evidence`.

Do not collapse these into a single “best ZIP” or a single product score.

A Stage 1 owner acceptance means only that the owner accepts the bounded evidence and limitations for evaluation. It does not authorize Stage 2, campaign work, direct marketing, production, Google, paid vendors, or Route Blitzer handoff.

CORRECTIVE-FIX GATE

If owner review exposes a defect, first classify it.

A pure implementation defect within the accepted S46 contract may be fixed only with the smallest targeted change and complete retesting. Examples include:

- a read-model total not matching the database;
- a role denial regression;
- an accessible label missing while the underlying state is correct;
- a deterministic formatting or interval-display defect;
- a deletion verification read-back bug;
- an API serialization leak that can be removed without changing the approved evidence meaning.

Do not silently patch material interpretation changes. Obtain explicit owner agreement before changing:

- source approval or license interpretation;
- candidate-universe membership;
- frame scope or coverage claim;
- sample protocol, seed, weights, replacement rule, or interval method;
- human label taxonomy or adjudication standard;
- candidate counts or dispositions;
- imagery/provider use or retention terms;
- any claim that would alter the product boundary.

If a corrective fix is performed:

1. record the defect and owner decision;
2. preserve prior accepted rows, protocols, manifests, reviews, and result snapshots;
3. create a new version/superseding record rather than mutating immutable evidence;
4. rerun affected tests and read-back checks;
5. update the S46 implementation report with actual changed paths and outputs;
6. do not call the slice accepted until the corrected evidence is independently verified.

CLOSEOUT DOCUMENTATION

If S46 is complete and reviewed, append one targeted dated Stage 1 owner-review section to:

`/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

The section must include:

- review date and actual local review URL if used;
- implementation-report path;
- exact owner decision for each review area;
- actual candidate-universe and selected-candidate totals;
- actual per-candidate sample denominators or explicit insufficiency;
- actual review/adjudication completion state;
- actual visible-adoption counts, intervals, uncertainty, quality, and disposition outputs;
- actual source/imagery rights and deletion result;
- actual privacy/API/UI verification result;
- documented limitations and unresolved blockers;
- whether Stage 1 materially improved the pre-sampling decision;
- whether owner requests or declines a separately authorized Stage 2 decision;
- explicit statement that no Stage 2 implementation, Slice C, Route Blitzer, campaign, home list, paid vendor, Google marketing/bulk dependency, permit expansion, production deployment, or external business-record work occurred.

If S46 is incomplete, do not append a false implementation-complete or accepted section. A blocker note may be added only if it accurately describes the review finding and preserves existing handoff history.

If code is changed, update:

`/root/projects/route-blitzer/docs/market-intelligence/13-western-pa-regional-adoption-sampling-pilot.md`

with actual corrective paths, tests, outputs, and supersession/deletion notes. Do not rewrite unrelated documentation.

Do not create a Stage 2 implementation prompt from this session. If the owner later authorizes Stage 2, that authorization must produce a separate bounded prompt after the Stage 1 evidence and decision record are available.

FINAL VERIFICATION COMMANDS

Run the actual affected checks appropriate to the verified implementation, including:

- focused Go tests, race tests, vet, and builds;
- Python source/acquisition/sampling/statistics tests;
- disposable PostgreSQL migration/import/integration/read-back tests;
- TypeScript typecheck and focused Market Intelligence tests;
- production UI build/export without deployment;
- isolated authenticated API tests for owner/admin/manager/reviewer/rep and cross-tenant denial;
- desktop and mobile browser QA against the final isolated build;
- browser console/page-error capture;
- no-overflow, keyboard, accessible-label, color-independent-state, map/table-alternative, source-fault, prohibited-use, and no-fixture-fallback checks;
- raw artifact deletion and read-back;
- `git diff --check` in both repositories;
- equivalent trailing-whitespace/final-newline checks for every new or modified review/report/prompt file;
- final `git status --short --branch` in both repositories.

Report actual command results. Do not call a blocked or partial command a pass. Preserve pre-existing unrelated failures as pre-existing and identify the exact package/path where they occur.

DEFINITION OF DONE

This owner-review session is complete only when one of the following truthful end states is reached:

A. S46 is complete and the owner review record contains actual evidence-backed decisions, verified limitations, and a clear stop before Stage 2; or

B. S46 is not reviewable, and the session records the exact missing implementation/report/evidence blocker without inventing completion or acceptance; or

C. a bounded corrective fix is explicitly authorized, implemented minimally, and fully reverified, followed by an owner decision that still stops before Stage 2.

A completed review must verify, not merely claim:

1. the full candidate universe and exact energy-community geometry contract;
2. the selected-candidate protocol and reasons;
3. the frame/source rights and coverage state;
4. the frozen sample/reserve manifests;
5. genuine human review and adjudication lineage;
6. candidate estimates, intervals, denominators, and uncertainty;
7. evidence-quality, imagery-age, match, no-result, indeterminate, and review metrics;
8. explainable dispositions without an opaque score or saturation penalty;
9. aggregate-only ordinary APIs/UI with no sampled locations or imagery;
10. source-specific retention/deletion read-back;
11. owner/admin/manager/reviewer/rep and cross-tenant behavior;
12. desktop/mobile accessibility and browser health;
13. unchanged Slice A/B meaning;
14. no Route Blitzer, campaign, paid vendor, Google bulk/marketing, permit expansion, production, recurring worker, Stage 2, Slice C, or external-business-record work.

STOP CONDITIONS

Stop and report rather than weakening the product if:

- the S46 implementation report is missing or prose-only;
- candidate-universe counts or intersections cannot be reproduced;
- the lawful building frame does not cover the intended Western PA scope;
- the result silently narrows to Allegheny;
- fewer than twelve candidates exist without an explicit owner decision;
- sample manifests, weights, reserve rules, or checksums are absent;
- the claimed 360 reviewable observations cannot be verified and insufficiency is not documented;
- visual labels are synthetic, LLM-created, provider-confidence-created, or unaudited;
- independent reviewers or adjudicator evidence is absent;
- imagery rights, raw retention, attribution, or deletion cannot be verified;
- Google use is ambiguous or violates the exact gate;
- sample locations or raw provider IDs appear in ordinary APIs, logs, screenshots, exports, Git, or browser storage;
- an interval, rank, disposition, permit state, or source absence is being overclaimed;
- the UI creates a home list, remaining-inventory count, campaign-ready language, homeowner benefit, or commission claim;
- the owner-review task would require Stage 2, Slice C, Route Blitzer mutation, production/shared mutation, a paid purchase, or external business-record work;
- tenant, role, immutability, HMAC, or deletion behavior cannot be proven in isolation.

Do not substitute synthetic candidates, fake ZIPs, invented visual labels, modeled panel layouts, source absence as no solar, broad Western Pennsylvania prevalence, prose-only review claims, or an unsupported “best ZIP” conclusion.

END STATE

The session ends with an actual owner-review record for the Western PA Regional Adoption Sampling Pilot—or with an honest blocker stating why the pilot is not yet reviewable.

It does not end with a final campaign, sampled-home marketing list, individual target inventory, remaining-unsolarized count, Stage 2 implementation, Slice C, permit expansion, homeowner economics, installer economics, Route Blitzer handoff, Google bulk dependency, paid vendor, or production deployment.

---
