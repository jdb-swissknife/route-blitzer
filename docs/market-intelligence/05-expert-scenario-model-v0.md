# Expert scenario model Version 0 specification

Date: 2026-08-20
Model ID: `field_sales_market_intelligence.expert_scenario.v0`
Status: Proposed; not calibrated; no production score or probability claim

## 1. Model purpose

Version 0 compares source-backed campaign scenarios of:

`region + installer + partnership pathway + product configuration + ICP version + capacity plan + time window`

It answers:

- Is the scenario eligible and operationally ready?
- What evidence makes it attractive or risky?
- How much actionable inventory exists under different uncertainty assumptions?
- What field funnel and installed outcomes follow if explicit scenario rates hold?
- What is the expected realized team-economics range after customer-fit and quality guardrails?
- Which input changes would reverse the recommendation?

It does not estimate a calibrated probability of sale, installation, or revenue. It is expert-weighted scenario arithmetic with source coverage and confidence.

## 2. Model invariants

1. Missing is not zero.
2. Unknown hard eligibility is not treated as eligible.
3. Eligibility is separate from ranking.
4. Adoption evidence is separate from remaining inventory.
5. Customer Benefit and Team Economics are separate.
6. Installer quality and utility performance are separate.
7. Prediction/range and confidence are separate.
8. Unique homes and total attempts are separate.
9. No factor score can override a hard blocker.
10. No arbitrary saturation breakpoint.
11. No silent LLM-authored rule or weight.
12. Every run pins source, model, ICP, pathway, tariff and assumption versions.

## 3. Inputs

### 3.1 Versioned identities

- tenant/workspace
- target market and geography version
- ICP profile version
- product catalog/pathway version
- installer and partnership-pathway version
- utility/service-territory version
- tariff/program/incentive versions
- analytical model version
- source snapshot manifest
- scenario assumption set
- team/capacity plan
- compliance/readiness rule version

### 3.2 Home/parcel evidence

- canonical address/building/parcel match state
- residential/property type
- existing-solar evidence and date
- roof/solar potential evidence
- utility match
- installer service support
- legal/operational exclusions
- owner-occupancy proxy with evidence class
- product pathways
- source confidence, coverage, permitted use, freshness

### 3.3 Area evidence

- official designation and effective interval
- installed-solar/adoption observations
- eligible denominator and remaining inventory range
- detached housing and housing fit
- tariff/customer-economics inputs
- route compactness/travel
- municipal compliance
- weather/daylight capacity
- source coverage and conflicts

### 3.4 Pathway evidence

- installer/pathway service territory and utilities
- products/bundles and finance options
- registration/licensing/standing
- cancellation/fallout by cohort/period
- quality/warranty/customer-experience evidence
- realization-stage durations
- capacity/backlog
- Erica/team history/trust
- confidential economics and payment milestone

## 4. Stage A — hard eligibility

For home `h`, scenario `s`, and pathway `p`:

`eligible(h,s,p) = AND(required hard rules)`

Initial rule families:

- inside approved campaign geography;
- residential and required property type;
- new-solar pathway has no confirmed existing solar;
- exact/accepted utility match;
- pathway supports utility, geography, product and ownership model;
- roof is suitable or roof need is solvable under selected pathway;
- no legal/operational exclusion;
- solicitation and offer compliance ready;
- source-use permission allows targeting;
- no do-not-contact/suppression conflict.

Each rule returns:

- `pass`
- `fail`
- `unknown_blocking`
- `unknown_overridable`
- `not_applicable`

Critical rules return `unknown_blocking` when missing. A profile may classify a noncritical source gap as `unknown_overridable`, but only an authorized manager can approve it with a reason.

Area eligibility is not inferred from an eligible-home rate. Report exact counts by rule state.

## 5. Stage B — inventory accounting

For area `g`:

- `D_g`: eligible residential roof denominator
- `S_confirmed_g`: confirmed existing-solar homes
- `S_likely_g`: likely existing-solar homes
- `U_g`: unresolved solar status
- `E_hard_g`: homes passing all hard rules
- `R_g`: protected fresh reserve homes

Three inventory cases:

