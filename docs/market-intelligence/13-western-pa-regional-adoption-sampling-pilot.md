# S46 — Western Pennsylvania Regional Adoption Sampling Pilot

Status: implementation boundary verified; Stage 1 evidence is blocked before genuine human review and owner acceptance.

Date: 2026-08-21

## Executive result

S46 implemented the additive Western Pennsylvania regional-adoption sampling spine and aggregate Market Intelligence surface. The disposable source-backed run produced:

- 405 energy-community-overlap candidate ZIP/ZCTA regions;
- 12 deterministically selected Stage 1 candidates;
- 581,970 general building-frame records inside qualifying overlap;
- exactly 30 primary and 30 reserve draws per selected candidate;
- 360 primary and 360 reserve draw rows;
- zero residential reviewable rows, zero human reviews, zero adjudications and zero result snapshots;
- no visible-adoption estimate, interval, ranking or remaining-home inventory.

This is an implementation result, not a completed Stage 1 adoption result. The product correctly stops at `awaiting_genuine_human_review` and `truth_state=unavailable`.

## Owner direction preserved

The implementation follows John’s 2026-08-21 direction:

- Western Pennsylvania only;
- the ten-county Southwestern Pennsylvania Commission portfolio;
- candidate universe constrained by current official Coal Closure and Statistical Area overlap;
- twelve ZIP/ZCTA candidates;
- thirty reviewable residential roof-bearing buildings per candidate as a target, not an invented completion;
- Stage 1 only;
- aggregate regional feasibility research, not individual-home targeting;
- no Route Blitzer campaign, home list, route, remaining-unsolarized inventory, paid vendor, Google Solar API call, permit expansion, Slice C, or production mutation.

## Implementation paths

MindVault primary repository:

- `server/migrations/047_market_intelligence_regional_adoption_stage1.sql`
- `server/internal/marketintelligence/regional_adoption.go`
- `server/internal/marketintelligence/regional_adoption_readmodel.go`
- `server/internal/handler/sales_market_intelligence.go`
- `server/cmd/server/main.go`
- `server/cmd/market-intelligence-ingest/main.go`
- `server/scripts/build_market_intelligence_regional_adoption_fixture.py`
- `server/scripts/requirements-market-intelligence.txt`
- `server/scripts/test_build_market_intelligence_regional_adoption_fixture.py`
- `server/internal/marketintelligence/regional_adoption_integration_test.go`
- `ui/lib/field-sales-preview/market-intelligence-models.ts`
- `ui/lib/field-sales-preview/market-intelligence-model.ts`
- `ui/lib/field-sales-preview/market-intelligence-model.test.ts`
- `ui/app/field-sales-preview/market-intelligence-view.tsx`
- `ui/app/field-sales-preview/regional-adoption-section.tsx`
- `ui/app/field-sales-preview/page.tsx`
- `ui/app/field-sales-preview/preview.css`

Planning/reference repository:

- this report: `docs/market-intelligence/13-western-pa-regional-adoption-sampling-pilot.md`
- continuation: `FIELD-SALES-OS-HANDOFF.md`
- owner-review prompt: `SESSION-PROMPTS/s47-field-sales-os-market-intelligence-western-pa-regional-adoption-sampling-pilot-owner-review.md`

## Data model and privacy boundary

Migration 047 adds additive company-scoped entities for:

- frozen protocols;
- frame-source manifests;
- candidate regions;
- sample manifests;
- restricted sample units;
- imagery references;
- independent reviews;
- adjudications;
- immutable result snapshots;
- product-fit evaluations.

Immutable triggers reject updates/deletes to protocol, candidate, manifest, sample, imagery, review, adjudication, result and product-fit evidence rows. Ordinary regional read-model responses contain aggregate candidate metadata only. Restricted raw building references and locations are stored only in restricted disposable working data and restricted sample-unit rows; they are not serialized by the aggregate endpoint.

The importer now uses the manifest’s keyed opaque `sample_ref` for `frame_record_ref`; it does not derive a second unsalted digest from a raw building identifier.

## Source and rights decisions

The disposable S46 artifact recorded these source versions and checksums:

