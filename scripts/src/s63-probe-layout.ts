/**
 * S63 layout probe — measures how the full-screen field map workspace divides
 * vertical space on a phone viewport, and captures a screenshot.
 * Disposable: temp rep user, isolated DB, everything cleaned up on exit.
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
const NEIGHBORHOOD_ID = 264;

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, BASE_URL_HOST, () => resolve());
  });
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitFor(name: string, fn: () => Promise<boolean>, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await delay(200);
  }
  throw new Error(`timed out waiting for ${name}`);
}

async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([new Promise<void>((r) => child.once("exit", () => r())), delay(1_000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

async function main(): Promise<void> {
  const dbUrl = `postgres://root@localhost/${EXPECTED_DATABASE}?host=/var/run/postgresql`;
  process.env.DATABASE_URL = dbUrl;
  process.env.SESSION_SECRET = "s63-probe-session";
  process.env.NODE_ENV = "test";

  const { db } = await import("@workspace/db");
  const repUsername = `S63 Probe ${randomUUID().slice(0, 8)}`;
  const repPassword = `s63-probe-${randomUUID()}`;
  const ins = await db.execute(sql`insert into users (username, first_name, last_name, role, password_hash, must_reset) values (${repUsername}, 'S63', 'Probe', 'rep', ${hashPassword(repPassword)}, false) returning id`);
  const repUserId = (ins.rows[0] as { id: number }).id;
  const tm = await db.execute(sql`select team_id from team_memberships limit 1`);
  const teamId = (tm.rows[0] as { team_id: number }).team_id;
  const tmIns = await db.execute(sql`insert into team_memberships (user_id, team_id, role, status) values (${repUserId}, ${teamId}, 'rep', 'active') returning id`);
  const tmId = (tmIns.rows[0] as { id: number }).id;

  const apiPort = await freePort();
  const chromePort = await freePort();
  const apiBase = `http://${BASE_URL_HOST}:${apiPort}`;
  const server = spawn("sh", ["-c", `exec node artifacts/api-server/dist/index.mjs`], {
    cwd: ROOT, env: { ...process.env, PORT: String(apiPort) }, stdio: ["ignore", "ignore", "ignore"],
  });
  const profile = await mkdtemp(`${tmpdir()}/s63p-chrome-`);
  const chrome = spawn("sh", ["-c", `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} --window-size=390,844 about:blank`], { cwd: ROOT, stdio: "ignore" });

  let socket: any;
  let nextId = 1;
  const pending = new Map();
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<any>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async <T,>(expression: string): Promise<T> => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
    return r.result.value as T;
  };

  try {
    await waitFor("API health", async () => (await fetch(`${apiBase}/api/healthz`).catch(() => ({ ok: false } as Response))).ok);
    await waitFor("Chrome target", async () => {
      const list = await fetch(`http://${BASE_URL_HOST}:${chromePort}/json/list`).then((r) => r.json()).catch(() => []);
      const target = (list as Array<{ type: string; webSocketDebuggerUrl?: string }>).find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (!target?.webSocketDebuggerUrl) return false;
      socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise<void>((res, rej) => { socket.addEventListener("open", () => res(), { once: true }); socket.addEventListener("error", () => rej(new Error("ws")), { once: true }); });
      return true;
    });
    socket.addEventListener("message", (event: any) => {
      const m = JSON.parse(String(event.data));
      if (m.id && pending.has(m.id)) {
        const w = pending.get(m.id); pending.delete(m.id);
        m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result);
      }
    });
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

    // login
    await send("Page.navigate", { url: `${apiBase}/login` });
    await waitFor("document ready", async () => (await evaluate<string>("document.readyState")) === "complete");
    await waitFor("login form", async () => (await evaluate<string>("document.body?.innerText ?? ''")).includes("Sign in"));
    await evaluate(`(() => {
      const set = (el, v) => { const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('input#username'), ${JSON.stringify(repUsername)});
      set(document.querySelector('input#password'), ${JSON.stringify(repPassword)});
    })()`);
    await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Sign in')).click()`);
    await waitFor("authed", async () => !(await evaluate<string>("location.pathname")).includes("/login"));

    await send("Page.navigate", { url: `${apiBase}/neighborhoods/${NEIGHBORHOOD_ID}` });
    await waitFor("page", async () => (await evaluate<string>("document.body?.innerText ?? ''")).includes("Log This Door"));
    await delay(5000); // full settle

    const layout = await evaluate<Record<string, unknown>>(`(() => {
      const wrapper = document.querySelector('div.fixed.inset-0.z-40');
      if (!wrapper) return { error: 'no full-screen wrapper' };
      const kids = Array.from(wrapper.children).map((c) => {
        const cs = getComputedStyle(c);
        return { tag: c.tagName, cls: String(c.className).slice(0, 60), h: c.clientHeight, shrink: cs.flexShrink, grow: cs.flexGrow, basis: cs.flexBasis };
      });
      const canvas = document.querySelector('canvas.maplibregl-canvas');
      const mapRoot = canvas ? canvas.closest('.relative, div[class*="overflow-hidden"]') : null;
      return {
        wrapper_h: wrapper.clientHeight,
        children: kids,
        canvas_h: canvas ? canvas.clientHeight : 0,
        canvas_style_h: canvas ? canvas.style.height : '',
        map_root_h: mapRoot ? mapRoot.clientHeight : 0,
        wrapper_scroll_h: wrapper.scrollHeight,
      };
    })()`);
    console.log(JSON.stringify(layout, null, 2));

    await send("Page.captureScreenshot", { format: "png", fromSurface: true }).then(async (r) => {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(`${ROOT}docs/field-sales-os/s63-fullscreen-map-mobile.png`, Buffer.from(r.data, "base64"));
      console.log("screenshot: docs/field-sales-os/s63-fullscreen-map-mobile.png");
    });
  } catch (e) {
    try {
      console.error("debug url:", await evaluate<string>("location.href"));
      console.error("debug readyState:", await evaluate<string>("document.readyState"));
      console.error("debug body:", (await evaluate<string>("document.body?.innerText ?? ''")).slice(0, 300));
    } catch {}
    throw e;
  } finally {
    try { socket?.close(); } catch {}
    await stopProcess(chrome);
    await stopProcess(server);
    await rm(profile, { recursive: true, force: true });
    await db.execute(sql`delete from blitz_campaign_members where team_membership_id = ${tmId}`);
    await db.execute(sql`delete from team_memberships where id = ${tmId}`);
    await db.execute(sql`delete from users where id = ${repUserId}`);
  }
}

main().catch((e) => { console.error("probe fatal:", e); process.exit(1); });
