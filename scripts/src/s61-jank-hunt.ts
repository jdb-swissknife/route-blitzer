/**
 * S61 pre-fix jank hunt — drive every page, verify deep links, catch console/network jank.
 *
 * Pattern follows scripts/src/s60-map-quality-acceptance.ts:
 * - isolated local database route_blitzer_blitz_test (guarded)
 * - fixture user "Erica Torres" (manager, campaigns 1 + 218)
 * - api-server + headless Chrome over CDP on loopback ports
 *
 * Verifies per page (390px + 1440px):
 * - page renders (body text non-trivial, no AppErrorBoundary fallback)
 * - no horizontal overflow
 * - zero console errors
 * - zero failed (status >= 400) or network-error API calls
 * - deep-link probe: pages that read ?campaignId= via location.split("?")
 *   must actually apply the filter (expected to FAIL pre-fix — that's the point)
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
const FIXTURE_USERNAME = "Erica Torres";
const FIXTURE_PASSWORD = `s61-jank-${randomUUID()}`;
const EVIDENCE_DIR = `${ROOT}docs/field-sales-os`;
const DEEPLINK_CAMPAIGN_ID = 218; // Erica Altoona Field Test (active)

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

type NetworkEntry = { url: string; status: number | "error" | "pending" };

class CdpPage {
  private readonly socket: any;
  private nextId = 1;
  private readonly pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  readonly consoleErrors: string[] = [];
  readonly network: NetworkEntry[] = [];
  private readonly pendingApiCalls: string[] = [];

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
        if (typeof url === "string" && url.includes("/api/")) {
          this.pendingApiCalls.push(message.params.requestId);
          this.network.push({ url, status: "pending" });
          (this.network[this.network.length - 1] as any).requestId = message.params.requestId;
        }
      }
      if (message.method === "Network.responseReceived" || message.method === "Network.loadingFailed") {
        const entry = this.network.find((e) => (e as any).requestId === message.params?.requestId && e.status === "pending");
        if (entry) {
          entry.status = message.method === "Network.loadingFailed"
            ? "error"
            : (message.params?.response?.status ?? "error");
        }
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

  enableStreamAbort(): void {
    // Fetch domain: abort every /api/suggestions/stream request at the network
    // layer. Used to prove the SSE stream causes the connection-pool stall.
    this.socket.addEventListener("message", (event: any) => {
      const message = JSON.parse(String(event.data));
      if (message.method === "Fetch.requestPaused") {
        const url = String(message.params?.request?.url ?? "");
        if (url.includes("/api/suggestions/stream")) {
          void this.send("Fetch.failRequest", { requestId: message.params.requestId, errorReason: "BlockedByClient" })
            .catch(() => undefined);
        } else {
          void this.send("Fetch.continueRequest", { requestId: message.params.requestId })
            .catch(() => undefined);
        }
      }
    });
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

  async overflowPx(): Promise<number> {
    const overflow = await this.evaluate<{ scrollWidth: number; clientWidth: number }>("({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })");
    return Math.max(0, overflow.scrollWidth - overflow.clientWidth);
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
  const page = CdpPage.connect(target.webSocketDebuggerUrl);
  const connected = await page;
  await connected.send("Page.enable");
  await connected.send("Runtime.enable");
  await connected.send("Network.enable");
  return connected;
}

function startProcess(command: string, env: NodeJS.ProcessEnv, capture = false): ChildProcess {
  return spawn("sh", ["-c", command], { cwd: ROOT, env, stdio: ["ignore", capture ? "pipe" : "ignore", capture ? "pipe" : "ignore"] });
}

async function main(): Promise<void> {
  const databaseUrl = guardedDatabaseUrl();
  process.env.SESSION_SECRET = "s61-disposable-browser-session";
  process.env.NODE_ENV = "test";
  await mkdir(EVIDENCE_DIR, { recursive: true });

  const { db } = await import("@workspace/db");

  const userResult = await db.execute(sql`select id, password_hash, must_reset, deactivated_at from users where username = ${FIXTURE_USERNAME} limit 1`);
  const user = userResult.rows[0] as { id: number; password_hash: string | null; must_reset: boolean } | undefined;
  if (!user) throw new Error(`missing fixture user ${FIXTURE_USERNAME}`);
  const originalUser = { password_hash: user.password_hash, must_reset: user.must_reset };
  await db.execute(sql`update users set password_hash = ${hashPassword(FIXTURE_PASSWORD)}, must_reset = false, deactivated_at = null where id = ${user.id}`);

  const apiPort = await freePort();
  const chromePort = await freePort();
  const apiBase = `http://${BASE_URL_HOST}:${apiPort}`;

  const serverLog: string[] = [];
  const server = startProcess(
    `node -e 'const u = new URL(process.env.DATABASE_URL || ""); if (!["localhost","127.0.0.1","::1"].includes(u.hostname) || u.pathname !== "/${EXPECTED_DATABASE}") process.exit(2)' && exec node artifacts/api-server/dist/index.mjs`,
    { ...process.env, DATABASE_URL: databaseUrl, PORT: String(apiPort) },
    true,
  );
  server.stdout?.on("data", (chunk: Buffer) => { serverLog.push(chunk.toString()); });
  server.stderr?.on("data", (chunk: Buffer) => { serverLog.push(chunk.toString()); });
  const profile = await mkdtemp(`${tmpdir()}/s61-chrome-`);
  const chrome = startProcess(
    `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} about:blank`,
    process.env,
  );

  const evidence: Record<string, unknown> = {
    started_at: new Date().toISOString(),
    database: EXPECTED_DATABASE,
    fixture_user: FIXTURE_USERNAME,
    deep_link_campaign_id: DEEPLINK_CAMPAIGN_ID,
    pages: [] as Array<Record<string, unknown>>,
    deep_links: [] as Array<Record<string, unknown>>,
    login: {} as Record<string, unknown>,
  };

  let page!: CdpPage;
  try {
    await waitFor("Route Blitzer API health", async () => (await fetch(`${apiBase}/api/healthz`)).ok);
    page = await chromePage(chromePort);
    // CAUSAL TEST: block the SSE stream at the network level so the page pool
    // never holds a hanging /api/suggestions/stream connection.
    await page.send("Fetch.enable", {
      patterns: [{ urlPattern: "*api/suggestions/stream*", requestStage: "Request" }],
    });
    page.enableStreamAbort();

    // ---------- login ----------
    await page.setViewport(390, 844);
    await page.navigate(`${apiBase}/login`);
    await waitFor("login form", async () => (await page.bodyText()).includes("Sign in"));
    await page.fill("input#username", FIXTURE_USERNAME);
    await page.fill("input#password", FIXTURE_PASSWORD);
    page.consoleErrors.length = 0;
    page.network.length = 0;
    await page.clickText("Sign in");
    await waitFor("authenticated app", async () => !(await page.evaluate<string>("location.pathname")).includes("/login"));
    (evidence.login as Record<string, unknown>).ok = true;
    (evidence.login as Record<string, unknown>).landing_path = await page.evaluate<string>("location.pathname");
    (evidence.login as Record<string, unknown>).console_errors = [...page.consoleErrors];
    (evidence.login as Record<string, unknown>).api_failures = page.network.filter((e) => e.status === "error" || (typeof e.status === "number" && e.status >= 400)).map((e) => `${e.status} ${e.url}`);
    await page.screenshot(`${EVIDENCE_DIR}/s61-login-mobile.png`);

    // ---------- page sweep ----------
    // label, path, expectedText (must appear once loaded), hasDeeplink
    const pages: Array<{ label: string; path: string; expect: string; deeplink?: boolean }> = [
      { label: "root", path: "/", expect: "" },
      { label: "daily-route", path: "/daily-route", expect: "" },
      { label: "territory", path: "/territory", expect: "" },
      { label: "board", path: "/board", expect: "" },
      { label: "calendar", path: "/calendar", expect: "" },
      { label: "jobs", path: "/jobs", expect: "" },
      { label: "coaching", path: "/coaching", expect: "" },
      { label: "manager", path: "/manager", expect: "" },
      { label: "team", path: "/team", expect: "" },
      { label: "campaigns", path: "/campaigns", expect: "" },
      { label: "knowledge-captures", path: "/knowledge-captures", expect: "" },
      { label: "door-log (unrouted)", path: "/door-log", expect: "" },
    ];

    for (const viewport of [{ width: 390, height: 844, label: "mobile-390" }, { width: 1440, height: 900, label: "desktop" }]) {
      await page.setViewport(viewport.width, viewport.height);
      for (const target of pages) {
        page.consoleErrors.length = 0;
        page.network.length = 0;
        const entry: Record<string, unknown> = { viewport: viewport.label, page: target.label, path: target.path };
        try {
          await page.navigate(`${apiBase}${target.path}`);
          // wait for any content beyond the initial shell: skeleton gone / body settled
          await delay(2_500);
          const diag = await page.evaluate<any>(`(() => ({
            html_len: document.documentElement.outerHTML.length,
            root_children: document.getElementById('root')?.children.length ?? -1,
            body_text: (document.body?.innerText ?? '').trim(),
          }))()`);
          const text = String(diag.body_text ?? "");
          entry.body_chars = text.length;
          entry.body_head = text.slice(0, 100);
          entry.html_len = diag.html_len;
          entry.root_children = diag.root_children;
          entry.error_boundary = text.includes("Route Blitzer could not render this view");
          entry.not_found = text.includes("404") || /page not found/i.test(text);
          entry.console_errors = [...page.consoleErrors];
          entry.api_failures = page.network
            .filter((e) => e.status === "error" || (typeof e.status === "number" && e.status >= 400))
            .map((e) => `${e.status} ${e.url}`);
          entry.api_pending = page.network.filter((e) => e.status === "pending").map((e) => e.url);
          entry.overflow_px = await page.overflowPx();
          if (viewport.label === "mobile-390") {
            await page.screenshot(`${EVIDENCE_DIR}/s61-${target.label.replace(/[^a-z0-9-]/gi, "_")}-mobile.png`);
          }
        } catch (error) {
          entry.fatal = error instanceof Error ? error.message : String(error);
          entry.api_pending_at_fatal = page.network.filter((e) => e.status === "pending").map((e) => e.url);
        }
        (evidence.pages as Array<Record<string, unknown>>).push(entry);
        console.log(`[page] ${viewport.label} ${target.label}: ${entry.fatal ? `FATAL ${entry.fatal}` : `${entry.body_chars} chars, ${((entry.console_errors as string[]) ?? []).length} console errors, ${((entry.api_failures as string[]) ?? []).length} api failures, overflow ${entry.overflow_px}px`}`);
      }
    }

    // ---------- stall-phase socket forensics ----------
    // When the first page shows body_chars <= 20 (stuck on Loading...),
    // pause so an external `ss` can count Chrome->api sockets live.
    for (const p of (evidence.pages as Array<Record<string, unknown>>)) {
      if (p.viewport === "mobile-390" && Number(p.body_chars ?? 0) <= 20) {
        (evidence as any).first_stuck_page = p.page;
        break;
      }
    }
    if ((evidence as any).first_stuck_page) {
      console.log(`[forensics] first stuck page: ${(evidence as any).first_stuck_page}; api port ${apiPort}; pausing 45s for external socket inspection`);
      await delay(45_000);
    }

    // ---------- deep-link probes (?campaignId=218) ----------
    // These pages read queryCampaignId from location.split("?") — the suspected dead pattern.
    // A working deep link should show campaign-scoped content. We probe both the
    // visible result and whether the page's campaign selector reflects the filter.
    const deepLinkTargets = [
      { label: "calendar", path: "/calendar" },
      { label: "board", path: "/board" },
      { label: "jobs", path: "/jobs" },
      { label: "manager", path: "/manager" },
    ];
    await page.setViewport(390, 844);
    for (const target of deepLinkTargets) {
      page.consoleErrors.length = 0;
      page.network.length = 0;
      const entry: Record<string, unknown> = { page: target.label, path: `${target.path}?campaignId=${DEEPLINK_CAMPAIGN_ID}` };
      try {
        await page.navigate(`${apiBase}${target.path}?campaignId=${DEEPLINK_CAMPAIGN_ID}`);
        await delay(2_500);
        const text = await page.bodyText();
        // What API calls did the page actually make? If the filter were honored,
        // we expect fetches containing campaignId=218.
        const campaignScopedCalls = page.network.filter((e) => e.url.includes(`campaignId=${DEEPLINK_CAMPAIGN_ID}`)).map((e) => e.url);
        const campaignAgnosticCalls = page.network.filter((e) => !e.url.includes("campaignId=")).map((e) => e.url);
        entry.campaign_scoped_api_calls = campaignScopedCalls;
        entry.campaign_agnostic_api_calls = campaignAgnosticCalls.length;
        entry.campaign_name_visible = text.includes("Altoona");
        entry.console_errors = [...page.consoleErrors];
        entry.api_failures = page.network
          .filter((e) => e.status === "error" || (typeof e.status === "number" && e.status >= 400))
          .map((e) => `${e.status} ${e.url}`);
      } catch (error) {
        entry.fatal = error instanceof Error ? error.message : String(error);
      }
      (evidence.deep_links as Array<Record<string, unknown>>).push(entry);
      console.log(`[deeplink] ${target.label}: scoped calls=${(entry.campaign_scoped_api_calls as string[]).length}, agnostic=${entry.campaign_agnostic_api_calls}, name visible=${entry.campaign_name_visible}, errors=${((entry.console_errors as string[]) ?? []).length}`);
    }

    // ---------- dead route + PWA manifest ----------
    await page.navigate(`${apiBase}/door-log`);
    await delay(1_500);
    (evidence as any).door_log_routed = !(await page.bodyText()).includes("404") === false ? "not-found" : "renders";
    console.log(`[door-log] ${(evidence as any).door_log_routed}`);

    await page.navigate(`${apiBase}/manifest.webmanifest`);
    await delay(1_000);
    (evidence as any).manifest_body = (await page.evaluate<string>("document.body?.innerText?.slice(0, 200) ?? ''"));
    console.log(`[manifest] ${(evidence as any).manifest_body.slice(0, 80)}`);
  } finally {
    try { await db.execute(sql`update users set password_hash = ${originalUser.password_hash}, must_reset = ${originalUser.must_reset} where id = ${user.id}`); }
    catch (error) { console.error("user restore failed", error); }
    await page?.close();
    await stopProcess(chrome);
    await rm(profile, { recursive: true, force: true });
    await stopProcess(server);
  }

  evidence.finished_at = new Date().toISOString();
  (evidence as any).server_log_tail = serverLog.slice(-40).join("");
  await writeFile(`${EVIDENCE_DIR}/s61-jank-hunt.json`, JSON.stringify(evidence, null, 2));
  console.log(`\nEvidence: docs/field-sales-os/s61-jank-hunt.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
