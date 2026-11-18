# Homeowner-Data Enrichment — Research Spike (S62+ planning)

Date: 2026-08-29
Status: Research complete; decision memo for JB
Raw evidence: `2026-08-29-homeowner-data-spike.raw.json` (4 DeepAPI research runs, 504 sources, completeness=complete on all four)
Context: Route Blitzer already has county parcels + Microsoft building footprints nationally. This spike answers: whose homeowner/property data do we resurface at the door, at what cost, and what does the law allow?

## TL;DR recommendation

**Integrate RentCast API first** (Developer tier $0 → 50 calls/mo; Foundation $74/mo → 1,000 calls + $0.06 overage; 150M+ properties, owner names + mailing addresses + property attributes, self-serve, no contract). It is the cheapest credible national owner-data API and its fields map cleanly onto our `homes` table.

**Do NOT buy phone/email data in v1.** The legal research is unambiguous: calling/texting numbers from purchased lists exposes the team to $500–$1,500 per contact under TCPA (willful violations up to ~$1,500/call; DNC-related fines to ~$43,792/violation), and 2025–2026 FCC opt-out rules tightened further. Sales Rabbit's playbook (DataGrid, powered by Faraday) sells household data for AT-THE-DOOR context, not for cold-calling — that is the compliant and equally useful pattern: **know who you're talking to when they open the door**, not spam them before you knock.

## Verified RentCast API pricing (scraped live 2026-08-29 from rentcast.io/api)

| Tier | Monthly | Included requests | Overage |
|---|---|---|---|
| Developer | **$0** | **50/month** | $0.20/req |
| Foundation | **$74** | 1,000/month | $0.06/req |
| Growth | $199 | 5,000/month | $0.03/req |
| Scale | $449 | 25,000/month | $0.015/req |

All tiers: 150M+ property records, owner details, valuations, comps, listings, market trends; no contracts, cancel anytime; API key IP/endpoint restrictions available.

Practical math for us: a 10-rep team tapping ~100 homes/day ≈ 2,000 lookups/month — but every lookup is cached permanently per home, so steady-state need is far lower (only new homes get enriched). Foundation's 1,000 calls covers roughly the first 1,000 unique homes a team ever opens, then drops to a trickle.

## Vendor landscape (verified pricing where public)

| Provider | Entry cost | API | Coverage | Key fields | Fit |
|---|---|---|---|---|---|
| **RentCast** | $0 (50 calls/mo) → **$74/mo** Developer | Self-serve REST | 150M+ US properties | Owner name + mailing address, value/rent est., beds/baths/sqft, year built, listing history | **v1 pick** — cheapest self-serve owner data |
| BatchData / BatchLeads | $119/mo (BatchLeads app); BatchData API quoted | API + app | 160M+ records, 130+ filters | Owner + phone + email (skip-trace grade) | Strong but pricier; phone data = TCPA exposure |
| PropertyRadar | ~$59–99/mo consumer; **API requires paid sub + trial** (30-day) | REST after sub | 150M+ | Owner, equity, pre-foreclosure, permit flags | Good D2D lineage; API gated behind subscription |
| ATTOM | $499/yr Property Navigator; API **quote-based** ($95–500+/mo reported) | REST, enterprise-ish | 158M, tax/deed/AVM depth | Deep public-record chain, permits | Overkill for v1; revisit when permit history matters |
| Regrid | Self-serve parcel API tiers | REST + tiles | Nationwide parcels | Parcel context (we already have county parcels free) | Redundant with our pipeline today |
| ReportAll | ~$0.10/record API, min $300/mo region / $8k state / $50k national | REST | 161M parcels | Parcel + owner attributes | Middle option if RentCast coverage disappoints |
| CoreLogic / Cotality, Data Axle, Acxiom, IDI | Undisclosed, enterprise | Contract | Deep B2C/graph data | Full contact graphs | Enterprise later; no self-serve |
| FetchMF | (research returned no reliable public pricing — treat as unverified) | ? | ? | Owner contact | Not vetted enough to build on |

Competitor stack note: **SalesRabbit's DataGrid is powered by Faraday** (confirmed via Faraday's own case study) — i.e., they buy household enrichment and resell it per-rep (~$20–50/rept/mo add-on territory). That's the business model we can copy later with BatchData or Faraday once we have paying teams.

## Legal guardrails (from TCPA/DNC research)

1. **Purchased phone numbers ≠ consent.** Using them for cold calls/texts = TCPA violation at $500–$1,500 per contact; 2025 Opt-Out Rule + Jan 2026 "revoke-all" extension make accidental contact costlier.
2. **DNC scrubbing is mandatory** even for manual dials by salespeople ( TSR civil penalties up to ~$51,774/violation for some categories).
3. **Safe v1 pattern:** display owner name, ownership length, home age/size, and *do-not-contact status* to the rep at the door. Rep dials at their own discretion only after face-to-face conversation establishes consent — the app stores the consent event.
4. Build the `consent` + `do_not_contact` fields into the schema NOW so phone/email enrichment can be added later without migration pain.

