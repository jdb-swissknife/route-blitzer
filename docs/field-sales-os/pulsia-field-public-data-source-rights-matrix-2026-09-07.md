# Pulsia Field public-data source and rights matrix

Date: 2026-09-07
Status: research complete for the currently identified official sources; no source is approved for import
Scope: bounded Augusta-area and Savannah-area pilot planning only
Base commit: `865443dd71a37127555dfcfa359ac789252c7493`

## Decision

Do not ingest property or address records yet.

The strongest Augusta and Savannah sources are technically public and queryable, but their own metadata expressly restricts reproduction or distribution. A public ArcGIS endpoint is not, by itself, permission to copy records into Pulsia Field. Liberty County has an explicit paid, executed-license path, but the current license is internal-use-only and prohibits disclosure and distribution. Bryan and Effingham are fallback acquisition paths whose operational reuse terms still require written confirmation.

This matrix is a planning artifact. It contains no parcel, address, owner, resident, or customer records.

## Rights decision legend

- `BLOCKED`: do not query records, copy, transform, import, cache, display, or distribute them in Pulsia Field without written permission that covers the intended use.
- `CONDITIONAL`: an official acquisition path exists, but payment, a signed agreement, or written scope approval is required.
- `BOUNDARY-ONLY CANDIDATE`: may be useful to define a pilot polygon; it does not authorize property/address ingestion.
- `RESEARCH`: official source found, but rights or exact machine-readable terms remain incomplete.

## Matrix

