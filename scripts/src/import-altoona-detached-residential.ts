import { sql } from "drizzle-orm";
import { pool } from "@workspace/db";

const CENSUS_ZCTA_URL = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer/2/query";
const BLAIR_PARCEL_URL = "https://gis.blaircountypa.gov/server/rest/services/CoB_Web/Parcels_Basic_External/FeatureServer/0/query";
const CAMPAIGN_ID = 218;
const ZIP_NEIGHBORHOODS: Record<string, number> = { "16601": 304, "16602": 305 };
const PAGE_SIZE = 5000;
const SELECTION_RULE = "PROPERTY_TYPE='R' AND LAND_USE_CODE=1000";
const SOURCE_LABEL = "Blair County GIS / Assessment CAMA-backed ParcelsBasicExternal 202606";

interface ParcelFeature {
  attributes: {
    OBJECTID: number;
    PAR_NUM: string;
    SITUS_ADD: string | null;
    PROPERTY_TYPE: string | null;
    LAND_USE_CODE: number | null;
    LIVING_AREA_SQFT: number | null;
    NEW_MV_BLDG: number | null;
    DEED_AC: number | null;
  };
  geometry: { rings: number[][][] } | null;
  centroid?: { x: number; y: number } | null;
}

interface FeatureCollection {
  features: ParcelFeature[];
  exceededTransferLimit?: boolean;
  count?: number;
  error?: { message?: string };
}

function normalizeAddress(address: string): string {
  return address.trim().toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function pointInRing(point: [number, number], ring: number[][]): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x, y] = ring[index]!;
    const [previousX, previousY] = ring[previous]!;
    const intersects = ((y > point[1]) !== (previousY > point[1]))
      && point[0] < ((previousX - x) * (point[1] - y)) / (previousY - y) + x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(point: [number, number], polygon: number[][][]): boolean {
  if (!polygon[0] || !pointInRing(point, polygon[0])) return false;
  return !polygon.slice(1).some((hole) => pointInRing(point, hole));
}

async function fetchJson<T>(url: string, params: Record<string, string>, post = false): Promise<T> {
  const response = await fetch(
    post ? url : `${url}?${new URLSearchParams(params)}`,
    post
      ? {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(params).toString(),
        }
      : undefined,
  );
  const responseText = await response.text();
  let body: T & { error?: { message?: string } };
  try {
    body = JSON.parse(responseText) as T & { error?: { message?: string } };
  } catch {
    throw new Error(`${response.status} ${response.statusText}: non-JSON response from ${url}`);
  }
  if (!response.ok || body.error) {
    throw new Error(`${response.status} ${body.error?.message ?? response.statusText}`);
  }
  return body;
}

async function getZipPolygons(): Promise<Record<string, number[][][]>> {
  const body = await fetchJson<{ features: Array<{ properties: { ZCTA5: string }; geometry: { type: string; coordinates: number[][][] } }> }>(
    CENSUS_ZCTA_URL,
    {
      where: "ZCTA5 IN ('16601','16602')",
      outFields: "ZCTA5",
      returnGeometry: "true",
      outSR: "4326",
      f: "geojson",
    },
  );
  const polygons: Record<string, number[][][]> = {};
  for (const feature of body.features) {
    if (feature.geometry.type !== "Polygon") throw new Error(`Unexpected ZIP geometry type: ${feature.geometry.type}`);
    polygons[feature.properties.ZCTA5] = feature.geometry.coordinates;
  }
  for (const zip of Object.keys(ZIP_NEIGHBORHOODS)) {
    if (!polygons[zip]) throw new Error(`ZIP boundary missing from Census source: ${zip}`);
  }
  return polygons;
}

async function countSourceRows(zipPolygon: number[][][]): Promise<number> {
  const body = await fetchJson<{ count: number }>(BLAIR_PARCEL_URL, {
    where: SELECTION_RULE,
    geometry: JSON.stringify({ rings: zipPolygon }),
    geometryType: "esriGeometryPolygon",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    returnGeometry: "false",
    returnCountOnly: "true",
    f: "json",
  }, true);
  return body.count;
}