- Microsoft US Building Footprints, `Pennsylvania.geojson.zip last-modified 2024-11-07`, SHA-256 `ad99345939b993c9bad5032bf13aabbe8391f60d412595f460d34dbea1ef8786`, decision `limited`. It is a general building-footprint frame, not a residential or roof-bearing truth source. ODbL database/derived-database compliance remains unresolved for retained internal sample review.
- Census 2020 ZCTA5 generalized geometry, `cb_2020_us_zcta520_500k.zip`, SHA-256 `c69a4ede8aebebfc7ed3a98a9075c6aaa1b75d514a129bc5c662fd806d2f3d17`, decision `approved` for display/operational ZCTA labeling only.
- Census 2020 Census Place generalized geometry, `cb_2020_us_place_500k.zip`, SHA-256 `0d177eb93798cfbc88cdcbafed401dc0a3e6d9b062f80a3d431d4f903a0fc0e4`, decision `approved` for municipality intersection descriptors.
- USGS NAIP service metadata, `service metadata 2025-01-09`, SHA-256 `b366ed805aa7d4fadee33def15c3e952a763134c4c9c2d07f4ad1bfabd033172`, decision `limited` for restricted imagery-review reference only.

Google Solar API was not called. Written confirmation for this exact aggregate internal adoption-sampling workflow, an owner-approved query/cost cap, attribution, and executable 30-day deletion verification were not present. No Google dependency or bulk prefetch was created.

## Candidate-universe construction

The generator reads caller-provided disposable artifacts only. It intersects general Pennsylvania building footprints with current qualifying tract geometry, assigns an operational Census ZCTA label, preserves county/tract/designation/municipality metadata, counts qualifying building-frame rows, describes grid-cluster fragmentation, records footprint-capture metadata where present, and retains the full candidate universe.

The generated summary was:

- Pennsylvania building records seen: 4,965,213;
- qualifying-overlap frame records: 581,970;
- buildings without ZCTA assignment: 0;
- candidate regions: 405;
- residential frame count: unavailable;
- selection frozen before visual labels: true.

Selected candidate ZIP/ZCTA labels and aggregate frame counts:

| ZIP/ZCTA | Candidate | Frame | County context | Designation | Clusters |
|---|---|---:|---|---|---:|
| 15018 | `western_pa_zcta_15018_v1` | 498 | Allegheny | Coal Closure | 10 |
| 15049 | `western_pa_zcta_15049_v1` | 425 | Allegheny | Coal Closure | 5 |
| 15051 | `western_pa_zcta_15051_v1` | 275 | Allegheny | Coal Closure | 3 |
| 15108 | `western_pa_zcta_15108_v1` | 6,839 | Allegheny | Coal Closure | 94 |
| 15135 | `western_pa_zcta_15135_v1` | 2,179 | Allegheny | Coal Closure | 19 |
| 15144 | `western_pa_zcta_15144_v1` | 1,993 | Allegheny | Coal Closure | 12 |
| 15234 | `western_pa_zcta_15234_v1` | 252 | Allegheny | Coal Closure | 2 |
| 15236 | `western_pa_zcta_15236_v1` | 7,280 | Allegheny | Coal Closure | 31 |
| 15656 | `western_pa_zcta_15656_v1` | 2,396 | Armstrong/Westmoreland | Coal Closure | 94 |
| 15774 | `western_pa_zcta_15774_v1` | 2,461 | Armstrong/Indiana | Coal Closure + Statistical Area | 174 |
| 16201 | `western_pa_zcta_16201_v1` | 9,346 | Armstrong | Coal Closure | 346 |
| 16212 | `western_pa_zcta_16212_v1` | 210 | Armstrong | Coal Closure | 2 |

These are candidate-region facts only. They do not imply residential counts, solar status, homeowner benefit, commission, campaign readiness or a preferred ZIP.

## Frozen protocol and manifest

- protocol version: `market_intelligence.regional_adoption.stage1_sampling.v1`;
- seed: `s46-western-pa-stage1-2026-08-21`;
- protocol checksum: `ff40c2451b63a58cf62ee3a4b45a08a38e84ef727587a5dba17f8d61d146f471`;
- sample manifest checksum: `74b4e77c96e61c548abe872821fbcc33c8d4886bbab80eb8c8623ef658f3fc60`;
- primary draws: 360;
- reserve draws: 360;
- target: 30 reviewable residential observations per selected candidate;
- replacement rule: pre-registered eligibility/reviewability failure only, never visual-negative or convenience replacement;
- interval: Wilson or documented weighted interval after genuine review labels; no estimate before that point;
- LLM labels: prohibited;
- Google Solar API: not called.

