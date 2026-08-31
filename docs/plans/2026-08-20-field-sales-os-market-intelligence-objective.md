# Field Sales OS Market Intelligence — Approved Product Objective

Date: 2026-08-20
Status: Approved by John Bird after product-discovery interview
Parent product: Field Sales OS
Execution product: Route Blitzer
Initial business user: Erica / independent field-sales leader

## 1. Executive objective

Build a separate Market Intelligence module inside the Field Sales OS that helps a sales leader decide where, when, how, and with which installer/partnership pathway to run a field-sales campaign.

Market Intelligence is the decision layer. Route Blitzer remains the campaign execution layer.

The product must support two connected analytical modes:

1. Prospective analysis: Where and how should the team campaign?
2. Retrospective analysis: How did campaigns perform, what opportunity remains, and should the team return?

The product should follow a Virtualitics-style decision-intelligence flow:

- descriptive: what is happening;
- diagnostic: why it is happening;
- predictive: what is likely under explicit assumptions;
- prescriptive: what the leader should do next.

It must lead with an explainable recommended action and revenue impact rather than an opaque score or a raw dashboard.

## 2. Product boundary

### Field Sales OS — leader command center

Owns:

- Market Intelligence;
- target-region portfolio;
- installer and partnership-pathway analysis;
- ICP profiles and model controls;
- scenario planning;
- forecasts and confidence;
- campaign portfolio and sequence;
- forecast-versus-actual analysis;
- return-market recommendations;
- revenue-impact alerts;
- consequential leader approvals.

### Route Blitzer — campaign execution

Owns:

- approved campaign configuration;
- participants;
- territories and zones;
- daily routes;
- door activity;
- retries and follow-ups;
- field observations;
- visit, appointment, sale, installation, and campaign attribution where connected.

Route Blitzer should eventually receive a versioned, approved campaign package. It should not absorb the full market-analysis workflow.

## 3. Version 1 pilot and acceptance criterion

Initial target-market sequence:

1. Western Pennsylvania;
2. Buffalo, New York region;
3. Rochester, New York region.

Dates are unknown.

Erica expects to work in all three markets. The purpose is therefore not to select one winner and discard the others. The product should determine the strongest campaign design, readiness, timing, installer/pathway, neighborhoods, and resource allocation for each market, while also supporting sequence comparisons.

Western Pennsylvania begins with a broad scan of officially designated energy-community areas, followed by a recommended shortlist. The operational definition of Western Pennsylvania must be explicit and leader-adjustable.

Version 1 product-build acceptance criterion:

- a working Market Intelligence interface using real, sourced data for Western Pennsylvania, Buffalo, and Rochester.

Promoting an approved scenario into a Route Blitzer draft is the next milestone after the real-data interface proves useful.

Future geographic expansion includes additional Ohio and Pennsylvania energy-community areas, Georgia, North Carolina, South Carolina, the broader Southeast, and Texas. These must use reusable geography and source adapters rather than hard-coded market logic.

## 4. Geographic funnel

Support a flexible leader-defined geographic funnel:

- state or target region;
- official designation or metro boundary;
- utility territory;
- county;
- ZIP or census geography;
- neighborhood;
- eligible home or parcel.

Leaders may start from states, counties, cities, metro areas, ZIPs, utility territories, an address plus radius, or eventually a map-drawn polygon.

ZIP is a useful display and campaign input but must not be treated as the authoritative analytical geography when utility territories, census tracts, energy-community geometries, parcels, or other boundaries are more accurate.

Required staged precision:

1. broad market screening;
2. neighborhood validation;
3. actionable home-level inventory before final campaign approval.

Home-level inventory may combine exact facts and estimates, but every field must retain source, date, resolution, confidence, and permitted use.

## 5. Initial product strategy

Primary campaign product:

- new rooftop solar.

Primary realized solar outcome:

- the system is physically installed on the roof.

PTO and commissionable status remain separate downstream maturity milestones and should be tracked when available.

Secondary home/product pathways:

- solar-ready;
- solar plus roofing;
- solar plus battery;
- roofing first and solar later;
- existing solar plus battery;
- HVAC cross-sell when the selected installer offers HVAC;
- not currently eligible.