- **Conservative:** exclude confirmed, likely, unresolved hard eligibility, and unresolved solar; use only high-confidence actionable homes.
- **Expected:** apply leader-approved reconciliation rules to likely/unresolved evidence; retain a visible estimated contribution.
- **Aggressive:** include otherwise eligible unresolved homes as validation-required; never include explicit failures.

`actionable_inventory_case(g) = count(homes eligible under that case) - reserve - suppression`

Do not compute remaining inventory as a single subtraction when source coverage is incomplete. Report exact, estimated, unresolved, stale and suppressed contributions.

## 6. Stage C — factor normalization and ranking

### 6.1 Factor families

Only eligible scenarios are ranked. Candidate factors:

1. remaining actionable inventory;
2. adoption evidence/social proof;
3. housing/property/roof fit;
4. homeowner economics;
5. installer/pathway cancellation and fallout;
6. installer quality/warranty/customer experience;
7. Erica/team trust/history;
8. utility realization friction;
9. route/capacity feasibility;
10. operational/legal readiness;
11. data freshness/coverage;
12. expected realized team economics after guardrails.

Energy-community designation is an input to verified customer/pathway economics; it is not an independent automatic bonus unless the approved model owner deliberately retains a low-weight contextual factor and documents why.

### 6.2 Normalization

Each factor has a versioned transformation, direction, valid range and evidence minimum. Examples:

- inventory: compare actionable homes with campaign-required unique homes, then cap after adequate reserve rather than rewarding unlimited market size;
- adoption: percentile or bounded density against comparable geographies, with no saturation penalty;
- fallout: lower is better and is cohort/period adjusted;
- utility duration: stage-specific bounded comparison, not one install-time field;
- route feasibility: proportion of required unique homes in compact approved clusters plus travel burden;
- customer economics: passes guardrail only when assumptions and benefit range are acceptable.

Do not normalize by the current three candidates alone; that makes scores unstable when a market is added. Use published policy anchors or a frozen comparable reference distribution.

### 6.3 Expert-weighted rank value

For available factor set `A_s`:

`rank_value_s = sum(weight_i × normalized_factor_i) / sum(weight_i), for i in A_s`

`factor_coverage_s = sum(weight_i for usable factors) / sum(weight_i for all required ranking factors)`

Rules:

- weights belong to the approved ICP/model version;
- unavailable factors are not assigned zero or a neutral midpoint;
- a minimum coverage policy can block ranking;
- rank value is labeled “expert rank,” never “probability”;
- UI displays factor contributions and raw facts, not only the rank value;
- customer-fit, quality and legal constraints remain gates even if economics is high.

### 6.4 Approved priority order for pathway quality

Pathway choice applies lexicographic guardrails before economics:

1. discard hard-ineligible scenarios;
2. require acceptable customer-benefit/claims quality;
3. enforce approved cancellation/fallout threshold;
4. enforce customer-experience, quality and warranty threshold;
5. enforce Erica/team trust constraint;
6. among remaining scenarios, compare realized team economics and speed;
7. explain why any higher nominal-compensation scenario was rejected.

This avoids hiding approved priorities inside a compensating weighted average.

## 7. Stage D — capacity and attempt accounting

### 7.1 Quick plan

Inputs:

- selected reps;
- workable campaign days;
- target doors per rep/day;
- reserve percentage;
- retry policy by disposition.

`first_attempt_capacity = reps × workable_days × doors_per_rep_day`

This is a planning assumption, not measured productivity.

### 7.2 Advanced plan

For rep `r`, day `d`:

`attempt_capacity_rd = max(0, available_field_minutes - travel - breaks - weather_loss) × doors_per_minute_rd`

Sum only authorized/available rep-days. Retain conservative/expected/aggressive productivity assumptions and daylight/weather constraints.

### 7.3 Unique homes versus attempts

- `H`: unique eligible homes selected for first attempt
- `N_retry`: homes eligible for another unanswered/disposition retry
- `F`: scheduled follow-up attempts
- `T`: total attempts

`T = H + sum(retry_attempts_by_disposition) + F`

`H <= actionable_inventory - fresh_reserve`

The model reports:

- unique homes;
- first attempts;
- retry attempts;
- scheduled follow-ups;
- total attempts;
- reserve homes;
- unallocated eligible homes.

It never reports total attempts as “homes.”

## 8. Stage E — funnel scenario arithmetic

Because Erica’s calibrated funnel is unavailable, all rates are explicit assumptions with source class `leader_assumption`, `external_benchmark`, or later `tenant_calibrated`.

For scenario case `c`:

- `H_c`: planned unique homes
- `q_contact_c`: share of unique homes with at least one contact over planned attempts
- `q_appointment_c`: appointments per contacted home
- `q_contract_c`: signed contracts per held/qualified appointment, with denominator explicitly chosen
- `q_finance_c`: financing realization per contract
- `q_install_c`: physical installations per finance-approved/eligible contract
- `q_pto_c`: PTO per physical installation when mature

Conceptual chain:

- `contacts_c = H_c × q_contact_c`
- `appointments_c = contacts_c × q_appointment_c`
- `contracts_c = appointments_c × q_contract_c`
- `finance_realized_c = contracts_c × q_finance_c`
- `physical_installs_c = finance_realized_c × q_install_c`
- `pto_c = physical_installs_c × q_pto_c`

If the chosen denominator differs—for example, contract rate per set appointment versus held appointment—the model version must say so. Rates are not mixed across incompatible definitions.

All displayed values are ranges or rounded scenario counts, not decimal pseudo-precision. The UI says “if these assumptions hold,” not “there is an X% chance.”

## 9. Customer Benefit and Team Economics

### 9.1 Customer Benefit

Customer-benefit guardrail uses:

- verified tariff/effective date;
- explicit consumption/load assumptions or homeowner data;
- source-backed production range;
- export rule;
- ownership/finance terms;
- verified incentives/tax treatment;
- roof/battery scope;
- payment, bill impact, long-term savings and downside sensitivity.

Outputs:

- unacceptable / review required / acceptable;
- monthly impact range;
- long-term impact/payback range where supportable;
- missing inputs and claims restrictions.

Section 25D is not applied to 2026 homeowner-owned installations. Energy-community status is not converted to homeowner value without a verified pathway benefit.

### 9.2 Team Economics

For case `c`:

`gross_realized_comp_c = physical_installs_c × verified_comp_per_install + other_verified_milestone_comp`

`net_realized_team_economics_c = gross_realized_comp_c - campaign_variable_costs - campaign_fixed_costs - expected_clawbacks_c`

Where compensation is paid at PTO/commissionable rather than physical installation, use that matching maturity stage. Never count a contract-stage nominal commission as realized install economics.

Report separately:

- nominal contract value;
- expected realized compensation under the scenario assumptions;
- payout milestone;
- clawback/fallout assumptions;
- field/travel/lodging/lead costs;
- restricted-data visibility.

## 10. Confidence and coverage

### 10.1 Evidence dimensions

Each factor reports:

- authority: authoritative, provider-controlled, governed internal, vendor-claimed, external, assumption;
- geographic resolution match;
- temporal freshness/effective-date fit;
- coverage/completeness;
- conflict state;
- validation status;
- permitted-use status.

### 10.2 Scenario confidence

Confidence is categorical:

- **High:** critical facts authoritative/governed, current, correct resolution, strong coverage, no material conflicts; assumptions are narrow.
- **Moderate:** no critical gap, but some estimates, partial coverage, or uncalibrated funnel assumptions materially affect range.
- **Low:** scenario may be useful for research order but has material estimated factors, old data, or weak pathway evidence.
- **Insufficient:** hard blocker, prohibited use, material conflict, or missing critical input.

Confidence is not the rank score and does not increase merely because many low-quality sources agree.

A conservative aggregation policy is recommended: scenario confidence cannot exceed the lowest confidence among critical eligibility, customer-economics, installer/pathway, utility, compliance, and inventory components.

## 11. Readiness and overrides

### Hard blockers

- no actionable inventory;
- unresolved/prohibited source rights;
- unsupported utility/geography/product/pathway;
- installer standing invalid;
- critical compliance not verified;
- customer-benefit guardrail fails;
- critical model/source conflict;
- package would expose restricted commercial data;
- source snapshot/model version absent.

