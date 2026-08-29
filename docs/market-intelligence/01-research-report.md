# Market Intelligence research report

Date: 2026-08-20
Research horizon: sources current or retrieved through 2026-08-20
Product baseline: approved Field Sales OS Market Intelligence objective

Citations use source IDs from `02-source-registry.md`.

## 1. Executive conclusion

The product is feasible, but the evidence does not support a single universal “best ZIP” score. Version 1 should join several authoritative but differently shaped evidence systems—official designations, census and parcel geographies, utility service and tariff facts, permits/interconnections, roof/imagery observations, installer-pathway evidence, compliance readiness, and explicit campaign assumptions—then make a bounded, explainable recommendation.

The defensible Version 1 posture is:

1. hard eligibility and readiness gates first;
2. adoption evidence and remaining inventory kept separate;
3. source-backed factor ranking, not claimed probability;
4. conservative/expected/aggressive scenario arithmetic;
5. installer/pathway and homeowner economics separated;
6. confidence and coverage displayed independently from prediction;
7. no campaign activation without leader approval;
8. Field Sales OS owns analysis, while Route Blitzer continues to own execution.

The best first implementation slice is a real-data evidence spine and market portfolio for the three approved pilots. It should ingest current Treasury energy-community workbooks, canonical Census geography, official market boundaries, and authoritative source metadata, then show what is known and what blocks a recommendation. It should not yet promise installed deals or revenue.

## 2. Material policy finding

### 2.1 Energy communities do not automatically improve homeowner economics

IRS Notice 2026-39 describes energy-community bonus amounts or rates for sections 45, 45Y, 48, and 48E. It identifies three location categories: Brownfield, Statistical Area, and Coal Closure. For investment credits under sections 48/48E, the increase is 2 percentage points, or 10 percentage points when the applicable wage/apprenticeship or small-project conditions are met. The notice does not apply that bonus to section 25D. [S01][S02]

Current IRS homeowner guidance says the Residential Clean Energy Credit is not available for property placed in service after December 31, 2025. [S05] Consequently:

- a homeowner-owned 2026 installation must not be shown as receiving a federal section 25D credit;
- an energy-community flag must not be converted to a homeowner benefit;
- a third-party owner may potentially use a business-credit pathway, but that is an installer/pathway fact requiring current tax and contract verification;
- any pass-through to homeowner price, lease/PPA terms, installer economics, or rep compensation is unknown until documented;
- the product should retain the designation because it may affect pathway economics, but keep `designation`, `customer benefit`, and `team compensation` as three separate facts.

This is a material update to the economic assumptions the product must support, not a reason to abandon energy-community research.

### 2.2 Current designation mechanics

- Statistical Area eligibility is annual and requires both the fossil-fuel-employment threshold and unemployment criterion under the same geography vintage. The current 2025-unemployment list applies from June 10, 2026 until the next annual update. [S01][S03]
- Coal Closure eligibility is tract-based and cumulative. Treasury’s `EC_AllTracts_V5.xlsx` includes all 2020 Census tracts and an eligibility flag/date through the May 4, 2026 closure-data update. [S03]
- Brownfield eligibility is parcel/site-specific and is not represented by the NETL statistical/coal map. It requires evidence under the statutory definition or safe harbor. [S02]
- NETL’s ArcGIS experience is useful exploration, but production logic should ingest Treasury/IRS datasets and preserve version/effective date. [S04]

## 3. Current product and repository state

### 3.1 Route Blitzer foundation verified

The current Route Blitzer campaign builder already supports:

- draft through archived campaign lifecycle;
- authenticated workspace/team context;
- canonical active roster selection;
- ZIP-only regions;
- HVAC, solar, and battery product roles/weights;
- one `targetDoorsPerRepDay` capacity value;
- readiness preview, blockers, and acknowledgements;
- campaign target snapshots and product-score/source-readiness records;
- territory, zones, routes, and visit/campaign attribution;
- explicit unavailable solar/battery scoring and a neutral/manual solar pilot mode.

Important implementation facts:

- `blitz_campaign_regions` has a database constraint permitting only ZIP.
- solar and battery readiness adapters return unavailable rather than fabricated values.
- preview capacity is `doors per rep per day × selected active members`.
- targets snapshot model version, product readiness, source veracity, coverage, confidence, warnings, and territory state.
- Route Blitzer routes consume built campaign targets and preserve campaign attribution.

These are useful execution contracts, but they are not the Market Intelligence analytical model. The existing Campaign Builder requires the leader to know the ZIPs and should not be expanded into the full market workflow.

### 3.2 Field Sales OS foundation verified

MindVault already contains:

- a dedicated Field Sales OS preview shell and manager report model;
- a typed Route Blitzer normalized read-model seam with tenant mapping, source versions, source states, correction lineage, and authoritative deep links;
- deterministic S28 decision briefs with evidence claims, confidence, options, impact ranges, and no automatic execution;
- fail-closed source behavior and separation of unavailable from zero;
- tenant-scoped knowledge, training, advancement, and governed-source foundations.

The existing decision engine should be reused conceptually for evidence states, provenance, confidence, human approvals, and recommendation disposition. It should not be stretched to store canonical geography or market-source facts in generic JSON cache rows.

### 3.3 Architecture boundary conclusion

Market Intelligence belongs in Field Sales OS because it owns portfolio analysis, model controls, installer/pathway comparison, economics permissions, and leader approvals. Route Blitzer should receive only a later, versioned, approved campaign package. The existing Route Blitzer read-only connector remains valid for outcomes and retrospective analysis; a future Field Sales OS-to-Route Blitzer draft write is a separate, narrow, explicitly authorized contract.

## 4. Geography findings

### 4.1 Recommended pilot boundaries

- **Western Pennsylvania v0:** the ten-county Southwestern Pennsylvania Commission region—Allegheny, Armstrong, Beaver, Butler, Fayette, Greene, Indiana, Lawrence, Washington, and Westmoreland. This is an explicit operational choice, not a universal definition of “Western Pennsylvania.” [S07]
- **Buffalo portfolio boundary:** OMB 2023 Buffalo-Cheektowaga MSA—Erie and Niagara Counties. Initial campaign core should default to Erie County until installer/service and travel constraints are entered. [S06]
- **Rochester portfolio boundary:** OMB 2023 Rochester MSA—Livingston, Monroe, Ontario, Orleans, and Wayne Counties. Initial campaign core should default to Monroe County until installer/service and travel constraints are entered. [S06]

All are leader-adjustable and versioned. A county boundary is a screening envelope, not proof of utility, permit, parcel, or campaign eligibility.

### 4.2 Current official energy-community screening result

Programmatic reading of current Treasury workbooks found:

- Western PA v0: 786 total 2020 Census tracts; 283 Coal Closure eligible. Greene, Indiana, and Lawrence also qualify under the current Statistical Area dataset under at least one accepted vintage.
- Buffalo MSA: 327 total tracts; 15 Coal Closure eligible; neither Erie nor Niagara qualifies under current Statistical Area eligibility.
- Rochester MSA: 309 total tracts; 3 Coal Closure eligible; none of the five MSA counties qualifies under current Statistical Area eligibility.

These are designation counts, not home counts or campaign inventory. The exact county counts and effective-date treatment are in `03-geography-and-utility-brief.md`.

## 5. Rooftop-solar adoption and remaining inventory

### 5.1 No single public source answers the question

Public evidence is fragmented:

- EIA Form 861 provides annual utility-level distributed-generation aggregates, useful for market context but not home inventory. [S21]
- Berkeley Lab’s distributed solar data is valuable for adoption/price research but coverage, lag, suppression, address precision, and redistribution must be checked for each release. [S20]
- Buffalo publishes permit data; Rochester has an official open-data portal, but solar permit taxonomy, suburban coverage, status, duplicate permits, and installation completion need validation. [S29][S30]
- utility interconnection records may better indicate grid-connected systems but availability and customer-level disclosure vary;
- imagery can detect visible arrays, but image age, tree cover, roof angle, resolution, and parcel matching create false negatives and temporal error;
- field observations are high-value corrections but arrive after campaign work begins.

### 5.2 Correct analytical separation

Version 1 must store and report separately:

1. installed/adoption observations;
2. eligible residential roof denominator;
3. inferred/verified existing-solar exclusions for new solar;
4. remaining eligible unsolarized inventory;
5. cluster compactness and route feasibility;
6. system age when sourced;
7. secondary battery/roof/service pathway;
8. observation date, source resolution, and confidence.

Nearby solar is positive adoption evidence. It is not a reason to subtract opportunity unless remaining actionable inventory is insufficient. No 25% saturation breakpoint is justified.

### 5.3 Imagery and Google finding

Google Solar API is an approved commercial API, not permission to scrape Google Maps. Current Solar API terms restrict use to energy-system feasibility/design/installation or a defined downstream transaction; marketing materials under that definition require user opt-in. Attribution is required, and Building Insights/Data Layers may be cached for up to 30 consecutive days unless incorporated into fixed downstream-transaction media. Google states that Solar API does not provide bulk downloads; a separate Solar Insights Geospatial Analytics product is the bulk pathway. [S25][S26][S27]

Therefore:

- do not use Google Maps scraping;
- do not make standard Solar API queries the persistent market-inventory database;
- obtain written confirmation and product terms before any prospecting-scale/bulk use;
- benchmark public imagery and official permit/interconnection sources first;
- use Google Solar API later for address-specific feasibility only when the workflow and consent fit its terms, or contract separately for allowed geospatial analytics.

## 6. Roof, parcel, and ICP data

### 6.1 Public-first source stack

- Census/ACS 5-year estimates can support tract/block-group housing type, tenure, income-band and occupancy context. They are area estimates, not household facts. [S24]
- NYS GIS publishes annual standardized parcel data where counties permit it; Erie is in the public statewide download, while local/current records and Monroe availability must be validated. The state warns that parcel data is planning/general-use data, not a legal survey. [S23]
- Pennsylvania parcels are county-controlled. Coverage, field definitions, update dates, bulk access, and commercial reuse must be approved county by county.
- NREL’s lidar-derived PV Rooftop Database provides roof-plane technical potential for 128 metro regions by collection year. Coverage for each pilot must be checked; it is not evidence of current existing solar. [S22]
- NAIP/USGS imagery can support a public benchmark but may be older or lower resolution than needed for small rooftop arrays. [S28]

### 6.2 Proxy guardrails

Allowed before contact:

- property class and structural facts;
- deed/tax-mailing mismatch as an owner-occupancy proxy where lawful and licensed;
- ACS tenure/housing statistics as area context;
- assessed/property value, building type, age, and transaction date where lawful and sourced;
- area-level financing-fit context.

Not allowed:

- estimating or collecting an individual credit score for targeting;
- presenting a mailing-address mismatch as confirmed rental status;
- presenting tract income as a homeowner’s income;
- using protected-class attributes or close proxies for exclusion/ranking;
- claiming roof condition, savings, or eligibility as confirmed from an area estimate.

## 7. Utility and homeowner economics

### 7.1 Utility geography must be address-resolved

Counties and ZIPs overlap utilities. Duquesne Light’s current tariff states that it serves portions of Allegheny and Beaver Counties. [S10] FirstEnergy Pennsylvania operates Met-Ed, Penelec, Penn Power, and West Penn Power rate districts. [S11] Buffalo’s core is commonly National Grid and Rochester’s core RG&E, but the broader MSAs can cross utility territories. [S14][S16]

A market card may show likely utilities, but campaign approval must require an authoritative service-territory/address match or accepted utility confirmation.

### 7.2 Tariff truth is versioned and component-based

A retail bill is not one cents-per-kWh number. It may include distribution, default or competitive supply, transmission, riders, fixed charges, minimums, time-varying rates, taxes, net-metering/value-stack rules, and customer-specific history. Current researched examples include:

- Duquesne Light Supplement No. 101, issued March 20, 2026 and effective April 1, 2026; Rider 21 addresses net metering. [S10]
- FirstEnergy Pennsylvania price-to-compare supplements effective June 1, 2026, but price-to-compare is only a supply comparison and not a full bill model. [S11]
- RG&E’s PSC 19 tariff and June 1, 2026 rate summary. [S16][S17]
- National Grid’s filed tariff/rate statements and New York DPS proceedings. [S14][S15]
- NY-Sun incentive availability is block- and region-dependent and exposed through a live dashboard, so it must be captured with retrieval time and block. [S18]

Before homeowner bills, the product may show a range based on explicit tariff, consumption, production, degradation, export, financing, tax, and escalation assumptions. It must not claim customer savings. Twelve months of bills/usage should replace area/default assumptions before proposal-grade economics.

### 7.3 Realization stages

Store stages separately:

1. contract;
2. financing decision and fallout;
3. design/site survey;
4. permit submission/approval;
5. interconnection application/review/approval;
6. installation scheduling;
7. physical installation;
8. inspection;
9. meter/PTO authorization;
10. commissionable milestone.

Utility rules govern only part of this path. Installer operating data is required to separate utility delay from installer delay.

## 8. Door-to-door compliance

### 8.1 State/federal layer

- FTC 16 CFR Part 429 requires specified door-to-door sales over $25 to provide disclosures and a three-business-day cancellation right, subject to rule definitions/exceptions. [S40][S41]
- Pennsylvania HICPA expressly includes solar energy systems in home improvements and requires covered contractors offering/performing home improvements to register, use required contract terms, and comply with cancellation/consumer-protection requirements. [S42]
- New York distributed-energy transactions have DPS/NYSERDA disclosure and consumer-protection requirements that vary by ownership/program; exact forms and effective versions must be tied to the selected offer. [S44]

### 8.2 Municipal variability

