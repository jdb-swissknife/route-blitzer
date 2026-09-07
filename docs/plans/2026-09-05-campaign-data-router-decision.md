# Decision memo: Managed campaign-data builds ("OpenRouter for data") vs incumbent reseller model

Date: 2026-09-05
Owner: John / MindVault
Status: DECISION MEMO — recommendation at bottom
Inputs: vendor research 2026-09-05 (two companion memos), product-boundary doc, S44/S46 source-registry methodology, ATTOM API terms (retrieved today), SalesRabbit/Faraday case study, Explorium OEM licensing guide

---

## 1. The proposal on the table

"When a sales leader commissions a campaign by region/ZIPs, WE handle the build. We pick the best data source for that region behind the scenes — like OpenRouter routes across AI models. The customer only sees the frontend outcome (scored homes, routes); we own the backend."

This contrasts with the incumbent model: SalesRabbit/SPOTIO et al. pay one or two third-party aggregators (SalesRabbit's DataGrid AI is literally a Faraday license retailed at $19/user/mo on top of $59/user/mo + $399 setup), mark it up, and ship uniform national data regardless of regional quality.

## 2. Where the OpenRouter analogy holds — and where it breaks

Holds:
- Unified internal interface over many providers; per-request (per-campaign) source selection.
- End user never sees which provider served them.
- Margin lives at the routing layer.
- Providers are substitutable commodities from the buyer's view.

Breaks:
- LLM APIs are homogeneous (tokens in, tokens out). Data sources are wildly heterogeneous: parcel schemas, permit taxonomies (Hansen M-RAC vs Accela vs EnerGov), contact-data formats. WE must build the normalization layer OpenRouter gets for free.
- LLM routing has no license friction — providers opt in. Data vendors actively restrict: ATTOM's standard API terms (retrieved 2026-09-05) prohibit "using the ATTOM Products to create, enhance or structure any database in any form" and "creating any product or service for sale or distribution to any third party." Regrid county files are internal-use. Redistribution/display/resale are separate, negotiated tiers (Explorium: OEM/reseller tiers often $50K+ minimums, 6-12 month negotiations).
- Switching cost is adapter engineering (we know: DeKalb vs Blair County vs Gwinnett are three different pipelines), not a config dropdown.
- Regional quality variance is the WHOLE point here — which is actually our advantage, not a defect: incumbents can't route around a Gwinnett gap; we can (and proved the gap exists: PermitStack has DeKalb, not Gwinnett; Shovels claims both).

Verdict on the analogy: keep the architecture (routing, invisibility, per-region best-source), drop the fantasy (no per-call stateless commodity market exists). This is a "campaign data pipeline with pluggable, license-aware sources," not a literal data exchange.

## 3. PROS of the managed-router model (detailed)

1. Real differentiation. Every incumbent ships ONE aggregator's national file. None can say "in DeKalb we use the county Hansen feed (free, verified 8,823 HVAC permits); in Gwinnett we use Shovels; in Blair County we use the parcel service directly." Regional source quality IS the product gap. Our own memos already prove sources vary by county — that knowledge is a moat incumbents structurally can't copy without rebuilding their data layer.
2. 10-50x cost advantage on the biggest line item. Public parcel/permit data is free; we already ingest three counties. Verified this week: DeKalb 92,822 permits live; Altoona 20,182 homes imported free. The aggregator tax (BatchData $1k/mo floor; ATTOM enterprise quotes) buys normalization we can build once per county and reuse forever.
3. COGS pricing control. Data becomes a per-campaign cost (~$600-1,150 per 20k-home campaign: contacts $600 via Datazapp, permits $0-350, parcel $0-200) instead of a per-user subscription we mark up thin. Campaign build fee + seats = healthy margin, and we know unit costs BEFORE quoting.
4. License-compatible by design IF we serve outcomes, not records. Customer sees knock scores, routes, badges — derived work product. Raw owner+phone stays in our DB. This is the "display/embedded use" tier at worst, not resale. (Incumbents do the same: Faraday data surfaces as DataGrid scores, not CSV dumps.)
5. It's the MindVault OS data-layer thesis. Verified campaign data flows into the OS layer (per product-boundary doc) — routing decisions, source quality metadata, and outcome data all compound. Every campaign improves the router's per-region source table. An aggregator reseller accumulates nothing.
6. Customer simplicity. Sales leader says "30087 + 30084, HVAC" — gets a built campaign. No vendor choices, no data literacy required. This matches how Erica's team actually behaves (they evaluate neighborhoods, not datasets).
7. Optionality. The router works for every vertical (HVAC today, solar next — Datazapp append, roofing via permit categories). Layer 1+2 buys are vertical-agnostic.

## 4. CONS and risks (detailed, with mitigations)

1. LICENSE EXPOSURE — the #1 risk. Serving raw records, or letting customers export owner+phone lists, on internal-use tiers = breach. ATTOM's terms are explicit and revocable with injunctive relief. Mitigations: (a) hard product rule — no raw-record export, scores/routes/badges only; (b) per-vendor license matrix before any source enters the registry (extend the S44 source-registry schema with a license field); (c) prefer sources with permissive terms by default: public government feeds (no license issue), Datazapp/PermitStack self-serve where terms permit derived-score serving — verify in writing during pilots; (d) when volume justifies, negotiate display-tier/OEM with 1-2 anchors (Regrid enterprise, BatchData).
2. ADAPTER ENGINEERING IS THE REAL COST. Each new county/source = schema mapping, dedup, geocoding, QA (S49's footprint blocker and the 6.1% DeKalb match-rate ceiling are the evidence). OpenRouter's uniform interface must be hand-built, county by county. Mitigation: adapter template + validation harness (already prototyped in dekalb-hvac pipeline); target 1-2 days per new county at maturity; route around counties with no viable source rather than faking it (standing rule: verified data only).
3. COVERAGE CLIFFS ARE PUBLIC. Gwinnett has no cheap permit source today. A sales leader in Gwinnett gets a worse product unless we pay (Shovels $599/mo month-buy tactic). Mitigation: source-coverage map drives WHERE we sell pilot campaigns (sell where we're strong: DeKalb, Blair, Toledo-type counties); price regions with paid sources accordingly; be honest in-scoring (gray "unknown" badges already designed).
4. SUPPORT & LIABILITY SURFACE. Wrong owner, dead phone, stale permit = customer blames Route Blitzer, not the upstream vendor. Mitigation: source badges on every fact (already in the schema design), accuracy SLAs by source tier, refresh cadence per source in the registry, DNC/TCPA scrub built into the serving path (never ship an unscrubbed phone).
5. FRESHNESS OPS = RECURRING COGS. Permits/contacts decay; active campaigns need refresh cycles (weekly permits via PermitStack webhooks; contacts re-append quarterly). This is an ops function incumbents also carry, but they centralize it at one vendor. Mitigation: automate refresh in the campaign lifecycle; charge a modest monthly data-maintenance fee per active campaign.
6. VENDOR PRICE/EXISTENCE RISK. Datazapp raises prices or closes; Shovels changes terms. Mitigation: two-vendor minimum per layer where possible; the router makes swaps a config change not a re-platform.
7. CASH-FLOW. We prepay data COGS before campaign revenue. Mitigation: pilot pricing = build fee covering COGS + margin; free pilots only where public sources make COGS ~$0 (our current Atlanta situation).
8. SCALE CEILING ON THE MANUAL MODEL. "We handle the build" by hand doesn't scale past dozens of campaigns/month. That's fine for rollout; the router productizes the same decisions later. Sequence: service first, product second — identical to how we already run campaign 218/219.

## 5. Unit economics snapshot (per 20k-home campaign, published prices)

Line item | Managed router (our model) | Reseller pass-through
--- | --- | ---
Parcels | $0 (public) or $200 Regrid county file | included in vendor sub
Permits | $0 (DeKalb public) or $39-349 PermitStack city CSV | included
Contacts+phone | ~$600 Datazapp append | DataGrid-style $19/user/mo add-on
Propensity | Datazapp solar score same append | baked into vendor score
One-time COGS | ~$600-1,150 | ~$0 (vendor subscription instead)
Recurring | refresh ~$100-200/mo | $19 x users x months forever
Margin shape | build fee $1.5-2.5k + seats → 40-60% | thin markup on pass-through
Control | source choice per region | vendor's national file

## 6. How incumbents actually do it (evidence)

- SalesRabbit: base $59/user/mo + $399 setup; DataGrid AI $19/user/mo; contracts $13; weather $13; mover leads $13 (add-ons push totals 60-80% above base). DataGrid is a Faraday partnership — they license prediction + consumer data wholesale and retail per seat. They did NOT build data; they bought it and embedded it as scores.
- SPOTIO: comparable model, data as paid add-on.
- Implication: the reseller model is validated and easy to start, but it forfeits regional quality control and locks margin structure. Our model is the inverse trade: more engineering, more control.

## 7. RECOMMENDATION

ADOPT the proposal, in staged form:

Stage 1 — Managed campaign data service (now, rollout posture):
- MindVault ops builds every campaign using the source registry; per-region best source; customer sees only Route Blitzer frontend. Invisible backend, exactly as proposed.
- Hard rules from day one: no raw-record customer export; source badges on every fact; license matrix row per source before first use; DNC scrub before any phone surfaces.

Stage 2 — Productize the router (after ~5-10 campaigns):
- Formalize: source registry (license tier, coverage, cost, freshness, quality score per county) + adapter template + validation harness + region→source selection policy. This becomes the "OpenRouter" — an internal service, never a marketed API.
- Pricing: campaign build fee (covers COGS + adapter amortization) + per-seat SaaS + optional data-maintenance retainer.

Stage 3 — Anchor agreements (when volume justifies, ~$3-5k/mo data spend):
- Negotiate display/OEM tier with one parcel anchor (Regrid) and one contact anchor (BatchData or Datazapp enterprise); unlock export features and resale-safe terms at that point only.

Do NOT: resell raw third-party records on cheap tiers; market "we route to N data providers" (invites vendor scrutiny and competitor copying); let the router block selling into strong public-data counties today.

## 8. Immediate next actions (if approved)

SUPERSEDED 2026-09-06 by 2026-09-06-data-router-v1-scope.md: V1 = property tier + phone add-on
only; permits/scoring deferred to V2. Items below still stand except where noted.

1. Add license-tier + serving-model fields to the source registry schema. DONE 2026-09-05 (S56-S62).
2. License check in writing for the three pilot sources: Datazapp append terms, PermitStack
   self-serve terms, Regrid county-file terms. DONE 2026-09-05: PermitStack verified GREEN from
   published ToS (memo: 2026-09-05-license-verification-memo.md); Datazapp + Regrid written
   questions drafted, emails still to be SENT by John (they gate V1 phone serving + V2 Regrid
   fallback — still send now).
3. Run the Atlanta 5k Datazapp validation under the managed-build posture. SUPERSEDED: upgraded
   to full 4,309-parcel DeKalb census; files staged in data/datazapp-validation/ awaiting
   Erica's confirmed region + ~$200 funding (plan: 2026-09-05-datazapp-validation-plan.md).
   This is now the V1 PHONE ADD-ON validation — unchanged priority.
4. Write the no-raw-export product rule into export/CSV features. DONE 2026-09-05:
   audit found zero export paths; rules R1-R5 adopted (2026-09-05-export-path-audit.md).
5. Define campaign build pricing from the §5 economics. DONE in V1 scope doc §pricing
   skeleton (build fee $500-1,500 + phone pass-through).
