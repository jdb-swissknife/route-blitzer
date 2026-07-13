# Atlanta HVAC Ready-to-Buy ICP: home-level A/C age data research

Date: 2026-07-02
Research goal: identify accurate, legally usable ways to infer A/C replacement readiness at the home level, then roll that up into neighborhood routing scores for the Atlanta HVAC team.

## Bottom line

Do not promise "scraped A/C age" as if there is a single public source of truth. The best practical product is a home-level AC replacement propensity score with clear source badges.

Highest-confidence home-level signals, in order:
1. HVAC/mechanical permit history by address.
2. Parcel/building facts: single-family, owner-occupied proxy, value, size, year built where populated.
3. Vendor-normalized permit/property data when county feeds are incomplete.
4. Field capture: rep photo of condenser label + serial decoder after the first visit.
5. Imagery only as preview/secondary evidence, not as a primary age source.

## Verified local findings

### DeKalb County permit data: strong public source

Public ArcGIS REST service:
https://dcgis.dekalbcountyga.gov/mapping/rest/services/Building_Permit_Applications/FeatureServer/0

Layer name: Hansen Building Applications.
Fields include:
- location, locationLine1
- occupancyType, OccupancyTypeDescription
- workType, WorkTypeDescription
- comments
- applicationNumber
- issuedDateTime, finalizedDateTime, applicationDateTime
- declaredValuation
- geometry point

Verified HVAC-related SFD permit work types/counts from the public service:
- M-RAC / Residential Air Conditioning: 4,078 SFD records
- M-R+ / Residential General Combination: 3,984 SFD records
- M-RHT / Residential Heating System: 1,306 SFD records
- M-VENT / Venting System: 120 SFD records

Keyword spot-checks across SFD records:
- HVAC: 5,557
- Heat Pump: 931
- Air Handler: 429
- Condenser: 685
- Furnace: 1,867
- Air Condition: 4,272
- Ductwork: 561
- Mini Split: 143

Sample public records included comments like:
- "hvac system replacement - ac, coil and furnace"
- "Replace 2 full Daikin HVAC systems"
- "Replace Daikin AC and coil"
- "Replacement of existing ac system"

Implication: for DeKalb, we can build a real home-level permit-derived HVAC replacement recency signal without paying a vendor.

Recommended derived fields:
- last_hvac_permit_date
- last_hvac_permit_type
- last_hvac_permit_description
- permit_recency_band: recent_install_0_7, midlife_8_11, target_12_18, unknown_no_permit
- permit_confidence: exact_hvac, likely_hvac, mechanical_unclear, no_match

Important logic: a recent HVAC permit is usually a suppressor, not a target. It means the system may already have been replaced. Best target band is older HVAC permit, or older home with no recent HVAC permit.

### DeKalb parcel data: good for value/owner/address, weak for year built

Current Route Blitzer fetch uses:
https://dcgis.dekalbcountyga.gov/mapping/rest/services/TaxParcels/FeatureServer/0

It supports current parcel scoring fields like value, site/postal address, residential class, subdivision.

A separate DeKalb layer also exists:
https://dcgis.dekalbcountyga.gov/mapping/rest/services/iasWorldParcels/MapServer/0

That layer exposes RESYRBLT / Residential Year Built, but a 2026-07-02 spot check found 0 residential parcels with non-null RESYRBLT across target DeKalb zips 30087, 30084, 30021, and 30039. Treat as not usable unless revalidated later.

### Gwinnett parcel data: good for value/owner/address, no public year built found

Current Route Blitzer source:
https://gis3.gwinnettcounty.com/mapvis/rest/services/GISDataBrowser/GC_Parcel/MapServer/6

Fields verified include location address, mailing address, dwelling value, land value, total value, property class, legal/subdivision text.

No year-built, HVAC, heating, or permit-age field was found in the public parcel layer.

### Gwinnett permit data: likely in Accela, not cleanly bulk-accessible yet

Gwinnett public Accela portal:
https://aca-prod.accela.com/GWINNETT/Cap/CapHome.aspx?module=Building&TabName=Building

The page exposes an Accela appId, but anonymous v4 API probes returned server errors or not-found responses, not usable permit JSON. The GIS `accela/agis_gwinnett` MapServer found under `gis3.gwinnettcounty.com` is mostly base GIS layers and did not expose building permit records.

Implication: scraping Gwinnett one address at a time from the public portal may be possible but will be fragile, slower, and more legally/operationally risky than using a permit data vendor. For production scoring, use a vendor sample test or request bulk/public export from the county.

## Vendor options worth testing

### Shovels

Pages checked:
- https://www.shovels.ai/
- https://www.shovels.ai/api
- https://docs.shovels.ai/api-reference/permits/search-permits
- https://docs.shovels.ai/docs/data-dictionary-api

Claims observed:
- 164M+ permits
- 2,450+ jurisdictions
- 5M+ new permits monthly
- API access by address/contractor
- Permit API response examples include property fields such as property_type_detail, property_building_area, property_year_built, property_assess_market_value, plus permit description/type/status/date fields.

Fit: best first vendor to test because it is API-first and explicitly normalizes permit + property context.

