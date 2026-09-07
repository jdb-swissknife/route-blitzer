# Data Router V1 — scope decision: property tier + phone add-on

Date: 2026-09-06
Owner: John / MindVault
Status: DECIDED (this doc is the scope of record)
Amends: 2026-09-05-campaign-data-router-decision.md (staged rollout unchanged; this defines the V1 cut)

## The decision

V1 of the campaign data router ships exactly two data capabilities:

1. PROPERTY TIER (Layer 1) — parcels, addresses, geometry, owner names, and property
   facts (year built where the county publishes it, values, homestead/owner-occupied
   signal, sale history) from the best source for the requested region.
2. PHONE ADD-ON (Layer 2) — contact/phone append against the campaign's parcel list,
   offered per campaign as an optional paid add-on.

Deferred to V2+ (explicitly out of V1):
- Permit ingestion of any kind (HVAC/mechanical/solar/roofing permit history).
- Permit-derived age bands and replacement-readiness scoring (12-18yr target band,
  suppressor wiring, system-age plays).
- Vendor permit sources: PermitStack (approved S57 but unused in V1), Shovels paid
  history, Gryd quote, Construction Monitor.
- Solar propensity / third-party propensity scores.
- The Lane 1 DeKalb suppressor wiring (eval memo Option A) moves to V2 backlog.
  The pulled permit data stays archived in data/dekalb-hvac/ — no rework later.

## Why this is the right V1 (rationale)

- Property tier is $0 COGS in verified public counties (DeKalb S56, Blair, Hennepin S62,
  Gwinnett parcel layer) — the router's core promise (per-region best source) is
  demonstrable without vendor spend or license gates.
- Phone add-on is one vendor, one workflow, ~$0.03/record, and its license posture
  (Datazapp S58 amber = single-customer campaigns OK) exactly matches V1's
  single-customer rollout posture. No gating conflict.
- Permit/score complexity (history depth, license verification per vendor, suppression
  logic, validation protocols) is where most of the engineering and legal risk lives.
  Deferring it removes PermitStack/Shovels/Gryd from the critical path.
- Customers lose little: structure-age targeting still works where counties publish
  BUILD_YR (Hennepin verified; DeKalb falls back to tract priors, already implemented).

## V1 source lineup (per layer)

Property tier (pick best per region at build time):
- Public county ArcGIS/feed adapters: DeKalb (S56), Hennepin (S62), Blair County,
  Gwinnett parcel layer — template adapter + field-population check before each new
  county (the Hennepin probe pattern: verify OWNER/BUILD_YR/homestead populated, count
  residential parcels, then build).
- Regrid county files (S59): fallback for counties with weak/no public feeds — BUT
  S59 is license-gated; until Regrid answers the data-license questions, Regrid fills
  are INTERNAL-use only, which still satisfies V1 (we serve derived output, not raw).

Phone add-on:
- Primary: Datazapp append (S58) — single-customer campaigns only until written
  confirmation arrives (questions drafted in license memo §2).
- Backup if fill rates fail acceptance (V1 <55% overall / <70% owner-occupied):
  RealEstateAPI $0.10/record promo, then PropStream Pro as platform fallback.

## V1 build runbook (per campaign request)

1. INTAKE: sales leader gives region (county/ZIPs) + vertical + phone add-on Y/N.
2. SOURCE CHECK: run the field-population probe against the county feed (owner name,
   build year, homestead/values, residential count). ~15 min. Result recorded in the
   source registry (new row or confidence update).
3. BUILD: adapter pull → normalize to homes schema (parcelId, address, ownerName,
   lat/lon, values, yearBuilt where present) → import to campaign.
4. PHONE (if ordered): generate vendor upload CSV (address-only, sha256 recorded) →
   append → QA per validation-plan acceptance criteria (V1/V2/V5 metrics) → load
   contactPhone.
5. QA + HANDOFF: counts, spot-audit 25 records, source badges confirmed in UI,
   no-raw-export rules respected (R1-R5).
6. BILLING: build fee (covers adapter + QA) + per-record phone pass-through + seats.

## V1 pricing skeleton (from verified unit costs)

- Property build: $0 data COGS in public counties → build fee is pure margin;
  price by campaign size (suggested: $500-1,500 per build depending on parcel count).
- Phone add-on: ~$0.03/record COGS → pass-through at $0.06-0.08/record or bundle
  into build fee; DNC scrub included in serving path.
- Regrid-fallback counties: +$100-200/county COGS, passed through.

## Acceptance criteria for V1 (router considered "working")

- A campaign can be built end-to-end in a NEW public county (not DeKalb/Blair) within
  one working day using the runbook, with the field-population probe archived.
- Phone add-on passes validation metrics on the DeKalb 4,309 census (already staged:
  data/datazapp-validation/) and loads contactPhone for a live campaign.
- Source registry rows exist for every county used, with license tier + verification
  date.
- Zero raw-record exports possible (already true; rules R1-R5 hold).

## Immediately deferred items (tracked, not dropped)

- PermitStack production onboarding (approved, unused) — V2.
- Shovels free-tier Gwinnett permit coverage test — V2 (was next-actions item).
- DeKalb suppressor wiring (Lane 1 data in hand) — V2, 3-5 hr estimate stands.
- Datazapp/Regrid license emails — STILL SEND NOW (they gate V1 phone serving and
  V2 Regrid fallback respectively; lead time is free).
- Solar propensity append test — V2 (pairs with permit tier).
