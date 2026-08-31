# Market Intelligence UX and information architecture

Date: 2026-08-20
Location: separate module inside the dedicated Field Sales OS shell
Status: Product/UX plan; no implementation

## 1. Navigation

Recommended Field Sales OS primary navigation:

- Command
- **Market Intelligence**
- Reports
- Team
- Coaching
- Campaigns (source-linked execution summaries/deep links)
- Training
- Practice
- Playbook
- Advancement
- Connections

Within Market Intelligence:

1. Command brief
2. Markets
3. Map
4. Scenarios
5. Installers & pathways
6. ICP & model
7. Data readiness
8. Monitoring
9. Retrospectives

Route Blitzer remains the destination for campaign editing, territory/zones/routes, homes, visits and operational execution.

## 2. Landing experience

The top of the page is an AI analyst command brief backed by deterministic evidence—not a chat box and not a scorecard wall.

### Required command brief fields

- **Recommended next action**
- **Expected revenue impact** or `withheld—verified economics missing`
- **Why this action ranks first**
- **Confidence**
- **Hard blockers**
- **Material warnings**
- **Next required approval**
- **Analysis/source as-of time**
- **Model/ICP version**

Example before enough evidence exists:

> Validate installer service and municipal solicitation coverage for the Western PA shortlist before setting dates. Official designation and housing data are current, but no approved installer/pathway economics or home-level inventory is loaded. Revenue impact is withheld. Next approval: owner selects an installer/pathway research target.

This is better than inventing a “high opportunity” campaign.

### Below the brief

Desktop:

- left/center: ranked market/opportunity list;
- right: synchronized interactive map;
- lower: scenario summary and source/readiness changes.

Mobile:

- brief first;
- market cards;
- compact map with explicit full-map action;
- blockers/approval sticky action;
- no dense desktop table forced into viewport.

## 3. Target-market portfolio

Each card shows:

- market name and operational boundary version;
- current recommended action;
- campaign sequence position, not winner/loser elimination;
- actionable inventory range;
- adoption evidence;
- customer-benefit state;
- installer/pathway readiness;
- utility readiness;
- capacity fit;
- legal/operational readiness;
- data coverage/confidence;
- source freshness;
- last material change;
- active/previous campaign links.

Initial fixed portfolio entries:

- Western PA v0 (ten-county SPC region)
- Buffalo-Cheektowaga MSA portfolio / Erie campaign core
- Rochester MSA portfolio / Monroe campaign core

Leaders can modify the boundary and save a new version. They cannot silently alter a historical scenario boundary.

## 4. Ranked region/opportunity list

Rows are recommendation units:

`region + installer + partnership pathway + product configuration`

Columns:

- action/rank;
- readiness state;
- region/cluster;
- installer/pathway;
- product pathway;
- remaining actionable homes;
- adoption signal;
- customer benefit;
- installed-outcome range;
- realized team-economics range (permissioned);
- confidence/coverage;
- blockers;
- changed since last run.

The list cannot rank an ineligible scenario above an eligible one. Insufficient-data scenarios appear in a separate “research next” group with the missing evidence and value of resolving it.

No single unexplained 0–100 score is the primary display. If expert rank is shown, the raw factors and contribution drawer are one click away and the value is labeled “rank—not probability.”

## 5. Interactive map

### Layers

- portfolio/analysis/campaign boundaries;
- current and historical energy-community categories;
- utility territories/service-match state;
- counties, tracts and ZCTAs/ZIP inputs;
- eligible residential denominator density;
- confirmed/likely existing solar;
- remaining unsolarized inventory range;
- roof/property fit;
- installer service coverage;
- compliance jurisdiction/readiness;
- compact candidate clusters;
- prior campaign coverage and remaining inventory;
- source freshness/coverage.

### Map honesty

- legend distinguishes authoritative geometry, estimate, proxy, conflict and unavailable;
- map click shows source/effective date/resolution;
- ZIP layer is labeled display/input, not truth;
- no home point appears unless role and license permit it;
- no uncertain owner/financing inference is presented as fact;
- designation color does not imply a rebate or commission;
- historical source versions can be compared without rewriting prior analysis.

### Map actions