| ID | Official source and authority | Exact endpoint / item | Coverage and useful fields | Freshness / scale | Access and authentication | Rights evidence | Decision | Pilot fit and next step |
|---|---|---|---|---|---|---|---|---|
| AUG-ADDR-01 | Augusta IT-GIS, owner `AugustaGAgis`; official ArcGIS item `b39fff7ffdde48bd858dc2496ff26cc9` | Item: `https://www.arcgis.com/sharing/rest/content/items/b39fff7ffdde48bd858dc2496ff26cc9?f=pjson`; service: `https://services1.arcgis.com/UKYQy2KtG5YhYPTp/arcgis/rest/services/OpenData_Addressing_view/FeatureServer`; authoritative layer metadata also observed at `https://gismap.augustaga.gov/arcgis/rest/services/Map_LayersTS/MapServer/296?f=pjson` | Augusta-Richmond address points. Fields observed: `SITEADDID`, `ADDRNUM`, `FULLNAME`, `UNITINFO`, `SITEADDRESS`, `CITY_ST_ZIP`, `ALTFULLADDRESS`, `PIN`, `STATUS`, geometry. | Item modified metadata and record counts must be rechecked immediately before any approved extract. Authoritative layer advertises `maxRecordCount=2000`; pagination would be mandatory. | Item is `public`; metadata and service capabilities were returned without a token. Feature access advertises `Map,Query,Data`. | Item `licenseInfo`: “It is strictly forbidden to sell or reproduce these maps or data for any reason without the written consent of the Augusta-Richmond County Commission.” Augusta Map/Data Guidelines: `https://www.augustaga.gov/1020/MapData-Guidelines`. | `BLOCKED` | Best technical Augusta candidate, but not reusable until the Commission or authorized GIS office gives written consent covering a tenant-isolated commercial pilot, internal storage, display to three users, backups, derived coordinates, and deletion/rollback. |
| AUG-PARCEL-01 | Augusta-Richmond County GIS | `https://gismap.augustaga.gov/arcgis/rest/services/AGOL/AGSGeneralFeatures/MapServer/9?f=pjson` | Parcel polygon, `PIN`, description, flood zone, parcel ZIP, precinct, acreage, status, plat references, tax year, update/editor fields. | County layer advertises `maxRecordCount=100000`; description says updates are collected during the final-plat process and retired parcels remain with `STATUS='Retired'`. | Metadata returned without a token; capabilities `Map,Query,Data`. | Same Augusta GIS policy and reproduction restriction apply; absence of a separate permissive layer license is not permission. | `BLOCKED` | Optional enrichment only after written permission. Exclude retired parcels and minimize fields. Do not import owner or mailing data unless separately approved and operationally necessary. |
| AUG-BOUNDARY-01 | Augusta-Richmond County Commission | `https://www.augustaga.gov/524/District-Maps` | Official Commission District names and street-detail maps, including District 1. | Current page must be reverified at execution. | Public official page; no authentication observed. | Boundary page does not grant property-record reuse rights. | `BOUNDARY-ONLY CANDIDATE` | Use Commission District 1 as one exact owner-selectable pilot boundary. Obtain a machine-readable official polygon or formally capture the approved boundary before any extract. |
| SAGIS-ADDR-01 | Savannah Area GIS / MPC / City of Savannah | `https://pub.sagis.org/arcgis/rest/services/Savannah/CitizenServe/MapServer/0?f=pjson` | Chatham County physical addresses. Fields include `ADD_ID`, coordinates, `PIN`, street components, unit, neighborhood name/number, municipality, aldermanic district, census tract/block, ZIP, `FULL_ADDRESS`, verification/source/edit dates, geometry. | Layer says “Updated weekly”; `maxRecordCount=2000`, so pagination would be mandatory. | Metadata returned without a token; capabilities `Map,Query,Data`. | Layer description: “Do not distribute. Data sharing agreement is required.” | `BLOCKED` | Strongest Savannah address candidate, but no record query or import until SAGIS supplies and Pulsia accepts a data-sharing agreement explicitly covering this pilot and application behavior. |
| SAGIS-PARCEL-01 | SAGIS / Chatham County Board of Assessors | `https://pub.sagis.org/arcgis/rest/services/Savannah/CitizenServe/MapServer/2?f=pjson` | Current parcels with owner, mailing address, property address, municipality, property use, acreage, year built, sale data, update date, geometry. | Layer says “Updated weekly”; `maxRecordCount=2000`. | Metadata returned without a token; capabilities `Map,Query,Data`. | Layer description: “FOR INTERNAL GOVERNMENT USE ONLY. DO NOT DISTRIBUTE.” | `BLOCKED` | Do not use. This is not a viable pilot source without a new written license from the rights holder. Owner and mailing fields are also unnecessary for the minimum field workflow and should remain excluded. |
| SAGIS-BOUNDARY-01 | SAGIS official Open Data service | `https://pub.sagis.org/arcgis/rest/services/OpenData/Boundaries/FeatureServer`; ZIP Codes layer 5; Savannah Aldermanic Districts layer 7 | Exact official administrative boundary candidates for Savannah/Chatham. | Service metadata identifies SAGIS and supports query formats; reverify before use. | Public metadata; no token observed. | The service name says OpenData, but no item-level license text was captured in this pass. Boundary use does not authorize address/parcel reuse. | `BOUNDARY-ONLY CANDIDATE` | Owner-selectable exact options include Savannah ZIP 31419 and one named Savannah aldermanic district. Capture item-level terms and exact polygon before execution. |
| LIBERTY-PARCEL-01 | Liberty County GIS / Board of Assessors | Official instructions: `https://www.libertycountyga.gov/DocumentCenter/View/1599/Liberty-County-GIS-Parcel-Data-Acquisition-Instructions-PDF`; license: `https://www.libertycountyga.gov/DocumentCenter/View/325/Liberty-County-GIS-Data-License-Agreement-PDF`; public map item `f3ba82519d4344b68a2afe3486ccd39f`; parcel service observed at `https://gis2.libertycountyga.gov/arcgis/rest/services/ParcelsService/FeatureServer/24` | Liberty parcels and related map layers; the official web map also references a public address layer at `https://portal.segrass.org/crcarcgis/rest/services/Liberty/Address/FeatureServer/1`. Exact licensed deliverable fields are defined only after acquisition. | One-time county delivery, generally within 15 calendar days after effective agreement/payment. The license does not include future updates. | Public viewer/metadata requires no token, but reusable data delivery requires a signed agreement, authorization letter when acting for an organization, payment, and delivery instructions. | Instructions state `$200` for GIS parcel data. License grants a nonexclusive, nonassignable, nontransferable internal-use-only license; prohibits duplication except backup/archive and prohibits disclosure, publishing, sale, sublicense, marketing, distribution, loan, offer, transfer, service-bureau use, and processing for other persons. | `CONDITIONAL`, presently `BLOCKED` | Plausible fallback only after legal/product review confirms that use inside a three-user tenant is “internal use,” the customer/organization is the correct licensee, hosted processing is permitted, and display/backups/rollback are allowed. Do not rely on public viewer access as a substitute for the license. |
| BRYAN-PARCEL-01 | Bryan County GIS and Mapping | `https://www.bryancountyga.gov/government/departments-a-g/gis-mapping`; pricing: `https://www.bryancountyga.gov/government/departments-a-g/gis-mapping/map-services` | Interactive map exposes parcels, addresses, zoning, and related layers. Official pricing page lists exact inquiry `$25`, full WinGap export `$100`, and GIS shapefile `$500`. | Delivery/freshness not verified in this pass. | Public viewer; data export is a paid/request process. Authentication/delivery mechanics not verified. | Pricing is explicit; reuse, hosting, derived-output, display, retention, and redistribution terms were not captured. | `RESEARCH` | Savannah-area fallback only if geographic scope is changed to Bryan County and written reuse terms are obtained. Do not purchase without owner approval. |
| EFFINGHAM-PARCEL-01 | Effingham County GIS | `https://www.effinghamcounty.org/180/Geographic-Information-System-GIS`; `https://www.effinghamcounty.org/189/GIS-Links`; `https://www.effinghamcounty.org/190/Interactive-GIS-Map` | Official GIS and interactive parcel-map path. Exact downloadable property/address fields were not exposed by the returned official pages. | Not verified. | Public viewer; export authentication/request mechanics not verified. | No permissive data license or commercial/internal app reuse terms were captured. | `RESEARCH` | Secondary Savannah-area fallback. Request a small bounded extract and written terms; do not infer rights from map visibility. |

