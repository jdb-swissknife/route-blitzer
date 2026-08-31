# New Session Prompt — Field Sales OS Market Intelligence Research and Development Plan

Copy everything inside the block below into a new Hermes session.

---

OBJECTIVE

Perform the research, source validation, analytical-model design, data architecture, and development planning for the approved Field Sales OS Market Intelligence product.

Do not begin implementation in this session. Produce a source-grounded research package and an executable development plan first.

PRIMARY APPROVED OBJECTIVE

Read this entire file first:

`/root/projects/route-blitzer/docs/plans/2026-08-20-field-sales-os-market-intelligence-objective.md`

Treat it as the approved product baseline. Do not reopen settled product choices unless research exposes a material contradiction, legal/data-rights issue, or implementation blocker.

PROJECTS AND CURRENT STATE

Primary Route Blitzer repository:

`/root/projects/route-blitzer`

Field Sales OS / MindVault platform:

`/root/business/mindvault-platform`

Before planning, inspect relevant current-state files, including but not limited to:

- `/root/projects/route-blitzer/artifacts/sales-outreach/src/pages/campaigns.tsx`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/blitz-campaigns.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/blitz-campaign-territory.ts`
- `/root/projects/route-blitzer/artifacts/api-server/src/lib/blitz-campaign-routes.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/blitz-campaigns.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/blitz-campaign-targets.ts`
- `/root/projects/route-blitzer/lib/db/src/schema/blitz-campaign-target-product-scores.ts`
- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/plans/2026-08-18-route-blitzer-mindvault-field-sales-connector-v1.md`
- existing research under `/root/projects/route-blitzer/docs/research/`
- relevant Field Sales OS market/campaign/report/decision-intelligence code and schema under `/root/business/mindvault-platform`.

Trace symbols and current interfaces. Do not assume file names, APIs, deployment targets, or database state beyond verified evidence.

WORKTREE SAFETY

The Route Blitzer branch `feat/blitz-campaign-builder-foundation` contains extensive existing uncommitted and untracked work. Preserve it. Do not reset, clean, stash, delete, overwrite, or reformat unrelated files. Do not switch branches or create a worktree until the safe implementation strategy is explicitly planned.

No production database changes, deployments, or external-system writes are authorized in this research/planning session.

WEB AND RESEARCH REQUIREMENTS

Before the first DeepAPI call, read:

`~/.agents/skills/deepapi/SKILL.md`

Use DeepAPI `POST /v1/research/deep` for deep research. Use DeepAPI `POST /v1/search/web` for regular web searches, with approximately three materially different query variants where appropriate. Use DeepAPI scraping endpoints for websites and platform-specific sources.

Prefer authoritative primary sources: federal/state agencies, utility tariffs and interconnection documents, public utility commissions, municipal/county rules, official GIS services, and provider terms/licensing documents.

Do not convert an unsourced number into a product assumption. Preserve publication/effective dates, geographic resolution, update cadence, permitted use, and uncertainty.

RESEARCH GEOGRAPHY

Version 1 pilot sequence:

1. Western Pennsylvania energy-community markets;
2. Buffalo, New York region;
3. Rochester, New York region.

Erica plans to work in all three. The analysis must recommend campaign configuration and readiness for each, not merely pick one winner.

Research and propose an explicit, leader-adjustable operational definition for Western Pennsylvania. Research appropriate metro/campaign boundaries for Buffalo and Rochester. Keep utility, official-designation, census, ZIP, neighborhood, parcel, and address geographies separate and joinable.

REQUIRED RESEARCH STREAMS

1. Energy communities

- Identify current authoritative federal definitions, categories, effective periods, maps, GIS layers, and update cadence.
- Determine the official source beneath or corresponding to the supplied PolicyMap/DOE-NETL map experience.
- Explain which benefits affect homeowner economics, installer economics, tax-credit adders, compensation, or neither.
- Design a versioned geography/effective-date representation.
- Identify Western PA designated candidate areas without treating a visual map color as sufficient evidence.