Roofing is naturally part of solar qualification. A roof requiring work may represent installation friction, a bundled opportunity, temporary disqualification, or a roofing-first pathway depending on installer capability.

The product catalog must become installer/workspace configurable rather than remain limited to hard-coded HVAC, solar, and battery choices.

## 6. Rooftop-solar adoption and remaining inventory

Treat existing rooftop solar in two distinct ways.

### Home level

For a standard new-solar campaign, an existing system excludes the home from new-solar inventory but may make it eligible for battery, expansion, roofing, replacement, or service pathways.

### Area level

Nearby rooftop solar is a strong positive adoption and market-validation signal. It can reflect homeowner acceptance, social proof, workable economics, installation activity, permitting, utility operation, and suitable housing stock.

Do not impose an arbitrary saturation penalty. In particular, 25 percent penetration is a research hypothesis, not a hard-coded breakpoint.

Keep these measures separate:

- adoption evidence;
- eligible residential roof denominator;
- installed residential rooftop-solar count;
- penetration among eligible homes;
- remaining eligible unsolarized homes;
- compact unsolarized clusters near installed solar;
- system age where supportable;
- battery/secondary-product opportunity;
- source date and confidence.

A saturation warning should appear only when remaining actionable inventory is insufficient for the planned campaign or later outcome data demonstrates declining marginal performance after relevant controls.

## 7. ICP configuration

Support all three leader workflows:

1. fixed or workspace templates;
2. manual hard filters, exclusions, and factor weights;
3. conversational ICP description translated into structured rules.

Conversational input must never silently alter the model. The system presents its structured interpretation for leader approval.

Each approved ICP is a versioned profile containing:

- hard eligibility rules;
- exclusions;
- weighted preferences;
- product pathways;
- geographic constraints;
- installer requirements;
- capacity assumptions;
- source requirements;
- leader-approved overrides.

Initial high-influence signals:

- nearby rooftop-solar adoption;
- energy-community designation, but never as the sole reason to select a market;
- housing and property fit;
- likely owner occupancy.

Important supporting signals:

- detached-home concentration;
- financing-fit proxies.

Financing guardrails:

- use lawful property and area-level indicators;
- do not estimate or collect an individual credit score for targeting;
- label proxies clearly;
- do not present inferred homeowner attributes as confirmed facts.

Initial hard eligibility concepts:

- residential property;
- no existing solar for a new-solar pathway;
- inside an approved installer service territory;
- served by an accepted utility;
- roof suitable or roofing need solvable;
- no legal or operational exclusion.

Exact hard rules remain configurable by ICP, installer, market, and campaign.

## 8. Homeowner economics and team economics

Customer fit is a guardrail. Among acceptable customer-fit scenarios, optimize expected realized team economics.

Homeowner financial fit includes both:

- estimated monthly affordability/payment versus utility cost;
- estimated long-term savings and payback.

Before contact, these are transparent estimates based on available utility tariffs, property characteristics, climate/usage assumptions, solar-production potential, financing assumptions, and incentives. Homeowner-provided usage and bill data can replace estimates later.

The system must not claim savings unsupported by available data.

Keep separate:

- Customer Benefit Score: verified homeowner incentives and project economics;
- Team Economics Score: verified installer terms, bonuses, redlines, commissions, and compensation.

When customer fit and team compensation conflict:

1. enforce acceptable homeowner fit and quality guardrails;
2. estimate installed-deal realization;
3. apply installer quality, fallout, and trust constraints;
4. rank remaining scenarios by expected realized team economics;
5. explain rejected higher-compensation options.

## 9. Energy-community treatment

Energy-community status matters because it may affect:

- homeowner incentives/economics;
- installer or sales-team compensation.

Those effects must be verified and displayed separately. A designation alone does not prove either.

Store each designation as source-backed and versioned data with:

- official category;
- qualifying geography;
- effective year or period;
- source agency and dataset/version;
- qualification status;
- overlap when compared with other geographies;
- last verification date;
- applicable incentive interpretation;
- applicable installer/compensation interpretation.

PolicyMap may be an exploration source, but production analysis should identify and use authoritative underlying geography and rules whenever possible.

## 10. Installer and partnership-pathway analysis