async function fetchParcels(zip: string, zipPolygon: number[][][]): Promise<ParcelFeature[]> {
  const expected = await countSourceRows(zipPolygon);
  const all: ParcelFeature[] = [];
  let lastObjectId = 0;
  while (all.length < expected) {
    const body = await fetchJson<FeatureCollection>(BLAIR_PARCEL_URL, {
      where: `${SELECTION_RULE} AND OBJECTID > ${lastObjectId}`,
      geometry: JSON.stringify({ rings: zipPolygon }),
      geometryType: "esriGeometryPolygon",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: "OBJECTID,PAR_NUM,SITUS_ADD,PROPERTY_TYPE,LAND_USE_CODE,LIVING_AREA_SQFT,NEW_MV_BLDG,DEED_AC",
      returnGeometry: "true",
      returnCentroid: "true",
      outSR: "4326",
      resultRecordCount: String(PAGE_SIZE),
      orderByFields: "OBJECTID ASC",
      f: "json",
    }, true);
    all.push(...body.features);
    if (body.features.length === 0) break;
    const nextObjectIds = body.features.map((feature) => feature.attributes.OBJECTID).filter(Number.isFinite);
    const nextLastObjectId = Math.max(...nextObjectIds);
    if (nextLastObjectId <= lastObjectId) throw new Error(`${zip}: source pagination did not advance past OBJECTID ${lastObjectId}`);
    lastObjectId = nextLastObjectId;
    if (!body.exceededTransferLimit) break;
  }
  const byParcel = new Map<string, ParcelFeature>();
  for (const feature of all) {
    const parcelId = feature.attributes.PAR_NUM?.trim();
    if (parcelId) byParcel.set(parcelId, feature);
  }
  if (byParcel.size !== expected) {
    throw new Error(`${zip}: source count ${expected} but unique parcel records fetched ${byParcel.size}`);
  }
  const centroidInZip = [...byParcel.values()].filter((feature) =>
    feature.centroid ? pointInPolygon([feature.centroid.x, feature.centroid.y], zipPolygon) : false,
  );
  const uniqueHomes = new Map<string, ParcelFeature>();
  for (const feature of centroidInZip) {
    const address = normalizeAddress(feature.attributes.SITUS_ADD ?? "");
    const current = uniqueHomes.get(address);
    if (!current || featureRank(feature) > featureRank(current)) uniqueHomes.set(address, feature);
  }
  console.log(`${zip}: official source intersects=${expected}, fetched=${all.length}, unique parcels=${byParcel.size}, centroid-in-ZIP parcels=${centroidInZip.length}, unique situs homes=${uniqueHomes.size}`);
  return [...uniqueHomes.values()];
}

function featureRank(feature: ParcelFeature): number {
  return (feature.attributes.LIVING_AREA_SQFT ?? 0) * 1_000_000
    + (feature.attributes.NEW_MV_BLDG ?? 0) * 100
    + (feature.attributes.DEED_AC ?? 0);
}

function validateFeatures(zip: string, features: ParcelFeature[]): void {
  const missingAddress = features.filter((feature) => !feature.attributes.SITUS_ADD?.trim());
  const missingGeometry = features.filter((feature) => !feature.geometry?.rings?.length || !feature.centroid || !Number.isFinite(feature.centroid.x) || !Number.isFinite(feature.centroid.y));
  const duplicateAddresses = new Map<string, number>();
  for (const feature of features) {
    const address = normalizeAddress(feature.attributes.SITUS_ADD ?? "");
    duplicateAddresses.set(address, (duplicateAddresses.get(address) ?? 0) + 1);
  }
  const duplicateAddressEntries = [...duplicateAddresses.entries()].filter(([, count]) => count > 1);
  const duplicateAddressCount = duplicateAddressEntries.length;
  console.log(`${zip}: missing situs addresses=${missingAddress.length}, missing geometry/centroid=${missingGeometry.length}, duplicate normalized addresses=${duplicateAddressCount}`);
  if (duplicateAddressCount) {
    const duplicateSet = new Set(duplicateAddressEntries.map(([address]) => address));
    console.log(`${zip}: duplicate address samples=`, features.filter((feature) => duplicateSet.has(normalizeAddress(feature.attributes.SITUS_ADD ?? ""))).slice(0, 12).map((feature) => `${feature.attributes.SITUS_ADD} [${feature.attributes.PAR_NUM}]`).join("; "));
  }
  if (missingAddress.length || missingGeometry.length) throw new Error(`${zip}: cannot safely import target records without official address, boundary, and centroid`);
}

async function dryRun(): Promise<void> {
  const polygons = await getZipPolygons();
  let total = 0;
  for (const zip of Object.keys(ZIP_NEIGHBORHOODS)) {
    const features = await fetchParcels(zip, polygons[zip]!);
    validateFeatures(zip, features);
    total += features.length;
  }
  console.log(`Total detached-residential campaign targets available=${total}`);
}

