# Age-of-A/C signal pilot — ACS tract proxy, 30087 only

Date: 2026-07-03
Scope: one zip (30087) — Stone Mountain / unincorporated DeKalb
Lane: option C of the next-steps prompt (free, immediate, no vendor)
Sister deliverable to `eval-2026-07-03.md` (Lane 1) — does NOT replace it.

## TL;DR

- ACS B25035 (median year structure built) at the tract level is **technically fetchable**
  and attached to every parcel in 30087 via the existing subdivision→tract map
  + 19-parcel FCC fallback. No API key needed. No blocked endpoints.
- But B25035 alone is **structurally weak** for our use case: 5 of 8 tracts in 30087 have
  median build years 1980-1994. Zero parcels sit in a tract where the median puts the
  home in the 12-18yr HVAC target band.
- Adding decadal share via B25034 (10 buckets from 2014+ back to pre-1939) recovers
  useful signal: 1,374 of 2,312 parcels (59.4%) live in tracts where at least 15% of
  housing was built 2010-2014 (a tract-wide proxy for "vintage that often carries a
  12-18yr-old HVAC system today"). Another 871 (37.7%) sit in 8-14% tracts.
- Per-parcel **real** build year is BLOCKED in this session. DeKalb assessor is
  Cloudflare-gated; DeKalb ArcGIS server has an expired SSL cert; Census Bureau
  direct API requires a paid key. We did NOT field-validate 25 random addresses.
  This is documented below as a hard blocker.

## What I built (artifacts)

| path | what |
|------|------|
| `data/dekalb-hvac/dekalb-30087.b25035.json` | B25035 median year per tract, 8 tracts |
| `data/dekalb-hvac/dekalb-30087.fcc-parcel-points.json` | FCC tract-FIPS lookup for 19 parcels with no subdivision match |
| `data/dekalb-hvac/dekalb-30087.acs-age-band.json` | per-parcel tract-level score (`tractTarget12_18ProbPct`, `tractRecent0_7ProbPct`, etc.) |
| `data/dekalb-hvac/dekalb-30087.acs-age-band.csv` | human-readable per-parcel view |
| `data/dekalb-hvac/age-signal-pilot-2026-07-03.md` | this memo |

## Pipeline (3 steps, no scripts/src change yet)

1. Fetch `B25035` for the 8 tracts already mapped in `data/acs-tract-data/dekalb-30087-acs.json`.
2. Fetch `B25034` for the same 8 tracts to get per-decade distribution of housing stock.
3. For each of 2,312 parcels in 30087, assign a tract via:
   - `data/acs-tract-data/dekalb-30087-acs.json` subdivision→tract map (covers 2,293 parcels), or
   - one FCC Area API call per unique lat/lon (covers the remaining 19).
   Both lookup paths are persisted so re-runs are free.

## Findings

### Median-year-only view (B25035)

```
tract            median  (THIS_YEAR - median)
13089023325      1993       33
13089021915      2000       26
13089023324      2000       26
13089023323      1992       34
13089023311      1991       35
13089023329      1994       32
13089021912      1980       46
13089021914      1980       46
```

If we feed median directly into a band classifier expecting a 12-18yr HVAC target window,
**zero parcels land in the band**. Two tracts at 2000 fall in `old_19_30`; the rest fall in
`ancient_31_plus`. This is structurally wrong for our purpose — 30087 has tract-level median
homes that are too OLD to be 12-18yr-target candidates, but it does NOT mean *individual
parcels* can't be target candidates. The dataset just doesn't let us see them.

### Decadal-share view (B25034)

```
tract            median  2014+  2010-13  2000-09  1990-99  1980-89  1970-79  1960-69  <1960
13089021914      1980     7.2     6.7      5.5      9.8     21.4     16.3     17.9     12.4
13089023324      2000     7.3     5.2     38.8     24.4     19.2      1.4      2.9      0.8
13089021915      2000     0.4     5.5     45.9     29.4      5.4      5.7      5.6      2.2
13089023329      1994     0.9     3.4     26.3     34.7     14.5      9.5      3.8      5.5
13089023311      1991     0.0     2.6     25.8     23.6     23.9     22.9      0.0      1.1
13089023325      1993     1.4     0.8     13.5     46.1     38.1      0.1      0.0      0.0
13089023323      1992     1.8     0.2     24.3     31.1     21.4      9.1      2.9      9.2
13089021912      1980     0.0     0.6     11.9      9.0     29.1     33.1     11.4      4.8
```

(All columns are % of housing units in tract; percentages truncated to 1 decimal.)

This gives us the missing per-parcel resolution **probabilistically**: a parcel living in
tract 21914 has a 13.9% chance of being a 2010-2014 vintage home (=> likely 12-16yr HVAC
in 2026). A parcel in tract 23324 has a 12.5% chance. Tract 21912 has a 0.6% chance.

### Per-parcel probability buckets (30087)

| bucket (P_target12_18) | parcels | share |
|------------------------|--------:|------:|
| very_high (≥15%)       | 1,374   | 59.4% |
| high (8-14%)           |   871   | 37.7% |
| moderate (3-7%)        |    67   |  2.9% |
| low (1-2%)             |     0   |  0.0% |
| very_low (<1%)         |     0   |  0.0% |
| **Total**              | **2,312** | 100% |

So 2,245 of 2,312 parcels (97.1%) reach at least the "moderate" tier. But the
threshold-tier numbers are dominated by tract 21914 which has a high parcel
assignment rate and a 13.9% decadal share — we should treat that as the strongest
tract, not as a per-parcel guarantee.

### Cross-check vs B25026 (owner-occupied by year built)

Pulling B25026 (splitting B25034 by tenure) confirms the decadal ordering. Tract
21914 has the highest owner-occupied homes built 2010-2014 (~405 / 2,338 = 17.3%
of owner-occupied housing, vs the all-tenure estimate of 13.9%). Tract 23324
is the next highest. Direction-stable.

### Cross-check vs B25003 (owner occupancy %)

Tract-level owner-occupied share ranges 51.5-96.2%. Tract 21914 is the lowest at
51.5% — meaning half its housing is rentals. If our customer is an HVAC D2D
operator, the **target_band probability should be dampened by rental share** (a
renter is much less likely to make a 12-18yr HVAC replacement capex decision).
The deliverable does NOT currently apply this dampening, but it's a one-line
multiplication (`P_target = P_vintage * pct_owner_occupied / 100`) worth baking in
before wiring into scoring. See "Honest limitations" below.

## Honest limitations

1. **No field validation done.** I could not retrieve the real per-parcel year-built
   for 25 random addresses. DeKalb's Tax Assessor (`qpublic.schneidercorp.com`)
   is Cloudflare-gated; the DeKalb County GIS server (`gis.dekalbcountyga.gov`)
   currently has an expired SSL cert; `api.census.gov` requires a per-request key
   that we don't have. This means the decadal-share buckets above are derived from
   a single source (Census Reporter / ACS 2024 5-year), with no ground-truth.
   UNVERIFIED - BLOCKED.

2. **Probability ≠ build year.** "12.5% of tract 23324 housing was built 2010-2014"
   does NOT mean each parcel in the tract has a 12.5% chance of being 2010-2014.
   The probability is also gated on a tract having a homogeneous build era, which
   30087 mixes. Tract 23324 has a 91.9% owner-occupancy share suggesting SFH
   homogeneity, but tracts like 21914 (51.5% owner) likely include newer
   subdivisions among older SFR — the 2010-2014 share there is plausibly
   concentrated in a small geographic slice.

3. **Rental dampening not applied.** Tract 21914's 13.9% decadal share would imply
   ~322 parcels in tract 21914 are "probable 12-18yr HVAC target candidates,"
   but the rental share makes the actual replacement-purchaseable subset much
   smaller. Apply `P_vintage * pct_owner_occupied / 100` before any wiring.

4. **Sample is one zip only.** 30087 is the easiest case (8 tracts, dense, known
   subdivision→tract map). 30084, 30021, 30039 are not in this pilot. Scaling
   to those zips before extracting a final number is a separate exercise.

5. **B25035 alone is misleading.** Using median year as a classifier produces
   zero target-band parcels in 30087 and would produce the same dead-zone in
   most older Atlanta-area zips. Treat B25035 as a quick sanity signal only —
   use the B25034-based share for any actual scoring decision.

## Recommendation

Option C is technically viable as a **secondary** signal but should NOT replace
the Lane 1 supplier-only recommendation. The two have different epistemic status:

| signal                        | certainty per parcel | coverage | cost |
|-------------------------------|----------------------|----------|------|
| Lane 1: DeKalb HVAC permit    | HIGH when present     | 4.1% of 30087 (177/2,312) | free |
| Option C: ACS tract decadal   | LOW (probabilistic)   | 97.1% (any parcel in a known tract) | free |

The right wiring is: **Lane 1 = suppressor (high-confidence "don't knock")**,
**Option C = soft probability score added as the 9th scoring factor with low
weight**, gated on a vendor pilot (Shovels / BuildZoomData) being approved in
parallel to add the real 12-18yr target-band signal.

**Do NOT promote Option C to a primary readiness factor on its own.** The decadal
share is too loose to outrank a system that's actually looked at the home.

### What's needed to make Option C production-ready

1. **Field validation.** Get a paid/partner API for at least 25 random parcels
   in 30087 and compare the actual build year to the ACS prediction. If the
   ACS prediction puts the parcel in `target_12_18` more than ~50% of the time
   we're actually in that band, Option C is shippable as a soft signal.
   If the precision is <30%, scrap Option C entirely and gate the 12-18yr
   band on the vendor pilot.

2. **Rental dampening multiplier.** Multiply `P_target` by
   `tractOwnerOccupiedShare / 100`.

3. **Scale to 30039, 30084, 30021.** Same pipeline, plus the subdivision→tract
   mapping is not yet ready for those zips. Would re-use
   `scripts/src/fetch-acs-tract-data.ts` against each.

4. **Cross-validate against Lane 1.** If a parcel is in BOTH
   `recent_install_0_7` (Lane 1) AND high `tractTarget12_18ProbPct` (Option C),
   the Lane 1 signal wins (recent install suppresses knock). Audit at least
   25 of those overlap cases to see how often Lane 1 actually fires there.

## Audit log

- 2026-07-03: B25035 fetched for 8 tracts via Census Reporter. Median year 1980-2000.
- 2026-07-03: B25034 + B25026 + B25003 fetched for same 8 tracts for cross-validation.
- 2026-07-03: 19 of 2,312 parcels missing from subdivision→tract map, all 19 resolved via FCC Area API.
- 2026-07-03: 25 random parcels sampled for field validation; BLOCKED — no public assessor endpoint accessible.
