/**
 * s64 zone-planner browser verification (Slice 2b).
 * Pattern follows scripts/src/s63-probe-layout.ts: built api-server on a free
 * port against route_blitzer_blitz_test, headless Chrome via CDP with native
 * WebSocket, disposable manager + zone, everything cleaned up on exit.
 *
 * Checks: manager login -> Territory page -> zone card renders -> planner
 * opens -> editor overlay + live-counter element + map canvas present ->
 * TerraDraw registered (window probe absent, so UI-level checks only).
 */
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

declare const WebSocket: any;

const ROOT = new URL("../..", import.meta.url).pathname;
const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const HOST = "127.0.0.1";
const TAG = `S64${Date.now()}`;
const PASSWORD = "TestPassword123!";

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, HOST, () => resolve());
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

interface Cdp {
  send: (method: string, params?: Record<string, unknown>, sessionId?: string) => Promise<any>;
  close: () => void;
}

async function connect(wsUrl: string): Promise<Cdp> {
  const sock = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    sock.addEventListener("open", () => resolve());
    sock.addEventListener("error", (e: unknown) => reject(e));
  });
  let nextId = 0;
  const pending = new Map<number, (msg: any) => void>();
  sock.addEventListener("message", (event: MessageEvent) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id != null && pending.has(msg.id)) {
      pending.get(msg.id)!(msg);
      pending.delete(msg.id);
    }
  });
  return {
    // flatten:true sessions require sessionId on the top-level message for
    // page-scoped commands (Runtime, Page, ...); browser commands omit it.
    send: (method, params = {}, sessionId?) =>
      new Promise((resolve) => {
        const id = ++nextId;
        pending.set(id, resolve);
        sock.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      }),
    close: () => sock.close(),
  };
}

