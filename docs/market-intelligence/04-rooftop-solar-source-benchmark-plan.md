# Rooftop-solar adoption, roof, and property source benchmark plan

Date: 2026-08-20
Status: Plan only; no vendor selected
Citations: `02-source-registry.md`

## 1. Benchmark decision

The benchmark must answer two separate questions:

1. Which sources best detect existing residential rooftop solar and adoption density?
2. Which sources best create a defensible denominator of eligible residential roofs and remaining unsolarized homes?

A source can perform well on one and fail the other. No source wins because it returns the most rows.

## 2. Candidate source lanes

| Lane | Candidate sources | What it can establish | Main limitations | V1 posture |
|---|---|---|---|---|
| Official permit | Buffalo permit data; Rochester/local AHJ data; county/municipal permits | permit application/issue/status at address or parcel | permit does not prove install/PTO; taxonomy, duplicates, lag and suburban fragmentation | Ingest where terms/schema pass |
| Utility/program/interconnection | utility DG records; NY-Sun project data where lawful | application, interconnection, incentive/program milestones | public access and customer-level fields vary; cancellations/duplicates/privacy | Highest-priority authoritative benchmark |
| Federal/state aggregate | EIA-861; Berkeley Lab distributed-solar releases | market adoption context and external totals | lag, coverage, suppression, non-home resolution | Context/validation, not target inventory |
| Public parcel | NYS GIS/county parcels; Pennsylvania county GIS | building/parcel key, class, situs, assessment context | county rights, stale classifications, multi-building parcels, no roof condition | Denominator spine after rights check |
| Public imagery | NAIP/USGS/state/local orthophoto | visible array and roof evidence as of image date | age, resolution, trees, roof angle, snow, licensing/credits | Detection benchmark, not automatic truth |
| Public roof potential | NREL PVRDB | suitable roof planes/technical potential for covered city/year | limited metros/vintages; not current solar or roof condition | Benchmark where coverage exists |
| Google Solar API | Building Insights/Data Layers | address-specific detected arrays, roof/flux/shade under product terms | defined-purpose use, 30-day cache, attribution, no standard bulk download | Limited address-specific test only; no bulk prospecting dependency |
| Commercial imagery/detection | vendor-specific | potentially fresher/high-resolution arrays, roof geometry, condition proxies | vendor claims, cost, rights, black-box method | Purchase only after benchmark/contract gate |
| Field observation | Route Blitzer visit evidence | current observed solar/roof/pathway fact | arrives after targeting; observer consistency | Correction/calibration source |

## 3. Canonical observation model

Every raw assertion becomes an observation, not a direct overwrite of a home record:

- `observation_id`
- `subject_type`: address, building, parcel, roof plane, system, area
- `subject_ref`
- `factor_key`: existing_solar, permit, interconnected, roof_plane, shading, roof_condition, property_class, owner_occupancy_proxy
- `value` and `unit`
- `evidence_class`: direct official, direct imagery, provider model, field confirmed, area estimate, proxy
- `source_version_id`
- `source_record_id`
- `observed_at`
- `effective_from`, `effective_to`
- `geographic_resolution`
- `spatial_match_method` and distance/overlap quality
- `confidence`
- `permitted_uses`
- `expires_at` or revalidation date
- `supersedes_observation_id`
- `correction_status`

A reconciliation rule creates a versioned derived classification while preserving all observations.

## 4. Ground-truth design

### 4.1 Sampling frame

Build separate strata for each pilot:

- Western PA urban/suburban/rural and energy-community/non-energy-community tracts;
- Buffalo city/suburb and eligible/non-eligible tracts;
- Rochester city/suburb and eligible/non-eligible tracts;
- tree-cover, roof-size, housing-age, and imagery-vintage bands;
- positive and negative installed-solar candidates;
- likely residential and obvious nonresidential parcels;
- utility/source-coverage bands.

Do not choose only easy, unobstructed roofs. The sample must represent the intended operating inventory.

The final sample size is determined before labeling using the minimum detectable error difference and desired confidence interval, then documented. Do not retrofit a sample after viewing vendor results.

### 4.2 Reference labels

Use a blinded, multi-evidence adjudication process:

1. official interconnection/PTO or program record where lawfully available;
2. permit history and final status;
3. most recent legally usable high-resolution imagery;
4. older imagery to determine installation interval;
5. parcel/building match;
6. field confirmation for a limited disputed subset;
7. independent second reviewer for positives, conflicts, and a random negative subset;
8. adjudicator resolves disagreement without seeing vendor confidence/brand.

Reference label states:

- existing solar — confirmed;
- no visible/recorded solar as of date — confirmed to benchmark standard;
- likely existing solar;
- likely no solar;
- indeterminate;
- nonresidential/not in denominator;
- parcel/building match unresolved.

Do not force indeterminate cases into negative labels.

### 4.3 Temporal truth

Every label has an `as_of` interval. A detector evaluated against imagery older than a later permit is not a false negative if the system was installed after the image. Temporal mismatch is reported separately from classification error.

## 5. Metrics

### 5.1 Existing-solar detection

Report by market and stratum:

- true positives, false positives, true negatives, false negatives;
- precision: confirmed detected arrays / all detected arrays;
- recall/sensitivity: confirmed detected arrays / all confirmed arrays;
- specificity: correctly rejected non-array roofs / all confirmed non-array roofs;
- negative predictive value;
- F1 only as a supplemental summary;
- indeterminate rate;
- no-result/coverage rate;
- age-of-evidence distribution;
- calibration by provider confidence band where available;
- error taxonomy: tree/roof obstruction, pool/skylight confusion, ground mount, commercial building, new installation, removed system, geocode/parcel mismatch.