Required validation before buying:
- Pull 25 known DeKalb HVAC permit addresses and confirm Shovels returns them.
- Pull 50 Gwinnett target addresses and confirm HVAC/mechanical permit coverage.
- Check whether tags/type normalize HVAC/air conditioning/heat pump enough to avoid only free-text matching.
- Confirm license allows storing derived scores and showing source badges inside Route Blitzer.

### BuildZoomData

Page checked:
https://www.buildzoomdata.com/

Claims observed:
- over 350M building permits
- spanning 25+ years
- continues to add permits from 90% of the country
- offers API / data explorer / bulk data access

Fit: strong permit-data candidate, likely more enterprise/sales-led. Worth testing if Shovels coverage is weak in Gwinnett.

### ATTOM / LightBox / CoreLogic-style property vendors

Fit: likely strong for property facts, parcel, transaction history, some permit datasets depending on product. Typically more expensive and contract-heavy.

Use if:
- we need reliable year-built and transaction/equity fields at scale, or
- permit-specific vendors lack coverage in the target counties.

### Regrid

Fit: good parcel API and geometry source. Not the first choice for HVAC age because public parcel data already covers much of the route layer and HVAC permits are the missing signal.

## Sources I would not use as primary A/C age data

1. Google Earth / Street View scraping
- Can sometimes show equipment exists or changed.
- Usually cannot identify residential condenser age reliably.
- Units are often hidden by fences, shrubs, side yards, or backyards.
- Google Maps terms can restrict storing derived attributes from map content.

2. Zillow/Redfin listing scrape
- HVAC age sometimes appears in listings, but coverage is sparse, stale, and not reliable for bulk targeting.
- Scraping is legally/operationally risky.

3. Utility or manufacturer warranty data
- Very useful in theory, but not public. Requires partnership or customer-provided records.

4. ACS tract year-built alone
- Useful for neighborhood priors, not home-level evidence.
- Should stay as tract-level badge only unless replaced by parcel/vendor year-built.

## Recommended scoring model update

Create separate home-level score and neighborhood rollup.

### Home-level AC replacement readiness score, 100 points

1. Permit recency / absence, 30 pts
- HVAC permit 12-18 years old: 30
- HVAC permit 8-11 years old: 18
- HVAC permit 0-7 years old: -25 suppressor
- no HVAC permit found + older home/tract: 12
- no permit data source for county: null, do not fake it

2. Structure age / likely original-system age, 20 pts
- parcel/vendor year built 1998-2012: 20
- 1985-1997: 16
- 2013+: 4
- missing parcel year: use tract prior only, lower confidence

3. Owner-occupied SFR fit, 15 pts
- site address ~= mailing address and SFR class: full score

4. Home value / financing fit, 10 pts
- do not overfit to cash buyers; financing broadens the ready-to-buy pool
- use value as affordability/approval proxy, not rich-only filter

5. Pain proxy, 10 pts
- larger conditioned area, older subdivision, high electric-bill-prone housing stock, heat pump/gas context where available

6. Neighborhood cluster density, 10 pts
- high-score homes per route minute/walkable pocket

7. Field-confirmed condition, 5 pts
- condenser photo, serial/manufacturer decoded, visible aging, homeowner-stated age

Confidence badge:
- Green: exact permit/property record
- Blue: vendor-normalized record
- Amber: tract/area proxy
- Purple: field confirmed
- Gray: unknown/no source

### Neighborhood rollup

Rank neighborhoods by:
- percent A/B homes, not just average score
- number of A/B homes within a compact route polygon
- recent-install suppressor rate
- owner-occupied SFR count
- existing Route Blitzer knock score

Best route target is a dense pocket of B+ homes, not a single perfect address across town.

## MVP implementation plan

1. DeKalb permit ingestor
- Pull DeKalb Building_Permit_Applications records where SFD and workType in M-RAC/M-RHT/M-R+/M-VENT, plus keyword matches in comments/applicationName.
- Normalize address, permit dates, permit descriptions, geometry.
- Match to existing parcel/home keys by parcel/address/nearest geometry.

2. Permit-derived suppressor/target score
- Recent HVAC permit = suppress.
- Older HVAC permit = target.
- No permit + older tract/home = target but lower confidence.

3. Vendor sample test for Gwinnett
- Test Shovels first with 50 Gwinnett addresses and 25 known DeKalb HVAC permit addresses.
- If weak, test BuildZoomData.
- Only purchase/automate after coverage and storage rights are validated.

4. Home score table
- Add persistent source-specific facts, not a single opaque score:
  - home_property_facts
  - home_permit_facts
  - home_score_breakdown

5. Rep feedback loop
- Add "unit age confirmed" and condenser-label photo fields.
- Use serial decoder as a second-stage enhancement.

## Recommendation

Use public DeKalb HVAC permit data immediately. Do not try to infer AC age from imagery. For Gwinnett, run a vendor coverage pilot before promising home-level permit age. The honest product framing should be:

"We score homes and neighborhoods by verified HVAC replacement signals, permit history, property fit, and field-confirmed unit age, with source badges showing what is exact versus estimated."
