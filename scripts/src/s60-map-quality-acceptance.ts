/**
 * S60 isolated browser acceptance — map quality and interaction.
 *
 * Pattern follows scripts/src/s35-toledo-solar-acceptance.ts:
 * - isolated local database route_blitzer_blitz_test (guarded)
 * - synthetic fixtures: campaign clone, neighborhood named exactly "ParkSide"
 *   so the api-server parcel-hull lookup returns the real subdivision hull,
 *   three homes ~100m apart (visited pin / building+parcel / parcel-only),
 *   plus one unqualified context parcel
 * - api-server + headless Chrome over CDP on loopback ports
 *
 * Verifies:
 * - OpenFreeMap Positron vector basemap loads; zero raster requests to cartocdn
 * - overlay layers render under road labels (hull, parcels, buildings, pin,
 *   user dot + accuracy circle with radius == accuracy meters)
 * - delegated click: exactly ONE home selection per tap (pin > building >
 *   parcel priority), reverse-geocode marker only when no home matched,
 *   never both, popup never doubled
 * - degraded GPS (120m): ±"verify the door" warning chip + form still opens
 * - permission denied: manual-entry fallback unchanged, draft persists
 * - no console errors; no horizontal overflow at 390px and desktop
 */
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { randomBytes, scryptSync } from "node:crypto";
import { sql } from "drizzle-orm";

declare const WebSocket: any;

const ROOT = new URL("../..", import.meta.url).pathname;
const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const BASE_URL_HOST = "127.0.0.1";
const SYNTHETIC_USERNAME = "Erica Torres";
const SYNTHETIC_PASSWORD = `s60-browser-${randomUUID()}`;
const EVIDENCE_DIR = `${ROOT}docs/field-sales-os`;
const SUBDIVISION_NAME = "ParkSide";

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

function guardedDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("DATABASE_URL must point to a local PostgreSQL server");
  }
  url.pathname = `/${EXPECTED_DATABASE}`;
  url.search = "";
  process.env.DATABASE_URL = url.toString();
  if (url.pathname.slice(1) !== EXPECTED_DATABASE) throw new Error("isolated database guard failed");
  return url.toString();
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, BASE_URL_HOST, () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("could not allocate a local port");
  const port = address.port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitFor(name: string, fn: () => Promise<boolean>, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      if (await fn()) return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(200);
  }
  throw new Error(`timed out waiting for ${name}${lastError ? `: ${lastError}` : ""}`);
}

async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise<void>((resolve) => child.once("exit", () => resolve())),
    delay(1_000).then(() => undefined),
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

class CdpPage {
  private readonly socket: any;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  readonly consoleErrors: string[] = [];
  readonly requests: string[] = [];

  private constructor(socket: any) {
    this.socket = socket;
    socket.addEventListener("message", (event: any) => {
      const message = JSON.parse(String(event.data));
      if (message.id) {
        const waiter = this.pending.get(message.id);
        if (!waiter) return;
        this.pending.delete(message.id);
        if (message.error) waiter.reject(new Error(message.error.message));
        else waiter.resolve(message.result);
        return;
      }
      if (message.method === "Network.requestWillBeSent") {
        const url = message.params?.request?.url;
        if (typeof url === "string") this.requests.push(url);
      }
      if (message.method === "Runtime.consoleAPICalled" && message.params?.type === "error") {
        const text = (message.params.args ?? []).map((arg: any) => arg.value ?? arg.description ?? "").join(" ");
        const stack = message.params.stackTrace?.description ?? "";
        if (text.trim() || stack.trim()) this.consoleErrors.push(`${text} ${stack}`.trim());
      }
      if (message.method === "Runtime.exceptionThrown") {
        const detail = message.params?.exceptionDetails?.exception?.description
          ?? message.params?.exceptionDetails?.text ?? "exception";
        this.consoleErrors.push(detail);
      }
    });
  }

