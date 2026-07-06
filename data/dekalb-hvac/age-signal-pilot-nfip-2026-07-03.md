# FEMA NFIP age-of-A/C signal pilot — 30087 only

Date: 2026-07-03
Scope: 30087 (Stone Mountain, DeKalb GA)
Lane: option C, alternative (2) — FEMA National Flood Insurance Program policies
Sister deliverable to `eval-2026-07-03.md` (Lane 1, real permits) and
  `age-signal-pilot-2026-07-03.md` (Option C alternative (4), ACS B25035/B25034).

## TL;DR

- FEMA NFIP policies are accessible via OpenFEMA's public `FimaNfipPolicies` (v2)
  endpoint, **no API key required**.
- 305 unique policies were pulled for the 8 census tracts inside 30087. The
  pull was cut short by FEMA's intermittent 503 throttling; larger pulls would
  need resume + longer time budget.
- The `originalNBDate` field (new-business date, roughly when the homeowner
  first bought flood insurance) gives a clean ownership-tenure proxy.
  Together with `originalConstructionDate` (real build year when the homeowner
  reports it) it could produce a tract-level "fraction of homes likely in the
  12-18yr HVAC band" probability.

**Honest verdict**: NFIP is a viable *flank* signal but structurally cannot
carry this pilot on its own. Only **one** of the 8 tracts (13089021912,
  Lithonia/CDP south of Stone Mountain) has enough NFIP policies to power a
  statistically meaningful per-tract signal (190 policies / 67 parcels ≈
  2.83 policies per parcel to choose from). The other 7 tracts hold too few
  flood-insured homes.

## Pipeline

1. Pull `FimaNfipPolicies` rows from OpenFEMA v2 with
   `filter = (censusTract in 8x 13089-prefix tracts)`,
   `select = id, policyEffectiveDate, originalNBDate, propertyPurchaseDate,
   originalConstructionDate, reportedZipCode, censusTract, latitude, longitude,
   occupancyType, rentalPropertyIndicator, primaryResidenceIndicator,
   postFIRMConstructionIndicator, floodZoneCurrent, buildingReplacementCost,
   totalInsurancePremiumOfThePolicy, policyCount, policyTerminationDate,
   propertyState`.
2. Per tract, compute the distribution of `2026 - originalNBDate` years
   (a proxy for "owned home for N years"). Bucket each policy into an
   HVAC band (`recent_0_7`, `mid_8_11`, `target_12_18`, `old_19_30`,
   `ancient_31_plus`).
3. Per tract, expose `target_band12_18_pct`. Per parcel, inherit the tract's
   pct.
4. For parcels in tracts with substantial NFIP coverage (≥50 policies), the
   pct is well-defined. For tracts with sparse NFIP, the pct is too noisy —
   mark them as "trace" or "very_low" and don't use as a primary signal.

Implemented in `/root/.hermes/scripts/fema-pull-tracts.py` (resume-capable,
ndjson output).

## Tract-level NFIP signatures (current pull, 305 policies)

| tract | policy count | share in 12-18yr owned_years band |
|-------|-------------:|----------------------------------:|
| 13089021912 | 190 | **69.5%** (132 / 190) |
| 13089023325 | 49 |  51.0% (25 / 49)  |
| 13089023311 | 30 |  63.3% (19 / 30)  |
| 13089023324 | 16 |  62.5% (10 / 16)  |
| 13089021915 |  9 |   0.0% (0 / 9)    |
| 13089023329 |  6 |   0.0% (0 / 6)    |
| 13089021914 |  4 |   0.0% (0 / 4)    |
| 13089023323 |  1 | 100.0% (1 / 1, n=1) — noise |

`13135...` FIPS codes (Gwinnett County) showed up in earlier small query probes
but aren't part of 30087's tracts; presumably floods across the 30087 zip
boundary. Excluded from this analysis.

### Caveat: 0% tracts

Tracts 21915, 21914, 23329 sit on the NE corner / interior plateau — they're
mostly NOT in the 100-year floodplain, so very few homeowners carry NFIP. Their
0% target-12-18 number is meaningless (denominator 4-9), and these tracts
should fall back to the ACS tract-age proxy rather than rely on NFIP.

