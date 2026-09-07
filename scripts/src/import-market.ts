/**
 * import-market.ts — the repeatable "open a state" parcel importer.
 *
 * Generalizes the two proven per-market scripts (mn55331-zip-campaign.ts for
 * Hennepin MN, import-altoona-detached-residential.ts for Blair PA) into one
 * CLI driven by the county adapter registry in market-adapters.ts.
 *
 * Flow per ZIP:
 *   1. Census TIGERweb ZCTA polygon (boundary sanity check for every mode).
 *   2. County parcel query (attribute ZIP filter or spatial intersect).
 *   3. Validate: address + geometry + centroid present; report duplicates.
 *   4. Dry-run (default): counts, dedupe stats, sample rows, idempotency
 *      check vs existing DB rows. Applies nothing.
 *   5. --apply (transactional): campaign (new or --campaign-id), one
 *      neighborhood per ZIP, homes upserted by parcel id with
 *      normalized-address fallback; re-runs must produce zero duplicates.
 *
 * CLI:
 *   pnpm import:market --state MN --county Hennepin --zip 55331
 *   pnpm import:market --state FL --county Hillsborough --zip 33647 --new "Tampa FL 33647 Field Test" --apply
 *   pnpm import:market --state MN --county Hennepin --zip 55331 --campaign-id 242 --apply
 *
 * DATABASE_URL must point at route_blitzer_blitz_test on the local unix
 * socket (guarded, same rule as the proven scripts).
 */
import { pool } from "@workspace/db";
import { COUNTY_ADAPTERS, findCountyAdapter, type CountyAdapter } from "./market-adapters";

const CENSUS_ZCTA_URL = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer/2/query";
const TEMPLATE_CAMPAIGN_ID = 242; // MN 55331 Excelsior Field Test — proven operational shape (HVAC offer + solar targeting)

interface CliArgs {
  state: string;
  county: string;
  zips: string[];
  campaignId?: number;
  newCampaignName?: string;
  marketCity?: string;
  apply: boolean;
}

function parseArgs(): CliArgs {
  const get = (name: string): string | undefined => {
    const index = process.argv.indexOf(name);
    const value = index >= 0 ? process.argv[index + 1] : undefined;
    return value && !value.startsWith("--") ? value : undefined;
  };
  const getAll = (name: string): string[] => {
    const values: string[] = [];
    for (let i = 0; i < process.argv.length; i++) {
      if (process.argv[i] === name) {
        const v = process.argv[i + 1];
        if (v && !v.startsWith("--")) values.push(v);
      }
    }
    return values;
  };
  const state = get("--state");
  const county = get("--county");
  const zips = getAll("--zip");
  if (!state || !county || zips.length === 0) {
    throw new Error('usage: import-market --state XX --county Name --zip 55331 [--zip 55332 ...] [--campaign-id N | --new "Name"] [--market-city City] [--apply]');
  }
  for (const zip of zips) {
    if (!/^\d{5}$/.test(zip)) throw new Error(`invalid ZIP: ${zip} (expect 5 digits)`);
  }
  const campaignId = get("--campaign-id");
  const newName = get("--new");
  if (campaignId && newName) throw new Error("--campaign-id and --new are mutually exclusive");
  return {
    state,
    county,
    zips,
    campaignId: campaignId ? Number(campaignId) : undefined,
    newCampaignName: newName,
    marketCity: get("--market-city"),
    apply: process.argv.includes("--apply"),
  };
}

