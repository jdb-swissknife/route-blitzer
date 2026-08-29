/**
 * S62b live-map diagnostic — drive the PRODUCTION server (localhost:8099)
 * exactly as a phone does, then dissect a blank map: container height,
 * canvas size, style load, sources, tile/network errors, console errors.
 * Screenshots street + satellite + expanded.
 */
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { randomBytes, scryptSync } from "node:crypto";
import { sql } from "drizzle-orm";

declare const WebSocket: any;

const ROOT = new URL("../..", import.meta.url).pathname;
const BASE_URL_HOST = "127.0.0.1";
const TARGET = process.env.TARGET_BASE ?? "http://127.0.0.1:8099";
const FIXTURE_USERNAME = "Erica Torres";
const FIXTURE_PASSWORD = `s62b-diag-${randomUUID()}`;
const EVIDENCE = `${ROOT}docs/field-sales-os/s62b-live-map-diag.json`;

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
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
  readonly tileRequests: Array<{ url: string; status: number | "error" | "pending" }> = [];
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
      if (m.method === "Network.requestWillBeSent") {
        const url = String(m.params?.request?.url ?? "");
        if (url.includes("tile") || url.includes("openfreemap") || url.includes("arcgisonline")) {
          this.tileRequests.push({ url, status: "pending" });
          (this.tileRequests[this.tileRequests.length - 1] as any).rid = m.params.requestId;
        }
      }
      if (m.method === "Network.responseReceived" || m.method === "Network.loadingFailed") {
        const entry = this.tileRequests.find((e) => (e as any).rid === m.params?.requestId && e.status === "pending");
        if (entry) entry.status = m.method === "Network.loadingFailed" ? "error" : (m.params?.response?.status ?? "error");
      }
      if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
        const text = (m.params.args ?? []).map((a: any) => a.value ?? a.description ?? "").join(" ");
        if (text.trim()) this.consoleErrors.push(text.slice(0, 300));
      }
      if (m.method === "Runtime.exceptionThrown") {
        this.consoleErrors.push((m.params?.exceptionDetails?.exception?.description ?? "exception").slice(0, 300));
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
    if (r?.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? "eval failed").slice(0, 400));
    return r?.result?.value as T;
  }
  async navigate(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
    await waitFor(`nav ${url}`, async () => (await this.evaluate<string>("location.href")).startsWith(url));
    await waitFor("ready", async () => (await this.evaluate<string>("document.readyState")) === "complete");
  }
  async setViewport(width: number, height: number): Promise<void> {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: width < 600 });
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
    await writeFile(path, Buffer.from(String(capture.data), "base64"));
  }
  close() { this.socket.close(); }
}

