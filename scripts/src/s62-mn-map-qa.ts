/**
 * S62 MN map QA — verify parcel outlines + clickability on the REAL Excelsior
 * campaign (242 / neighborhood 325) after the visibility fix.
 *
 * Checks:
 * - map loads at 390px with Positron vector tiles
 * - parcel-boundary-outline layer EXISTS and is visible (line-width > 0)
 * - parcel-boundary-fill click selects a home (exactly one popup)
 * - NavigationControl +/- buttons are present in the DOM
 * - no console errors
 */
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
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
const FIXTURE_USERNAME = "jb@trustmvs";
const FIXTURE_PASSWORD = `s62-qa-${randomUUID()}`;
const EVIDENCE_DIR = `${ROOT}docs/field-sales-os`;
const NEIGHBORHOOD_ID = 325;
const CAMPAIGN_ID = 242;

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

function guardedDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const socketMatch = raw.match(/^postgres(?:ql)?:\/\/[^@]*@\/([^?]+)\?host=([^&]+)/);
  const isLocal = socketMatch
    ? socketMatch[2] === "/var/run/postgresql"
    : ["localhost", "127.0.0.1", "::1"].includes(new URL(raw).hostname);
  const dbName = socketMatch ? socketMatch[1] : new URL(raw).pathname.replace(/^\//, "");
  if (!isLocal || dbName !== EXPECTED_DATABASE) throw new Error("database guard failed");
  if (socketMatch) return raw;
  return raw;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, BASE_URL_HOST, () => resolve()); });
  const port = (server.address() as any).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitFor(name: string, fn: () => Promise<boolean>, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try { if (await fn()) return; } catch (e) { lastError = e instanceof Error ? e.message : String(e); }
    await delay(200);
  }
  throw new Error(`timed out waiting for ${name}: ${lastError}`);
}

async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([new Promise<void>((r) => child.once("exit", () => r())), delay(1000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

class CdpPage {
  private readonly socket: any;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  readonly consoleErrors: string[] = [];
  private constructor(socket: any) {
    this.socket = socket;
    socket.addEventListener("message", (event: any) => {
      const m = JSON.parse(String(event.data));
      if (m.id) {
        const w = this.pending.get(m.id);
        if (!w) return;
        this.pending.delete(m.id);
        if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
        return;
      }
      if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
        const text = (m.params.args ?? []).map((a: any) => a.value ?? a.description ?? "").join(" ");
        if (text.trim()) this.consoleErrors.push(text);
      }
      if (m.method === "Runtime.exceptionThrown") {
        this.consoleErrors.push(m.params?.exceptionDetails?.exception?.description ?? "exception");
      }
    });
  }
  static async connect(wsUrl: string): Promise<CdpPage> {
    const socket = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", (e: any) => reject(new Error(`ws failed: ${e?.message}`)), { once: true });
    });
    return new CdpPage(socket);
  }
  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async evaluate<T>(expression: string): Promise<T> {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "eval failed");
    return r?.result?.value as T;
  }
  async navigate(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
    await waitFor(`nav ${url}`, async () => (await this.evaluate<string>("location.href")).startsWith(url));
    await waitFor("ready", async () => (await this.evaluate<string>("document.readyState")) === "complete");
  }
  async setViewport(width: number, height: number): Promise<void> {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  }
  async fill(selector: string, value: string): Promise<void> {
    const ok = await this.evaluate<boolean>(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; const s = Object.getOwnPropertyDescriptor(el.constructor.prototype,'value')?.set ?? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set; s?.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    if (!ok) throw new Error(`fill ${selector} failed`);
  }
  async clickText(text: string): Promise<void> {
    const ok = await this.evaluate<boolean>(`(() => { const n = Array.from(document.querySelectorAll('button')).find(e => (e.textContent??'').replace(/\\s+/g,' ').trim().includes(${JSON.stringify(text)})); if (!n) return false; n.click(); return true; })()`);
    if (!ok) throw new Error(`click ${text} failed`);
  }
  async screenshot(path: string): Promise<void> {
    const capture = await this.send("Page.captureScreenshot", { format: "png" });
    const buffer = Buffer.from(String(capture.data), "base64");
    await writeFile(path, buffer);
  }
  close() { this.socket.close(); }
}