- include/exclude geography in a new market version;
- create candidate cluster;
- open region detail;
- compare layer/source versions;
- flag a source mismatch;
- eventually send approved cluster/property references to a scenario—not directly activate Route Blitzer.

## 6. Region detail

Tabs:

### Overview

- action brief;
- readiness;
- inventory funnel;
- scenario ranges;
- approvals.

### Opportunity

- denominator;
- confirmed/likely solar;
- remaining inventory;
- adoption evidence;
- cluster compactness;
- reserve capacity;
- product pathways.

### Customer economics

- tariff/rate-class and effective date;
- production/roof assumptions;
- ownership/finance assumptions;
- incentive/tax evidence;
- monthly and lifetime ranges;
- missing bill/usage inputs;
- claims guardrails.

For 2026 homeowner-owned solar, the panel explicitly says section 25D is unavailable for property placed in service after 2025 and does not apply an energy-community adder.

### Utility realization

Stage-specific facts:

- financing;
- permit;
- interconnection;
- schedule;
- inspection;
- physical install;
- PTO;
- commissionable;
- utility versus installer evidence.

### Installer/pathway

- service/product/utility support;
- cancellation/fallout;
- quality/warranty/customer experience;
- team trust/history;
- capacity/stage performance;
- commercial economics for authorized roles;
- source period/confidence.

### Factors

- hard-rule results;
- factor raw values and transforms;
- weights/model version;
- missing/conflicting sources;
- rank contribution;
- sensitivity/rank reversal.

### Data sources

- source registry rows;
- version/effective/observed/retrieved dates;
- geography/resolution;
- coverage;
- permitted uses/storage;
- stale/conflict state;
- refresh/research action.

### Compliance

- state/federal requirements;
- municipality/AHJ;
- permit/registration/hours/no-solicitation evidence;
- offer/disclosure package;
- hard blockers and reviewer;
- legal-information-not-legal-advice notice.

## 7. Installer and pathway comparison

Columns compare pathways, not just installers:

- legal entity/standing;
- broker/direct pathway;
- agreement/effective period;
- service geography and utilities;
- product/roof/battery/HVAC capability;
- ownership/finance options;
- cancellation/fallout;
- quality/warranty/QSI/public evidence;
- customer experience;
- Erica/team trust/history;
- capacity/backlog;
- stage realization;
- commission/redline/clawback/payment milestone (restricted);
- confidence and source period;
- rejected/blocked reason.

Priority display order follows the approved policy:

1. cancellation/fallout;
2. customer experience, quality and warranty;
3. Erica/team trust/history;
4. then economics and speed among acceptable pathways.

A higher-compensation rejected option shows why it lost without exposing terms to unauthorized roles.

## 8. Scenario builder

### Step 1 — Decision context

- target market/boundary;
- product strategy;
- ICP version;
- campaign intent and tentative dates.

### Step 2 — Pathway

- installer and broker/direct route;
- utilities/products/coverage;
- quality/economics permissions.

### Step 3 — Inventory

- hard eligibility;
- confidence case;
- selected clusters;
- fresh reserve;
- home validation state.

### Step 4 — Team and capacity

Quick or advanced configuration; unique homes, attempts, retries and follow-ups remain separate.

### Step 5 — Economics

- customer benefit and assumptions;
- team economics, costs and payout milestone;
- conservative/expected/aggressive cases.

### Step 6 — Review

- action and rationale;
- installed-outcome/economics ranges;
- sensitivity;
- blockers/warnings;
- assumptions/source manifest;
- required approvals.

### Step 7 — Approval

Separate approvals for:

- region;
- installer/pathway;
- customer economics/claims;
- team/capacity;
- package creation;
- later Route Blitzer activation (in Route Blitzer).

Conversational ICP input is supported as a draft interpretation. The UI shows proposed hard filters, exclusions, weights and source requirements; the leader must approve a new ICP version before analysis uses it.

## 9. Scenario output

Three side-by-side cases:

- conservative;
- expected;
- aggressive.

Each shows:

- actionable unique homes;
- first attempts/retries/follow-ups/total attempts;
- contacts, appointments, contracts, finance realization, physical installs, PTO (if modeled);
- customer-benefit range/state;
- team-economics range for authorized roles;
- capacity/required rep-days;
- reserve inventory;
- confidence and coverage;
- assumptions changed from expected;
- withheld outputs and reasons.