## Per-parcel distribution (2,312 parcels, 30087)

| bucket | share |
|--------|------:|
| tract has ≥50% NFIP target-12-18 share  | 1,516 (65.6%) |
| tract has 0-5% NFIP target-12-18 share  |   796 (34.4%) |
| no NFIP data                             |     0 (0.0%)  |

The 1,516 figure is over-promising: it counts parcels in tracts where the NFIP
sample says ≥50% of those homes have been owned for 12-18 years. But for tracts
with very few NFIP policies (e.g. 21914 with 4 policies), any percentage is
statistically hollow. Practically:

| tract | NFIP signal trustworthy? |
|-------|--------------------------|
| 21912 | YES — 190 policies, 67 parcels; meaningful per-parcel signal |
| 23325 | MAYBE — 49 policies, 389 parcels; signal diluted |
| 23311 | MAYBE — 30 policies, 303 parcels; signal diluted |
| 23324 | MARGINAL — 16 policies, 275 parcels |
| 21915 | NO — 9 policies, 670 parcels |
| 23329 | NO — 6 policies, 83 parcels |
| 21914 | NO — 4 policies, 43 parcels |
| 23323 | NO — 1 policy, 482 parcels |

So in **realistic deployment**, only 389 parcels in tract 23325 can use NFIP-
driven target-band probability with any confidence. Tract 21912 also gives
useful per-tract signal but for a small subset.

## Sample raw record (tract 21912)

```
{
  "id": "b1e6ced3-693e-4258-9229-3c3241541d0a",
  "policyEffectiveDate": "2009-09-07",
  "originalNBDate":       "1992-09-07",     <- owned since ~1992 → ~34yr
  "propertyPurchaseDate": null,
  "originalConstructionDate": "1984-01-01",
  "reportedZipCode":      "30087",
  "censusTract":          "13089021912",
  "occupancyType":        1,               <- single-family
  "primaryResidenceIndicator": true,
  "rentalPropertyIndicator":    false,
  "postFIRMConstructionIndicator": true,
  "floodZoneCurrent":     null,
  "buildingReplacementCost": 0,
  "totalInsurancePremiumOfThePolicy": 199,
  "policyCount":          1,
  "policyTerminationDate": "2010-09-07",
  "propertyState":        "GA"
}
```

## Cross-check vs ACS

The NFIP tract 21912 signature (69.5% owned 12-18yr) **contradicts** the ACS
B25034 finding that tract 21912 has the oldest median-build housing stock
(median year 1980, only 0.6% of homes built 2010-2014). The two signals measure
different things:

- ACS B25034 = "what fraction of homes in this tract were built 2010-2014"
  (structural age of the housing stock, regardless of owner).
- NFIP originalNBDate = "fraction of policies where the owner took the policy
  out 12-18 years ago" (owner's tenure, regardless of house age).

If 132 of 190 NFIP policies in tract 21912 were taken out in 2008-2014, that's
strong evidence that the **homeowners** were changing during a refinancing /
mortgage-recast wave — not that the **homes** were built then. For HVAC age,
only one of these signals is relevant, and it's the structural one (ACS).

**In short: NFIP tells us about owner tenure, not HVAC vintage. Mixing the two
will mislead.**

## Recommendation

Option C.2 NFIP, as currently tested, is **not a viable primary signal** for
the 12-18yr HVAC band in 30087. It is potentially useful as a narrow-flagging
source for ~389 parcels in tract 23325 (where it gives ~51% probability of
owner being in the 12-18yr ownership window), but that's not the same as the
home having a 12-18yr HVAC system.

### What NFIP can still contribute

1. **A "young owner" sub-segment**: NFIP originalNBDate in the last 7 years
   → recent purchase → "this is a new homeowner who just acquired a possibly
   aging system." Useful for first-touch marketing ("schedule a free HVAC
   performance review") rather than for age targeting.

2. **A non-A/C use case entirely**: NFIP data is gold for any flood-services
   product (flood vent certificates, ICC coverage, elevation certificates).
   Out of scope here, but flagging it.