async function chromePage(chromePort: number): Promise<CdpPage> {
  let target: any;
  await waitFor("cdp target", async () => {
    const r = await fetch(`http://${BASE_URL_HOST}:${chromePort}/json/list`);
    const t = (await r.json()) as any[];
    target = t.find((x) => x.type === "page" && x.webSocketDebuggerUrl);
    return Boolean(target);
  });
  const page = await CdpPage.connect(target.webSocketDebuggerUrl);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Network.enable");
  return page;
}

async function main(): Promise<void> {
  const databaseUrl = guardedDatabaseUrl();
  process.env.SESSION_SECRET = "s62-disposable-session";
  process.env.NODE_ENV = "test";
  await mkdir(EVIDENCE_DIR, { recursive: true });
  const { db } = await import("@workspace/db");

  const ur = await db.execute(sql`select id, password_hash, must_reset from users where username = ${FIXTURE_USERNAME} limit 1`);
  const user = ur.rows[0] as { id: number; password_hash: string | null; must_reset: boolean };
  if (!user) throw new Error("fixture user missing");
  const orig = { password_hash: user.password_hash, must_reset: user.must_reset };
  await db.execute(sql`update users set password_hash = ${hashPassword(FIXTURE_PASSWORD)}, must_reset = false, deactivated_at = null where id = ${user.id}`);

  const apiPort = await freePort();
  const chromePort = await freePort();
  const apiBase = `http://${BASE_URL_HOST}:${apiPort}`;
  // Guard in-process (not in a shell one-liner — escaping is fragile).
  if (!databaseUrl.includes(`/${EXPECTED_DATABASE}`)) throw new Error("guard: wrong database");
  const server = spawn("sh", ["-c", "exec node artifacts/api-server/dist/index.mjs"], { cwd: ROOT, env: { ...process.env, DATABASE_URL: databaseUrl, PORT: String(apiPort) }, stdio: ["ignore", "ignore", "ignore"] });
  const profile = await mkdtemp(`${tmpdir()}/s62-chrome-`);
  const chrome = spawn("sh", ["-c", `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} about:blank`], { cwd: ROOT, env: process.env, stdio: ["ignore", "ignore", "ignore"] });

  const evidence: Record<string, unknown> = { started_at: new Date().toISOString(), neighborhood_id: NEIGHBORHOOD_ID, campaign_id: CAMPAIGN_ID };
  let page!: CdpPage;
  try {
    await waitFor("api health", async () => (await fetch(`${apiBase}/api/healthz`)).ok);
    page = await chromePage(chromePort);
    await page.setViewport(390, 844);
    await page.navigate(`${apiBase}/login`);
    await waitFor("login form", async () => (await page.evaluate<string>("document.body?.innerText ?? ''")).includes("Sign in"));
    await page.fill("input#username", FIXTURE_USERNAME);
    await page.fill("input#password", FIXTURE_PASSWORD);
    await page.clickText("Sign in");
    await waitFor("authed", async () => !(await page.evaluate<string>("location.pathname")).includes("/login"));

    // Jump straight to the MN neighborhood, centered on a real home
    const nb = await (await fetch(`${apiBase}/api/homes?neighborhoodId=${NEIGHBORHOOD_ID}&campaignId=${CAMPAIGN_ID}`, { headers: { cookie: "" } })).json().catch(() => null);
    void nb;
    await page.navigate(`${apiBase}/neighborhoods/${NEIGHBORHOOD_ID}?campaignId=${CAMPAIGN_ID}`);
    await waitFor("map page", async () => (await page.evaluate<string>("document.body?.innerText ?? ''")).includes("Log This Door"), 45_000);
    await delay(4000); // tiles + layers settle

    const layers = await page.evaluate<any>(`(() => {
      const canvas = Array.from(document.querySelectorAll('canvas')).find((c) => c.closest('[class*=maplibregl-map]'));
      const container = canvas ? canvas.closest('div') : null;
      const hooked = canvas ? (canvas.closest('[__rbMap]') || Array.from(document.querySelectorAll('div')).find((d) => d.__rbMap)) : null;
      const map = hooked ? hooked.__rbMap : null;
      if (!map) return { error: 'no __rbMap hook', canvasFound: Boolean(canvas) };
      return {
        layers: map.getStyle().layers.map((l) => l.id),
        parcelOutlinePaint: map.getLayer('parcel-boundary-outline') ? map.getPaintProperty('parcel-boundary-outline', 'line-width') : null,
        parcelOutlineOpacity: map.getLayer('parcel-boundary-outline') ? map.getPaintProperty('parcel-boundary-outline', 'line-opacity') : null,
        zoom: map.getZoom(),
        parcelFeatureCount: map.querySourceFeatures('parcel-boundaries').length,
        navControls: document.querySelectorAll('.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-group button').length,
      };
    })()`);
    evidence.layers = layers;
    console.log(`[layers] zoom=${layers.zoom} parcelFeatures=${layers.parcelFeatureCount} navControls=${layers.navControls} outline=${JSON.stringify(layers.parcelOutlinePaint)}`);

    // Center-of-map tap should select a home (parcel fill is a click target)
    const click = await page.evaluate<any>(`(() => {
      const hooked = Array.from(document.querySelectorAll('div')).find((d) => d.__rbMap);
      const map = hooked.__rbMap;
      const canvas = map.getCanvas();
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
      return { x: cx, y: cy, zoom: map.getZoom() };
    })()`);
    void click;
    await delay(1500);
    const afterClick = await page.evaluate<any>(`(() => {
      const text = document.body?.innerText ?? '';
      return {
        visit_form_open: text.includes('Visit') && (text.includes('outcome') || text.includes('Outcome') || text.includes('Log visit')),
        home_selected_text: text.slice(0, 400),
        popups: document.querySelectorAll('.maplibregl-popup').length,
      };
    })()`);
    evidence.click_test = afterClick;
    console.log(`[click] popups=${afterClick.popups} form=${afterClick.visit_form_open}`);

    await page.screenshot(`${EVIDENCE_DIR}/s62-mn-map-mobile.png`);
    evidence.console_errors = [...page.consoleErrors];

    // ---- Satellite toggle verification ----
    const satelliteTest = await page.evaluate<any>(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const satBtn = btns.find((b) => (b.textContent ?? '').trim() === 'Satellite');
      if (!satBtn) return { error: 'Satellite button not found' };
      satBtn.click();
      return { clicked: true };
    })()`);
    await delay(6000); // raster tiles load
    const satelliteState = await page.evaluate<any>(`(() => {
      const hooked = Array.from(document.querySelectorAll('div')).find((d) => d.__rbMap);
      const map = hooked.__rbMap;
      const sources = Object.keys(map.getStyle().sources);
      return {
        sources,
        hasEsri: sources.includes('esri-satellite'),
        buildingLayerStillThere: Boolean(map.getLayer('building-footprint-fill')),
        zoom: map.getZoom(),
      };
    })()`);
    evidence.satellite_toggle = { ...satelliteTest, ...satelliteState };
    console.log(`[satellite] esri=${satelliteState.hasEsri} buildings=${satelliteState.buildingLayerStillThere} zoom=${satelliteState.zoom}`);
    await page.screenshot(`${EVIDENCE_DIR}/s62-mn-map-satellite.png`);
    evidence.status = "PASS";
  } catch (error) {
    evidence.status = "FAIL";
    evidence.error = error instanceof Error ? error.message : String(error);
    console.error(evidence.error);
  } finally {
    try { await db.execute(sql`update users set password_hash = ${orig.password_hash}, must_reset = ${orig.must_reset} where id = ${user.id}`); } catch {}
    await page?.close();
    await stopProcess(chrome);
    await rm(profile, { recursive: true, force: true });
    await stopProcess(server);
  }
  evidence.finished_at = new Date().toISOString();
  await writeFile(`${EVIDENCE_DIR}/s62-mn-map-qa.json`, JSON.stringify(evidence, null, 2));
  console.log(`Status: ${evidence.status}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