A generator defect that could append a 31st primary draw during reserve filling was found by the dry run and fixed. The corrected generator now guards both fill loops, and the disposable manifest was reconciled to exactly 30 primary and 30 reserve rows per candidate.

## Review/result state

No independent human reviewers or blinded adjudicator were available in this implementation session. Therefore:

- no residential/nonresidential/accessory classifications are asserted;
- no visual rooftop-array labels are asserted;
- no likely/no-visible/indeterminate labels are asserted;
- no reviewer agreement or adjudication is asserted;
- no residential denominator exists;
- no visible-adoption estimate or interval exists;
- no candidate ranking or `advance_to_confirmation` disposition exists;
- no Stage 1 product-fit conclusion exists.

The API returns `truth_state=unavailable`, `stage1_result_state=awaiting_genuine_human_review`, `reviewable_count=0`, `review_count=0`, `adjudication_count=0`, and `result_snapshot_count=0`.

## API and UI contract

Authenticated leader-only route:

- `GET /api/sales/market-intelligence/regional-adoption`

The ordinary response contains:

- Western PA market/protocol truth state;
- full candidate-universe count;
- twelve selected candidates;
- frame counts and residential-frame unavailability;
- designation/tract/county/municipality metadata;
- cluster and source-coverage metadata;
- frozen primary/reserve draw progress;
- review/adjudication/result counts;
- blockers and guardrails;
- source version, rights and checksum metadata.

It does not contain sampled address, coordinate, raw building-provider ID, raw imagery URL or individual sample point.

The new aggregate UI section is `Regional Adoption Sampling`. It presents the Stage 1 boundary, exact 405/12/581,970/360/360 totals, selected-candidate table, source/retention details, blocker state and explicit guardrails. Visible adoption is shown as `Withheld`, not zero. No map of sampled units, home list, Route Blitzer link or campaign output was added.

## Actual verification

Passed:

- `go test ./internal/marketintelligence ./internal/handler ./cmd/market-intelligence-ingest`;
- S46 CLI dry run: validated, 405 universe rows, 12 selected, 360 primary, 360 reserve, 581,970 frame records, zero reviewable rows;
- S46 CLI commit to disposable `s46_mi_test`: committed;
- repeated CLI commit: idempotent, current unchanged;
- disposable database read-back: 1 protocol, 405 candidates, 12 selected, 12 manifests, 360 primary units, 360 reserve units, 0 reviews, 0 adjudications, 0 results;
- `TestRegionalAdoptionIsolatedAggregateReadModel`: PASS;
- regional fixture/manifest contract test: PASS;
- focused UI model tests: 5 passed;
- `npx tsc --noEmit`: PASS;
- `git diff --check`: PASS;
- loopback server health/bootstrap/endpoint check: health OK, isolated owner session issued, regional response counts matched, restricted serialization check false;
- existing Slice B Python acquisition tests: 4 passed.

Not complete / blocked:

- full Next static build/export fails in the dirty shared UI tree during unrelated prerendering of `/_not-found` and `/dashboard/pipeline` with `useContext` null errors; focused TypeScript and S46 model tests pass;
- no real restricted reviewer/adjudicator workflow was exercised because authorized independent human reviewers were unavailable;
- Microsoft footprint rights remain `limited` pending ODbL compliance confirmation;
- no imagery-review labels, source-specific imagery deletion read-back, or product-fit evaluation exists;
- no Google gate approval exists.

## Boundary confirmation

No Route Blitzer implementation, data, API, campaign, home, visit, route, territory, connector or production state changed. No production/shared database was touched. No recurring worker, paid vendor, Google Solar API call, permit expansion, Stage 2 sample, Slice C, homeowner marketing output or external business-record write started.

## Owner decision required

S46 is not ready for acceptance. The next bounded action is owner review of this implementation report and the exact blockers. The owner must decide whether to:

1. authorize lawful building-frame and imagery-rights resolution plus genuine authorized human review/adjudication; or
2. stop/shelve the sales-team adoption-sampling pilot without claiming a result.

No Stage 2 implementation prompt should be created from this report.