Door-to-door solicitor/peddler requirements are municipal, not safely inferable from county or state. Pittsburgh’s current licensing pages and 2026 rules must be checked for the exact activity; “vending/peddler” applicability to appointment-setting canvassers should be confirmed with PLI rather than assumed. [S45][S46] Erie County states that contractor registration is handled municipally. Buffalo and Rochester publish local permit/license resources. [S47][S48][S49]

Campaign readiness behavior:

- hard blocker: required registration/permit absent, prohibited hours, unresolved no-solicitation rule, required disclosure/cancellation package absent, installer/contractor not legally eligible, or municipality not checked;
- warning: rule verified but permit pending, local hours narrow capacity, legal review is aging, or activity classification is documented but fact-sensitive;
- informational: source date and clerk contact, with no operational effect.

The product provides compliance information and evidence; counsel or authorized compliance leadership approves legal interpretation.

## 9. Installer and partnership pathway

### 9.1 Public facts available

Public sources can verify pieces of identity and standing:

- Pennsylvania Home Improvement Contractor registration status/number and dates; it is registration, not a quality credential. [S50]
- applicable Pennsylvania professional/trade licensing and local electrical permits. [S51]
- NY-Sun participating contractor and Quality Solar Installer status; QSI has published annual criteria, but it does not replace contract, licensing, capacity, or current territory validation. [S52]
- Buffalo licensed-contractor data and municipal records. [S48]
- regulator complaints/enforcement where public, business entity standing, court/bankruptcy records, and lender/finance registrations where applicable.

### 9.2 Critical private facts

The following cannot be responsibly inferred from ratings or a public roster:

- broker versus direct pathway terms;
- territory rights and utility/product authorization;
- redlines, commissions, bonuses, clawbacks, and payment milestone;
- cancellation and financing fallout by period and cohort;
- contract-to-install and install-to-PTO stage durations;
- installation capacity and backlog;
- roof/battery/HVAC bundle capability;
- warranty claim handling and escalation;
- Erica/team history and trust.

These require governed onboarding, signed terms, pathway-owner attestations, and normalized operational outcomes. Every pathway is its own record even when the installer is the same.

## 10. Additional factor classification

| Factor | Classification | Reason and treatment |
|---|---|---|
| Weather, daylight, severe conditions | Version 1 | Authoritative NOAA/NWS and astronomical data; affects field hours/capacity, not customer propensity. |
| Property turnover/recent purchase | Later | Potentially useful, but deed freshness, licensing, and causal value need validation. Never infer financial status. |
| Grid outage/reliability for battery | Later | Utility/EIA reliability is often aggregate and historical; use for market context, not household outage claims. |
| Competitor installations | Version 1 as adoption evidence | Permits/interconnections/imagery can show installed activity, not current canvassing. |
| Competitor canvassing intensity/fatigue | Experimental | No authoritative comprehensive source. Use structured rep observations and campaign outcomes; do not scrape or infer personal sentiment. |
| Search/ad activity | Experimental | Can indicate marketing presence, but platform terms, geography, representativeness, and causality limit targeting value. |
| Recent disaster/outage event | Warning/context | Material for safety and ethical outreach. Do not exploit distress; apply workspace policy and cooling period. |
| Individual creditworthiness | Not defensible | Do not infer or target. Use approved homeowner-provided financing process later. |

## 11. Source-acquisition recommendation

### Version 1 public evidence

- Treasury/IRS energy-community datasets and effective periods;
- OMB/Census boundaries and TIGER/Line geometry;
- ACS 5-year housing/tenure context;
- official utility tariffs, service maps/lookup, net-metering and interconnection documents;
- NY-Sun live incentive blocks;
- official municipal permit/open-data records where usable;
- public parcel layers with approved terms;
- NOAA/NWS weather/daylight inputs;
- governed installer/pathway onboarding.

### Benchmark before purchase

Purchase imagery/property/solar-detection data only if a benchmark demonstrates decision improvement over the public stack and the contract permits commercial targeting, bulk access, storage, derived features, audit retention, and deletion/version behavior.

## 12. Research limitations and required onboarding

Still unknown and intentionally not invented:

- Erica’s installer/broker/direct roster and terms;
- dates, staffing, schedules, and retry policy;
- customer-economics assumptions approved by installer/finance pathway;
- exact current service territory for every candidate address;
- complete permit/interconnection availability outside core cities;
- parcel licensing and field coverage for each Pennsylvania county and Monroe County;
- historical Erica campaign quality;
- proposal-grade tariff calculations;
- municipality-by-municipality solicitation determination;
- final post-install commission milestone.

These unknowns are represented as source gaps and readiness gates in the model and plan; they are not silently assigned neutral values.
