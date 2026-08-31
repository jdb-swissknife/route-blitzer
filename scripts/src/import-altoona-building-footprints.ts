import { gunzipSync } from "node:zlib";
import { pool } from "@workspace/db";

const CAMPAIGN_ID = Number(process.argv[process.argv.indexOf("--campaign-id") + 1] ?? 218);
const SOURCE_LABEL = "Microsoft GlobalMLBuildingFootprints";
const SOURCE_VERSION = "2026-08-13";
const SOURCE_CAPTURE_DATE = "2026-08-22";
const MANIFEST_URL = `https://bfppub.blob.core.windows.net/$web/${SOURCE_VERSION}/dataset-links.csv`;
const QUADKEY_ZOOM = 9;
const MATCH_TOLERANCE_METERS = 100;
const AMBIGUITY_DISTANCE_GAP_METERS = 2;
const PARCEL_PRIMARY_AREA_RATIO = 1.25;
const GRID_CELL_DEGREES = 0.002;
const MATCH_RULE = `point-in-footprint; otherwise one building intersecting the official parcel; otherwise the largest parcel-intersecting building only when its area is at least ${PARCEL_PRIMARY_AREA_RATIO}x the second; otherwise nearest footprint within ${MATCH_TOLERANCE_METERS}m when the runner-up is at least ${AMBIGUITY_DISTANCE_GAP_METERS}m farther; ambiguous and unmatched records are rejected`;

type Position = [number, number];
type Ring = Position[];
type PolygonCoordinates = Ring[];
type BuildingGeometry =
  | { type: "Polygon"; coordinates: PolygonCoordinates }
  | { type: "MultiPolygon"; coordinates: PolygonCoordinates[] };

type Building = {
  geometry: BuildingGeometry;
  bbox: [number, number, number, number];
  area: number;
  confidence: number | null;
};

type Home = {
  id: number;
  latitude: number;
  longitude: number;
  parcelBoundary: PolygonCoordinates;
};

type Match = {
  building: Building | null;
  status: "matched" | "ambiguous" | "unmatched";
  method: string;
  distanceMeters: number | null;
  confidence: number | null;
};

function isPosition(value: unknown): value is Position {
  return Array.isArray(value) && value.length >= 2 && Number.isFinite(Number(value[0])) && Number.isFinite(Number(value[1]));
}

function parseGeometry(value: unknown): BuildingGeometry | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { type?: unknown; coordinates?: unknown };
  if (raw.type === "Polygon" && Array.isArray(raw.coordinates)) {
    const coordinates = raw.coordinates.filter((ring): ring is unknown[] => Array.isArray(ring)).map((ring) => ring.filter(isPosition));
    if (coordinates[0]?.length >= 3) return { type: "Polygon", coordinates };
  }
  if (raw.type === "MultiPolygon" && Array.isArray(raw.coordinates)) {
    const coordinates = raw.coordinates
      .filter((polygon): polygon is unknown[] => Array.isArray(polygon))
      .map((polygon) => polygon.filter((ring): ring is unknown[] => Array.isArray(ring)).map((ring) => ring.filter(isPosition)))
      .filter((polygon) => polygon[0]?.length >= 3);
    if (coordinates.length > 0) return { type: "MultiPolygon", coordinates };
  }
  return null;
}

function rings(geometry: BuildingGeometry): PolygonCoordinates[] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function bboxForGeometry(geometry: BuildingGeometry): [number, number, number, number] {
  const positions = rings(geometry).flatMap((polygon) => polygon.flat());
  return positions.reduce<[number, number, number, number]>(
    (bbox, [longitude, latitude]) => [
      Math.min(bbox[0], longitude),
      Math.min(bbox[1], latitude),
      Math.max(bbox[2], longitude),
      Math.max(bbox[3], latitude),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
}

function polygonArea(polygon: PolygonCoordinates): number {
  const area = (ring: Ring) => Math.abs(ring.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = ring[(index + 1) % ring.length]!;
    return sum + x * nextY - nextX * y;
  }, 0) / 2);
  return Math.max(0, area(polygon[0] ?? []) - polygon.slice(1).reduce((sum, hole) => sum + area(hole), 0));
}

function areaForGeometry(geometry: BuildingGeometry): number {
  return rings(geometry).reduce((sum, polygon) => sum + polygonArea(polygon), 0);
}

