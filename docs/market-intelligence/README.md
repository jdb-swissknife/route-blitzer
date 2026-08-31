# Field Sales OS Market Intelligence — research and development-planning package

Date: 2026-08-20
Status: Research and planning complete; implementation not started
Approved baseline: `../plans/2026-08-20-field-sales-os-market-intelligence-objective.md`

## Decision

Build Market Intelligence as a separate, tenant-scoped module in the MindVault Field Sales OS. Keep Route Blitzer as campaign execution. Begin with a narrow real-data evidence slice for Western Pennsylvania, Buffalo, and Rochester; do not begin with an opaque score, a broad schema-only build, or a Route Blitzer campaign mutation.

## Material research finding

Energy-community status is not itself a homeowner incentive or a commission rule. The federal bonus addressed by IRS Notice 2026-39 applies to credits under Internal Revenue Code sections 45, 45Y, 48, and 48E, not section 25D. Current IRS homeowner guidance says the federal Residential Clean Energy Credit under section 25D is not available for property placed in service after December 31, 2025. A third-party owner may have a business-credit pathway, but eligibility, value transfer, placed-in-service timing, ownership, prohibited-foreign-entity rules, and commercial pass-through must be verified for the actual installer/pathway. The product must therefore display designation, homeowner economics, and team compensation as separate evidence.

This changes emphasis, not the approved product boundary: energy-community geography remains useful, but it cannot create a customer-benefit or compensation value by itself.

## Package contents

1. `01-research-report.md` — findings, current-state analysis, research classifications, and cited conclusions.
2. `02-source-registry.md` — source registry and acquisition matrix, including authority, geography, cadence, cost, access, rights, confidence, and Version 1 recommendation.
3. `03-geography-and-utility-brief.md` — explicit pilot boundaries, current official energy-community counts, likely utilities, and utility-economics requirements.
4. `04-rooftop-solar-source-benchmark-plan.md` — adoption/inventory source strategy and a measurable detection benchmark.
5. `05-expert-scenario-model-v0.md` — non-calibrated, expert-weighted scenario model with formulas, confidence, sensitivity, and anti-false-precision rules.
6. `06-data-architecture-and-handoff.md` — normalized entities, snapshot boundaries, provenance, monitoring, outcomes, and future Route Blitzer handoff contract.
7. `07-market-intelligence-ux-ia.md` — Field Sales OS information architecture, command brief, map, scenarios, permissions, and approval flow.
8. `08-phased-development-plan.md` — executable vertical slices, dependencies, migrations, tests, acceptance criteria, gates, and recommended first slice.
9. `09-risk-register.md` — licensing, stale-data, model, geographic, proxy, claims, security, and outcome-maturity risks.
10. `10-objective-traceability.md` — approved-objective and session-deliverable coverage map.

## Research provenance

DeepAPI deep-research requests completed on 2026-08-20:

- energy communities: `49df60c3-5700-4f18-b38d-98b6e7027b1b`
- geography, utilities, tariffs, and economics: `92c6db53-2045-4385-8b1f-ddfcf3eba402`
- rooftop solar, property data, imagery, and licensing: `38a3fecd-6753-49eb-8bf2-a1765b7f0713`
- door-to-door rules and additional factors: `3f409cbc-3d0f-4ac1-8d46-caff32b7f1dd`
- installer and partnership pathways: `55f1c3df-ea0d-4a50-896d-e923ac5b0a23`

DeepAPI website extractions:

- Treasury energy-community dataset catalog: `a5365f92-f701-4df2-b611-8cbf0014cd3b`
- Southwestern Pennsylvania Commission region: `d213f6a6-263b-4e20-b6b2-d7a3aa72894c`

The official Treasury workbooks `EC_MSA_FFE_U2025_AllCounties.xlsx` and `EC_AllTracts_V5.xlsx` were downloaded and read programmatically for the counts in the geography brief. Counts are reproducible from FIPS identifiers; display names are not used as keys.

Verified acquisition checksums:

- `EC_MSA_FFE_U2025_AllCounties.xlsx`: SHA-256 `60e27818264533ad4983a5271251de40f6a94fc96c865f870d3e9b5ada443307`
- `EC_AllTracts_V5.xlsx`: SHA-256 `95148f860ea2e3e3e58b2a8221e7f91259c2adaa2cab0ab8e6c3e573b4eee376`
- IRS Notice 2026-39 PDF: SHA-256 `7d99b2c52f04f128d17488f523ab4571ce268ecc1f28aea9c1ec31366d42f22a`
- OMB Bulletin 23-01 PDF: SHA-256 `88f9dd4e8715dc1fcfee40b4ef0d49d717047bd90e9e59b155e897702af51d3d`

Link verification on 2026-08-20 found 46 unique cited HTTP links: 40 returned a 2xx/3xx response directly, four returned HTTP 403 to the automated checker, and two RG&E URLs timed out on direct retry. The blocked/timed-out sources were retained because DeepAPI had retrieved their public content during the cited research requests; they should be rechecked during adapter implementation rather than treated as guaranteed machine-accessible endpoints.

## Evidence labels used throughout

- **Authoritative** — statute, regulator, agency, utility tariff, or official GIS/data publication.
- **Provider-controlled** — provider documentation or terms governing its own product.
- **Vendor-claimed** — a vendor statement not independently validated.
- **External/unverified** — supplied or public information without primary verification.
- **Inferred** — a transparent derivation from cited inputs.
- **Unknown** — required information not yet obtained.

## Explicit non-claims

- No installer roster, broker/direct terms, commission, redline, cancellation rate, or Erica historical result was invented.
- No calibrated lead, contract, installation, or revenue probability was produced.
- No market is declared campaign-ready.
- No production database, deployment, external business system, Route Blitzer campaign, or canonical operational record was changed.
- This package is product and compliance planning, not tax or legal advice.
