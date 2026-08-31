/**
 * S63 isolated browser acceptance — full-screen field map default on mobile.
 *
 * Pattern follows scripts/src/s60-map-quality-acceptance.ts / s61-jank-hunt.ts:
 * - isolated local database route_blitzer_blitz_test (guarded)
 * - disposable rep user (auto-suffixed username, deleted on exit)
 * - api-server + headless Chrome over CDP on loopback ports
 *
 * Verifies the map-first mobile UX:
 * 1. Rep at a phone viewport (390x844) opening a neighborhood page
 *    auto-lands in the FULL-SCREEN field map (fixed inset-0 wrapper), not the
 *    collapsed 420px box.
 * 2. "Back" returns to the detail view with the collapsed map + expand button.
 * 3. The expand control on the collapsed map re-opens the full-screen map.
 * 4. ?map=detail pins the summary-first layout (no auto-open).
 * 5. A manager at the same phone viewport does NOT auto-open.
 * 6. Esc closes the full-screen map.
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
const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const BASE_URL_HOST = "127.0.0.1";
const EVIDENCE_DIR = `${ROOT}docs/field-sales-os`;
const NEIGHBORHOOD_ID = 264; // S36 Synthetic Toledo Neighborhood (8 homes, has coords)

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

function guardedDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  // Accept both TCP and unix-socket forms; both must target the isolated DB.
  const socketMatch = raw.match(/^postgres(?:ql)?:\/\/([^@]+)?@?\/([^?]+)\?host=(.+)$/);
  let hostname: string;
  let database: string;
  if (socketMatch) {
    hostname = "localhost";
    database = socketMatch[2];
  } else {
    const url = new URL(raw);
    hostname = url.hostname;
    database = url.pathname.replace(/^\//, "");
  }
  if (![ "localhost", "127.0.0.1", "::1" ].includes(hostname)) {
    throw new Error("DATABASE_URL must point to a local PostgreSQL server");
  }
  if (database !== EXPECTED_DATABASE) throw new Error("isolated database guard failed");
  // Re-emit as TCP to the local postgres server; the .env form may use a
  // socket path that node:URL cannot parse.
  const resolved = `postgres://root@localhost/${EXPECTED_DATABASE}?host=/var/run/postgresql`;
  process.env.DATABASE_URL = resolved;
  return resolved;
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
      if (message.method === "Runtime.consoleAPICalled" && message.params?.type === "error") {
        const text = (message.params.args ?? []).map((a: any) => a.value ?? a.description ?? "").join(" ");
        this.consoleErrors.push(text);
      }
    });
    socket.addEventListener("close", () => {
      for (const waiter of this.pending.values()) waiter.reject(new Error("CDP socket closed"));
      this.pending.clear();
    });
  }

  static async connect(url: string): Promise<CdpPage> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", (event: any) => reject(new Error(`Chrome DevTools WebSocket failed: ${event?.message ?? "connection error"}`)), { once: true });
    });
    return new CdpPage(socket);
  }

  send(method: string, params?: Record<string, unknown>): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async navigate(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
    await waitFor("document readiness", async () => (await this.evaluate<string>("document.readyState")) === "complete");
  }

  async setViewport(width: number, height: number): Promise<void> {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  }

  async evaluate<T>(expression: string): Promise<T> {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      throw new Error(`evaluate failed: ${JSON.stringify(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)}`);
    }
    return result.result.value as T;
  }

  async bodyText(): Promise<string> {
    return this.evaluate<string>("document.body?.innerText ?? ''");
  }

  async clickText(text: string, selector = "button", rootSelector?: string): Promise<void> {
    const scope = rootSelector ? JSON.stringify(rootSelector) : "null";
    const clicked = await this.evaluate<boolean>(`(() => {
      const root = ${scope} ? document.querySelector(${scope}) : document;
      if (!root) return false;
      // Descendants only: the scope root's own textContent contains every
      // child label, so including it would match the container instead of
      // the control.
      const els = Array.from(root.querySelectorAll(${JSON.stringify(selector)}));
      const target = els.find((el) => (el.textContent ?? '').replace(/\\s+/g, ' ').trim().includes(${JSON.stringify(text)}));
      if (!target) return false;
      target.click();
      return true;
    })()`);
    if (!clicked) throw new Error(`could not click "${text}" (${selector}${rootSelector ? ` in ${rootSelector}` : ""})`);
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
  return page;
}

function startProcess(command: string, env: NodeJS.ProcessEnv, capture = false): ChildProcess {
  return spawn("sh", ["-c", command], { cwd: ROOT, env, stdio: ["ignore", capture ? "pipe" : "ignore", capture ? "pipe" : "ignore"] });
}

async function main(): Promise<void> {
  const databaseUrl = guardedDatabaseUrl();
  process.env.SESSION_SECRET = "s63-disposable-browser-session";
  process.env.NODE_ENV = "test";
  await mkdir_p();

  const { db } = await import("@workspace/db");

  // Disposable rep user — s36 style, but auto-suffixed and removed on exit.
  const repUsername = `S63 Rep ${randomUUID().slice(0, 8)}`;
  const repPassword = `s63-rep-${randomUUID()}`;
  let repUserId: number | undefined;
  const managerUsername = "Erica Torres";
  const managerPassword = `s63-mgr-${randomUUID()}`;

  const { rows: teamRows } = await db.execute(sql`select team_id from team_memberships limit 1`) as unknown as { rows: Array<{ team_id: number }> };
  const teamId = teamRows[0]?.team_id;
  if (!teamId) throw new Error("no team_memberships row found to attach the disposable rep to");

  const repInsert = await db.execute(sql`insert into users (username, first_name, last_name, role, password_hash, must_reset) values (${repUsername}, 'S63', 'Rep Probe', 'rep', ${hashPassword(repPassword)}, false) returning id`);
  repUserId = (repInsert.rows[0] as { id: number }).id;
  await db.execute(sql`insert into team_memberships (user_id, team_id, role, status) values (${repUserId}, ${teamId}, 'rep', 'active')`);

  // Temporarily borrow the fixture manager for the manager-viewport case.
  const mgrResult = await db.execute(sql`select id from users where username = ${managerUsername} limit 1`);
  const managerId = (mgrResult.rows[0] as { id: number } | undefined)?.id;
  if (!managerId) throw new Error(`missing fixture manager ${managerUsername}`);
  const originalManager = await db.execute(sql`select password_hash, must_reset, deactivated_at from users where id = ${managerId}`);
  const mgrRow = originalManager.rows[0] as { password_hash: string | null; must_reset: boolean; deactivated_at: string | null };
  await db.execute(sql`update users set password_hash = ${hashPassword(managerPassword)}, must_reset = false, deactivated_at = null where id = ${managerId}`);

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
  const profile = await mkdtemp(`${tmpdir()}/s63-chrome-`);
  const chrome = startProcess(
    `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} about:blank`,
    process.env,
  );

  const evidence: Record<string, unknown> = {
    started_at: new Date().toISOString(),
    database: EXPECTED_DATABASE,
    neighborhood_id: NEIGHBORHOOD_ID,
    checks: {} as Record<string, unknown>,
  };

  let page!: CdpPage;
  try {
    await waitFor("Route Blitzer API health", async () => (await fetch(`${apiBase}/api/healthz`)).ok);
    page = await chromePage(chromePort);

    const fullScreenState = async (): Promise<{ open: boolean; height: number; width: number; canvasH: number }> =>
      page.evaluate(`(() => {
        const wrapper = document.querySelector('div.fixed.inset-0.z-40');
        const canvas = document.querySelector('canvas.maplibregl-canvas');
        return {
          open: Boolean(wrapper),
          height: wrapper ? wrapper.clientHeight : 0,
          width: wrapper ? wrapper.clientWidth : 0,
          canvasH: canvas ? canvas.clientHeight : 0,
        };
      })()`);

    // ---------- 1. Rep, phone viewport: auto-open ----------
    await page.setViewport(390, 844);
    await login(page, apiBase, repUsername, repPassword);
    await page.navigate(`${apiBase}/neighborhoods/${NEIGHBORHOOD_ID}`);
    await waitFor("rep mobile page", async () => (await page.bodyText()).includes("Log This Door"));
    await delay(1500); // session + data + effect settle
    const repMobile = await fullScreenState();
    (evidence.checks as any).rep_mobile_auto_open = {
      full_screen_wrapper: repMobile.open,
      wrapper_height: repMobile.height,
      viewport: [390, 844],
      canvas_height: repMobile.canvasH,
      body_scroll_locked: await page.evaluate<boolean>("document.body.style.overflow === 'hidden'"),
    };
    if (!repMobile.open || repMobile.height < 800) throw new Error("rep at phone viewport did not auto-open the full-screen map");

    // ---------- 2. Back returns to detail view with collapsed map ----------
    await page.clickText("Back", "button", "div.fixed.inset-0.z-40");
    await waitFor("detail view after Back", async () => !(await fullScreenState()).open);
    const expandBtn = await page.evaluate<boolean>(`(() => {
      const btn = document.querySelector('button[aria-label="Expand to full-screen field map"]');
      return Boolean(btn) && btn.clientHeight > 0;
    })()`);
    (evidence.checks as any).back_to_detail = {
      full_screen_closed: true,
      expand_button_visible: expandBtn,
    };
    if (!expandBtn) throw new Error("expand button missing on collapsed map after Back");

    // ---------- 3. Expand button re-opens full-screen ----------
    await page.evaluate(`document.querySelector('button[aria-label="Expand to full-screen field map"]').click()`);
    await waitFor("expand re-open", async () => (await fullScreenState()).open);
    (evidence.checks as any).expand_button_reopens = true;

    // ---------- 4. Esc closes ----------
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await waitFor("Esc closes full-screen map", async () => !(await fullScreenState()).open);
    (evidence.checks as any).esc_closes = true;

    // ---------- 5. map=detail pins summary-first for rep ----------
    await page.navigate(`${apiBase}/neighborhoods/${NEIGHBORHOOD_ID}?map=detail`);
    await waitFor("map=detail page", async () => (await page.bodyText()).includes("Log This Door"));
    await delay(1500);
    const detailPinned = await fullScreenState();
    (evidence.checks as any).map_detail_pinned = { auto_open_suppressed: !detailPinned.open };
    if (detailPinned.open) throw new Error("?map=detail did not suppress auto-open for rep");

    // ---------- 6. Manager at phone viewport does NOT auto-open ----------
    await logout(page);
    await login(page, apiBase, managerUsername, managerPassword);
    await page.navigate(`${apiBase}/neighborhoods/${NEIGHBORHOOD_ID}`);
    await waitFor("manager mobile page", async () => (await page.bodyText()).includes("Log This Door"));
    await delay(1500);
    const mgrMobile = await fullScreenState();
    (evidence.checks as any).manager_mobile_no_auto_open = { suppressed: !mgrMobile.open };
    if (mgrMobile.open) throw new Error("manager at phone viewport unexpectedly auto-opened the map");

    // ---------- 7. map=full deep link works for manager (desktop too) ----------
    await page.setViewport(1440, 900);
    await page.navigate(`${apiBase}/neighborhoods/${NEIGHBORHOOD_ID}?map=full`);
    await waitFor("map=full page", async () => (await page.bodyText()).includes("Log This Door"));
    await delay(1500);
    const mgrDeepLink = await fullScreenState();
    (evidence.checks as any).map_full_deep_link_desktop = {
      full_screen_wrapper: mgrDeepLink.open,
      wrapper_width: mgrDeepLink.width,
    };
    if (!mgrDeepLink.open) throw new Error("?map=full deep link did not open the full-screen map on desktop");

    (evidence.checks as any).console_errors = page.consoleErrors.filter((e) => !e.includes("favicon"));
    if ((evidence.checks as any).console_errors.length > 0) throw new Error(`console errors: ${JSON.stringify((evidence.checks as any).console_errors)}`);

    (evidence as any).status = "PASS";
    console.log("S63 PASS — full-screen field map default verified");
  } catch (error) {
    (evidence as any).status = "FAIL";
    (evidence as any).error = error instanceof Error ? error.message : String(error);
    console.error("S63 FAIL:", (evidence as any).error);
    if (page) {
      (evidence as any).body_snippet = (await page.bodyText().catch(() => "")).slice(0, 800);
    }
    (evidence as any).server_log_tail = serverLog.join("").slice(-2000);
    process.exitCode = 1;
  } finally {
    await writeFile(`${EVIDENCE_DIR}/s63-fullscreen-map-default-acceptance.json`, JSON.stringify(evidence, null, 2));
    await stopProcess(chrome);
    await stopProcess(server);
    await rm(profile, { recursive: true, force: true });
    // restore manager, remove disposable rep
    await db.execute(sql`update users set password_hash = ${mgrRow.password_hash}, must_reset = ${mgrRow.must_reset}, deactivated_at = ${mgrRow.deactivated_at} where id = ${managerId}`);
    if (repUserId != null) {
      // Enrolling the membership auto-adds campaign member rows (FK children)
      // — remove them first or the user delete cascades into an FK violation.
      await db.execute(sql`delete from blitz_campaign_members where team_membership_id in (select id from team_memberships where user_id = ${repUserId})`);
      await db.execute(sql`delete from team_memberships where user_id = ${repUserId}`);
      await db.execute(sql`delete from users where id = ${repUserId}`);
    }
    process.exit(process.exitCode ?? 0);
  }
}

async function login(page: CdpPage, apiBase: string, username: string, password: string): Promise<void> {
  await page.navigate(`${apiBase}/login`);
  await waitFor("login form", async () => (await page.bodyText()).includes("Sign in"));
  await page.evaluate(`(() => {
    const u = document.querySelector('input#username');
    const p = document.querySelector('input#password');
    if (!u || !p) throw new Error('login inputs not found');
    const set = (el, value) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set(u, ${JSON.stringify(username)});
    set(p, ${JSON.stringify(password)});
  })()`);
  await page.clickText("Sign in");
  await waitFor("authenticated app", async () => !(await page.evaluate<string>("location.pathname")).includes("/login"));
}

async function logout(page: CdpPage): Promise<void> {
  await page.evaluate(`fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).then(() => (window.location.href = '/login'))`);
  await waitFor("logged out", async () => (await page.evaluate<string>("location.pathname")).includes("/login"));
}

async function mkdir_p(): Promise<void> {
  const { mkdir } = await import("node:fs/promises");
  await mkdir(EVIDENCE_DIR, { recursive: true });
}

main().catch((error) => {
  console.error("S63 fatal:", error);
  process.exit(1);
});