async function main(): Promise<void> {
  const { db } = await import("@workspace/db");
  const ur = await db.execute(sql`select id, password_hash, must_reset from users where username = ${FIXTURE_USERNAME} limit 1`);
  const user = ur.rows[0] as { id: number; password_hash: string | null; must_reset: boolean };
  if (!user) throw new Error("fixture user missing");
  const orig = { password_hash: user.password_hash, must_reset: user.must_reset };
  await db.execute(sql`update users set password_hash = ${hashPassword(FIXTURE_PASSWORD)}, must_reset = false, deactivated_at = null where id = ${user.id}`);

  const chromePort = await freePort();
  const profile = await mkdtemp(`${tmpdir()}/s62b-`);
  const chrome = spawn("sh", ["-c", `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} about:blank`], { cwd: ROOT, env: process.env, stdio: ["ignore", "ignore", "ignore"] });

  const evidence: Record<string, unknown> = { target: TARGET, started_at: new Date().toISOString() };
  let page!: CdpPage;
  try {
    let target: any;
    await waitFor("cdp target", async () => {
      const r = await fetch(`http://${BASE_URL_HOST}:${chromePort}/json/list`);
      const t = (await r.json()) as any[];
      target = t.find((x) => x.type === "page" && x.webSocketDebuggerUrl);
      return Boolean(target);
    });
    page = await CdpPage.connect(target.webSocketDebuggerUrl);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Network.enable");

    await page.setViewport(390, 844);
    await page.navigate(`${TARGET}/login`);
    await waitFor("login form", async () => (await page.evaluate<string>("document.body?.innerText ?? ''")).includes("Sign in"));
    await page.fill("input#username", FIXTURE_USERNAME);
    await page.fill("input#password", FIXTURE_PASSWORD);
    await page.clickText("Sign in");
    await waitFor("authed", async () => !(await page.evaluate<string>("location.pathname")).includes("/login"));

    await page.navigate(`${TARGET}/neighborhoods/325?campaignId=242`);
    await waitFor("map page", async () => (await page.evaluate<string>("document.body?.innerText ?? ''")).includes("Log This Door"), 45_000);
    await delay(6000);

    const diag = await page.evaluate<any>(`(() => {
      const hooked = Array.from(document.querySelectorAll('div')).find((d) => d.__rbMap);
      const map = hooked ? hooked.__rbMap : null;
      const canvas = document.querySelector('canvas.maplibregl-canvas') ?? document.querySelector('canvas');
      const cs = canvas ? getComputedStyle(canvas) : null;
      return {
        mapExists: Boolean(map),
        containerSize: hooked ? { w: hooked.clientWidth, h: hooked.clientHeight } : null,
        canvasSize: canvas ? { w: canvas.width, h: canvas.height, cssW: cs?.width, cssH: cs?.height } : null,
        styleLoaded: map ? map.isStyleLoaded() : null,
        sources: map ? Object.keys(map.getStyle().sources) : [],
        layers: map ? map.getStyle().layers.map((l) => l.id).filter((id) => !id.startsWith('highway') && !id.startsWith('label') && !id.includes('water') && !id.includes('road') && !id.includes('tunnel') && !id.includes('bridge') && !id.includes('rail') && !id.includes('aero') && !id.includes('land') && !id.includes('park') && !id.includes('boundary') && !id.includes('building-') ) : [],
        zoom: map ? map.getZoom() : null,
        center: map ? [map.getCenter().lng, map.getCenter().lat] : null,
        canvasVisiblePx: canvas ? (canvas.getBoundingClientRect().width + 'x' + canvas.getBoundingClientRect().height) : null,
        ancestors: (() => {
          const chain = [];
          let node = hooked ? hooked.parentElement : null;
          for (let i = 0; node && i < 6; i++) {
            const r = node.getBoundingClientRect();
            chain.push({ tag: node.tagName, cls: (node.className || '').toString().slice(0, 90), w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(node).display });
            node = node.parentElement;
          }
          return chain;
        })(),
        swController: Boolean(navigator.serviceWorker?.controller),
        swScript: navigator.serviceWorker?.controller?.scriptURL ?? null,
        mapInstances: (() => {
          const all = Array.from(document.querySelectorAll('div')).filter((d) => d.__rbMap);
          return all.map((d) => {
            const r = d.getBoundingClientRect();
            const cs = getComputedStyle(d);
            return { cls: (d.className || '').toString().slice(0, 60), w: Math.round(r.width), h: Math.round(r.height), pos: cs.position, inset: cs.inset, childCanvasCount: d.querySelectorAll('canvas').length };
          });
        })(),
        canvasCount: document.querySelectorAll('canvas').length,
      };
    })()`);
    evidence.street_diag = diag;
    evidence.street_tiles = { total: page.tileRequests.length, errors: page.tileRequests.filter((t) => t.status === "error" || (typeof t.status === "number" && t.status >= 400)).slice(0, 5) };
    evidence.console_errors = [...page.consoleErrors];
    console.log(`[street] map=${diag.mapExists} container=${JSON.stringify(diag.containerSize)} canvas=${diag.canvasSize?.w}x${diag.canvasSize?.h} styleLoaded=${diag.styleLoaded} zoom=${diag.zoom} tiles=${page.tileRequests.length}`);
    await page.screenshot(`${ROOT}docs/field-sales-os/s62b-live-street.png`);

    // toggle satellite
    page.tileRequests.length = 0;
    page.consoleErrors.length = 0;
    await page.evaluate(`(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent??'').trim()==='Satellite'); if (b) b.click(); return true; })()`);
    await delay(8000);
    // Sample AFTER a paint using map.once('idle') + preserveDrawingBuffer probe
    const sampleCanvas = async (label: string) => page.evaluate<any>(`(async () => {
      const hooked = Array.from(document.querySelectorAll('div')).find((d) => d.__rbMap);
      const map = hooked.__rbMap;
      const canvas = map.getCanvas();
      await new Promise((resolve) => { if (map.isMoving() || map.isZooming()) map.once('idle', resolve); else setTimeout(resolve, 300); });
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const px = new Uint8Array(4 * 400);
      const stats = [];
      for (const [fx, fy] of [[0.3,0.3],[0.5,0.5],[0.7,0.5],[0.5,0.7],[0.3,0.7]]) {
        gl.readPixels(Math.floor(w*fx)-10, Math.floor(h*fy)-10, 20, 20, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let sum = 0;
        for (let i = 0; i < px.length; i += 4) sum += px[i] + px[i+1] + px[i+2];
        stats.push(Math.round(sum / (px.length / 4 * 3)));
      }
      return { label: ${JSON.stringify(label)}, w, h, samples: stats };
    })()`);

    const satDiag = await page.evaluate<any>(`(() => {
      const hooked = Array.from(document.querySelectorAll('div')).find((d) => d.__rbMap);
      const map = hooked ? hooked.__rbMap : null;
      return {
        mapExists: Boolean(map),
        sources: map ? Object.keys(map.getStyle().sources) : [],
        parcelLayer: map ? Boolean(map.getLayer('parcel-boundary-outline')) : null,
        buildingLayer: map ? Boolean(map.getLayer('building-footprint-fill')) : null,
        zoom: map ? map.getZoom() : null,
      };
    })()`);
    const satellitePixels = await sampleCanvas("satellite");
    evidence.satellite_pixels = satellitePixels;
    console.log(`[pixels-satellite] samples=${satellitePixels.samples}`);
    evidence.satellite_diag = satDiag;
    evidence.satellite_tiles = { total: page.tileRequests.length, errors: page.tileRequests.filter((t) => t.status === "error" || (typeof t.status === "number" && t.status >= 400)).slice(0, 5), sample: page.tileRequests.slice(0, 4).map((t) => `${t.status} ${t.url.slice(0, 110)}`) };
    evidence.console_errors_after_satellite = [...page.consoleErrors];
    console.log(`[satellite] map=${satDiag.mapExists} sources=${satDiag.sources?.join(',')} tiles=${page.tileRequests.length} errors=${(evidence.satellite_tiles as any).errors.length}`);
    await page.screenshot(`${ROOT}docs/field-sales-os/s62b-live-satellite.png`);

    evidence.status = "DIAGNOSTIC-COMPLETE";
  } catch (error) {
    evidence.status = "FAIL";
    evidence.error = error instanceof Error ? error.message : String(error);
    console.error(evidence.error);
  } finally {
    try { await db.execute(sql`update users set password_hash = ${orig.password_hash}, must_reset = ${orig.must_reset} where id = ${user.id}`); } catch {}
    await page?.close();
    await stopProcess(chrome);
    await rm(profile, { recursive: true, force: true });
  }
  evidence.finished_at = new Date().toISOString();
  await writeFile(EVIDENCE, JSON.stringify(evidence, null, 2));
  console.log(`Evidence: ${EVIDENCE}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