  static async connect(webSocketUrl: string): Promise<CdpPage> {
    const socket = new WebSocket(webSocketUrl);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", (event: any) => reject(new Error(`Chrome DevTools WebSocket failed: ${event?.message ?? "connection error"}`)), { once: true });
    });
    return new CdpPage(socket);
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async evaluate<T>(expression: string): Promise<T> {
    const result = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result?.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "browser evaluation failed";
      throw new Error(detail);
    }
    return result?.result?.value as T;
  }

  async navigate(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
    await waitFor(`navigation to ${url}`, async () => (await this.evaluate<string>("location.href")).startsWith(url));
    await waitFor("document readiness", async () => (await this.evaluate<string>("document.readyState")) === "complete");
  }

  async setViewport(width: number, height: number): Promise<void> {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  }

  async bodyText(): Promise<string> {
    return this.evaluate<string>("document.body?.innerText ?? ''");
  }

  async clickText(text: string, tag = "button"): Promise<void> {
    const clicked = await this.evaluate<boolean>(`(() => {
      const node = Array.from(document.querySelectorAll(${JSON.stringify(tag)})).find((element) =>
        (element.textContent ?? '').replace(/\\s+/g, ' ').trim().includes(${JSON.stringify(text)}),
      );
      if (!node) return false;
      node.click();
      return true;
    })()`);
    if (!clicked) throw new Error(`could not find ${tag} containing ${text}`);
  }

  async fill(selector: string, value: string): Promise<void> {
    const filled = await this.evaluate<boolean>(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return false;
      const setter = Object.getOwnPropertyDescriptor(element.constructor.prototype, 'value')?.set
        ?? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(element, ${JSON.stringify(value)});
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!filled) throw new Error(`could not fill ${selector}`);
  }

  async screenshot(path: string): Promise<{ bytes: number }> {
    const capture = await this.send("Page.captureScreenshot", { format: "png" });
    const buffer = Buffer.from(String(capture.data), "base64");
    await writeFile(path, buffer);
    return { bytes: buffer.byteLength };
  }

  async assertNoOverflow(label: string): Promise<void> {
    const overflow = await this.evaluate<{ scrollWidth: number; clientWidth: number }>("({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })");
    if (overflow.scrollWidth > overflow.clientWidth + 1) throw new Error(`${label} has horizontal overflow: ${JSON.stringify(overflow)}`);
  }

  close(): void {
    this.socket.close();
  }
}

async function chromePage(chromePort: number): Promise<CdpPage> {
  let target: { webSocketDebuggerUrl: string } | undefined;
  await waitFor("Chrome DevTools target", async () => {
    const response = await fetch(`http://${BASE_URL_HOST}:${chromePort}/json/list`);
    const targets = (await response.json()) as Array<{ type: string; webSocketDebuggerUrl?: string }>;
    target = targets.find((item) => item.type === "page" && item.webSocketDebuggerUrl) as typeof target;
    return Boolean(target?.webSocketDebuggerUrl);
  });
  if (!target?.webSocketDebuggerUrl) throw new Error("Chrome page target was not created");
  const page = await CdpPage.connect(target.webSocketDebuggerUrl);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Network.enable");
  return page;
}

function startProcess(command: string, env: NodeJS.ProcessEnv): ChildProcess {
  return spawn("sh", ["-c", command], { cwd: ROOT, env, stdio: ["ignore", "ignore", "ignore"] });
}

// Tiny square polygon ~20m on a side around a center point (lng, lat).
function squareRing(clng: number, clat: number, halfMeters: number): number[][] {
  const dLat = halfMeters / 111_320;
  const dLng = halfMeters / (111_320 * Math.cos((clat * Math.PI) / 180));
  return [
    [clng - dLng, clat - dLat],
    [clng + dLng, clat - dLat],
    [clng + dLng, clat + dLat],
    [clng - dLng, clat + dLat],
    [clng - dLng, clat - dLat],
  ];
}

// Mean center of a real subdivision's parcel points (hull lookup is by name).
function loadSubdivisionCenter(): { lat: number; lng: number; count: number } {
  const dir = `${ROOT}data/parcel-subdivision-pilot`;
  let sumLat = 0;
  let sumLng = 0;
  let count = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".parcels.json"))) {
    const data = JSON.parse(readFileSync(`${dir}/${file}`, { encoding: "utf8" })) as { parcels?: Array<{ subdivisionName?: string; latitude?: number; longitude?: number }> };
    for (const parcel of data.parcels ?? []) {
      if (parcel.subdivisionName === SUBDIVISION_NAME && parcel.latitude && parcel.longitude) {
        sumLat += parcel.latitude;
        sumLng += parcel.longitude;
        count += 1;
      }
    }
  }
  if (count < 8) throw new Error(`could not load ${SUBDIVISION_NAME} parcels for the hull fixture`);
  return { lat: sumLat / count, lng: sumLng / count, count };
}

