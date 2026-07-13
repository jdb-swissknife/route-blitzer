# Parcel / Subdivision Migration

## Recommended model

Use a two-layer import model.

### 1. parcels
Canonical county-truth row per parcel.

Suggested fields:
- county_source: `dekalb_taxparcels`, `gwinnett_property_tax`
- county
- zip
- parcel_id
- source_lrsn or county join key when available
- site_address
- city
- state
- mailing_address
- mailing_city
- mailing_state
- mailing_zip
- owner_name
- subdivision_name
- subdivision_id
- property_class
- zoning
- year_built
- heated_by_gas
- heat_description
- assessed_value
- appraised_value
- acreage
- latitude
- longitude
- owner_occupied_proxy
- provenance_json
- imported_at

### 2. subdivision_rollups
Routable aggregate rows built from parcels.

Suggested fields:
- county
- zip
- subdivision_key
- subdivision_name
- parcel_count
- owner_occupancy_pct
- median_assessed_value
- median_appraised_value
- median_year_built
- p25_year_built
- p75_year_built
- gas_pct
- centroid_latitude
- centroid_longitude
- sample_start_address
- provenance_json
- imported_at

## Migration path

Short term:
1. Import county parcel truth into new parcel-oriented pipeline outputs.
2. Aggregate to subdivision rollups.
3. Continue serving the existing `neighborhoods` API shape by materializing subdivision rollups into `neighborhoods`.
4. Keep source provenance visible so UI does not imply household-level certainty where the county feed is sparse.

Why this path:
- lowest disruption to the current API and frontend
- preserves parcel-level truth under each routable entity
- lets county adapters differ without forcing fake uniformity

## County source findings

### DeKalb
Primary parcel source:
- `https://dcgis.dekalbcountyga.gov/mapping/rest/services/TaxParcels/FeatureServer/0`

Useful fields verified:
- `PARCELID`
- `SITEADDRESS`
- `CNVYNAME` (subdivision / condo name)
- `OWNERNME1`
- `PSTLADDRESS`, `PSTLCITY`, `PSTLSTATE`, `PSTLZIP5`
- `CNTASSDVAL`
- `TOTAPR1`
- `CLASSDSCRP`
- `SUBDIVISION_ID`
- `ZIP`, `CITY`, `ACREAGE`

Supporting subdivision layer:
- `https://dcgis.dekalbcountyga.gov/mapping/rest/services/Subdivision/FeatureServer/0`

Notes:
- DeKalb parcel feed directly exposes subdivision name and mailing address, which makes it the cleanest first pilot.
- Year built does not appear in the verified parcel feed, so that field should stay null for the DeKalb pilot instead of being invented.

### Gwinnett
Verified source stack:
- Parcels polygon layer: `https://services3.arcgis.com/RfpmnkSAQleRbndX/arcgis/rest/services/Property_and_Tax/FeatureServer/0`
- Tax master table: `https://services3.arcgis.com/RfpmnkSAQleRbndX/arcgis/rest/services/Property_and_Tax/FeatureServer/3`
- Owner table: `https://services3.arcgis.com/RfpmnkSAQleRbndX/arcgis/rest/services/Property_and_Tax/FeatureServer/4`
- Improvements table: `https://services3.arcgis.com/RfpmnkSAQleRbndX/arcgis/rest/services/Property_and_Tax/FeatureServer/8`
- Subdivisions layer: `https://services3.arcgis.com/RfpmnkSAQleRbndX/arcgis/rest/services/Property_and_Tax/FeatureServer/2`

Useful join keys verified:
- `LRSN` links parcel master rows to improvements
- parcel polygons also carry `LRSN`
- improvements contain `YRBUILT` and `HEATDESC`

Notes:
- Gwinnett is richer for HVAC scoring because it exposes year built and heat description.
- Real subdivision names appear to require a polygon join from parcels to subdivision polygons.
- That makes Gwinnett the stronger second adapter after the simpler DeKalb pilot is in place.

## Honest limitations for first pilot

- Do not fabricate subdivision names where county feeds leave them blank.
- Do not backfill year built for DeKalb from tract averages.
- Owner occupancy is only a mailing-vs-site proxy.
- Existing `neighborhoods` score fields should not be overwritten until a county-specific scoring rule is explicitly defined for parcel/subdivision rollups.