Erica is an independent contractor who currently works mainly through a broker-style nationwide group with installer partnerships, while also discussing direct relationships with installers.

The recommendation unit is therefore:

- region + installer + partnership pathway + product configuration.

A pathway may be:

- Erica/team through the nationwide broker/group to an installer;
- Erica/team under a direct installer agreement.

The same installer may have multiple pathways with different terms, support, financing, territory rights, escalation, product access, and accountability.

The system should eventually compare approved installers using:

- service-territory coverage;
- supported utilities;
- products and bundles;
- installation capacity;
- contract-to-install and install-to-PTO performance;
- cancellation and fallout;
- financing;
- commercial terms;
- roofing integration;
- quality and warranty;
- customer experience;
- Erica/team history and trust;
- source period and confidence.

Approved priority order:

1. lowest cancellation and fallout;
2. customer experience, quality, and warranty;
3. Erica’s historical experience and trust.

Economics and speed remain visible but do not automatically override those priorities.

## 11. Utility realizability analysis

Do not use one ambiguous utility install-time number. Analyze stages separately:

- contract to financing approval;
- financing fallout;
- permitting duration;
- interconnection application to approval;
- installation scheduling;
- inspection;
- physical installation to PTO;
- contract to PTO/commissionable;
- cancellation/fallout;
- installer-specific performance within the utility;
- source period and confidence.

The model must separate utility performance from installer performance where data allows.

## 12. Campaign capacity and home inventory

Support two setup levels.

### Quick

- number of reps;
- working days;
- target doors per rep/day;
- reserve-territory percentage.

### Advanced

- individual rep availability;
- daily hours;
- expected doors per hour;
- travel and break allowances;
- experience/productivity;
- weather and daylight constraints;
- planned revisits.

Retry policy is campaign- and disposition-configurable.

Report separately:

- unique eligible homes;
- first attempts;
- unanswered-home retries;
- scheduled follow-ups;
- suppressed homes;
- fresh reserve homes;
- total planned door attempts;
- conservative/expected/aggressive capacity ranges.

Do not confuse total knocks with unique homes.

## 13. Prospective analytical output

Because no reliable historical Erica campaign dataset is assumed, Version 1 is an expert-weighted, source-backed opportunity model, not a claimed calibrated probability model.

Display:

- conservative scenario;
- expected scenario;
- aggressive scenario;
- all assumptions;
- editable assumptions;
- data coverage;
- confidence;
- factor explanations;
- sensitivity/what-if analysis.

A candidate-region recommendation should address:

- actionable eligible-home count;
- remaining unsolarized inventory;
- adoption evidence;
- homeowner economics;
- installer/pathway quality;
- utility realizability;
- product pathways;
- team capacity fit;
- operational/legal readiness;
- expected contacts, appointments, contracts, and installed outcomes as scenario ranges;
- expected realized economics;
- missing data and risks;
- reserve territory;
- recommended action and approval required.

Actual Route Blitzer and downstream outcomes should later calibrate funnel rates and probability estimates.

## 14. Retrospective and return analysis

Use two review clocks.

### Immediate execution review

At the end of field work, evaluate:

- coverage;
- unique homes attempted;
- retry completion;
- contacts;
- appointments;
- early contracts;
- rep and zone performance;
- untouched/recoverable inventory;
- execution problems.

### Mature realized-outcome review

As downstream outcomes arrive, evaluate:

- financing;
- cancellations;
- permitting;
- installation;
- inspection;
- PTO;
- commissionable status;
- realization time;
- final campaign economics.

Analysis remains provisional until enough downstream outcomes mature.

Return recommendations may include:

- return now with the same offer;
- return after a cooling period;
- return with another product;
- return only to selected micro-territories;
- do not return because remaining inventory is insufficient;
- wait because outcomes have not matured;
- market is strong but execution was weak;
- market performed well but is depleted.

A return is a new campaign linked to the previous campaign and its remaining inventory. It is not a continuation that blurs dates, team, terms, forecasts, or attribution.

## 15. Readiness, overrides, permissions, and autonomy

Readiness classes:

- hard blocker: no actionable inventory, unsupported geography, invalid installer coverage, or critical compliance failure;
- overridable warning: partial factor coverage, older imagery, estimated owner occupancy, or incomplete secondary-product data;
- informational gap: does not materially prevent execution.