function pointInRing([x, y]: Position, ring: Ring): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [currentX, currentY] = ring[index]!;
    const [previousX, previousY] = ring[previous]!;
    if (((currentY > y) !== (previousY > y)) && x < ((previousX - currentX) * (y - currentY)) / (previousY - currentY) + currentX) inside = !inside;
  }
  return inside;
}

function pointInPolygon(point: Position, polygon: PolygonCoordinates): boolean {
  return Boolean(polygon[0] && pointInRing(point, polygon[0]) && !polygon.slice(1).some((hole) => pointInRing(point, hole)));
}

function pointInGeometry(point: Position, geometry: BuildingGeometry): boolean {
  return rings(geometry).some((polygon) => pointInPolygon(point, polygon));
}

function bboxIntersects(a: [number, number, number, number], b: [number, number, number, number]): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function orientation(a: Position, b: Position, c: Position): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Position, b: Position, c: Position): boolean {
  return Math.min(a[0], c[0]) <= b[0] && b[0] <= Math.max(a[0], c[0]) && Math.min(a[1], c[1]) <= b[1] && b[1] <= Math.max(a[1], c[1]);
}

function segmentsIntersect(a: Position, b: Position, c: Position, d: Position): boolean {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  if ((abC > 0) !== (abD > 0) && (cdA > 0) !== (cdB > 0)) return true;
  return (abC === 0 && onSegment(a, c, b)) || (abD === 0 && onSegment(a, d, b)) || (cdA === 0 && onSegment(c, a, d)) || (cdB === 0 && onSegment(c, b, d));
}

function polygonIntersects(a: PolygonCoordinates, b: PolygonCoordinates): boolean {
  const aOuter = a[0] ?? [];
  const bOuter = b[0] ?? [];
  if (aOuter.some((point) => pointInPolygon(point, b)) || bOuter.some((point) => pointInPolygon(point, a))) return true;
  for (let ai = 0; ai < aOuter.length; ai++) {
    const aNext = aOuter[(ai + 1) % aOuter.length]!;
    for (let bi = 0; bi < bOuter.length; bi++) {
      if (segmentsIntersect(aOuter[ai]!, aNext, bOuter[bi]!, bOuter[(bi + 1) % bOuter.length]!)) return true;
    }
  }
  return false;
}

function geometryIntersectsParcel(geometry: BuildingGeometry, parcel: PolygonCoordinates): boolean {
  return rings(geometry).some((polygon) => polygonIntersects(polygon, parcel));
}

function distancePointToSegmentMeters(point: Position, start: Position, end: Position, latitude: number): number {
  const scaleX = 111_320 * Math.cos((latitude * Math.PI) / 180);
  const scaleY = 111_320;
  const px = point[0] * scaleX;
  const py = point[1] * scaleY;
  const ax = start[0] * scaleX;
  const ay = start[1] * scaleY;
  const bx = end[0] * scaleX;
  const by = end[1] * scaleY;
  const dx = bx - ax;
  const dy = by - ay;
  const denominator = dx * dx + dy * dy;
  const t = denominator === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / denominator));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distancePointToGeometryMeters(point: Position, geometry: BuildingGeometry, latitude: number): number {
  if (pointInGeometry(point, geometry)) return 0;
  return Math.min(...rings(geometry).flatMap((polygon) => polygon.flatMap((ring) => ring.map((position, index) => distancePointToSegmentMeters(point, position, ring[(index + 1) % ring.length]!, latitude)))));
}

function cellKey(longitude: number, latitude: number): string {
  return `${Math.floor(longitude / GRID_CELL_DEGREES)}:${Math.floor(latitude / GRID_CELL_DEGREES)}`;
}

function quadKey(latitude: number, longitude: number): string {
  const n = 2 ** QUADKEY_ZOOM;
  const x = Math.floor(((longitude + 180) / 360) * n);
  const y = Math.floor((1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2 * n);
  let result = "";
  for (let bitIndex = QUADKEY_ZOOM - 1; bitIndex >= 0; bitIndex--) {
    const bit = 1 << bitIndex;
    result += String((x & bit ? 1 : 0) + (y & bit ? 2 : 0));
  }
  return result;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} from ${url}`);
  return response.text();
}

async function fetchBuildings(url: string): Promise<Building[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} from ${url}`);
  const compressed = Buffer.from(await response.arrayBuffer());
  const text = gunzipSync(compressed).toString("utf8");
  const buildings: Building[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const feature = JSON.parse(line) as { geometry?: unknown; properties?: { confidence?: unknown } };
    const geometry = parseGeometry(feature.geometry);
    if (!geometry) continue;
    const confidence = Number(feature.properties?.confidence);
    buildings.push({
      geometry,
      bbox: bboxForGeometry(geometry),
      area: areaForGeometry(geometry),
      confidence: Number.isFinite(confidence) && confidence >= 0 ? confidence : null,
    });
  }
  return buildings;
}

