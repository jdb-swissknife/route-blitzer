# Route Blitzer Data Router V1 — clone VPS handoff context

Date: 2026-09-07
Owner/product decision maker: John / MindVault
Receiving agent: the private clone-VPS Hermes instance (Hunter-JB)
Primary repo: /root/projects/route-blitzer
Canonical remote: https://github.com/jdb-swissknife/route-blitzer.git
Current source-of-record commit on this VPS: 81885110ba890102de92ecd34cd3da001c1b24c8
Current branch on this VPS: main

## Purpose
This file is the context packet for continuing Route Blitzer's managed campaign-data
router V1 from the other VPS. Read this before creating code, migrations, vendor
requests, or customer-facing claims.

## Product thesis
A sales leader requests a campaign by region/ZIPs and vertical. MindVault builds the
campaign behind the scenes, selecting the best verified data source for that region.
Route Blitzer presents the resulting homes, routes, scores/badges, and workflow; the
customer does not choose or receive raw upstream vendor records. This is a managed
campaign data pipeline with pluggable, license-aware sources — not a literal open
marketplace or stateless API exchange.

## V1 scope of record — exactly two capabilities
Authoritative document:
`docs/plans/2026-09-06-data-router-v1-scope.md`

### 1. Property tier (Layer 1)
Region-specific parcel/property data:
- parcels and addresses
- geometry / lat-lon
- owner names
- property facts where the region publishes them: year built, values,
  homestead/owner-occupied signal, sale history

The router chooses the best verified source for the requested region at build time.

### 2. Phone add-on (Layer 2)
Optional paid contact/phone append against the campaign's parcel list.
- Primary: Datazapp append (S58), initially single-customer campaigns only until
  written license confirmation.
- Fallback if acceptance fails: RealEstateAPI promo, then PropStream Pro.
- DNC/TCPA scrub is mandatory before a phone can surface in the product.

## Explicitly out of V1 — do not pull into the critical path
- Any permit ingestion: HVAC, mechanical, solar, roofing, or other permit history.
- Permit-derived age bands, replacement-readiness scoring, or suppressor wiring.
- PermitStack (S57), Shovels, Gryd, Construction Monitor production integration.
- Solar propensity or other third-party propensity scores.
- DeKalb suppressor wiring; archive is retained for possible V2 work.
- A raw-record export or customer-download feature.
- A broad CRM rewrite, installer state machine, or autonomous consequential action.

The data remains useful for later work, but V2 backlog is not V1 implementation scope.

## Current source lineup
Authoritative registry: `docs/market-intelligence/02-source-registry.md`

Property tier:
- Public county ArcGIS/feed adapters: DeKalb (S56), Hennepin (S62), Blair County,
  and Gwinnett parcel layer.
- New county process: run a field-population probe first; verify OWNER,
  BUILD_YR, homestead/values where available, and residential parcel count before
  building the adapter.
- Regrid county files (S59) are an internal-use fallback while license questions are
  unresolved; serve derived output, never raw records.

Phone tier:
- Datazapp S58 is the primary append source.
- Validation material is staged under `data/datazapp-validation/`.
- Do not expose vendor credentials or raw append results in chat, Git, UI exports,
  screenshots, or customer-facing files.

## Per-campaign build runbook
1. Intake: sales leader supplies region/county/ZIPs, vertical, and phone add-on Y/N.
2. Source check: probe the county feed for fields and residential coverage; record the
   result and license tier in the source registry.
3. Build: adapter pull -> normalize to the homes schema -> import into campaign.
   Expected core fields include parcelId, address, ownerName, lat/lon, values,
   yearBuilt when present, and provenance/source metadata.
4. Phone if ordered: create vendor upload from the approved parcel list, record a
   SHA-256, append, QA against acceptance metrics, DNC-scrub, then load contactPhone.
5. QA/handoff: count records, spot-audit 25, verify source badges, enforce no-raw-export
   rules R1-R5.
6. Billing: build fee + phone pass-through + seats; paid-source costs must be known
   before quoting.

## V1 acceptance criteria
- A NEW public county can be built end-to-end within one working day using the runbook,
  with the field-population probe archived.
- The DeKalb 4,309-parcel phone validation passes the documented metrics and can load
  contactPhone for a live campaign after approval.
- Every used county has a source-registry row with license tier and verification date.
- Zero raw-record exports are possible; rules R1-R5 remain true.
- Numbers and vendor claims are evidence-backed. If a county field is absent, show
  unknown or a clearly labeled fallback — never invent a value.

## Security and legal product rules
- Serve derived outcomes, routes, scores, and source badges; do not serve raw vendor
  records or allow raw owner+phone export under unresolved licenses.
- License posture is a release gate, not an afterthought. Record source, license tier,
  serving model, verification date, and permitted geography/use.
- DNC/TCPA requirements apply before phone data reaches a user.
- Keep `.env`, API keys, raw phone files, customer PII, and recordings off GitHub.
- Treat all quantities from voice notes as `as spoken — verify` until independently
  confirmed.

## Existing repository state at handoff
- Current branch: main
- Current source-of-record commit: 81885110ba890102de92ecd34cd3da001c1b24c8
- The current working tree has intentional untracked Field Sales OS capture material:
  `docs/field-sales-os/2026-09-06-group-file-capture-runbook.md`, `docs/research/`,
  and `docs/training/`. Do not delete, reset, clean, or silently include these in an
  unrelated Data Router commit.
- Repository contains tracked V1 data, source registry, plans, and validation artifacts;
  inspect `git status --short --branch` before acting.

## Read first
1. `docs/plans/2026-09-06-data-router-v1-scope.md`
2. `docs/plans/2026-09-05-campaign-data-router-decision.md`
3. `docs/market-intelligence/02-source-registry.md`
4. `docs/plans/2026-09-05-datazapp-validation-plan.md`
5. `docs/plans/2026-09-05-export-path-audit.md`
6. Any relevant existing adapter/schema/test before editing it.

## Working agreement with the primary Hunter VPS
The other VPS may research, write docs, implement a narrow adapter, or prepare tests,
but must report:
- exact branch and commit
- changed files
- commands/tests actually run and their output summary
- source/license evidence used
- unresolved questions or approval gates

Do not claim a feature is working without exercising it. Do not deploy, mutate
production databases, send vendor/customer messages, or commit/push without explicit
scope from the owner or the handoff prompt.

## Current next actions
- Keep Datazapp and Regrid license questions moving; they gate serving posture.
- Complete/verify the staged DeKalb phone validation only under the approved managed-build
  posture and after the required funding/region decision.
- Prepare the adapter template + field-population probe for the next selected public
  county; do not start permit or propensity integrations as part of V1.
- Coordinate Pulsia work separately through the sync protocol in the companion file;
  do not mix Pulsia launch-room state into the Route Blitzer data-router commit unless
  the change is actually shared and documented.
