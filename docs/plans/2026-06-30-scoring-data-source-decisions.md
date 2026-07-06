# Neighborhood Scoring: Data-Source Decision Table

**Date:** 2026-06-30
**For:** John
**From:** Route Blitzer build session

## Current State

The DeKalb parcel pilot subdivisions (zip 30087) currently score on 3 factors
out of a possible 10. All 3 are backed by verified county parcel data.

| Factor | Max pts | Source | Verified? |
|--------|---------|--------|-----------|
| Owner occupancy proxy | 40 | DeKalb parcel mailing-vs-site address | YES |
| Home value fit | 35 | DeKalb parcel appraised value (median per subdivision) | YES |
| Door volume per stop | 25 | DeKalb parcel count per subdivision | YES |
| **Total scored** | **100** | | |

That means every subdivision gets a full 100-point score today, but only on
3 factors. The remaining 7 factors are null because the data doesn't exist
in our current feed.

## What Is Null and Why

| Field | What it feeds | Why it's null |
|-------|---------------|---------------|
| yearBuiltAvg / yearBuiltMin / yearBuiltMax | HVAC replacement age | DeKalb parcel feed does not expose year built |
| isGas | Gas infrastructure | DeKalb parcel feed does not expose heating fuel type |
| medianIncome | HEAR income eligibility | DeKalb parcel feed does not expose household income |
| longOwnershipPct | Ownership tenure | DeKalb parcel feed does not expose sale date / duration |
| roofScore | Roof/solar suitability | No data source integrated |
| englishSpeakingPct | Language match for door approach | No data source integrated |

## Full Expansion Table

Each row shows the scoring factor, what real-world data it needs, and how to
get it.

### 1. HVAC Replacement Age (target: 25 pts)

| Source | Resolution | Cost | Effort | Verified? |
|--------|-----------|------|--------|-----------|
| DeKalb County property records (different API field or assessor export) | Parcel-level | Free | Medium - need to check if DeKalb exposes year built under a different field name | Unknown - need to verify |
| ACS 5-year table B25034 "Year Structure Built" | Census tract (~4K people) | Free | Low - Census API, fetch + join by tract | YES - public data |

### 2. Gas Infrastructure (target: 15 pts)

| Source | Resolution | Cost | Effort | Verified? |
|--------|-----------|------|--------|-----------|
| ACS 5-year table B25040 "House Heating Fuel" | Census tract | Free | Low - Census API | YES |
| Utility service territory maps (Georgia Power / Atlanta Gas Light) | Service area | Free | Medium - would need to acquire GIS data | Unknown |

### 3. HEAR Income Eligibility (target: 20 pts)

| Source | Resolution | Cost | Effort | Verified? |
|--------|-----------|------|--------|-----------|
| ACS 5-year table B19001 "Household Income" | Census tract | Free | Low - Census API | YES |
| IRS/SOI county-level income | County | Free | Low - but too coarse | YES |

### 4. Long Ownership Tenure (target: 10 pts)

| Source | Resolution | Cost | Effort | Verified? |
|--------|-----------|------|--------|-----------|
| DeKalb County property records (sale date field) | Parcel-level | Free | Medium - may be in the parcel feed under a field we haven't queried | Unknown |
| ACS 5-year table B25038 "Year Householder Moved In" | Census tract | Free | Low - Census API | YES |

### 5. Roof / Solar Suitability (target: 5 pts)

| Source | Resolution | Cost | Effort | Verified? |
|--------|-----------|------|--------|-----------|
| Google Solar API | Per-address | Paid | High - API key required, per-address cost | No |
| Manual door-confirmed entry (part of visit form) | Per-home | Free | Low - rep confirms at door, stored on home_visit | YES - door-verified |

### 6. English Language Match (target: 5 pts)

| Source | Resolution | Cost | Effort | Verified? |
|--------|-----------|------|--------|-----------|
| ACS tract-level "Language Spoken at Home" (B16001) | Census tract | Free | Low - Census API | YES |

## What Is Achievable Right Now with Free Data

Adding these 4 ACS tract-level tables would unlock verified scoring for 4 more
factors with no paid data or API keys:

| Factor | ACS Table | Resolution | Points |
|--------|-----------|-----------|--------|
| HVAC replacement age | B25034 | Census tract | 25 |
| Gas infrastructure | B25040 | Census tract | 15 |
| HEAR income eligibility | B19001 | Census tract | 20 |
| Long ownership tenure | B25038 | Census tract | 10 |

**Honest limitation:** ACS data is tract-level (roughly 1,500-8,000 people per
tract), not parcel-level. Every home in the same tract gets the same score for
these factors. That averages across an area rather than scoring each home
individually. The current 3 factors (owner occupancy, home value, door volume)
remain parcel-level precise.

## Decisions Needed from John

1. **Add ACS tract-level data for the 4 free factors?**
   This makes scoring more robust with verified public data. The caveat is
   tract-level resolution, not parcel-level. I would label these factors
   as "tract-level estimate" in the UI so it's clear which scores are
   parcel-precise vs area-averaged.

2. **Investigate DeKalb County for year-built and sale-date fields?**
   The parcel ArcGIS service may expose these under different field names.
   If available, this gives parcel-level precision for HVAC age and ownership
   tenure - better than tract-level ACS data. Effort: check the service's
   field list.

3. **Add door-confirmed roof/HVAC condition to the visit form?**
   Reps confirm condition at the door. Over time, real field data replaces
   estimated scores for visited homes. Low effort, high accuracy for homes
   that have been knocked.

4. **Paid data sources (Google Solar, etc.):** On hold unless approved.