// Synthetic GPS stubs. Injected AFTER navigation (a new document wipes
// monkey-patches), before the interactions that use them.
// NOTE: plain `navigator.geolocation = {...}` silently no-ops (the property
// is a getter on Navigator.prototype and the evaluated script is non-strict),
// so the stub must be installed via Object.defineProperty on the instance.
function geolocationStubScript(mode: "good" | "degraded" | "denied", centerLat: number, centerLng: number): string {
  if (mode === "denied") {
    return `(() => {
      const denied = { code: 1, PERMISSION_DENIED: 1, message: 'denied' };
      const stub = {
        getCurrentPosition(_s, error) { error(denied); },
        watchPosition(_s, error) { error(denied); return 1; },
        clearWatch() {},
      };
      Object.defineProperty(navigator, 'geolocation', { value: stub, configurable: true });
    })()`;
  }
  const accuracy = mode === "degraded" ? 120 : 12;
  return `(() => {
    const center = { lat: ${centerLat}, lng: ${centerLng} };
    const fix = (lat, lng) => ({
      coords: { latitude: lat, longitude: lng, accuracy: ${accuracy}, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
      timestamp: Date.now(),
    });
    const deliver = (callback) => {
      callback(fix(center.lat, center.lng));
      setTimeout(() => callback(fix(center.lat + 1e-7, center.lng)), 120);
      setTimeout(() => callback(fix(center.lat + 2e-7, center.lng)), 260);
    };
    const stub = {
      getCurrentPosition(success) { deliver(success); },
      watchPosition(success) { deliver(success); return 1; },
      clearWatch() {},
    };
    Object.defineProperty(navigator, 'geolocation', { value: stub, configurable: true });
  })()`;
}