## Minimum field mapping after rights clearance

Only the following source-to-product concepts should be considered for the first bounded import:

| Pulsia Field concept | Preferred source field | Rule |
|---|---|---|
| Stable source record ID | Augusta `SITEADDID`; SAGIS `ADD_ID`; licensed county equivalent | Store as source provenance, not as a global tenant identifier. |
| Display address | Augusta `SITEADDRESS`; SAGIS `FULL_ADDRESS` | Normalize for matching but preserve the original source value in provenance. |
| City/state/ZIP | Augusta `CITY_ST_ZIP`; SAGIS municipality/ZIP fields | Do not infer outside the approved boundary. |
| Latitude/longitude | Source geometry or published coordinate fields | Record CRS and transformation method; retain no extra precision beyond product need. |
| Parcel link | Augusta/SAGIS `PIN` only if permission covers it | Optional; omit if address points are sufficient. |
| Property attributes | Property use and year built only when explicitly licensed and useful | Owner name, mailing address, sale price, and legal description are excluded by default. |
| Source label/version | Official source ID, item/service URL, item modified time, extraction time | Mandatory on every import batch. |

## Due-diligence request checklist

Written approval must answer all of these before any nonzero manifest can be executed:

1. May Pulsia/TrustMVS copy the records into a hosted, tenant-isolated commercial application for a three-user pilot?
2. May the application display individual addresses, parcel outlines/IDs, and any selected attributes to those users?
3. Are derived coordinates, normalized addresses, match keys, scores, route outputs, and screenshots permitted?
4. Are application backups, logs, test fixtures, and disaster-recovery copies permitted, and for how long?
5. May a processor/hosting provider handle the records on the licensee’s behalf?
6. What attribution, disclaimer, source-date, and deletion obligations apply?
7. May the data be retained after the pilot, and what must be deleted at termination?
8. What geographic subset, record cap, and update cadence are approved?

## Verification evidence

Primary-source content was retrieved through DeepAPI as required. Conclusions above rely on the official pages, official PDFs, and official ArcGIS REST/item metadata, not on third-party summaries.

- Augusta official pages and service metadata: DeepAPI request `0516572d-3d71-4bc6-b1bb-0fee3e70fd7f`.
- Augusta official ArcGIS item metadata and Liberty official ArcGIS web map details: `33899da4-b412-4c12-b6db-7f45055f2f92`.
- SAGIS official pages and service metadata: `93d1fbd3-e4ea-42c3-ab7e-87401afaca88` and `4f06c973-ef4a-45a2-924c-a5f5e2f88c13`.
- Bryan/Effingham/Liberty official-page discovery: `aa1b6056-d637-4985-b587-c981babff64a` and `4f06c973-ef4a-45a2-924c-a5f5e2f88c13`.
- Liberty official acquisition PDF: `6d25ce75-93ed-4ea2-b383-d22d20420941`.
- Liberty official license PDF: `75b3ce96-174d-45e3-805e-a2c7a17f824d`.
- Official-source deep-research traces: Augusta `dce76810-7234-4640-89bc-737b9e6623aa`; Savannah `2a7874fa-3853-40ac-84ca-278708b04b19`; boundary options `62d4c650-07d9-46fc-a07c-80eae2bea44f`.

All rights, item metadata, prices, and service capabilities are time-sensitive and must be reverified immediately before approval or execution.