### Overridable warnings

- partial noncritical factor coverage;
- older but still usable imagery;
- estimated owner occupancy;
- secondary-product data absent;
- low/moderate confidence where no critical gate depends on it.

Override requires authorized actor, timestamp, reason, affected rule, expiry and approver. It does not alter the source fact.

## 12. Sensitivity analysis

For every recommended scenario:

1. one-at-a-time variation for major assumptions;
2. predefined joint conservative/expected/aggressive cases;
3. break-even values for contact, appointment, contract, fallout, install realization, compensation, production, financing and campaign cost;
4. rank-reversal analysis against the next scenario;
5. inventory shortfall threshold given reserve and retry policy;
6. customer-benefit downside under zero utility escalation and lower production;
7. pathway downside under higher cancellation and longer realization.

Display a tornado chart/table using change in installed outcomes and net realized team economics. Do not calculate a Monte Carlo probability until distributions are empirically justified and approved.

## 13. Explanations

Every recommendation sentence maps to:

- factor/rule ID;
- raw input(s) and unit;
- source record/version/date;
- transformation/formula version;
- contribution or gate result;
- confidence and conflict state;
- leader-editable assumption where applicable.

Example structure, not a market claim:

> Recommend additional validation before campaign approval. The market has sufficient source-backed inventory under the expected case, but installer service coverage and municipality solicitation rules remain blocking. Installed-outcome and revenue ranges are withheld until those inputs and leader-approved funnel assumptions exist.

## 14. Anti-false-precision rules

- Do not call scenario coefficients probabilities.
- Round scenario counts to planning-appropriate whole counts/bands.
- Do not display rank values with decimals.
- Do not show a revenue range when compensation or payout milestone is unverified.
- Do not show savings when tariff, production, ownership, finance, or incentive evidence is missing.
- Do not infer a home fact from ACS/area statistics.
- Do not average incompatible periods, utilities, installers, pathways or denominator definitions.
- Do not produce a “saturation” penalty from penetration alone.
- Do not let a high adoption factor hide insufficient remaining inventory.
- Do not let confidence change the prediction value; show both.

## 15. Future calibration

### Immediate execution clock

At field-work end, compare forecast versus actual for:

- selected/attempted unique homes;
- attempts and retry completion;
- contacts;
- appointments;
- early contracts;
- zone/rep execution;
- untouched/recoverable inventory;
- weather/capacity deviations.

### Mature outcome clock

As cohorts mature, compare:

- finance approvals/fallout;
- cancellation;
- permitting stages;
- installation;
- inspection/PTO;
- commissionable outcome and timing;
- final economics.

Calibration rules:

- cohort by campaign, region, utility, installer, pathway, product, model version and maturity window;
- preserve corrections and late outcomes;
- use time-to-event/maturity treatment rather than labeling pending cases as failures;
- require sample and stability policy before replacing expert assumptions;
- back-test on held-out campaigns;
- monitor drift and subgroup/proxy bias;
- retain prior model versions and recommendation outcomes.

A return visit to a market is a new linked campaign with a new scenario and remaining-inventory snapshot. It never edits the original forecast/outcomes.

## 16. Model acceptance tests

1. Hard failure cannot be outweighed by ranking factors.
2. Unavailable factor does not become zero or midpoint.
3. Rank changes only through versioned weights/transforms/inputs.
4. Customer benefit and team economics never share a field.
5. Existing solar excludes new solar but can enable battery/roof/service pathways.
6. 25% penetration alone never triggers saturation.
7. Unique-home and attempt totals reconcile under retry policy.
8. No revenue output appears without governed economics.
9. No homeowner savings appears without required economics inputs.
10. Confidence falls/blocks on stale, wrong-resolution, conflicted or prohibited critical data.
11. Conservative/expected/aggressive outputs reproduce from a pinned manifest.
12. Rank-reversal and break-even sensitivity are deterministic.
13. A pending downstream outcome is not counted as cancellation/failure.
14. A manager override changes readiness disposition, not source evidence.
15. Rep-facing explanation excludes confidential economics and uncertain personal inferences.
