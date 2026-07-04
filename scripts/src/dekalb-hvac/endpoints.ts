/**
 * Constants for the DeKalb HVAC permit ingestor.
 * Verified against the public DeKalb ArcGIS REST service on 2026-07-02.
 */

export const PERMITS_SERVICE_URL =
  "https://dcgis.dekalbcountyga.gov/mapping/rest/services/Building_Permit_Applications/FeatureServer/0/query";

/**
 * Default HVAC/mechanical workType codes from DeKalb Hansen permit feed.
 * M-RAC = Residential Air Conditioning, M-RHT = Residential Heating System,
 * M-R+ = Residential General Combination (often used by HVAC contractors for full HVAC swaps),
 * M-VENT = Venting System.
 */
export const HVAC_WORK_TYPES = ["M-RAC", "M-RHT", "M-R+", "M-VENT"] as const;

/**
 * Words that identify an HVAC/mechanical replacement even when workType
 * is generic (D-ALT, D-REP etc.). Used as a backup filter on comments
 * + WorkTypeDescription.
 */
export const HVAC_KEYWORDS = [
  "HVAC",
  "HEAT PUMP",
  "AIR HANDLER",
  "CONDENSER",
  "FURNACE",
  "AC",
  "A/C",
  "AIR CONDITION",
  "DUCTWORK",
  "MINI SPLIT",
] as const;

export const DEFAULT_ZIPS = ["30087", "30084", "30021", "30039"] as const;

export const DEFAULT_PAGE_SIZE = 2000;

export const PERMIT_FIELDS = [
  "OBJECTID",
  "workType",
  "WorkTypeDescription",
  "comments",
  "location",
  "locationLine1",
  "issuedDateTime",
  "finalizedDateTime",
  "applicationDateTime",
  "applicationNumber",
  "primaryContactName",
  "declaredValuation",
  "occupancyType",
  "OccupancyTypeDescription",
  "processState",
  "status",
  "statusDescription",
] as const;

export const TARGET_OCCUPANCY = "Single Family Detached";