## Product shape for Route Blitzer (proposed S63)

- **Enrichment trigger:** on-demand, not bulk. When a rep taps a home, server calls RentCast `owner-lookup` once, caches into `homes` (owner_name, owner_type, owner_mailing_address, year_built, sqft, beds/baths, last_sale). ~$0.05–0.10/lookup amortized inside the $74/mo tier's included calls.
- **Display:** home detail sheet gains an "Owner" card (name + ownership duration + "Owner-occupied / absentee" badge — absentee owner = rental, useful for solar). No phone/email in v1 UI.
- **Provenance:** store `source_label: "RentCast 2026-08"` per field batch, matching our SOURCE_LABEL convention.
- **Cost control:** campaign-scoped monthly lookup budget in settings; the $0 free tier (50 calls) is enough to build and demo against MN 55331.

## Next actions if approved

1. JB signs up RentCast developer account (self-serve, card required at Developer tier — start on free 50 calls).
2. I build the enrichment route + home-sheet UI against the free tier using campaign 242 as the test bed.
3. Re-evaluate BatchData/PropertyRadar when a paying customer asks for phone-grade skip tracing — as a paid add-on with consent workflows.

## Source anchors (strongest)

- RentCast API pricing: rentcast.io/pricing (50 free calls; $74/mo Foundation/Developer tier) + docs.rentcast.io property/owner endpoints
- BatchLeads tiers: software-finder & G2 listings ($119/$349/$749/mo)
- PropertyRadar: API quickstart (30-day trial, paid sub required), propertyradar.com pricing
- ATTOM: attomdata.com plans ($499/yr Navigator; API quote-based; $95/mo entry reported by BatchData comparison)
- SalesRabbit/Faraday: faraday.io case study "How SalesRabbit uses Faraday" (DataGrid household data)
- TCPA: FTC TSR pages ($51,774/violation figure), BCLP/Carlton Fields 2025 opt-out analyses, DNC.com fine tables

## Addendum (follow-up deep research, 2026-08-29 — 410 additional sources)

### "RentCast targets investors" — does it matter?

**Marketing positioning ≠ data or licensing.** The follow-up research pulled RentCast's actual API License text. Section 1(iv) grants the right **"to sublicense, disclose, display, resell and distribute the API Data to third parties"** — this is the single most important term for a B2B SaaS, and it is unusually permissive. Most property-data APIs (ATTOM, CoreLogic, Data Axle) prohibit exactly this without enterprise renegotiation. RentCast's data upstream is the same county assessor/public-records layer everyone uses ("public records, tax assessors and online directories, 500k+ updates/day"). Their consumer app markets to landlords; the API business sells raw data with flexible licensing. **The positioning concern is cosmetic; the license is what matters and it's the best in class.**

### Home-services-positioned alternatives (verified)

- **BatchData / BatchLeads** — now explicitly markets to home services ("Property Data That Powers Your Home Services Business"; BatchLeads has a home-services leads page with canvassing language). BatchData API entry plans reported $49–$199/mo, professional $299–$999/mo; BatchLeads app $119/$349/$749/mo. Same skip-trace-grade contact data (which we're deferring for TCPA reasons). **This is the natural v2 partner when a paying customer wants phone-grade data** — positioning fits, pricing similar to RentCast.
- **PropertyRadar** — door-knocking features built in (Neighbors tool), API requires paid subscription + 30-day trial activation. Mid-priced. D2D-native.
- **Ecanvasser** — full D2D field sales platform w/ address-level data; competitor more than vendor.
- **Data Axle** — API from $1,000/mo (100k records); enterprise.
- **Faraday** — the white-label behind SalesRabbit's DataGrid; household-graph enrichment, enterprise sales motion.

### Roof/solar attribute data (the measurement layer)

Per-report measurement tools are priced for the PROPOSAL stage, not canvassing: EagleView $15–38/report, Hover ~$19–39/project, Roofr $13–19/report. At canvassing scale (thousands of doors) these are uneconomical — D2D companies use them after contact, not before. For pre-knock context: roof age comes from permit history (county) or inference from year-built; solar-fit context is available free (building footprints + imagery we already have; Google Sunroof API exists for solar potential). **Recommendation: keep measurement reports OUT of v1; they're an integration for the closing stage later (post-S63).**

### Revised verdict

RentCast stays the v1 pick — not because alternatives lack fit, but because (a) its license explicitly permits the SaaS-embed pattern, (b) $0→$74 self-serve beats every D2D-native option's entry point, (c) same upstream data. BatchData graduates from "later" to "the named v2 partner" if a paying home-services customer wants contact-grade data with the TCPA consent workflow.