function candidateBuildings(index: Map<string, number[]>, buildings: Building[], bbox: [number, number, number, number]): number[] {
  const candidates = new Set<number>();
  for (let x = Math.floor(bbox[0] / GRID_CELL_DEGREES); x <= Math.floor(bbox[2] / GRID_CELL_DEGREES); x++) {
    for (let y = Math.floor(bbox[1] / GRID_CELL_DEGREES); y <= Math.floor(bbox[3] / GRID_CELL_DEGREES); y++) {
      for (const buildingIndex of index.get(`${x}:${y}`) ?? []) candidates.add(buildingIndex);
    }
  }
  return [...candidates].filter((buildingIndex) => bboxIntersects(buildings[buildingIndex]!.bbox, bbox));
}

function matchHome(home: Home, buildings: Building[], index: Map<string, number[]>): Match {
  const point: Position = [home.longitude, home.latitude];
  const pointCandidates = candidateBuildings(index, buildings, [home.longitude, home.latitude, home.longitude, home.latitude]).filter((index) => pointInGeometry(point, buildings[index]!.geometry));
  if (pointCandidates.length === 1) {
    const building = buildings[pointCandidates[0]!]!;
    return { building, status: "matched", method: "point_in_footprint", distanceMeters: 0, confidence: 1 };
  }
  if (pointCandidates.length > 1) return { building: null, status: "ambiguous", method: "ambiguous_point_in_footprint", distanceMeters: null, confidence: null };

  const parcelBbox = bboxForGeometry({ type: "Polygon", coordinates: home.parcelBoundary });
  const parcelCandidates = candidateBuildings(index, buildings, parcelBbox).filter((index) => geometryIntersectsParcel(buildings[index]!.geometry, home.parcelBoundary));
  if (parcelCandidates.length === 1) {
    const building = buildings[parcelCandidates[0]!]!;
    return { building, status: "matched", method: "parcel_intersection_single", distanceMeters: distancePointToGeometryMeters(point, building.geometry, home.latitude), confidence: 0.95 };
  }
  if (parcelCandidates.length > 1) {
    const ranked = parcelCandidates.map((index) => buildings[index]!).sort((a, b) => b.area - a.area);
    if (ranked[1]!.area > 0 && ranked[0]!.area / ranked[1]!.area >= PARCEL_PRIMARY_AREA_RATIO) {
      const building = ranked[0]!;
      return { building, status: "matched", method: "parcel_intersection_primary_area", distanceMeters: distancePointToGeometryMeters(point, building.geometry, home.latitude), confidence: 0.85 };
    }
    return { building: null, status: "ambiguous", method: "ambiguous_parcel_intersection", distanceMeters: null, confidence: null };
  }

  const radiusDegrees = MATCH_TOLERANCE_METERS / 111_320;
  const nearestCandidates = candidateBuildings(index, buildings, [home.longitude - radiusDegrees, home.latitude - radiusDegrees, home.longitude + radiusDegrees, home.latitude + radiusDegrees])
    .map((index) => ({ index, distance: distancePointToGeometryMeters(point, buildings[index]!.geometry, home.latitude) }))
    .filter((candidate) => candidate.distance <= MATCH_TOLERANCE_METERS)
    .sort((a, b) => a.distance - b.distance);
  if (nearestCandidates.length === 0) return { building: null, status: "unmatched", method: "unmatched_no_footprint_within_tolerance", distanceMeters: null, confidence: null };
  if (nearestCandidates[1] && nearestCandidates[1].distance - nearestCandidates[0]!.distance < AMBIGUITY_DISTANCE_GAP_METERS) return { building: null, status: "ambiguous", method: "ambiguous_nearest_footprint", distanceMeters: nearestCandidates[0]!.distance, confidence: null };
  const building = buildings[nearestCandidates[0]!.index]!;
  return { building, status: "matched", method: "nearest_footprint_within_tolerance", distanceMeters: nearestCandidates[0]!.distance, confidence: 0.6 };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index]!;
    if (char === '"' && line[index + 1] === '"') { field += '"'; index++; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (char === "," && !quoted) { result.push(field); field = ""; continue; }
    field += char;
  }
  result.push(field);
  return result;
}

