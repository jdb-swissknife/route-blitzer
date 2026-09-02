/**
 * County parcel adapter registry — the "open a state" engine's data source map.
 *
 * Each adapter describes one county ArcGIS parcel layer proven to work with
 * scripts/src/import-market.ts. Seeded from the two proven importers
 * (Hennepin MN via mn55331-zip-campaign.ts, Blair PA via
 * import-altoona-detached-residential.ts) plus Hillsborough FL (SWFWMD
 * statewide FDOR parcel service, verified 2026-09-02).
 *
 * To onboard a new county: add an entry here, dry-run, fix field names until
 * sample addresses look real. No engine changes should be needed.
 */

export interface CountyAdapterFieldMap {
  /** Parcel identifier attribute (required). */
  parcelId: string;
  /** Full situs address attribute, when the source has one field (Blair/Hillsborough). */
  address?: string;
  /** Composed address parts, when the source splits house number / street (Hennepin). */
  addressNumber?: string;
  addressNumberFraction?: string;
  streetName?: string;
  city?: string;
  /** Site ZIP attribute; required when zipFilterMode="attribute". */
  zip?: string;
  buildYear?: string;
  marketValue?: string;
  /** Attribute-based centroid (Hennepin LAT/LON). When absent the engine uses returnCentroid. */
  centroidLat?: string;
  centroidLng?: string;
}

export interface CountyAdapter {
  state: string;
  county: string;
  timezone: string;
  parcelLayerUrl: string;
  fields: CountyAdapterFieldMap;
  /** SQL where-fragment selecting single-family detached parcels. */
  singleFamilyFilter: string;
  /**
   * "attribute": filter parcels by a ZIP attribute in the where clause (fast,
   * exact match to source situs ZIP).
   * "spatial": intersect parcels with the Census ZCTA polygon (county layers
   * without a reliable ZIP attribute).
   */
  zipFilterMode: "attribute" | "spatial";
  /** ZIP attribute name for zipFilterMode="attribute" (e.g. ZIP_CD, SZIP). */
  zipAttribute?: string;
  parcelIdPrefix: string;
  sourceLabel: string;
  pageSize?: number;
  /** Drop parcels whose centroid falls outside the Census ZCTA polygon. */
  centroidInZip?: boolean;
  /** Deduplicate parcels sharing a normalized address, keeping the highest rank. */
  dedupeByAddress?: boolean;
  /** Rank attributes (descending magnitude weighting) for dedupeByAddress. */
  rankFields?: string[];
  /** Fallback market city label when --market-city is not passed. */
  defaultCity?: string;
}

const HENNEPIN: CountyAdapter = {
  state: "MN",
  county: "Hennepin",
  timezone: "America/Chicago",
  parcelLayerUrl: "https://gis.hennepin.us/arcgis/rest/services/HennepinData/LAND_PROPERTY/MapServer/1/query",
  fields: {
    parcelId: "PID",
    addressNumber: "HOUSE_NO",
    addressNumberFraction: "FRAC_HOUSE_NO",
    streetName: "STREET_NM",
    city: "MUNIC_NM",
    zip: "ZIP_CD",
    buildYear: "BUILD_YR",
    marketValue: "MKT_VAL_TOT",
    centroidLat: "LAT",
    centroidLng: "LON",
  },
  singleFamilyFilter: "FEATURECODE=501",
  zipFilterMode: "attribute",
  zipAttribute: "ZIP_CD",
  parcelIdPrefix: "HENN-",
  sourceLabel: "Hennepin County GIS LAND_PROPERTY CountyParcels FEATURECODE=501 202608",
  pageSize: 2000,
  // No address dedupe: the proven 55331 import (6,640 homes) ran without it;
  // keeping semantics identical so re-runs reproduce zero deltas.
  defaultCity: "Excelsior",
};

const BLAIR: CountyAdapter = {
  state: "PA",
  county: "Blair",
  timezone: "America/New_York",
  parcelLayerUrl: "https://gis.blaircountypa.gov/server/rest/services/CoB_Web/Parcels_Basic_External/FeatureServer/0/query",
  fields: {
    parcelId: "PAR_NUM",
    address: "SITUS_ADD",
    city: "SCITY",
    marketValue: "NEW_MV_BLDG",
  },
  singleFamilyFilter: "PROPERTY_TYPE='R' AND LAND_USE_CODE=1000",
  zipFilterMode: "spatial",
  parcelIdPrefix: "",
  sourceLabel: "Blair County GIS / Assessment CAMA-backed ParcelsBasicExternal 202606",
  pageSize: 5000,
  centroidInZip: true,
  dedupeByAddress: true,
  rankFields: ["LIVING_AREA_SQFT", "NEW_MV_BLDG", "DEED_AC"],
  defaultCity: "Altoona",
};

const HILLSBOROUGH: CountyAdapter = {
  state: "FL",
  county: "Hillsborough",
  timezone: "America/New_York",
  // SWFWMD-hosted Florida statewide parcel service (FDOR data), Hillsborough subset.
  // Verified 2026-09-02: PARUSECODE='001' (+ DORUSECODE=1) = single-family
  // residential; SITUSADD1/SCITY/SZIP/YRBLT_ACT/PARVAL populated; pagination OK.
  parcelLayerUrl: "https://www25.swfwmd.state.fl.us/arcgiswmis/rest/services/r27/LocationInfo/MapServer/71/query",
  fields: {
    parcelId: "FOLIONUM",
    address: "SITUSADD1",
    city: "SCITY",
    zip: "SZIP",
    buildYear: "YRBLT_ACT",
    marketValue: "PARVAL",
  },
  singleFamilyFilter: "UPPER(CNTYNAME)='HILLSBOROUGH' AND PARUSECODE='001' AND (NO_RES_UNITS=1 OR NO_RES_UNITS IS NULL)",
  zipFilterMode: "attribute",
  zipAttribute: "SZIP",
  parcelIdPrefix: "HILL-",
  sourceLabel: "SWFWMD/FDOR Statewide Parcels (r27 LocationInfo/71) Hillsborough PARUSECODE=001 202609",
  pageSize: 1000,
  dedupeByAddress: true,
  rankFields: ["TOT_LVG_AREA", "PARVAL"],
  defaultCity: "Tampa",
};

export const COUNTY_ADAPTERS: CountyAdapter[] = [HENNEPIN, BLAIR, HILLSBOROUGH];

/** Case-insensitive lookup; tolerates a trailing "County" on the CLI arg. */
export function findCountyAdapter(state: string, county: string): CountyAdapter | undefined {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+county$/, "");
  const stateMatch = state.trim().toUpperCase();
  return COUNTY_ADAPTERS.find(
    (adapter) => adapter.state === stateMatch && normalize(adapter.county) === normalize(county),
  );
}