function normalizeAddress(address: string): string {
  return address.trim().toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

interface RawFeature {
  attributes: Record<string, unknown>;
  geometry: { rings: number[][][] } | null;
  centroid?: { x: number; y: number } | null;
}

interface PreparedParcel {
  parcelId: string;
  address: string;
  normalizedAddress: string;
  city: string;
  zip: string;
  buildYear: number | null;
  marketValue: number | null;
  latitude: number;
  longitude: number;
  rings: number[][][];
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

async function getZipPolygon(zip: string): Promise<number[][][]> {
  const body = await fetchJson<{ features: Array<{ properties: { ZCTA5: string }; geometry: { type: string; coordinates: number[][][] } }> }>(
    CENSUS_ZCTA_URL,
    {
      where: `ZCTA5 IN ('${zip}')`,
      outFields: "ZCTA5",
      returnGeometry: "true",
      outSR: "4326",
      f: "geojson",
    },
  );
  const feature = body.features.find((f) => f.properties.ZCTA5 === zip);
  if (!feature) throw new Error(`ZIP boundary missing from Census source: ${zip}`);
  if (feature.geometry.type !== "Polygon") throw new Error(`Unexpected ZIP geometry type for ${zip}: ${feature.geometry.type}`);
  return feature.geometry.coordinates;
}

function featureAddress(adapter: CountyAdapter, attrs: Record<string, unknown>): string | null {
  if (adapter.fields.address) {
    const address = String(attrs[adapter.fields.address] ?? "").trim();
    return address || null;
  }
  const houseNo = Number(attrs[adapter.fields.addressNumber ?? ""] ?? NaN);
  const frac = String(attrs[adapter.fields.addressNumberFraction ?? ""] ?? "").trim();
  const street = String(attrs[adapter.fields.streetName ?? ""] ?? "").trim();
  if (!Number.isFinite(houseNo) || houseNo <= 0 || !street) return null;
  return `${houseNo}${frac ? ` ${frac}` : ""} ${street}`.replace(/\s+/g, " ").trim();
}

function featureRank(adapter: CountyAdapter, attrs: Record<string, unknown>): number {
  let rank = 0;
  const weights = [1_000_000, 100, 1];
  (adapter.rankFields ?? []).forEach((field, index) => {
    const value = Number(attrs[field] ?? 0);
    if (Number.isFinite(value)) rank += value * (weights[index] ?? 1);
  });
  return rank;
}

function outFieldsList(adapter: CountyAdapter): string {
  const names = new Set<string>(["OBJECTID"]);
  for (const value of Object.values(adapter.fields)) {
    if (value) names.add(value);
  }
  if (adapter.zipAttribute) names.add(adapter.zipAttribute);
  for (const field of adapter.rankFields ?? []) names.add(field);
  return [...names].join(",");
}

interface CountResponse { count: number }
interface FeatureResponse { features: RawFeature[]; exceededTransferLimit?: boolean }

async function queryLayer(
  adapter: CountyAdapter,
  extraParams: Record<string, string>,
): Promise<Record<string, unknown>> {
  return fetchJson(adapter.parcelLayerUrl, { where: adapter.singleFamilyFilter, ...extraParams, f: "json" }, true);
}

async function countSourceRows(adapter: CountyAdapter, zip: string, zipPolygon: number[][][]): Promise<number> {
  if (adapter.zipFilterMode === "attribute") {
    const body = await queryLayer(adapter, {
      where: `${adapter.singleFamilyFilter} AND ${adapter.zipAttribute}='${zip}'`,
      returnCountOnly: "true",
    });
    return (body as unknown as CountResponse).count;
  }
  const body = await queryLayer(adapter, {
    geometry: JSON.stringify({ rings: zipPolygon }),
    geometryType: "esriGeometryPolygon",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    returnCountOnly: "true",
  });
  return (body as unknown as CountResponse).count;
}

interface FetchStats {
  zip: string;
  sourceCount: number;
  fetched: number;
  withAddress: number;
  withGeometry: number;
  withCentroid: number;
  droppedCentroidOutside: number;
  droppedDuplicateAddress: number;
  uniqueParcelIds: number;
  prepared: number;
}

async function fetchParcels(
  adapter: CountyAdapter,
  zip: string,
  zipPolygon: number[][][],
): Promise<{ parcels: PreparedParcel[]; stats: FetchStats }> {
  const pageSize = adapter.pageSize ?? 1000;
  const expected = await countSourceRows(adapter, zip, zipPolygon);
  const all: RawFeature[] = [];
  let lastObjectId = 0;
  for (;;) {
    const where = adapter.zipFilterMode === "attribute"
      ? `${adapter.singleFamilyFilter} AND ${adapter.zipAttribute}='${zip}' AND OBJECTID > ${lastObjectId}`
      : `${adapter.singleFamilyFilter} AND OBJECTID > ${lastObjectId}`;
    const params: Record<string, string> = {
      where,
      outFields: outFieldsList(adapter),
      returnGeometry: "true",
      returnCentroid: adapter.fields.centroidLat ? "false" : "true",
      outSR: "4326",
      resultRecordCount: String(pageSize),
      orderByFields: "OBJECTID ASC",
    };
    if (adapter.zipFilterMode === "spatial") {
      params.geometry = JSON.stringify({ rings: zipPolygon });
      params.geometryType = "esriGeometryPolygon";
      params.inSR = "4326";
      params.spatialRel = "esriSpatialRelIntersects";
    }
    const body = (await queryLayer(adapter, params)) as unknown as FeatureResponse;
    all.push(...body.features);
    if (body.features.length === 0) break;
    const objectIds = body.features.map((f) => Number(f.attributes.OBJECTID)).filter(Number.isFinite);
    const nextLastObjectId = Math.max(...objectIds);
    if (nextLastObjectId <= lastObjectId) throw new Error(`${zip}: source pagination did not advance past OBJECTID ${lastObjectId}`);
    lastObjectId = nextLastObjectId;
    if (!body.exceededTransferLimit) break;
    console.log(`  fetched ${all.length}/${expected}...`);
  }
  return prepare(adapter, zip, all, expected, zipPolygon);
}

function centroidOf(adapter: CountyAdapter, feature: RawFeature): { lat: number; lng: number } | null {
  if (adapter.fields.centroidLat && adapter.fields.centroidLng) {
    const lat = Number(feature.attributes[adapter.fields.centroidLat]);
    const lng = Number(feature.attributes[adapter.fields.centroidLng]);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  if (feature.centroid && Number.isFinite(feature.centroid.x) && Number.isFinite(feature.centroid.y)) {
    return { lat: feature.centroid.y, lng: feature.centroid.x };
  }
  // Some layers (e.g. SWFWMD parcels) return centroid:null even with
  // returnCentroid=true. Fall back to the area-weighted centroid of the
  // outer ring — accurate to well under a lot width at parcel scale.
  const outer = feature.geometry?.rings?.[0];
  if (outer && outer.length >= 3) return ringCentroid(outer);
  return null;
}

/** Area-weighted centroid of a ring in [lng, lat] order. */
function ringCentroid(ring: number[][]): { lat: number; lng: number } {
  let signedArea = 0;
  let centroidLng = 0;
  let centroidLat = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    const cross = x0 * y1 - x1 * y0;
    signedArea += cross;
    centroidLng += (x0 + x1) * cross;
    centroidLat += (y0 + y1) * cross;
  }
  if (Math.abs(signedArea) < 1e-12) {
    // Degenerate (collinear) ring: fall back to vertex average.
    const sum = ring.reduce((acc, [x, y]) => ({ x: acc.x + x, y: acc.y + y }), { x: 0, y: 0 });
    return { lat: sum.y / ring.length, lng: sum.x / ring.length };
  }
  signedArea *= 0.5;
  return { lat: centroidLat / (6 * signedArea), lng: centroidLng / (6 * signedArea) };
}

function toYear(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 1700 && parsed < 2200 ? parsed : null;
}

function toPositiveNumber(value: unknown): number | null {
  const parsed = Number(value ?? NaN);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function prepare(
  adapter: CountyAdapter,
  zip: string,
  features: RawFeature[],
  sourceCount: number,
  zipPolygon: number[][][],
): { parcels: PreparedParcel[]; stats: FetchStats } {
  let droppedCentroidOutside = 0;
  let droppedDuplicateAddress = 0;
  const seenParcelIds = new Set<string>();
  const byAddress = new Map<string, { parcel: PreparedParcel; rank: number }>();
  const ordered: PreparedParcel[] = [];
  for (const feature of features) {
    const address = featureAddress(adapter, feature.attributes);
    const rings = feature.geometry?.rings;
    const centroid = centroidOf(adapter, feature);
    if (!address || !rings?.length || !centroid) continue;
    if (adapter.centroidInZip && zipPolygon.length && !pointInPolygon([centroid.lng, centroid.lat], zipPolygon)) {
      droppedCentroidOutside++;
      continue;
    }
    const parcelIdRaw = String(feature.attributes[adapter.fields.parcelId] ?? "").trim();
    if (!parcelIdRaw) continue;
    const parcelId = adapter.parcelIdPrefix ? `${adapter.parcelIdPrefix}${parcelIdRaw}` : parcelIdRaw;
    if (seenParcelIds.has(parcelId)) continue;
    seenParcelIds.add(parcelId);
    const parcel: PreparedParcel = {
      parcelId,
      address,
      normalizedAddress: normalizeAddress(address),
      city: (adapter.fields.city && String(feature.attributes[adapter.fields.city] ?? "").trim()) || adapter.defaultCity || zip,
      zip,
      buildYear: adapter.fields.buildYear ? toYear(feature.attributes[adapter.fields.buildYear]) : null,
      marketValue: adapter.fields.marketValue ? toPositiveNumber(feature.attributes[adapter.fields.marketValue]) : null,
      latitude: centroid.lat,
      longitude: centroid.lng,
      rings,
    };
    if (adapter.dedupeByAddress) {
      const rank = featureRank(adapter, feature.attributes);
      const current = byAddress.get(parcel.normalizedAddress);
      if (current) {
        droppedDuplicateAddress++;
        if (rank > current.rank) {
          current.parcel = parcel;
          current.rank = rank;
        }
      } else {
        byAddress.set(parcel.normalizedAddress, { parcel, rank });
      }
    } else {
      ordered.push(parcel);
    }
  }
  const parcels = adapter.dedupeByAddress ? [...byAddress.values()].map((entry) => entry.parcel) : ordered;
  const stats: FetchStats = {
    zip,
    sourceCount,
    fetched: features.length,
    withAddress: features.filter((f) => featureAddress(adapter, f.attributes)).length,
    withGeometry: features.filter((f) => f.geometry?.rings?.length).length,
    withCentroid: features.filter((f) => centroidOf(adapter, f) !== null).length,
    droppedCentroidOutside,
    droppedDuplicateAddress,
    uniqueParcelIds: seenParcelIds.size,
    prepared: parcels.length,
  };
  return { parcels, stats };
}

async function guardDatabase(): Promise<void> {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required");
  const socketMatch = rawUrl.match(/^postgres(?:ql)?:\/\/[^@]*@\/([^?]+)\?host=([^&]+)/);
  const isLocal: boolean = socketMatch
    ? socketMatch[2] === "/var/run/postgresql"
    : ["localhost", "127.0.0.1", "::1"].includes(new URL(rawUrl).hostname);
  const dbName = socketMatch ? socketMatch[1] : new URL(rawUrl).pathname.replace(/^\//, "");
  if (!isLocal) throw new Error("local postgres required");
  if (dbName !== "route_blitzer_blitz_test") throw new Error(`guard: DATABASE_URL must target route_blitzer_blitz_test (got ${dbName})`);
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

async function main(): Promise<void> {
  const args = parseArgs();
  const adapter = findCountyAdapter(args.state, args.county);
  if (!adapter) {
    throw new Error(`no adapter for ${args.state}/${args.county} — registry has: ${COUNTY_ADAPTERS.map((a) => `${a.state}/${a.county}`).join(", ")}`);
  }
  await guardDatabase();

  console.log(`market import | county=${adapter.county}, ${adapter.state} | zips=${args.zips.join(",")} | mode=${args.apply ? "APPLY" : "DRY RUN"}`);
  if (args.apply && !args.campaignId && !args.newCampaignName) {
    throw new Error('--apply requires --campaign-id N or --new "Name"');
  }

  const perZip: Array<{ zip: string; parcels: PreparedParcel[]; stats: FetchStats }> = [];
  for (const zip of args.zips) {
    const polygon = await getZipPolygon(zip);
    console.log(`${zip}: ZCTA outer ring points=${polygon[0]?.length ?? 0}`);
    const { parcels, stats } = await fetchParcels(adapter, zip, polygon);
    console.log(
      `${zip}: source=${stats.sourceCount}, fetched=${stats.fetched}, unique parcels=${stats.uniqueParcelIds}, prepared homes=${stats.prepared}` +
      (stats.droppedCentroidOutside ? `, dropped centroid-outside=${stats.droppedCentroidOutside}` : "") +
      (stats.droppedDuplicateAddress ? `, dropped duplicate-address=${stats.droppedDuplicateAddress}` : ""),
    );
    console.log(`${zip}: sample rows:`);
    for (const parcel of parcels.slice(0, 5)) {
      console.log(`    ${parcel.address}, ${parcel.city} ${parcel.zip} (id ${parcel.parcelId}, yr ${parcel.buildYear ?? "?"}, val $${parcel.marketValue ?? "?"})`);
    }
    if (parcels.length === 0) throw new Error(`${zip}: no usable parcels after validation`);
    perZip.push({ zip, parcels, stats });
  }
  const total = perZip.reduce((sum, entry) => sum + entry.parcels.length, 0);
  console.log(`total prepared parcels: ${total}`);

  const client = await pool.connect();
  try {
    // Idempotency preview vs existing rows (informational in both modes).
    for (const entry of perZip) {
      const existing = await client.query<{ count: string }>(
        `select count(*)::text as count from homes h join neighborhoods n on n.id = h.neighborhood_id
         where n.zip = $1${args.campaignId ? " and h.blitz_campaign_id = $2" : ""}`,
        args.campaignId ? [entry.zip, args.campaignId] : [entry.zip],
      );
      const existingCount = Number(existing.rows[0]?.count ?? 0);
      const delta = existingCount - entry.parcels.length;
      console.log(`${entry.zip}: existing DB homes${args.campaignId ? ` in campaign ${args.campaignId}` : ""}: ${existingCount} (delta vs prepared: ${delta >= 0 ? "+" : ""}${delta})`);
      if (args.campaignId) {
        // Parcel-level idempotency: what would a re-run actually change?
        const rows = await client.query<{ parcel_id: string | null }>(
          "select parcel_id from homes where blitz_campaign_id=$1 and parcel_id is not null",
          [args.campaignId],
        );
        const existingParcelIds = new Set<string>(rows.rows
          .map((r) => r.parcel_id)
          .filter((id): id is string => typeof id === "string"));
        const preparedIds = new Set(entry.parcels.map((p) => p.parcelId));
        const wouldInsert = entry.parcels.filter((p) => !existingParcelIds.has(p.parcelId));
        const stale = [...existingParcelIds].filter((id) => !preparedIds.has(id));
        console.log(`${entry.zip}: parcel-level vs campaign ${args.campaignId}: matched=${existingParcelIds.size - stale.length}, would-insert=${wouldInsert.length}, stale-in-db=${stale.length}`);
        if (wouldInsert.length) console.log(`${entry.zip}: would-insert samples: ${wouldInsert.slice(0, 5).map((p) => p.parcelId).join(", ")}`);
        if (stale.length) console.log(`${entry.zip}: stale samples: ${stale.slice(0, 5).join(", ")}`);
      }
    }
    if (!args.apply) {
      console.log("dry run complete — nothing applied. Re-run with --apply to write.");
      return;
    }

    await client.query("BEGIN");
    let campaignId = args.campaignId;
    const neighborhoodIds = new Map<string, number>();
    if (campaignId) {
      const existing = await client.query<{ name: string }>("select name from blitz_campaigns where id=$1", [campaignId]);
      if (!existing.rows[0]) throw new Error(`campaign ${campaignId} not found`);
      console.log(`importing into existing campaign ${campaignId} (${existing.rows[0].name})`);
    } else {
      const marketCity = args.marketCity ?? adapter.defaultCity ?? args.zips[0]!;
      const slug = `${adapter.state.toLowerCase()}-${args.zips.join("-").toLowerCase()}-field-test-${new Date().toISOString().slice(0, 10)}`;
      const settings = {
        pilotMode: false,
        hideScores: true,
        marketCity,
        routeOrdering: "neutral",
        targetingMode: "unscored_neutral",
        marketStateCode: adapter.state,
        territorySource: adapter.sourceLabel,
        primaryProductCode: "solar",
        qualificationProfile: "detached_residential",
        territorySourceState: "verified",
        territorySourceVersion: adapter.sourceLabel.slice(-6),
        operationalTerritoryOnly: true,
        residentialSelectionRule: adapter.singleFamilyFilter,
      };
      // NB: no unused leading parameter — PostgreSQL cannot infer a type for
      // a bound parameter that never appears in the SQL text (42P18).
      // Status 'ready' (not 'paused'): imported campaigns land in the normal
      // manager flow — the campaign detail page links "Edit draft" and the
      // builder's Review step offers Build targets + Activate. ('paused' had
      // no Resume path from the detail page before S66.)
      const inserted = await client.query<{ id: number }>(
        `insert into blitz_campaigns (workspace_id, team_id, market_slug, name, slug, objective, status, timezone, start_date, end_date, settings, created_by_user_id)
         select workspace_id, team_id, $2::text, $3::text, $4::text,
                'Territory loading for field team onboarding; owner-driven visit logging.',
                'ready', $5::text, CURRENT_DATE, CURRENT_DATE + interval '30 days', $6::jsonb, created_by_user_id
         from blitz_campaigns where id=$1 returning id`,
        [TEMPLATE_CAMPAIGN_ID, `market-${adapter.state.toLowerCase()}-${args.zips[0]}`, args.newCampaignName, slug, adapter.timezone, JSON.stringify(settings)],
      );
      campaignId = inserted.rows[0]!.id;
      await client.query(
        `insert into blitz_campaign_products (blitz_campaign_id, product_id, role, weight, score_profile_key)
         select $1, product_id, role, weight, score_profile_key from blitz_campaign_products where blitz_campaign_id=$2`,
        [campaignId, TEMPLATE_CAMPAIGN_ID],
      );
      // Region rows are required for activation (preview blocks with
      // CAMPAIGN_ACTIVATION_BLOCKED without at least one ZIP region) and for
      // the builder's Region step to show the market. One row per imported
      // ZIP; state from the adapter.
      for (const zip of args.zips) {
        await client.query(
          `insert into blitz_campaign_regions (blitz_campaign_id, region_type, region_value, state_code, country_code)
           values ($1, 'zip', $2, $3, 'US')`,
          [campaignId, zip, adapter.state],
        );
      }
      await client.query(
        `insert into blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
         select $1, team_membership_id, campaign_role, participation_status from blitz_campaign_members where blitz_campaign_id=$2 and removed_at is null
         on conflict do nothing`,
        [campaignId, TEMPLATE_CAMPAIGN_ID],
      );
      console.log(`created campaign ${campaignId} (slug ${slug}) with products+members from template ${TEMPLATE_CAMPAIGN_ID}`);
    }
    for (const entry of perZip) {
      const marketCity = args.marketCity ?? adapter.defaultCity ?? entry.zip;
      const centroidLat = entry.parcels.reduce((sum, p) => sum + p.latitude, 0) / entry.parcels.length;
      const centroidLng = entry.parcels.reduce((sum, p) => sum + p.longitude, 0) / entry.parcels.length;
      const existingNbhd = await client.query<{ id: number }>(
        "select id from neighborhoods where zip=$1 order by id limit 1",
        [entry.zip],
      );
      let neighborhoodId = existingNbhd.rows[0]?.id;
      if (neighborhoodId) {
        console.log(`  reusing neighborhood ${neighborhoodId} for zip ${entry.zip}`);
      } else {
        const buildYears = entry.parcels.map((p) => p.buildYear).filter((y): y is number => y !== null);
        const values = entry.parcels.map((p) => p.marketValue).filter((v): v is number => v !== null);
        const sourceMeta = JSON.stringify({
          synthetic: false,
          sourceLabel: adapter.sourceLabel,
          parcelCount: entry.parcels.length,
          medianBuildYear: median(buildYears),
          medianMarketValue: median(values),
          // Verified-territory classification (blitz-campaigns
          // classifyTerritorySource): campaign activation blocks with
          // "territory_not_loaded" unless the neighborhood breakdown carries
          // a model + rows whose sources are veracity-checked. The parcel
          // count IS the verified door-volume row for an official-source
          // import, so record it as such.
          model: "official-parcel-import",
          rows: [
            {
              key: "doorVolume",
              source: "parcel",
              detail: `${entry.parcels.length} single-family parcels from ${adapter.sourceLabel}`,
            },
          ],
        });
        const insertedNbhd = await client.query<{ id: number }>(
          `insert into neighborhoods (name, city, zip, county, start_address, latitude, longitude, knock_score, score_tier, score_breakdown, notes)
           values ($1, $2, $3, $4, $5, $6, $7, 0, 'skip', $8, $9) returning id`,
          [`${marketCity} operational map — ZIP ${entry.zip}`, marketCity, entry.zip, adapter.county, `${marketCity}, ${adapter.state} ${entry.zip}`, centroidLat, centroidLng, sourceMeta, `Field onboarding territory from ${adapter.sourceLabel}; single-family detached parcels.`],
        );
        neighborhoodId = insertedNbhd.rows[0]!.id;
        console.log(`  created neighborhood ${neighborhoodId} for zip ${entry.zip}`);
      }
      await client.query(
        `insert into blitz_campaign_targets (blitz_campaign_id, neighborhood_id, status, combined_score, score_tier)
         values ($1, $2, 'selected', 50, 'B')
         on conflict do nothing`,
        [campaignId, neighborhoodId],
      );
      neighborhoodIds.set(entry.zip, neighborhoodId);
    }
    let insertedCount = 0;
    let updatedCount = 0;
    for (const entry of perZip) {
      const neighborhoodId = neighborhoodIds.get(entry.zip)!;
      const existingHomes = await client.query<{ id: number; parcel_id: string | null }>(
        "select id, parcel_id from homes where blitz_campaign_id=$1",
        [campaignId],
      );
      const byParcel = new Map(existingHomes.rows.filter((r) => r.parcel_id).map((r) => [r.parcel_id!, r.id]));
      for (const parcel of entry.parcels) {
        const notes = `Official source: ${adapter.sourceLabel}; build year ${parcel.buildYear ?? "?"}; market value $${parcel.marketValue ?? "?"}.`;
        const existingId = byParcel.get(parcel.parcelId);
        if (existingId) {
          await client.query(
            `update homes set neighborhood_id=$1, parcel_boundary=$2, display_address=$3, normalized_address=$4,
               latitude=$5, longitude=$6, notes_summary=$7, updated_at=now()
             where id=$8 and blitz_campaign_id=$9`,
            [neighborhoodId, JSON.stringify(parcel.rings), parcel.address, parcel.normalizedAddress, parcel.latitude, parcel.longitude, notes, existingId, campaignId],
          );
          updatedCount++;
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
          [neighborhoodId, campaignId, parcel.parcelId, JSON.stringify(parcel.rings), parcel.address, parcel.normalizedAddress, parcel.latitude, parcel.longitude, notes],
        );
        if (insertedHome.rows[0]) {
          byParcel.set(parcel.parcelId, insertedHome.rows[0].id);
          insertedCount++;
        }
      }
    }
    await client.query("COMMIT");
    console.log(`DONE: campaign=${campaignId}, homes inserted=${insertedCount}, updated=${updatedCount}`);
    console.log(`campaign id for URL: ${campaignId}`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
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