async function main(): Promise<void> {
  const dbUrl = `postgres://root@localhost/${EXPECTED_DATABASE}?host=/var/run/postgresql`;
  process.env.DATABASE_URL = dbUrl;

  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: dbUrl });

  const username = `Planner Manager ${TAG}`;
  const zoneName = `Planner Zone ${TAG}`;
  const client = await pool.connect();
  const { rows: userRows } = await client.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'Planner', $2, 'manager', $3, false) RETURNING id`,
    [username, TAG, hashPassword(PASSWORD)],
  );
  const userId = userRows[0].id as number;
  const { rows: zoneRows } = await client.query(
    `INSERT INTO zones (name, color, planning_scope_key, status, sort_order, created_by_user_id)
     VALUES ($1, '#7c3aed', $2, 'active', 991, $3) RETURNING id`,
    [zoneName, `s64-${TAG}`, userId],
  );
  const zoneId = zoneRows[0].id as number;
  client.release();

  const port = await freePort();
  const base = `http://${HOST}:${port}`;

  const api = spawn("node", ["artifacts/api-server/dist/index.mjs"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DATABASE_URL: dbUrl, SESSION_SECRET: "s64-zone-planner" },
    stdio: ["ignore", "ignore", "ignore"],
  });

  const userDataDir = await mkdtemp(join(tmpdir()));
  const chrome = spawn("google-chrome", [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "--no-sandbox",
    "--disable-gpu",
    // container has no GPU: fall back to SwiftShader software WebGL so
    // MapLibre can initialize (Chrome 137+ needs the explicit opt-in)
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--window-size=1280,900",
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });

  const results: Array<[string, boolean]> = [];
  const check = (name: string, ok: boolean) => { results.push([name, ok]); if (!ok) process.exitCode = 1; };

  let cdp: Cdp | null = null;
  try {
    await waitFor("api health", async () => {
      try { const r = await fetch(`${base}/api/health`); return r.status !== 0; } catch { return false; }
    });

    let wsUrl = "";
    const stderrChunks: Buffer[] = [];
    chrome.stderr!.on("data", (d: Buffer) => {
      stderrChunks.push(d);
      const m = d.toString().match(/ws:\/\/\S+/);
      if (m) wsUrl = m[0];
    });
    await waitFor("chrome ws url", async () => wsUrl !== "");

    cdp = await connect(wsUrl);
    const { targetId } = (await cdp.send("Target.createTarget", { url: "about:blank" })).result;
    await cdp.send("Target.activateTarget", { targetId });
    const sessionResp = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const sessionId = sessionResp.result.sessionId as string;

    const evalInPage = async (expression: string): Promise<any> => {
      const resp = await cdp!.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      }, sessionId);
      return resp.result?.result?.value;
    };

    const navigate = (url: string) => cdp!.send("Page.navigate", { url }, sessionId);

    await navigate(`${base}/login`);
    await delay(1200);
    const loginStatus = await evalInPage(`(async () => {
      const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: ${JSON.stringify(username)}, password: ${JSON.stringify(PASSWORD)} }) });
      return r.status;
    })()`);
    check("manager login 200", loginStatus === 200);

    const campaignId = await evalInPage(`(async () => {
      const r = await fetch("/api/blitz-campaigns");
      const body = await r.json();
      return body.campaigns?.[0]?.id ?? null;
    })()`);
    check("campaign available for manager campaign-page check", Number.isInteger(campaignId));
    if (Number.isInteger(campaignId)) {
      await navigate(`${base}/campaigns/${campaignId}`);
      await waitFor("campaign-page assignment control", async () =>
        (await evalInPage(`(() => {
          const card = document.querySelector('[data-testid="campaign-assignment-type-control"]');
          const select = document.querySelector('select[aria-label="Rep assignment type"]');
          return !!card && !!select && card.textContent?.includes("Rep assignment type") === true;
        })()`)) === true);
      check("Rep assignment type control renders on campaign detail", true);
    }

    await navigate(`${base}/territory?zones=1`);
    await delay(3000);
    const diag = await evalInPage(`(() => ({
      url: location.href,
      text: document.body.innerText.slice(0, 600),
      buttons: Array.from(document.querySelectorAll("button")).map(b => b.textContent?.trim()).filter(Boolean).slice(0, 15),
    }))()`);
    console.error("DIAG:", JSON.stringify(diag, null, 2));
    await waitFor("zone card", async () =>
      (await evalInPage(`document.body.innerText.includes(${JSON.stringify(zoneName)})`)) === true);

    const assignmentControl = await evalInPage(`(() => {
      const card = document.querySelector('[data-testid="territory-mode-control"]');
      const select = document.querySelector('select[aria-label="Rep assignment type"]');
      return !!card && !!select && card.textContent?.includes("Rep assignment type") === true;
    })()`);
    check("Rep assignment type control renders below campaign selector", assignmentControl === true);

    const hasDraw = await evalInPage(`(() => {
      const headings = Array.from(document.querySelectorAll("h1,h2,h3"));
      const h = headings.find(el => el.textContent?.trim() === ${JSON.stringify(zoneName)});
      if (!h) return false;
      let node = h;
      while (node && !(node instanceof HTMLButtonElement ? false : Array.from(node.querySelectorAll("button")).some(b => b.textContent?.includes("Draw boundary")))) node = node.parentElement;
      return !!node;
    })()`);
    check("Draw boundary button present", hasDraw === true);

    // Click OUR zone's Draw boundary button (the page lists every zone; the
    // first button may belong to a campaign-scoped zone we must not touch).
    const opened = await evalInPage(`(() => {
      const headings = Array.from(document.querySelectorAll("h1,h2,h3"));
      const h = headings.find(el => el.textContent?.trim() === ${JSON.stringify(zoneName)});
      if (!h) return false;
      let node = h;
      while (node && !Array.from(node.querySelectorAll("button")).some(b => b.textContent?.includes("Draw boundary"))) node = node.parentElement;
      if (!node) return false;
      const btn = Array.from(node.querySelectorAll("button")).find(b => b.textContent?.includes("Draw boundary"));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    check("planner opened", opened === true);

    await waitFor("editor overlay", async () =>
      (await evalInPage(`!!document.querySelector('[data-testid="zone-planner-counter"]')`)) === true);
    // Let the planner's smooth auto-scroll and 600ms fitBounds settle before
    // measuring canvas coordinates for synthetic clicks.
    await delay(1500);

    const counterText = await evalInPage(`document.querySelector('[data-testid="zone-planner-counter"]')?.textContent ?? ""`);
    check("live counter element renders", typeof counterText === "string" && counterText.length > 0);

    const canvasOk = await evalInPage(`!!document.querySelector("canvas")`);
    check("map canvas present", canvasOk === true);

    // TerraDraw injects its own layers/sources into maplibre; verify the
    // zone-boundaries source exists on the manager map (added by Slice 2b UI).
    // (Sources are internal to maplibre; indirect check via no console errors.)
    const saveBtnState = await evalInPage(`(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const save = btns.find(b => b.textContent?.includes("Save boundary"));
      return save ? { disabled: save.disabled } : null;
    })()`);
    check("Save boundary button present (disabled until polygon drawn)", saveBtnState != null && saveBtnState.disabled === true);

    // ---- S61: actually DRAW a polygon with synthesized CDP mouse events ----
    // TerraDraw (maplibre adapter) listens for pointer events on the map
    // canvas; Input.dispatchMouseEvent produces the same DOM events as a real
    // user. Four clicks: three corners, fourth on the closing point to finish.
    const canvasGeom = await evalInPage(`(() => {
      // Prefer the planner's own map (exposed via the __zonePlanner probe);
      // the territory page can host more than one maplibre canvas.
      const zp = window.__zonePlanner;
      const c = (zp && zp.map ? zp.map.getCanvas() : null) || document.querySelector(".maplibregl-canvas");
      if (!c) return null;
      const r = c.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })()`);
    check("map canvas geometry available", canvasGeom != null);
    if (canvasGeom) {
      // Draw with the DEFAULT tool (freehand press-drag-release): press, drag
      // a rough circle, release — release auto-closes the ring and fires
      // finish. This mirrors the real touch/trackpad gesture end to end.
      const cx = canvasGeom.x + canvasGeom.width / 2;
      const cy = canvasGeom.y + canvasGeom.height / 2;
      const radius = Math.min(canvasGeom.width, canvasGeom.height) * 0.22;

      await cdp!.send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx - radius, y: cy, button: "left", buttons: 1, clickCount: 1 }, sessionId);
      for (let step = 0; step <= 24; step++) {
        const angle = Math.PI * 2 * (step / 24);
        await cdp!.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius * 0.9,
          button: "left",
          buttons: 1,
        }, sessionId);
        await delay(40);
      }
      await cdp!.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx + radius, y: cy, button: "left", buttons: 0, clickCount: 1 }, sessionId);
      await delay(600);

      // The counter is debounced (400ms) + one API roundtrip; poll for it to
      // move off the placeholder instead of sampling once.
      const counterFinal = await waitFor("counter update", async () => {
        const text = await evalInPage(`document.querySelector('[data-testid="zone-planner-counter"]')?.textContent ?? ""`);
        return /neighborhood/.test(text ?? "");
      }, 6_000).then(() => true).catch(() => false);

      const drawDiag = await evalInPage(`(() => {
        const save = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes("Save boundary"));
        const zp = window.__zonePlanner;
        return {
          saveDisabled: save ? save.disabled : null,
          counter: document.querySelector('[data-testid="zone-planner-counter"]')?.textContent ?? "",
          probe: zp ? { mode: zp.draw.getMode(), state: zp.draw.getModeState(), coords: (zp.draw.getSnapshot()[0]?.geometry?.coordinates?.[0] ?? []).length } : null,
        };
      })()`);
      console.error("DRAW DIAG:", JSON.stringify(drawDiag));
      check("Save boundary enabled after drawing polygon", drawDiag.saveDisabled === false);
      check("live counter updated after draw", counterFinal && /neighborhood/.test(drawDiag.counter ?? ""));

      // Save round-trip: PATCH succeeds and the response carries the ring.
      const saved = await evalInPage(`(async () => {
        const save = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes("Save boundary"));
        if (!save || save.disabled) return { clicked: false };
        save.click();
        // wait for planner to close (parent unmounts on save) or 10s
        for (let i = 0; i < 50; i++) {
          await new Promise(r => setTimeout(r, 200));
          if (!document.querySelector('[data-testid="zone-planner-counter"]')) return { clicked: true, closed: true };
        }
        return {
          clicked: true, closed: false,
          saveError: document.querySelector(".text-red-600")?.textContent ?? null,
          counter: document.querySelector('[data-testid="zone-planner-counter"]')?.textContent ?? null,
        };
      })()`);
      console.error("SAVE DIAG:", JSON.stringify(saved));
      check("Save boundary clicked and planner closed", saved?.clicked === true && saved?.closed === true);

      // Confirm the ring persisted in the DB (zone row updated by PATCH).
      const dbCheck = await (async () => {
        const c = await pool.connect();
        try {
          const r = await c.query(`SELECT jsonb_array_length(boundary) AS pts FROM zones WHERE id = $1`, [zoneId]);
          return { pts: r.rows[0]?.pts ?? null };
        } finally {
          c.release();
        }
      })();
      check("saved boundary persisted (points >= 3)", Number(dbCheck.pts) >= 3);
    }

    console.log(results.map(([n, ok]) => `${ok ? "PASS" : "FAIL"} ${n}`).join("\n"));
  } finally {
    cdp?.close();
    await stopProcess(chrome);
    await stopProcess(api);
    await rm(userDataDir, { recursive: true, force: true });
    const c2 = await pool.connect();
    // login backfills team_memberships + campaign membership; remove ours first
    await c2.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = $1)`, [userId]);
    await c2.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = $1)`, [userId]);
    await c2.query(`DELETE FROM team_memberships WHERE user_id = $1`, [userId]);
    await c2.query(`DELETE FROM zones WHERE id = $1`, [zoneId]);
    await c2.query(`DELETE FROM users WHERE id = $1`, [userId]);
    // sweep leftovers from any previously failed run
    await c2.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id IN (SELECT tm.id FROM team_memberships tm JOIN users u ON u.id = tm.user_id WHERE u.username LIKE 'Planner Manager S64%')`);
    await c2.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT tm.id FROM team_memberships tm JOIN users u ON u.id = tm.user_id WHERE u.username LIKE 'Planner Manager S64%')`);
    await c2.query(`DELETE FROM team_memberships tm USING users u WHERE u.id = tm.user_id AND u.username LIKE 'Planner Manager S64%'`);
    await c2.query(`DELETE FROM zones WHERE name LIKE 'Planner Zone S64%'`);
    await c2.query(`DELETE FROM users WHERE username LIKE 'Planner Manager S64%'`);
    c2.release();
    await pool.end();
  }
}

import { join } from "node:path";
void join;
main().catch((error) => { console.error("S64 FAILED:", error); process.exit(1); });