Precision and recall must be visible separately. A single accuracy value is misleading when rooftop-solar prevalence is low.

### 5.2 Parcel/address matching

Report:

- exact canonical-address match rate;
- parcel-point/geometry match rate;
- one-to-many and many-to-one rate;
- unit/apartment ambiguity;
- cross-boundary mismatch rate;
- median and tail spatial offsets;
- unresolved rate;
- false home exclusion caused by matching error.

A source cannot be production-ready if its classifier is accurate but its parcel join excludes or assigns the wrong homes.

### 5.3 Eligible denominator

Compare against adjudicated residential-building labels:

- residential precision/recall;
- detached-home precision/recall;
- roof-plane coverage;
- usable-area error against reference design/measurement where available;
- shading/production estimate error against a reference model or installed production sample;
- property-class staleness;
- multi-building parcel handling;
- percentage of fields that are estimates/proxies versus direct facts.

### 5.4 Operational and economic measures

- cost per queried parcel;
- cost per usable matched residential roof;
- cost per correctly classified remaining eligible home;
- API latency and rate-limit behavior;
- refresh cost;
- manual review minutes per candidate;
- percentage of market inventory permitted to be stored;
- time until cached/source data must be deleted or refreshed;
- incremental inventory/recommendation change versus public baseline.

## 6. Source comparisons and gates

### 6.1 Public baseline

The baseline must be built first:

- canonical Census geography;
- approved parcel source;
- residential/property class;
- Buffalo/Rochester/local permit adapters where available;
- official interconnection/program aggregates or records where available;
- NAIP/USGS/state/local imagery sample;
- EIA/LBNL aggregate validation.

Commercial lift is measured against this baseline, not against no data.

### 6.2 Google gate

Before any Google Solar API experiment:

- legal/product owner confirms the exact use fits Solar API section 14.1;
- test addresses are associated with feasibility/design or another allowed workflow;
- marketing use has required user opt-in;
- storage job deletes/refreshes Solar Data at 30 days;
- attribution is implemented;
- no Google Maps imagery scraping or bulk prefetching occurs;
- standard Solar API is not used as an unauthorized bulk export;
- a separate written contract is reviewed for Solar Insights Geospatial Analytics if prospecting-scale analytics is desired. [S25][S26][S27]

Failure is a licensing blocker, not an overridable model warning.

### 6.3 Commercial vendor gate

Mandatory pass:

- intended commercial targeting use explicitly allowed;
- raw and derived storage rights documented;
- source date/freshness per record;
- audit-snapshot retention allowed;
- all pilot geographies covered;
- parcel matching meets the approved threshold;
- precision/recall and no-result rates meet pre-registered thresholds;
- source materially improves actionable-inventory decisions;
- security/privacy review passes;
- cost per correctly classified eligible home is acceptable.

The acceptance thresholds are set by the product owner before vendor identities/results are revealed. This avoids moving the goalposts toward a preferred vendor.

## 7. Reconciliation rules

Recommended evidence precedence for `existing_solar`:

1. current field-confirmed observation with approved capture;
2. official PTO/interconnected record;
3. official completed/final permit or program record;
4. high-confidence current imagery adjudication;
5. vendor detection with benchmarked confidence;
6. older permit/application or older imagery;
7. area-level adoption only—never a home exclusion.

Rules:

- a permit application alone is not a confirmed installation;
- a visible array can confirm presence as of imagery date but not PTO/ownership/age unless separately sourced;
- absence in a dataset is not proof of no solar;
- conflicting direct observations produce `conflicted`, not arbitrary precedence, until reviewed;
- an existing array excludes only the new-solar pathway; battery, roofing, replacement, expansion, and service pathways remain separately evaluated;
- system removal/re-roof evidence creates a new temporal observation rather than deleting history.

## 8. Remaining-inventory construction

For each market/geography snapshot report four counts, never one blended count:

1. `eligible_roof_denominator`
2. `confirmed_existing_solar`
3. `estimated_or_likely_existing_solar`
4. `remaining_actionable_unsolarized`

Each count also reports:

- exact versus estimated contribution;
- source coverage;
- indeterminate count;
- stale count;
- excluded nonresidential/unsupported-utility/legal counts;
- reserve inventory;
- compact-cluster count/density;
- snapshot date and model version.

Do not call `denominator - known installs` the remaining inventory when solar-detection coverage is partial. Produce a bounded range:

- conservative remaining inventory treats unresolved likely solar as already solar and unresolved hard eligibility as excluded;
- expected uses approved source-backed classification assumptions;
- aggressive includes otherwise eligible unresolved homes but labels them validation-required.

## 9. Benchmark execution artifacts

Store under a future, separately approved benchmark directory:

- protocol and preregistered thresholds;
- source contracts/terms review references, without secrets;
- frozen sample manifest with non-public access controls;
- label guide;
- reviewer agreement and adjudication log;
- source-version/checksum manifest;
- per-source confusion matrices and coverage tables;
- spatial-match error report;
- temporal-error report;
- cost/latency report;
- recommendation and rejection reasons;
- deletion verification for time-limited provider data.

## 10. Exit criteria

The benchmark is complete only when:

- all three markets are represented;
- public baseline and each candidate use the same frozen sample;
- reference labels preserve indeterminate and temporal states;
- metrics are stratified, not only aggregate;
- rights and storage behavior are verified;
- source counts reproduce from checksummed inputs;
- a documented decision selects, limits, or rejects each source;
- no raw restricted imagery or homeowner data is committed to source control.