async function loadHomes(): Promise<Home[]> {
  const result = await pool.query<{ id: number; latitude: number | null; longitude: number | null; parcel_boundary: PolygonCoordinates | null }>(
    "SELECT id, latitude, longitude, parcel_boundary FROM homes WHERE blitz_campaign_id=$1 ORDER BY id",
    [CAMPAIGN_ID],
  );
  const missing = result.rows.filter((row) => row.latitude == null || row.longitude == null || !row.parcel_boundary);
  if (missing.length > 0) throw new Error(`Campaign ${CAMPAIGN_ID} has ${missing.length} homes without coordinates or parcel boundaries`);
  return result.rows.map((row) => ({ id: row.id, latitude: row.latitude!, longitude: row.longitude!, parcelBoundary: row.parcel_boundary! }));
}

async function run(): Promise<void> {
  const homes = await loadHomes();
  const manifest = await fetchText(MANIFEST_URL);
  const manifestByQuadkey = new Map<string, string>();
  for (const line of manifest.split("\n").slice(1)) {
    if (!line.trim()) continue;
    const fields = parseCsvLine(line);
    if (fields[1] && fields[2]) manifestByQuadkey.set(fields[1], fields[2]);
  }
  const quadkeys = [...new Set(homes.map((home) => quadKey(home.latitude, home.longitude)))];
  const buildings: Building[] = [];
  for (const key of quadkeys) {
    const url = manifestByQuadkey.get(key);
    if (!url) throw new Error(`Microsoft footprint manifest has no tile for Altoona quadkey ${key}`);
    const tileBuildings = await fetchBuildings(url);
    console.log(`Loaded ${tileBuildings.length} Microsoft footprints for quadkey ${key} from ${url}`);
    // Spread of 100k+ elements exceeds the JS argument limit on big-city
    // tiles; push in chunks instead.
    for (let offset = 0; offset < tileBuildings.length; offset += 10_000) {
      buildings.push(...tileBuildings.slice(offset, offset + 10_000));
    }
  }
  const index = new Map<string, number[]>();
  buildings.forEach((building, buildingIndex) => {
    for (let x = Math.floor(building.bbox[0] / GRID_CELL_DEGREES); x <= Math.floor(building.bbox[2] / GRID_CELL_DEGREES); x++) {
      for (let y = Math.floor(building.bbox[1] / GRID_CELL_DEGREES); y <= Math.floor(building.bbox[3] / GRID_CELL_DEGREES); y++) {
        const key = `${x}:${y}`;
        const values = index.get(key) ?? [];
        values.push(buildingIndex);
        index.set(key, values);
      }
    }
  });

  const matches = homes.map((home) => ({ home, match: matchHome(home, buildings, index) }));
  const counts = matches.reduce<Record<string, number>>((result, item) => {
    result[item.match.status] = (result[item.match.status] ?? 0) + 1;
    if (item.match.status === "matched") result[item.match.method] = (result[item.match.method] ?? 0) + 1;
    return result;
  }, {});
  console.log(JSON.stringify({ campaignId: CAMPAIGN_ID, homeCount: homes.length, buildingFeatureCount: buildings.length, sourceLabel: SOURCE_LABEL, sourceVersion: SOURCE_VERSION, captureDate: SOURCE_CAPTURE_DATE, sourceUrl: MANIFEST_URL, matchRule: MATCH_RULE, counts }, null, 2));

  if (!process.argv.includes("--apply")) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const { home, match } of matches) {
      await client.query(
        `UPDATE homes SET
           building_boundary=$1,
           building_source_label=$2,
           building_source_version=$3,
           building_match_method=$4,
           building_match_distance_meters=$5,
           building_match_confidence=$6,
           building_match_status=$7,
           updated_at=now()
         WHERE id=$8 AND blitz_campaign_id=$9`,
        [match.building ? JSON.stringify(match.building.geometry) : null, SOURCE_LABEL, SOURCE_VERSION, match.method, match.distanceMeters, match.confidence, match.status, home.id, CAMPAIGN_ID],
      );
    }
    await client.query("COMMIT");
    console.log(`Applied additive Microsoft building footprint matches to ${matches.length} campaign-${CAMPAIGN_ID} homes.`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(() => pool.end());
