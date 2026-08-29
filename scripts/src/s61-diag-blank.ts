/**
 * S61 diagnosis — why do pages go blank mid-sweep?
 * Hypothesis: PWA service worker (workbox, registerType autoUpdate) takes control
 * after first navigations and serves a stale/broken shell.
 */
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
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
const FIXTURE_USERNAME = "Erica Torres";
const FIXTURE_PASSWORD = `s61-diag-${randomUUID()}`;

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

function guardedDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) throw new Error("local pg required");
  url.pathname = `/${EXPECTED_DATABASE}`;
  url.search = "";
  process.env.DATABASE_URL = url.toString();
  return url.toString();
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
        this.consoleErrors.push(m.params?.exceptionDetails?.exception?.description ?? m.params?.exceptionDetails?.text ?? "exception");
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
  async fill(selector: string, value: string): Promise<void> {
    const ok = await this.evaluate<boolean>(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; const s = Object.getOwnPropertyDescriptor(el.constructor.prototype,'value')?.set ?? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set; s?.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    if (!ok) throw new Error(`fill ${selector} failed`);
  }
  async clickText(text: string): Promise<void> {
    const ok = await this.evaluate<boolean>(`(() => { const n = Array.from(document.querySelectorAll('button')).find(e => (e.textContent??'').replace(/\\s+/g,' ').trim().includes(${JSON.stringify(text)})); if (!n) return false; n.click(); return true; })()`);
    if (!ok) throw new Error(`click ${text} failed`);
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
  process.env.SESSION_SECRET = "s61-diag-session";
  process.env.NODE_ENV = "test";
  const { db } = await import("@workspace/db");
  const ur = await db.execute(sql`select id, password_hash, must_reset from users where username = ${FIXTURE_USERNAME} limit 1`);
  const user = ur.rows[0] as { id: number; password_hash: string | null; must_reset: boolean };
  const orig = { password_hash: user.password_hash, must_reset: user.must_reset };
  await db.execute(sql`update users set password_hash = ${hashPassword(FIXTURE_PASSWORD)}, must_reset = false where id = ${user.id}`);

  const apiPort = await freePort();
  const chromePort = await freePort();
  const apiBase = `http://${BASE_URL_HOST}:${apiPort}`;
  const server = spawn("sh", ["-c", `node -e 'const u=new URL(process.env.DATABASE_URL||"");if(u.pathname!=="/${EXPECTED_DATABASE}")process.exit(2)' && exec node artifacts/api-server/dist/index.mjs`], { cwd: ROOT, env: { ...process.env, DATABASE_URL: databaseUrl, PORT: String(apiPort) }, stdio: ["ignore", "ignore", "ignore"] });
  const profile = await mkdtemp(`${tmpdir()}/s61diag-`);
  const chrome = spawn("sh", ["-c", `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} about:blank`], { cwd: ROOT, env: process.env, stdio: ["ignore", "ignore", "ignore"] });

  let page!: CdpPage;
  try {
    await waitFor("api health", async () => (await fetch(`${apiBase}/api/healthz`)).ok);
    page = await chromePage(chromePort);

    await page.navigate(`${apiBase}/login`);
    await waitFor("login form", async () => (await page.evaluate<string>("document.body?.innerText ?? ''")).includes("Sign in"));
    await page.fill("input#username", FIXTURE_USERNAME);
    await page.fill("input#password", FIXTURE_PASSWORD);
    await page.clickText("Sign in");
    await waitFor("authed", async () => !(await page.evaluate<string>("location.pathname")).includes("/login"));

    // Sequence replicating the sweep, with SW + DOM diagnostics after each nav
    const seq = ["/campaigns", "/manager", "/team", "/campaigns", "/campaigns"];
    for (const path of seq) {
      page.consoleErrors.length = 0;
      await page.navigate(`${apiBase}${path}`);
      await delay(2500);
      const diag = await page.evaluate<any>(`(() => {
        const reg = navigator.serviceWorker;
        return Promise.resolve(reg?.getRegistrations?.() ?? []).then((regs) => ({
          path: location.pathname,
          html_len: document.documentElement.outerHTML.length,
          root_children: document.getElementById('root')?.children.length ?? -1,
          body_text_len: (document.body?.innerText ?? '').trim().length,
          body_text_head: (document.body?.innerText ?? '').trim().slice(0, 120),
          sw_registrations: regs.length,
          sw_controller: Boolean(navigator.serviceWorker?.controller),
          sw_scope: regs[0]?.scope ?? null,
          sw_active: regs[0]?.active?.scriptURL ?? null,
        }));
      })()`);
      console.log(`[diag] ${JSON.stringify(diag)}`);
      if (page.consoleErrors.length) console.log(`[diag] console errors:`, page.consoleErrors.slice(0, 5));
    }
  } finally {
    try { await db.execute(sql`update users set password_hash = ${orig.password_hash}, must_reset = ${orig.must_reset} where id = ${user.id}`); } catch {}
    await page?.close();
    await stopProcess(chrome);
    await rm(profile, { recursive: true, force: true });
    await stopProcess(server);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
