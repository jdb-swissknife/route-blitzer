# Pulsia Field bounded-geography options

Date: 2026-09-07
Status: owner selection and data-rights clearance required

## Decision posture

The two broadly confirmed markets are the Augusta area and the Savannah area. No exact production boundary was previously confirmed. A phone decision attempt on 2026-09-07 reached an unavailable-number recording and produced no owner answer (Speko session `f938c48d-1dc6-42c0-808a-5b486c2bae46`). Therefore this plan does not silently choose a final geography.

The smallest reversible action is to prepare zero-record manifests with exact official boundary options and hold extraction. A nonzero import requires both:

1. one owner-selected boundary per market; and
2. written source permission covering the intended Pulsia Field use.

## Augusta-area options

### A1 — Augusta Commission District 1 (recommended owner-selection candidate)

- Exact unit: `Augusta Commission District 1`.
- Official evidence: `https://www.augustaga.gov/524/District-Maps` lists District 1 and states that the maps reflect Augusta-Richmond County only.
- Boundary type: official local legislative district.
- Why it is preferred: narrower and more operationally legible than an entire county; can be explained to testers and cleanly removed as one campaign scope.
- Machine-boundary status: not captured in this pass. Before execution, obtain an official machine-readable polygon or a written owner-approved GeoJSON derived from the official street-detail map.
- Address/property source: `AUG-ADDR-01`, with optional `AUG-PARCEL-01`, only after written consent.
- Expected available records: not calculated because querying/copying records before rights clearance would defeat the rights gate.
- Initial approved import recommendation after clearance: cap the first batch at 250 address points, then require review before any second batch. This is an operational safety cap, not a claim about source availability.

### A2 — Augusta ZIP 30901 (simpler machine-boundary fallback)

- Exact unit: ZIP Code `30901` within Augusta-Richmond County.
- Official boundary evidence: Augusta ArcGIS item `f6270f41e967467fb72df247a76ae7e1` (“Open Data - Zip Codes”), discovered through the official-source research trace.
- Boundary type: official published ZIP boundary; verify whether the item represents postal ZIP coverage or a Census ZCTA before use and record that distinction.
- Why it is a fallback: easier to reproduce from a single published layer but likely broader than a practical first walking/field test.
- Address/property source: same rights-blocked Augusta sources as A1.
- Expected available records: not calculated while rights are blocked.
- Initial approved import recommendation after clearance: use a deterministic 250-record slice ordered by stable source ID inside the boundary, not all records.

### Augusta rejection rules

Reject any proposal that:

- uses all of Richmond County;
- uses a radius without stored coordinates and units;
- relies on a ZIP label without a saved official polygon/version;
- imports retired parcels;
- imports owner/mailing/sale/legal fields by default; or
- lacks written Augusta consent for hosted application reproduction.

## Savannah-area options

### S1 — one official Savannah neighborhood polygon (preferred smallest candidate)

- Exact unit: one named neighborhood from the City/SAGIS Open Neighborhoods system, `https://neighborhood.sagis.org/`.
- Candidate for owner confirmation: `Windsor Forest`.
- Boundary type: official city/SAGIS neighborhood polygon.
- Why it is preferred: generally smaller and more field-legible than a ZIP code or aldermanic district.
- Verification condition: the exact label, stable layer ID, polygon geometry, source item/service, modified time, and item-level use terms must be captured from the official layer before the candidate becomes executable. If `Windsor Forest` is not present exactly as written in the official layer, stop and return to the owner; do not normalize or substitute a similar name.
- Address/property source: `SAGIS-ADDR-01` only after a data-sharing agreement. `SAGIS-PARCEL-01` is excluded unless its internal-government-only restriction is affirmatively replaced in writing.
- Expected available records: not calculated because the source requires a data-sharing agreement.
- Initial approved import recommendation after clearance: cap at 250 verified physical addresses inside the selected neighborhood.

### S2 — Savannah ZIP 31419 (machine-boundary fallback)

- Exact unit: ZIP Code `31419`.
- Official machine source: SAGIS Open Data Boundaries FeatureServer, ZIP Codes layer 5: `https://pub.sagis.org/arcgis/rest/services/OpenData/Boundaries/FeatureServer/5`.
- Boundary type: official SAGIS-published ZIP polygon; verify current metadata and geometry at execution.
- Why it is a fallback: exact and reproducible, but substantially broader than one neighborhood.
- Address/property source: same rights-blocked SAGIS sources as S1.
- Expected available records: not calculated while rights are blocked.
- Initial approved import recommendation after clearance: do not import the whole ZIP. Use a deterministic 250-record slice or an owner-approved subpolygon saved in the manifest.

### S3 — one Savannah aldermanic district

- Exact unit: one owner-selected feature from SAGIS Open Data Boundaries FeatureServer layer 7: `https://pub.sagis.org/arcgis/rest/services/OpenData/Boundaries/FeatureServer/7`.
- Boundary type: official Savannah aldermanic district.
- Use only if the owner prefers a government district to a neighborhood. The district number remains an owner decision.
- Expected available records: not calculated while rights are blocked.

### Savannah rejection rules

Reject any proposal that:

- uses all of Chatham County;
- uses the current parcel layer while it says internal-government-only / do not distribute;
- uses the Master Address Database without the required data-sharing agreement;
- treats a public viewer as a download/reuse license;
- imports owner, mailing, sale, or legal-description fields for the pilot; or
- expands into Bryan, Effingham, or Liberty County without an explicit market change and rights decision.

## Required final decision record

The owner decision should be recorded exactly as:

- Augusta boundary: `A1 District 1` or `A2 ZIP 30901` or a supplied exact alternative.
- Savannah boundary: `S1 <official exact neighborhood label>`, `S2 ZIP 31419`, `S3 aldermanic district <number>`, or a supplied exact alternative.
- Per-boundary first-batch cap: recommended `250` records.
- Rights evidence approved by: name/date/document reference.
- Retention/deletion window approved: exact duration.

Until that record exists, both source manifests remain `blocked_pending_owner_and_rights`, with `targetRecordCount=0`.