3. **Cross-verification of the Lane 1 permit pipeline**: 152 of 169 Lane 1
   recent-install matches sit in tract 23325, where NFIP indicates 51%
   owner-tenure-12-18yr — suggesting these are recent insurance purchases
   coincident with HVAC replacements. Worth a follow-up audit.

## Honest limitations (full list)

1. **FEMA 503 throttling cut this pull short.** Of an estimated ~700-1,000
   30087 policies, only 305 (30-40%) made it through. A complete pull would
   take a multi-hour resume job. Scripts (`fema-pull-tracts.py`) are designed
   for resume — running it again tomorrow with a sleep=2.5 budget should
   catch the rest.

2. **No per-parcel ground truth.** Same blocker as the ACS pilot:
   DeKalb assessor is Cloudflare-gated; GIS cert is expired; Census API needs
   a paid key. We did NOT field-validate NFIP predictions against actual
   HVAC installation dates. UNVERIFIED - BLOCKED.

3. **`originalNBDate` ≠ HVAC install date.** These are different events.
   A flood-policy NB date of 2009 may reflect a mortgage assumption, a
   refinance, an NFIP rate change, or a lender requirement. It is NOT a
   HVAC replacement event.

4. **Sparse NFIP density outside the floodplain.** 30087 is mostly NOT in a
   100-year flood zone. Only tract 21912 (a Lithonia-area tract south of
   Stone Mountain, partially in the floodplain) gives enough sample.

5. **Lat/lng is zip-centroid, not per-parcel.** FEMA redacts geocoded
   addresses; the `latitude/longitude` columns in this dataset are the
   reportedZipCode centroid (33.8/-84.1 or 33.9/-84.2 for all 30087 rows
   tested). Tract-level join is the only viable match path.

6. **Building replacement cost shows 0 for many records.** 76 of 80 sampled
   records have non-null cost but some show 0. Without a per-parcel
   replacement cost, scaling HVAC-capex estimates is also blocked.

7. **`rentalPropertyIndicator` is False on 100% of pulled records.** Either
   FEMA suppresses this for privacy, or genuinely only one homeowner
   carries NFIP at each property in this zip. Either way, the rental filter
   is unusable on this data.

## Artifacts

- `data/dekalb-hvac/nfip-30087.raw.json` — 305 unique policies (DEDUPLICATED,
  what we got through FEMA's throttling)
- `data/dekalb-hvac/nfip-30087.tracts.ndjson` and `ndjson.dedup` — raw pulls
- `data/dekalb-hvac/dekalb-30087.nfip-parcel-join.csv` — 2,312-row CSV
  with per-parcel tract-level NFIP target-12-18 probability
- `data/dekalb-hvac/dekalb-30087.nfip-parcel-join.json` — same as CSV in
  JSON form
- `/root/.hermes/scripts/fema-pull-tracts.py` — resume-capable puller

## Next-step decision

Same options as the ACS pilot concluded with:

(a) field-validate using a paid assessor API (gated, requires budget);
(b) scale to 30039 / 30084 / 30021 first, see if NFIP is meaningful there
  (likely YES for 30084 since it's a Centerville area with active NFIP policy
  density);
(c) move to a different signal.

For 30087 specifically, NFIP is structurally insufficient. Skip to (b) or (c).

## Audit log

- 2026-07-03: discovered `FimaNfipPolicies` dataset via /api/open/v2 listing
- 2026-07-03: first small query (top=10) confirmed payload shape and got a
  count of policies under zip 30087
- 2026-07-03: hit 503 with `inlinecount=allpages` filter; switched to
  paginated mode without inlinecount
- 2026-07-03: hit additional 503s on full-select; narrowed select to 19 columns
- 2026-07-03: confirmed `latitude/longitude` are zip-centroid across all rows
- 2026-07-03: switched to tract-filtered query (8-tract OR chain) — got
  305 unique policies out of an estimated ~700-1,000 expected
- 2026-07-03: built tract-level and per-parcel join; documented blockers