async function applyImport(): Promise<void> {
  const polygons = await getZipPolygons();
  const records: Array<{
    zip: string;
    neighborhoodId: number;
    parcelId: string;
    address: string;
    normalizedAddress: string;
    latitude: number;
    longitude: number;
    boundary: number[][][];
  }> = [];
  for (const zip of Object.keys(ZIP_NEIGHBORHOODS)) {
    const features = await fetchParcels(zip, polygons[zip]!);
    validateFeatures(zip, features);
    for (const feature of features) {
      records.push({
        zip,
        neighborhoodId: ZIP_NEIGHBORHOODS[zip]!,
        parcelId: feature.attributes.PAR_NUM.trim(),
        address: feature.attributes.SITUS_ADD!.trim(),
        normalizedAddress: normalizeAddress(feature.attributes.SITUS_ADD!),
        latitude: feature.centroid!.y,
        longitude: feature.centroid!.x,
        boundary: feature.geometry!.rings,
      });
    }
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const duplicateCleanup = await client.query(
      `DELETE FROM homes duplicate
       USING homes keeper
       WHERE duplicate.blitz_campaign_id=$1
         AND keeper.blitz_campaign_id=$1
         AND duplicate.parcel_id IS NOT NULL
         AND duplicate.parcel_id=keeper.parcel_id
         AND duplicate.id>keeper.id
         AND NOT EXISTS (SELECT 1 FROM home_visits v WHERE v.home_id=duplicate.id)
         AND NOT EXISTS (SELECT 1 FROM home_tasks t WHERE t.home_id=duplicate.id)`,
      [CAMPAIGN_ID],
    );
    const remainingDuplicateParcels = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM (
         SELECT parcel_id FROM homes WHERE blitz_campaign_id=$1 AND parcel_id IS NOT NULL
         GROUP BY parcel_id HAVING COUNT(*)>1
       ) duplicate_groups`,
      [CAMPAIGN_ID],
    );
    if (Number(remainingDuplicateParcels.rows[0]?.count ?? 0) > 0) {
      throw new Error("Campaign 218 still has duplicate parcel identities with protected history; import stopped safely");
    }
    console.log(`Removed duplicate campaign parcel rows without visit/task history=${duplicateCleanup.rowCount ?? 0}`);
    const staleCleanup = await client.query(
      `DELETE FROM homes
       WHERE blitz_campaign_id=$1
         AND parcel_id IS NOT NULL
         AND parcel_id <> ALL($2::text[])
         AND NOT EXISTS (SELECT 1 FROM home_visits v WHERE v.home_id=homes.id)
         AND NOT EXISTS (SELECT 1 FROM home_tasks t WHERE t.home_id=homes.id)`,
      [CAMPAIGN_ID, records.map((record) => record.parcelId)],
    );
    console.log(`Removed stale campaign parcel rows without visit/task history=${staleCleanup.rowCount ?? 0}`);
    const existingHomes = await client.query<{ id: number; parcel_id: string | null }>(
      `SELECT id,parcel_id FROM homes WHERE blitz_campaign_id=$1`,
      [CAMPAIGN_ID],
    );
    const existingByParcel = new Map(
      existingHomes.rows.filter((row) => row.parcel_id).map((row) => [row.parcel_id!, row.id]),
    );
    for (const record of records) {
      const existingId = existingByParcel.get(record.parcelId);
      if (existingId !== undefined) {
        await client.query(
          `UPDATE homes SET
             neighborhood_id=$1, parcel_boundary=$2, external_home_key=$3,
             display_address=$4, normalized_address=$5, latitude=$6, longitude=$7,
             product_context=COALESCE(product_context,'solar'), notes_summary=$8, updated_at=now()
           WHERE id=$9 AND blitz_campaign_id=$10`,
          [record.neighborhoodId, JSON.stringify(record.boundary), record.parcelId, record.address, record.normalizedAddress, record.latitude, record.longitude, `Official source: ${SOURCE_LABEL}; selection rule: ${SELECTION_RULE}; ZIP: ${record.zip}.`, existingId, CAMPAIGN_ID],
        );
        continue;
      }
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO homes (
          neighborhood_id, blitz_campaign_id, parcel_id, parcel_boundary,
          external_home_key, display_address, normalized_address,
          latitude, longitude, current_status, product_context, notes_summary,
          suppressed_reason, updated_at
        ) VALUES ($1,$2,$3,$4,$3,$5,$6,$7,$8,'unreviewed','solar',$9,NULL,now())
        ON CONFLICT (neighborhood_id, normalized_address) DO UPDATE SET
          blitz_campaign_id=EXCLUDED.blitz_campaign_id,
          parcel_id=EXCLUDED.parcel_id,
          parcel_boundary=EXCLUDED.parcel_boundary,
          external_home_key=EXCLUDED.external_home_key,
          display_address=EXCLUDED.display_address,
          latitude=EXCLUDED.latitude,
          longitude=EXCLUDED.longitude,
          product_context=COALESCE(homes.product_context, EXCLUDED.product_context),
          notes_summary=EXCLUDED.notes_summary,
          updated_at=now()
        WHERE homes.blitz_campaign_id IS NULL OR homes.blitz_campaign_id=$2
        RETURNING id`,
        [record.neighborhoodId, CAMPAIGN_ID, record.parcelId, JSON.stringify(record.boundary), record.address, record.normalizedAddress, record.latitude, record.longitude, `Official source: ${SOURCE_LABEL}; selection rule: ${SELECTION_RULE}; ZIP: ${record.zip}.`],
      );
      if (inserted.rows[0]) existingByParcel.set(record.parcelId, inserted.rows[0].id);
    }
    await client.query(
      `UPDATE homes SET current_status='unreviewed', current_status_updated_at=now(), updated_at=now()
       WHERE blitz_campaign_id=$1 AND last_visited_at IS NULL AND status_override IS NULL`,
      [CAMPAIGN_ID],
    );
    await client.query("COMMIT");
    console.log(`Applied ${records.length} detached-residential campaign records to campaign ${CAMPAIGN_ID}.`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const shouldApply = process.argv.includes("--apply");
const run = shouldApply ? applyImport() : dryRun();
run.catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(() => pool.end());