2. Residential rooftop-solar adoption and remaining inventory

- Identify defensible sources for installed residential rooftop solar at address/parcel, neighborhood, tract, ZIP, county, and utility levels.
- Evaluate permits, utility interconnection/distributed-generation records, official open data, public imagery, commercial imagery, and vendors.
- Investigate approved Google products/APIs and licensing. Do not recommend scraping Google Maps unless automated use, commercial derived-data rights, storage, and scale are explicitly permitted.
- Compare Google options with public orthophotography/NAIP and commercial providers.
- Define accuracy validation against labeled samples.
- Separate adoption evidence from remaining eligible unsolarized inventory.

3. Utility and homeowner economics

For relevant Western PA, Buffalo, and Rochester utilities:

- service territories and GIS boundaries;
- residential tariffs and rate structure;
- export/net-metering rules;
- interconnection process and documented timelines;
- inspection/PTO stages;
- current incentive/program sources;
- effective dates and update cadence;
- data needed for monthly affordability and long-term economics;
- what can and cannot be estimated before homeowner bill/usage data.

Do not use one ambiguous install-time number. Separate contract, financing, permitting, interconnection, installation, inspection, PTO, and commissionable stages.

4. Roof suitability and property/ICP data

- roof/solar production potential sources;
- shading and imagery options;
- parcel/property coverage;
- residential/detached classification;
- likely owner-occupancy proxies;
- housing/property fit;
- lawful financing-fit proxies without individual credit inference;
- source resolution, match rates, and licensing.

5. Door-to-door operating rules

- state and local solicitation licensing/registration rules;
- permit requirements and hours where authoritative;
- cooling-off and required disclosure considerations relevant to planning;
- how compliance varies by municipality;
- what can be represented as a hard campaign blocker versus a warning;
- clear legal-information-not-legal-advice boundaries.

6. Installer and partnership pathway

Design the research/data requirements for:

- broker/nationwide-group-to-installer pathways;
- direct installer agreements;
- service territories;
- supported utilities/products;
- roofing, battery, and optional HVAC capability;
- cancellation/fallout;
- customer experience, quality, warranty;
- Erica/team trust/history;
- capacity and realization stages;
- sensitive economics/redlines/commission permissions.

Do not invent Erica’s actual terms or installer roster.

7. Additional factors

Research source feasibility and likely analytical value for:

- competitor activity and canvassing fatigue;
- seasonality, weather, daylight, and field conditions;
- property turnover/recent purchases;
- grid reliability/outage exposure for battery.

Classify each as Version 1, later, experimental, or not currently defensible.

ANALYTICAL MODEL REQUIREMENTS

Assume no reliable historical Erica campaign dataset.

Do not label Version 1 outputs as calibrated probabilities. Design an expert-weighted, source-backed scenario model with:

- hard eligibility;
- adoption evidence;
- remaining actionable inventory;
- homeowner economics;
- installer/pathway realizability;
- utility friction;
- route/capacity feasibility;
- team economics after customer-fit guardrails;
- data confidence and coverage;
- conservative/expected/aggressive assumptions;
- sensitivity analysis;
- factor explanations;
- versioned model and source snapshots.

Keep these separate:

- eligibility versus ranking;
- market quality versus execution quality;
- homeowner benefit versus team economics;
- adoption evidence versus saturation/inventory;
- installer quality versus utility performance;
- prediction versus confidence;
- unique homes versus total planned knocks.

Design the future calibration path using Route Blitzer and downstream funnel outcomes, including two-stage retrospective analysis and linked return campaigns.

DATA ARCHITECTURE REQUIREMENTS

Propose normalized entities and contracts for at least:

- target-market portfolio;
- canonical geography and crosswalks;
- source registry and source versions;
- source observations/facts;
- energy-community designation;
- utility and service territory;
- tariffs/programs/incentives;
- installer;
- partnership pathway;
- installer-market-utility-product capability;
- product catalog and pathways;
- ICP profile and versions;
- analytical model and versions;
- market/neighborhood/home analysis snapshots;
- scenario assumptions and ranges;
- confidence/readiness/blockers/overrides;
- saved-market monitoring;
- approved campaign package;
- Route Blitzer handoff contract;
- outcome events and retrospective snapshots;
- linked return campaign.

State which facts belong in normalized tables versus JSON snapshots, and why. Preserve effective dates, observed dates, source provenance, confidence, geographic resolution, and licensing restrictions.

FIELD SALES OS UX REQUIREMENTS

Plan a separate Market Intelligence module inside the Field Sales OS. Do not crowd Route Blitzer.

The landing experience must lead with:

- recommended next action;
- expected revenue impact;
- rationale/drivers;
- confidence;
- blockers;
- next required approval.

Also plan:

- target-market portfolio;
- ranked region list;
- interactive map;
- region detail and factor analysis;
- installer/pathway comparison;
- scenario builder;
- conservative/expected/aggressive output;
- data-readiness/source panel;
- leader overrides with reasons;
- monitor/alert configuration;
- prospective versus retrospective views;
- eventual promote-to-Route-Blitzer action.

Role defaults:

- leader/owner: full economics and model controls;
- authorized managers: configured operational/economic access;
- reps: default priority plus a few approved reasons, without confidential terms or uncertain personal inferences stated as facts.

DELIVERABLES

Create a coherent, source-grounded package under `/root/projects/route-blitzer/docs/` containing:

1. Research report with citations and effective dates.
2. Source registry/data-source matrix with:
   - factor;
   - source;
   - authority level;
   - geography;
   - update cadence;
   - cost;
   - access method;
   - licensing/storage/derived-data notes;
   - confidence;
   - Version 1 recommendation.
3. Western PA/Buffalo/Rochester geography and utility brief.
4. Rooftop-solar detection/source benchmark plan.
5. Expert scenario model Version 0 specification, including formulas conceptually, assumptions, confidence, and anti-false-precision rules.
6. Proposed normalized data architecture and Route Blitzer handoff contract.
7. Market Intelligence UX/information architecture.
8. Phased development plan with narrow vertical slices, dependencies, migrations, tests, acceptance criteria, and production-readiness gates.
9. Risk register covering licensing, stale data, false precision, geographic mismatch, proxy bias, customer claims, sensitive commercial terms, and incomplete downstream outcomes.
10. A recommended first implementation slice that proves value with real data but does not prematurely build the full platform.

PLANNING PRINCIPLES

- Research and source validation before implementation.
- Real sourced data, never plausible-looking placeholder market facts presented as real.
- Prefer a narrow end-to-end slice over broad scaffolding.
- Maintain one Field Sales OS login and command center.
- Keep Route Blitzer as execution.
- No autonomous campaign activation in Version 1.
- The leader must approve region, installer/pathway, customer economics, team, and activation.
- Preserve source honesty, model versions, and auditable overrides.
- Design monitoring around material business impact, not noisy refresh alerts.
- Treat field testing as a separate validation milestone after the Version 1 interface.

VERIFICATION

Before finalizing:

- verify every current factual claim against a cited source;
- distinguish authoritative, vendor-claimed, external/unverified, inferred, and unknown;
- verify links/access paths where possible;
- check enumerated totals programmatically if totals are stated;
- ensure every approved objective requirement maps to the research/model/data/UX/development plan;
- run `git diff --check` for documents created or changed;
- report exact files created;
- do not claim implementation or production readiness.

END STATE

The session is complete only when the approved objective has been converted into a defensible research/source package, an honest Version 0 analytical model, a normalized architecture, and a carefully sequenced development plan ready for implementation in later sessions.

---