A sensitivity panel shows break-even assumptions and rank-reversal factors. No Monte Carlo probability chart appears in Version 0.

## 10. Data-readiness and source panel

Readiness groups:

- critical blockers;
- overridable warnings;
- informational gaps;
- source-license blockers;
- stale/conflicted evidence;
- pending human verification.

Each item includes:

- affected decision/output;
- source/factor/rule;
- why it matters;
- recommended research action;
- owner;
- age/expiry;
- override eligibility;
- recorded override/history.

An override form requires reason, scope, expiry and confirmation that the source fact itself is not changed.

## 11. Monitoring and alerts

Monitor saved markets on source-appropriate cadence. Alert only when a deterministic materiality rule finds an impact, such as:

- designation effective-status change;
- tariff/export/interconnection rule change;
- NY-Sun block/adder change;
- installer agreement/capacity/standing expiry;
- data becomes stale or coverage falls;
- actionable inventory crosses campaign-capacity threshold;
- pathway cancellation/quality threshold is breached;
- prior campaign outcomes mature enough to change return advice.

Alert structure:

- what changed;
- source old/new versions;
- affected market/scenario/campaign;
- expected campaign/revenue impact or withheld reason;
- recommended action;
- confidence;
- approval needed.

No alert merely says “data refreshed.”

## 12. Prospective and retrospective modes

### Prospective

Markets → scenarios → approval → future Route Blitzer draft package.

### Immediate retrospective

At field-work end:

- coverage and unique homes;
- attempts/retries/follow-ups;
- contacts/appointments/early contracts;
- rep/zone execution;
- untouched/recoverable inventory;
- execution problems;
- forecast variance with provisional label.

### Mature retrospective

As outcomes mature:

- financing/fallout;
- permit/install/inspection/PTO;
- realization time;
- commissionable state;
- final economics;
- market quality versus execution quality;
- recommendation-quality feedback.

Return advice creates a new linked scenario/campaign. Options include return now, cool down, change product, selected micro-territories only, wait for maturity, depleted, or do not return.

## 13. Role defaults

### Leader/owner

- all market/source/model controls;
- all pathway comparisons;
- customer and team economics;
- approvals/overrides;
- monitoring/disposition.

### Authorized manager

- market/operational analysis;
- configured economic fields;
- noncritical overrides;
- scenario assembly;
- no access to terms outside granted permission.

### Rep

- assigned campaign/work in Route Blitzer;
- approved product pathway;
- priority plus a few approved reasons;
- field guidance and compliant talking points;
- no market-model controls, commission comparisons, restricted terms, or uncertain personal inference.

## 14. Empty, unavailable, stale, and conflict states

Every major panel has distinct states:

- ready;
- empty valid result;
- source unavailable;
- not acquired;
- stale;
- partial coverage;
- conflict;
- permission denied;
- blocked by license;
- awaiting leader approval.

No state silently falls back to fixtures or zero.

## 15. Accessibility and product-quality requirements

- keyboard-accessible map alternatives and tabular layer summaries;
- color is never the only designation/readiness cue;
- source and confidence labels readable on mobile;
- financial ranges have text equivalents;
- tables use intentional horizontal scrollers;
- no page-level horizontal overflow;
- map can be bypassed for the same decision in list/detail views;
- source links open authoritative material with clear external-link labeling;
- all approval actions confirm scope and non-autonomy.

## 16. UX acceptance tests

1. Landing first viewport answers action, impact/withheld reason, rationale, confidence, blockers and approval.
2. All three pilot markets are visible and none is discarded as a “loser.”
3. Map/list/detail selection remains synchronized.
4. ZIP is never labeled authoritative when tract/utility/parcel is used.
5. Energy-community designation never renders as a guaranteed rebate/commission.
6. Customer Benefit and Team Economics are separate and permissioned.
7. Conservative/expected/aggressive assumptions are inspectable/editable.
8. Unavailable/stale/conflict states never render zero.
9. Manager override requires reason/expiry and leaves original evidence visible.
10. Rep view excludes confidential terms and unsupported personal claims.
11. No Market Intelligence action activates a campaign.
12. A future package action creates a Route Blitzer draft only and verifies it by read-back.
