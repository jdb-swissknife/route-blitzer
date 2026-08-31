/**
 * MN 55331 (Excelsior / Deephaven / Greenwood area, Hennepin County) ZIP campaign.
 *
 * Pattern follows scripts/src/import-altoona-detached-residential.ts:
 * - Census TIGERweb ZCTA polygon for 55331
 * - Hennepin County LAND_PROPERTY/MapServer/1 "County Parcels",
 *   FEATURECODE=501 (single-family detached), ZIP_CD='55331'
 * - homes rows with parcel boundaries + centroid coordinates
 * - campaign + neighborhood + target + product/member wiring copied from
 *   the proven Altoona field-test campaign (218)
 *
 * Run modes:
 *   tsx ./src/mn55331-zip-campaign.ts           (dry run: fetch + validate only)
 *   tsx ./src/mn55331-zip-campaign.ts --apply   (create campaign + import homes)
 *   ... --apply --campaign-id N                  (import into existing campaign)
 *
 * DATABASE_URL must point at route_blitzer_blitz_test (guarded).
 */
import { sql } from "drizzle-orm";
import { pool } from "@workspace/db";

const CENSUS_ZCTA_URL = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer/2/query";
const HENNEPIN_PARCEL_URL = "https://gis.hennepin.us/arcgis/rest/services/HennepinData/LAND_PROPERTY/MapServer/1/query";
const ZIP = "55331";
const PAGE_SIZE = 2000;
const SELECTION_RULE = `ZIP_CD='55331' AND FEATURECODE=501`;
const SOURCE_LABEL = "Hennepin County GIS LAND_PROPERTY CountyParcels FEATURECODE=501 202608";
const TEMPLATE_CAMPAIGN_ID = 218; // Altoona field test — proven operational campaign shape

function getArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function normalizeAddress(address: string): string {
  return address.trim().toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

interface ParcelFeature {
  attributes: {
    OBJECTID: number;
    PID: string;
    FEATURECODE: number;
    HOUSE_NO: number | null;
    FRAC_HOUSE_NO: string | null;
    STREET_NM: string | null;
    MUNIC_NM: string | null;
    ZIP_CD: string | null;
    BUILD_YR: string | null;
    MKT_VAL_TOT: number | null;
    LAT: number | null;
    LON: number | null;
  };
  geometry: { rings: number[][][] } | null;
}

interface FeatureCollection {
  features: ParcelFeature[];
  exceededTransferLimit?: boolean;
  error?: { message?: string };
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

async function getZipPolygon(): Promise<number[][][]> {
  const body = await fetchJson<{ features: Array<{ properties: { ZCTA5: string }; geometry: { type: string; coordinates: number[][][] } }> }>(
    CENSUS_ZCTA_URL,
    {
      where: `ZCTA5 IN ('${ZIP}')`,
      outFields: "ZCTA5",
      returnGeometry: "true",
      outSR: "4326",
      f: "geojson",
    },
  );
  const feature = body.features.find((f) => f.properties.ZCTA5 === ZIP);
  if (!feature) throw new Error(`ZIP boundary missing from Census source: ${ZIP}`);
  if (feature.geometry.type !== "Polygon") throw new Error(`Unexpected ZIP geometry type: ${feature.geometry.type}`);
  return feature.geometry.coordinates;
}

async function countSourceRows(): Promise<number> {
  const body = await fetchJson<{ count: number }>(HENNEPIN_PARCEL_URL, {
    where: SELECTION_RULE,
    returnCountOnly: "true",
    f: "json",
  });
  return body.count;
}

function formatStreetAddress(feature: ParcelFeature): string | null {
  const houseNo = feature.attributes.HOUSE_NO;
  const frac = feature.attributes.FRAC_HOUSE_NO?.trim() || "";
  const street = feature.attributes.STREET_NM?.trim();
  if (!houseNo || !street) return null;
  return `${houseNo}${frac ? ` ${frac}` : ""} ${street}`.replace(/\s+/g, " ").trim();
}

async function fetchParcels(): Promise<ParcelFeature[]> {
  const expected = await countSourceRows();
  const all: ParcelFeature[] = [];
  let lastObjectId = 0;
  while (all.length < expected) {
    const body = await fetchJson<FeatureCollection>(HENNEPIN_PARCEL_URL, {
      where: `${SELECTION_RULE} AND OBJECTID > ${lastObjectId}`,
      outFields: "OBJECTID,PID,FEATURECODE,HOUSE_NO,FRAC_HOUSE_NO,STREET_NM,MUNIC_NM,ZIP_CD,BUILD_YR,MKT_VAL_TOT,LAT,LON",
      returnGeometry: "true",
      outSR: "4326",
      resultRecordCount: String(PAGE_SIZE),
      orderByFields: "OBJECTID ASC",
      f: "json",
    }, true);
    all.push(...body.features);
    if (body.features.length === 0) break;
    const nextObjectIds = body.features.map((f) => f.attributes.OBJECTID).filter(Number.isFinite);
    const nextLastObjectId = Math.max(...nextObjectIds);
    if (nextLastObjectId <= lastObjectId) throw new Error("source pagination did not advance");
    lastObjectId = nextLastObjectId;
    if (!body.exceededTransferLimit) break;
    console.log(`fetched ${all.length}/${expected}...`);
  }
  return all;
}

function validate(features: ParcelFeature[]): ParcelFeature[] {
  const usable = features.filter((f) => {
    const address = formatStreetAddress(f);
    return Boolean(address && f.geometry?.rings?.length && f.attributes.LAT != null && f.attributes.LON != null);
  });
  const noAddress = features.length - usable.length;
  console.log(`${ZIP}: fetched=${features.length}, usable (address+geometry+latlon)=${usable.length}, unusable=${noAddress}`);
  if (usable.length === 0) throw new Error("no usable parcels");
  return usable;
}

async function main(): Promise<void> {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required");
  // Accept both URL forms and the unix-socket form
  // "postgresql://root@/route_blitzer_blitz_test?host=/var/run/postgresql"
  // (new URL() rejects the empty-host socket form).
  const socketMatch = rawUrl.match(/^postgres(?:ql)?:\/\/[^@]*@\/([^?]+)\?host=([^&]+)/);
  const isLocal: boolean = socketMatch
    ? socketMatch[2] === "/var/run/postgresql"
    : ["localhost", "127.0.0.1", "::1"].includes(new URL(rawUrl).hostname);
  const dbName: string = socketMatch
    ? socketMatch[1]
    : new URL(rawUrl).pathname.replace(/^\//, "");
  if (!isLocal) throw new Error("local postgres required");
  if (dbName !== "route_blitzer_blitz_test") throw new Error(`guard: DATABASE_URL must target route_blitzer_blitz_test (got ${dbName})`);

  const shouldApply = process.argv.includes("--apply");
  const existingCampaignId = getArg("--campaign-id");

  console.log(`dry-run=${!shouldApply}, campaign-id override=${existingCampaignId ?? "none"}`);
  const polygon = await getZipPolygon();
  console.log(`ZCTA polygon rings=${polygon.length}, outer ring points=${polygon[0]?.length ?? 0}`);

  const features = validate(await fetchParcels());

  // Aggregate stats for the neighborhood row
  const centroidLat = features.reduce((sum, f) => sum + (f.attributes.LAT ?? 0), 0) / features.length;
  const centroidLng = features.reduce((sum, f) => sum + (f.attributes.LON ?? 0), 0) / features.length;
  const buildYears = features.map((f) => Number(f.attributes.BUILD_YR)).filter((y) => Number.isFinite(y) && y > 1700).sort((a, b) => a - b);
  const values = features.map((f) => f.attributes.MKT_VAL_TOT ?? 0).filter((v) => v > 0).sort((a, b) => a - b);
  const median = (arr: number[]) => (arr.length ? arr[Math.floor(arr.length / 2)] : null);
  console.log(`centroid=(${centroidLat.toFixed(5)}, ${centroidLng.toFixed(5)}), n=${features.length}`);
  console.log(`build years: median=${median(buildYears)}, range=${buildYears[0]}–${buildYears[buildYears.length - 1]}`);
  console.log(`market value: median=$${median(values)?.toLocaleString()}`);

  if (!shouldApply) {
    console.log("dry run complete; re-run with --apply to create the campaign");
    await pool.end();
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let campaignId: number;
    if (existingCampaignId) {
      campaignId = Number(existingCampaignId);
      const existing = await client.query<{ name: string }>("select name from blitz_campaigns where id=$1", [campaignId]);
      if (!existing.rows[0]) throw new Error(`campaign ${campaignId} not found`);
      console.log(`importing into existing campaign ${campaignId} (${existing.rows[0].name})`);
    } else {
      // Clone campaign shape from the proven Altoona template
      const slug = `mn-55331-field-test-${new Date().toISOString().slice(0, 10)}`;
      // NOTE: partial unique index allows only ONE active campaign per workspace.
      // 218 (Altoona) currently holds the slot; create this one as 'paused' so
      // it can be activated by pausing 218 (both remain intact/resumable).
      const inserted = await client.query<{ id: number }>(
        `insert into blitz_campaigns (workspace_id, team_id, market_slug, name, slug, objective, status, timezone, start_date, end_date, settings, created_by_user_id)
         select workspace_id, team_id, 'mn-excelsior-field-test', 'MN 55331 Excelsior Field Test', $1,
                'Owner-driven visit logging in Excelsior MN (ZIP 55331); no territory scoring or market evaluation.',
                'paused', 'America/Chicago', CURRENT_DATE, CURRENT_DATE + interval '30 days', settings, created_by_user_id
         from blitz_campaigns where id=$2 returning id`,
        [slug, TEMPLATE_CAMPAIGN_ID],
      );
      campaignId = inserted.rows[0]!.id;
      // products + members copied from template
      await client.query(
        `insert into blitz_campaign_products (blitz_campaign_id, product_id, role, weight, score_profile_key)
         select $1, product_id, role, weight, score_profile_key from blitz_campaign_products where blitz_campaign_id=$2`,
        [campaignId, TEMPLATE_CAMPAIGN_ID],
      );
      await client.query(
        `insert into blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
         select $1, team_membership_id, campaign_role, participation_status from blitz_campaign_members where blitz_campaign_id=$2 and removed_at is null
         on conflict do nothing`,
        [campaignId, TEMPLATE_CAMPAIGN_ID],
      );
      console.log(`created campaign ${campaignId} (slug ${slug}) with products+members from template ${TEMPLATE_CAMPAIGN_ID}`);
    }

    // Neighborhood (table has no campaign column; look up by zip only)
    const existingNbhd = await client.query<{ id: number }>(
      "select id from neighborhoods where zip=$1 order by id limit 1",
      [ZIP],
    );
    let neighborhoodId: number;
    const nbhdRow = existingNbhd.rows[0];
    if (nbhdRow) {
      neighborhoodId = nbhdRow.id;
      console.log(`reusing neighborhood ${neighborhoodId}`);
    } else {
      const insertedNbhd = await client.query<{ id: number }>(
        `insert into neighborhoods (name, city, zip, county, start_address, latitude, longitude, knock_score, score_tier, score_breakdown, notes)
         values ('Excelsior operational map — ZIP 55331', 'Excelsior', $1, 'Hennepin', '500 Water St, Excelsior, MN 55331', $2, $3, 0, 'skip', $4,
                 'MN 55331 owner field test; single-family detached parcels from Hennepin County GIS; delete or archive after testing.')
         returning id`,
        [ZIP, centroidLat, centroidLng, JSON.stringify({ synthetic: false, sourceLabel: SOURCE_LABEL, parcelCount: features.length, medianBuildYear: median(buildYears), medianMarketValue: median(values) })],
      );
      neighborhoodId = insertedNbhd.rows[0]!.id;
      console.log(`created neighborhood ${neighborhoodId}`);
    }

    // Campaign target link
    await client.query(
      `insert into blitz_campaign_targets (blitz_campaign_id, neighborhood_id, status, combined_score, score_tier)
       values ($1, $2, 'selected', 50, 'B')
       on conflict do nothing`,
      [campaignId, neighborhoodId],
    );

    // Homes
    let insertedHomes = 0;
    let updatedHomes = 0;
    const existingHomes = await client.query<{ id: number; parcel_id: string | null }>(
      "select id, parcel_id from homes where blitz_campaign_id=$1", [campaignId],
    );
    const byParcel = new Map(existingHomes.rows.filter((r) => r.parcel_id).map((r) => [r.parcel_id!, r.id]));
    for (const f of features) {
      const address = formatStreetAddress(f)!;
      const normalized = normalizeAddress(address);
      const parcelId = `HENN-${f.attributes.PID.trim()}`;
      const rings = f.geometry!.rings!;
      const existingId = byParcel.get(parcelId);
      if (existingId) {
        await client.query(
          `update homes set neighborhood_id=$1, parcel_boundary=$2, display_address=$3, normalized_address=$4,
             latitude=$5, longitude=$6, notes_summary=$7, updated_at=now()
           where id=$8 and blitz_campaign_id=$9`,
          [neighborhoodId, JSON.stringify(rings), address, normalized, f.attributes.LAT, f.attributes.LON,
           `Official source: ${SOURCE_LABEL}; FEATURECODE=501 single-family detached; build year ${f.attributes.BUILD_YR ?? "?"}; market value $${f.attributes.MKT_VAL_TOT ?? "?"}.`,
           existingId, campaignId],
        );
        updatedHomes++;
        continue;
      }
      const insertedHome = await client.query<{ id: number }>(
        `insert into homes (neighborhood_id, blitz_campaign_id, parcel_id, parcel_boundary, external_home_key,
           display_address, normalized_address, latitude, longitude, current_status, product_context, notes_summary, updated_at)
         values ($1,$2,$3,$4,$3,$5,$6,$7,$8,'unreviewed','solar',$9,now())
         on conflict (neighborhood_id, normalized_address) do update set
           blitz_campaign_id=excluded.blitz_campaign_id, parcel_id=excluded.parcel_id,
           parcel_boundary=excluded.parcel_boundary, latitude=excluded.latitude, longitude=excluded.longitude,
           updated_at=now()
         returning id`,
        [neighborhoodId, campaignId, parcelId, JSON.stringify(rings), address, normalized,
         f.attributes.LAT, f.attributes.LON,
         `Official source: ${SOURCE_LABEL}; build year ${f.attributes.BUILD_YR ?? "?"}; market value $${f.attributes.MKT_VAL_TOT ?? "?"}.`],
      );
      if (insertedHome.rows[0]) {
        byParcel.set(parcelId, insertedHome.rows[0].id);
        insertedHomes++;
      }
    }

    await client.query("COMMIT");
    console.log(`DONE: campaign=${campaignId}, neighborhood=${neighborhoodId}, homes inserted=${insertedHomes}, updated=${updatedHomes}`);
    console.log(`campaign id for URL: ${campaignId}`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