async function main(): Promise<void> {
  const databaseUrl = guardedDatabaseUrl();
  process.env.SESSION_SECRET = "s60-disposable-browser-session";
  process.env.NODE_ENV = "test";
  await mkdir(EVIDENCE_DIR, { recursive: true });

  const { db } = await import("@workspace/db");

  const userResult = await db.execute(sql`select id, password_hash, must_reset from users where username = ${SYNTHETIC_USERNAME} limit 1`);
  const user = userResult.rows[0] as { id: number; password_hash: string | null; must_reset: boolean } | undefined;
  if (!user) throw new Error(`missing synthetic fixture user ${SYNTHETIC_USERNAME}`);
  const sourceCampaignResult = await db.execute(sql`select id from blitz_campaigns where slug = 'toledo-solar-blitz' limit 1`);
  const sourceCampaign = sourceCampaignResult.rows[0] as { id: number } | undefined;
  if (!sourceCampaign) throw new Error("missing Toledo Solar campaign fixture");

  const subdivision = loadSubdivisionCenter();
  const centerLat = subdivision.lat;
  const centerLng = subdivision.lng;

  const syntheticCampaignSlug = `s60-browser-${randomUUID().slice(0, 8)}`;
  const syntheticCampaignResult = await db.execute(sql`insert into blitz_campaigns (workspace_id, team_id, market_slug, name, slug, objective, status, timezone, start_date, end_date, target_doors_per_rep_day, settings, created_by_user_id) select workspace_id, team_id, market_slug, 'S60 Map QA Fixture', ${syntheticCampaignSlug}, objective, 'draft', timezone, start_date, end_date, target_doors_per_rep_day, settings, created_by_user_id from blitz_campaigns where id = ${sourceCampaign.id} returning id`);
  const campaign = syntheticCampaignResult.rows[0] as { id: number } | undefined;
  if (!campaign) throw new Error("could not create synthetic browser campaign");
  await db.execute(sql`insert into blitz_campaign_regions (blitz_campaign_id, region_type, region_value, state_code, country_code) select ${campaign.id}, region_type, region_value, state_code, country_code from blitz_campaign_regions where blitz_campaign_id = ${sourceCampaign.id}`);
  await db.execute(sql`insert into blitz_campaign_products (blitz_campaign_id, product_id, role, weight, score_profile_key) select ${campaign.id}, product_id, role, weight, score_profile_key from blitz_campaign_products where blitz_campaign_id = ${sourceCampaign.id}`);
  await db.execute(sql`insert into blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status) select ${campaign.id}, team_membership_id, campaign_role, participation_status from blitz_campaign_members where blitz_campaign_id = ${sourceCampaign.id}`);

  // Remove any leftover fixture neighborhood named ParkSide (disposable test DB),
  // then create ours so the api-server hull lookup by name returns a real hull.
  await db.execute(sql`delete from neighborhoods where name = ${SUBDIVISION_NAME}`);
  const neighborhoodResult = await db.execute(sql`insert into neighborhoods (name, city, zip, county, start_address, latitude, longitude, knock_score, score_tier, score_breakdown, notes) values (${SUBDIVISION_NAME}, 'Decatur', '30032', 'DeKalb', '400 W Ponce De Leon Ave', ${centerLat}, ${centerLng}, 0, 'skip', ${JSON.stringify({ synthetic: true, sourceLabel: "s60 isolated browser fixture" })}, 'S60 synthetic browser fixture; delete after acceptance run.') returning id`);
  const neighborhood = neighborhoodResult.rows[0] as { id: number } | undefined;
  if (!neighborhood) throw new Error("could not create synthetic browser neighborhood");
  await db.execute(sql`insert into blitz_campaign_targets (blitz_campaign_id, neighborhood_id, status, combined_score, score_tier) values (${campaign.id}, ${neighborhood.id}, 'selected', 50, 'B')`);

  const originalUser = { password_hash: user.password_hash, must_reset: user.must_reset };
  await db.execute(sql`update users set password_hash = ${hashPassword(SYNTHETIC_PASSWORD)}, must_reset = false, deactivated_at = null where id = ${user.id}`);

  // Homes ~100m apart so the 12px hit circles cannot overlap at z16.5-17.
  const homeRows = [
    { key: "pin", lat: centerLat + 0.0009, lng: centerLng - 0.0007, status: "booked", visited: true, withBuilding: false, withParcel: false },
    { key: "building", lat: centerLat + 0.0003, lng: centerLng + 0.0002, status: "to_knock", visited: false, withBuilding: true, withParcel: true },
    { key: "parcel", lat: centerLat - 0.0006, lng: centerLng - 0.0009, status: "to_knock", visited: false, withBuilding: false, withParcel: true },
  ];
  for (const [index, home] of homeRows.entries()) {
    const parcel = home.withParcel ? JSON.stringify([squareRing(home.lng, home.lat, 14)]) : null;
    const building = home.withBuilding
      ? JSON.stringify({ type: "Polygon", coordinates: [squareRing(home.lng, home.lat, 7)] })
      : null;
    await db.execute(sql`insert into homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, parcel_boundary, building_boundary, building_match_status, current_status, last_visited_at, last_outcome)
      values (${neighborhood.id}, ${campaign.id}, ${`${100 + index} S60 Fixture Way`}, ${`s60-fixture-way-${index}`}, ${home.lat}, ${home.lng}, ${parcel}, ${building}, ${home.withBuilding ? "matched" : null}, ${home.status}, ${home.visited ? sql`now() - interval '2 hours'` : null}, ${home.visited ? "book" : null})`);
  }
  // Unqualified context parcel, clear of every home.
  const contextLat = centerLat - 0.0016;
  const contextLng = centerLng + 0.0016;
  await db.execute(sql`insert into blitz_campaign_parcels (blitz_campaign_id, neighborhood_id, parcel_id, property_type, situs_address, latitude, longitude, boundary, is_qualified, source_label)
    values (${campaign.id}, ${neighborhood.id}, ${`s60-context-${randomUUID().slice(0, 6)}`}, 'residential', '150 S60 Context Way', ${contextLat}, ${contextLng}, ${JSON.stringify([squareRing(contextLng, contextLat, 14)])}, 0, 's60 isolated browser fixture')`);

  const apiPort = await freePort();
  const chromePort = await freePort();
  const apiBase = `http://${BASE_URL_HOST}:${apiPort}`;
  const neighborhoodUrl = `${apiBase}/neighborhoods/${neighborhood.id}?campaignId=${campaign.id}&lat=${centerLat}&lng=${centerLng}&accuracy=12`;
  const server = startProcess(
    `node -e 'const u = new URL(process.env.DATABASE_URL || ""); if (!["localhost","127.0.0.1","::1"].includes(u.hostname) || u.pathname !== "/${EXPECTED_DATABASE}") process.exit(2)' && exec node artifacts/api-server/dist/index.mjs`,
    { ...process.env, DATABASE_URL: databaseUrl, PORT: String(apiPort) },
  );
  const profile = await mkdtemp(`${tmpdir()}/s60-chrome-`);
  const chrome = startProcess(
    // --enable-unsafe-swiftshader: headless Chrome 146+ returns no WebGL
    // context with --disable-gpu alone; the software renderer keeps MapLibre
    // renderable in the isolated QA browser.
    `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} about:blank`,
    process.env,
  );

  const evidence: Record<string, unknown> = {
    started_at: new Date().toISOString(),
    database: EXPECTED_DATABASE,
    campaign_slug: syntheticCampaignSlug,
    neighborhood_id: neighborhood.id,
    subdivision_parcels: subdivision.count,
    viewports: {} as Record<string, unknown>,
    map: {} as Record<string, unknown>,
    interactions: {} as Record<string, unknown>,
    gps: {} as Record<string, unknown>,
    network: {} as Record<string, unknown>,
  };

  let page!: CdpPage;
  try {
    await waitFor("Route Blitzer API health", async () => (await fetch(`${apiBase}/api/healthz`)).ok);
    page = await chromePage(chromePort);

    await page.setViewport(390, 844);
    await page.navigate(`${apiBase}/login`);
    await waitFor("login form", async () => (await page.bodyText()).includes("Sign in"));
    await page.fill("input#username", SYNTHETIC_USERNAME);
    await page.fill("input#password", SYNTHETIC_PASSWORD);
    await page.clickText("Sign in");
    await waitFor("authenticated app", async () => !(await page.evaluate<string>("location.pathname")).includes("/login"));

    // ---- Both viewports: page loads, map canvas renders, no overflow ----
    for (const viewport of [{ width: 390, height: 844, label: "mobile-390" }, { width: 1440, height: 900, label: "desktop" }]) {
      page.requests.length = 0;
      await page.setViewport(viewport.width, viewport.height);
      await page.navigate(neighborhoodUrl);
      try {
        await waitFor(`${viewport.label} neighborhood page`, async () => (await page.bodyText()).includes("Log This Door"));
      } catch (error) {
        const apiProbe = await page.evaluate<string>(`(async () => {
          const out = {};
          for (const path of ['/api/neighborhoods/${neighborhood.id}', '/api/neighborhoods/${neighborhood.id}?campaignId=${campaign.id}', '/api/homes?neighborhoodId=${neighborhood.id}&campaignId=${campaign.id}', '/api/neighborhoods/${neighborhood.id}/assignments']) {
            try { const r = await fetch(path); out[path] = r.status + ' ' + (await r.text()).slice(0, 300); } catch (e) { out[path] = String(e); }
          }
          return JSON.stringify({ url: location.href, body: document.body?.innerText?.slice(0, 600), api: out });
        })()`);
        throw new Error(`${error instanceof Error ? error.message : String(error)}; probe: ${apiProbe}`);
      }
      await delay(3000); // let the vector style + tiles settle
      const canvasInfo = await page.evaluate<{ canvas: boolean; size: number[] }>(`(() => {
        const canvas = document.querySelector('canvas.maplibregl-canvas');
        return { canvas: Boolean(canvas), size: canvas ? [canvas.width, canvas.height] : [0, 0] };
      })()`);
      const requests = page.requests;
      (evidence.viewports as any)[viewport.label] = {
        page_loaded: true,
        map_canvas_rendered: canvasInfo.canvas && canvasInfo.size[0] > 0,
        canvas_size: canvasInfo.size,
        carto_requests: requests.filter((url) => url.includes("cartocdn")).length,
        openfreemap_requests: requests.filter((url) => url.includes("openfreemap")).length,
      };
      await page.assertNoOverflow(`${viewport.label} neighborhood page`);
    }

    // ---- Map probe: layers, sources, ordering, attribution, dot layers ----
    const probe = await page.evaluate<Record<string, unknown>>(`(() => {
      const container = document.querySelector('.maplibregl-map');
      const map = container && container.__rbMap;
      if (!map) return { error: 'map instance not reachable via container.__rbMap' };
      window.__s60Map = map;
      const layerIds = map.getStyle().layers.map((l) => l.id);
      const firstLabel = ['highway-name-path', 'highway-name-minor', 'highway-name-major', 'highway-shield-non-us']
        .slice().reverse().find((id) => layerIds.includes(id));
      const overlays = ['nb-hull-fill', 'nb-hull-outline', 'parcel-boundary-fill', 'building-footprint-fill', 'building-footprint-outline', 'context-parcel-fill', 'target-home-points', 'target-home-points-hit', 'user-location-accuracy', 'user-location-dot'];
      const accuracyRadius = map.getLayer('user-location-accuracy')
        ? map.getPaintProperty('user-location-accuracy', 'circle-radius')
        : null;
      return {
        style_sources: Object.keys(map.getStyle().sources),
        layers: layerIds,
        overlay_layers_present: overlays.filter((id) => layerIds.includes(id)),
        overlay_layers_missing: overlays.filter((id) => !layerIds.includes(id)),
        first_road_label_layer: firstLabel ?? null,
        overlays_below_road_labels: overlays
          .filter((id) => layerIds.includes(id) && firstLabel)
          .every((id) => layerIds.indexOf(id) < layerIds.indexOf(firstLabel)),
        accuracy_circle_radius_m: accuracyRadius,
        zoom: map.getZoom(),
        attribution_text: (document.querySelector('.maplibregl-ctrl-attrib')?.innerText ?? ''),
      };
    })()`);
    (evidence.map as any).probe = probe;

    // ---- Interaction matrix on the desktop page ----
    const taps = await page.evaluate<Record<string, unknown>>(`(async () => {
      const map = window.__s60Map;
      if (!map) return { error: 'map not probed' };
      const container = map.getContainer();
      const canvas = container.querySelector('canvas.maplibregl-canvas');
      const greenMarkers = () => Array.from(container.querySelectorAll('.maplibregl-marker'))
        .filter((el) => {
          // MapLibre puts the maplibregl-marker class on the custom element
          // itself, so check the element first, then any child for default pins.
          const targets = [el, el.firstChild].filter((n) => n && n.style);
          return targets.some((n) => (n.style.background || '').includes('rgb(16, 185, 129)'));
        }).length;
      const popups = () => container.querySelectorAll('.maplibregl-popup').length;
      const closeSheet = () => {
        const closeButton = Array.from(document.querySelectorAll('button'))
          .find((b) => b.querySelector('svg.lucide-x') && b.closest('.fixed'));
        if (closeButton) closeButton.click();
      };
      const clickAt = (point) => {
        const rect = canvas.getBoundingClientRect();
        const opts = { clientX: rect.left + point.x, clientY: rect.top + point.y, bubbles: true, cancelable: true, button: 0, view: window };
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
          canvas.dispatchEvent(new MouseEvent(type, opts));
        }
      };

      const targets = ${JSON.stringify([
        ...homeRows.map((h) => ({ key: h.key, lat: h.lat, lng: h.lng })),
        { key: "context", lat: contextLat, lng: contextLng },
      ])};
      const results = {};
      for (const target of targets) {
        const point = map.project([target.lng, target.lat]);
        const beforeReview = document.body.innerText.includes('Review Door');
        const beforeGreen = greenMarkers();
        clickAt(point);
        await new Promise((r) => setTimeout(r, 400));
        const afterReview = document.body.innerText.includes('Review Door');
        results[target.key] = {
          selected_home: afterReview && !beforeReview,
          already_open_or_selected: afterReview,
          canvas_home_id: canvas.dataset.homeId ?? null,
          popup_count: popups(),
          green_markers_after: greenMarkers(),
          green_markers_added: greenMarkers() - beforeGreen,
        };
        closeSheet();
        await new Promise((r) => setTimeout(r, 250));
        container.querySelectorAll('.maplibregl-popup').forEach((p) => p.remove());
      }

      // Empty street: expect exactly one reverse-geocode marker (the app
      // REPLACES the previous tap marker, so the count stays at 1 — it must
      // not accumulate), and no home sheet.
      const emptyPoint = map.project([${centerLng + 0.003}, ${centerLat + 0.003}]);
      const beforeGreen = greenMarkers();
      clickAt(emptyPoint);
      await new Promise((r) => setTimeout(r, 700));
      results.empty_street = {
        selected_home: document.body.innerText.includes('Review Door'),
        knock_sheet_opened: document.body.innerText.includes('Log Door Knock'),
        green_markers_added: greenMarkers() - beforeGreen,
        green_markers_total: greenMarkers(),
      };
      closeSheet();
      return results;
    })()`);
    (evidence.interactions as any).taps = taps;

    // Priority probe: at each home point, first matching hit layer follows
    // target-home-points-hit > building-footprint-fill > parcel-boundary-fill.
    const priority = await page.evaluate<Record<string, unknown>>(`(() => {
      const map = window.__s60Map;
      if (!map) return { error: 'map not reachable for priority probe' };
      const layers = ['target-home-points-hit', 'building-footprint-fill', 'parcel-boundary-fill']
        .filter((id) => map.getLayer(id));
      const out = {};
      for (const target of ${JSON.stringify(homeRows.map((h) => ({ key: h.key, lat: h.lat, lng: h.lng })))}) {
        const point = map.project([target.lng, target.lat]);
        const first = layers.find((layer) => map.queryRenderedFeatures(point, { layers: [layer] }).length > 0);
        out[target.key] = first ?? null;
      }
      return out;
    })()`);
    (evidence.interactions as any).hit_priority = priority;

    // ---- Diagnostics: why layers/features may be missing ----
    const diagnostics = await page.evaluate<Record<string, unknown>>(`(async () => {
      const out = {};
      const map = window.__s60Map;
      if (map) {
        // Sample the camera over 4 seconds to catch a jump to [0,0].
        const samples = [];
        for (let i = 0; i < 8; i++) {
          samples.push({ t: i * 500, center: map.getCenter(), zoom: map.getZoom() });
          await new Promise((r) => setTimeout(r, 500));
        }
        out.camera_samples = samples;
        out.camera_jump_0_0 = samples.some((s) => Math.abs(s.center.lng) < 1e-6 && Math.abs(s.center.lat) < 1e-6);
      }
      return out;
    })()`);
    (evidence.map as any).camera = diagnostics;

    // ---- Screenshots ----
    const desktopShot = await page.screenshot(`${EVIDENCE_DIR}/s60-map-desktop.png`);
    (evidence.viewports as any).desktop.screenshot = { path: `${EVIDENCE_DIR}/s60-map-desktop.png`, bytes: desktopShot.bytes };

    await page.setViewport(390, 844);
    await page.navigate(neighborhoodUrl);
    await waitFor("mobile reload", async () => (await page.bodyText()).includes("Log This Door"));
    await delay(3000);
    const mobileShot = await page.screenshot(`${EVIDENCE_DIR}/s60-map-mobile.png`);
    (evidence.viewports as any)["mobile-390"].screenshot = { path: `${EVIDENCE_DIR}/s60-map-mobile.png`, bytes: mobileShot.bytes };
    const mobileProbe = await page.evaluate<Record<string, unknown>>(`(() => {
      const map = document.querySelector('.maplibregl-map')?.__rbMap;
      if (!map) return { error: 'map not reachable' };
      window.__s60Map = map;
      const layerIds = map.getStyle().layers.map((l) => l.id);
      return { layers: layerIds, accuracy_circle_radius_m: map.getLayer('user-location-accuracy') ? map.getPaintProperty('user-location-accuracy', 'circle-radius') : null };
    })()`);
    (evidence.map as any).mobile_probe = mobileProbe;
    await page.assertNoOverflow("390px final view");

    // ---- Network evidence across the whole session ----
    const allRequests = page.requests;
    (evidence.network as any).carto_request_count = allRequests.filter((url) => url.includes("cartocdn")).length;
    (evidence.network as any).openfreemap_request_count = allRequests.filter((url) => url.includes("openfreemap")).length;
    (evidence.network as any).openfreemap_sample = allRequests.filter((url) => url.includes("openfreemap")).slice(0, 8);
    (evidence.network as any).attribution_text = probe.attribution_text;

    // ---- Degraded GPS (120m): warning chip + visit form still opens ----
    // Wait for the CONVERGED GPS source label ("GPS 120m accuracy..."), not
    // just the sheet title — the title renders while the 8s convergence window
    // (with the geocode) is still running, so a title-only wait can capture
    // text before the warning chip exists.
    await page.evaluate(geolocationStubScript("degraded", centerLat, centerLng));
    await page.clickText("Log This Door");
    await waitFor("degraded GPS source label", async () =>
      (await page.bodyText()).includes("GPS 120m accuracy"));
    const degradedText = await page.bodyText();
    (evidence.gps as any).degraded = {
      form_opened: true,
      warning_chip_visible: degradedText.includes("verify the door"),
      source_label_shows_accuracy: degradedText.includes("GPS 120m accuracy"),
    };
    await page.clickText("Cancel");
    await waitFor("degraded form closed", async () => !(await page.bodyText()).includes("Door outcome"));

    // ---- Permission denied: graceful manual fallback unchanged ----
    await page.evaluate(geolocationStubScript("denied", centerLat, centerLng));
    await page.clickText("Log This Door");
    await waitFor("denied visit form", async () => (await page.bodyText()).includes("Log Door Knock"));
    const deniedText = await page.bodyText();
    (evidence.gps as any).denied = {
      form_opened: true,
      manual_hint: deniedText.includes("enter address manually"),
    };
    await page.fill('input[placeholder="123 Main St"]', "120 S60 Manual Way");
    await page.clickText("Not Home");
    await waitFor("draft key", async () => (await page.evaluate<string[]>("Object.keys(localStorage).filter((key) => key.includes('visit-draft'))")).length > 0);
    (evidence.gps as any).denied.manual_entry_draft = true;
    await page.clickText("Cancel");

    // ---- Console errors ----
    (evidence as any).console_errors = page.consoleErrors;
    (evidence as any).console_error_count = page.consoleErrors.length;

    const pass = Boolean(
      (probe.error == null)
      && ((probe.overlay_layers_missing as string[]) ?? []).length === 0
      && probe.overlays_below_road_labels === true
      && String(probe.attribution_text ?? "").includes("OpenStreetMap")
      && String(probe.attribution_text ?? "").includes("OpenMapTiles")
      && (probe.accuracy_circle_radius_m as number) === 12
      && (taps.pin as any)?.selected_home
      && (taps.pin as any)?.popup_count === 1
      && (taps.pin as any)?.green_markers_added === 0
      && (taps.building as any)?.selected_home
      && (taps.building as any)?.green_markers_added === 0
      && (taps.parcel as any)?.selected_home
      && (taps.parcel as any)?.green_markers_added === 0
      && (taps.context as any)?.green_markers_added === 1
      && (taps.empty_street as any)?.green_markers_total === 1
      && !(taps.empty_street as any)?.selected_home
      && (priority as any).pin === "target-home-points-hit"
      && (priority as any).building === "building-footprint-fill"
      && (priority as any).parcel === "parcel-boundary-fill"
      && ((evidence.gps as any).degraded.warning_chip_visible)
      && ((evidence.gps as any).denied.form_opened)
      && ((evidence.gps as any).denied.manual_entry_draft)
      && ((evidence.viewports as any)["mobile-390"].carto_requests === 0)
      && ((evidence.viewports as any).desktop.carto_requests === 0)
      && ((evidence.network as any).openfreemap_request_count > 0)
      && page.consoleErrors.length === 0,
    );

    evidence.finished_at = new Date().toISOString();
    await writeFile(`${EVIDENCE_DIR}/s60-browser-qa.json`, JSON.stringify({ status: pass ? "PASS" : "FAIL", ...evidence }, null, 2));
    console.log(JSON.stringify({ result: pass ? "PASS" : "FAIL", evidence }, null, 2));
  } finally {
    page?.close();
    await stopProcess(chrome);
    await stopProcess(server);
    await db.execute(sql`delete from blitz_campaigns where id = ${campaign.id}`);
    await db.execute(sql`delete from neighborhoods where id = ${neighborhood.id}`);
    await db.execute(sql`update users set password_hash = ${originalUser.password_hash}, must_reset = ${originalUser.must_reset}, deactivated_at = now() - interval '5 days' where id = ${user.id}`);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    const maybePool = (await import("@workspace/db")).pool;
    await maybePool?.end();
  }
}

main().catch((error) => {
  console.error(`S60 browser acceptance failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exitCode = 1;
});