Authorized managers may override noncritical gaps with a recorded reason. Critical blockers remain blocking.

Role-based access is configurable:

- leader/owner: full economics, installer comparison, assumptions, model controls, and approvals;
- authorized manager: operational analysis and approved economics according to permission;
- rep: assigned work, product fit, field guidance, and permitted talking points.

Rep-facing targeting detail defaults to priority plus a few approved reasons. The leader can change the workspace default and override it per campaign. Confidential commercial terms and sensitive/uncertain inferences remain hidden.

Version 1 autonomy:

- research and analyze;
- recommend;
- assemble a scenario;
- prepare a Route Blitzer draft/package when that connector milestone is built;
- require leader approval for region, installer, economics, team, and activation.

Do not auto-activate campaigns in Version 1. Reassess autonomy only after field testing.

## 16. Command-center experience and monitoring

The Market Intelligence landing page contains all three, led by a concise command brief:

1. AI analyst command brief;
2. ranked region/opportunity list;
3. interactive map.

The first view should answer:

- best next campaign action;
- expected revenue impact;
- why it ranks first;
- confidence;
- blockers;
- next approval required.

Support both on-demand analysis and continuous monitoring of saved markets. Alert only on material changes, explain campaign/revenue impact, and recommend an action.

Potential monitored changes include incentives, utility rules, installer terms, energy-community status, source freshness, and opportunity readiness.

## 17. Data posture and initial research order

Use a phased data-acquisition posture:

1. authoritative/public-first;
2. benchmark paid sources where public coverage is inadequate;
3. approve purchases based on accuracy, coverage, freshness, licensing, derived-data/storage rights, auditability, cost, and decision improvement.

Do not make Google Maps scraping a dependency without verifying an approved API/product, automated-use rights, commercial derived-data rights, storage rules, coverage, freshness, and cost.

Initial external-factor research priority:

1. electricity rates, tariff trends, and export/net-metering rules;
2. roof suitability, shading, and solar-production potential;
3. door-to-door licensing, solicitation, and operating rules;
4. competitor activity and neighborhood canvassing fatigue;
5. seasonality, weather, daylight, and field conditions;
6. property turnover and recent purchases;
7. grid reliability and outage exposure for battery opportunities.

Also research as core streams:

- authoritative energy-community definitions/geometries;
- Western PA operational boundary;
- Buffalo and Rochester metro/campaign boundaries;
- utility service territories;
- residential rooftop-solar adoption and remaining inventory;
- installer/pathway data model;
- parcel/address and likely-owner-occupancy sources;
- applicable homeowner incentive sources;
- paid-source vendor benchmark design.

## 18. Existing Route Blitzer foundation to preserve

The current Campaign Builder already provides useful execution foundations:

- campaign lifecycle;
- canonical roster and selected participants;
- ZIP inputs;
- product roles/weights;
- capacity input;
- readiness preview;
- campaign target snapshots;
- product score/source-readiness records;
- campaign territory, zones, routes, and visit attribution;
- source-honesty controls.

Its present limitations are accepted:

- leader must already know ZIPs;
- ICP is thin;
- solar/battery targeting models are unavailable or neutral/manual;
- no market search or scenario comparison;
- no calibrated installed-deal model;
- capacity is simplistic;
- no utility, energy-community, adoption, installer, or full homeowner-economics model.

Do not overload that UI. Build Market Intelligence in Field Sales OS and define a clean, versioned handoff contract later.

## 19. Known pending operational inputs

These do not block the approved objective but must be resolved during research/onboarding:

- exact Western PA operational boundary;
- Buffalo and Rochester campaign boundaries/radii;
- target dates;
- actual installer and broker/direct partnership roster;
- installer products and service territories;
- verified commercial terms and access controls;
- Erica’s final ICP refinements;
- team size and schedules;
- actual historical-data availability (currently assume none reliable);
- approved authoritative and commercial data sources;
- precise customer-success milestones after physical installation;
- field-validation and outcome-import workflows.

## 20. Approval

John Bird approved this objective baseline as Option A on 2026-08-20 after the product-discovery interview.

The next phase is research, source validation, analytical-model design, data architecture, and careful development planning before implementation.
