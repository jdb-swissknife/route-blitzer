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
const SYNTHETIC_USERNAME = "s33-erica-visible-manager";
const SYNTHETIC_PASSWORD = `s35-browser-${randomUUID()}`;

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

async function waitFor(name: string, fn: () => Promise<boolean>, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      if (await fn()) return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(150);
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

  async assertNoOverflow(label: string): Promise<void> {
    const overflow = await this.evaluate<{ scrollWidth: number; clientWidth: number }>("({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })");
    if (overflow.scrollWidth > overflow.clientWidth + 1) throw new Error(`${label} has horizontal overflow: ${JSON.stringify(overflow)}`);
  }

  async close(): Promise<void> {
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
  return page;
}

function startProcess(command: string, env: NodeJS.ProcessEnv): ChildProcess {
  return spawn("sh", ["-c", command], { cwd: ROOT, env, stdio: ["ignore", "ignore", "ignore"] });
}

async function main(): Promise<void> {
  const databaseUrl = guardedDatabaseUrl();
  process.env.SESSION_SECRET = "s35-disposable-browser-session";
  process.env.NODE_ENV = "test";

  const { db } = await import("@workspace/db");

  const userResult = await db.execute(sql`select id, password_hash, must_reset from users where username = ${SYNTHETIC_USERNAME} limit 1`);
  const user = userResult.rows[0] as { id: number; password_hash: string | null; must_reset: boolean } | undefined;
  if (!user) throw new Error(`missing synthetic fixture user ${SYNTHETIC_USERNAME}`);
  const sourceCampaignResult = await db.execute(sql`select id from blitz_campaigns where slug = 'toledo-solar-blitz' limit 1`);
  const sourceCampaign = sourceCampaignResult.rows[0] as { id: number } | undefined;
  if (!sourceCampaign) throw new Error("missing Toledo Solar campaign fixture");
  const syntheticCampaignSlug = `s35-browser-${randomUUID().slice(0, 8)}`;
  const syntheticCampaignResult = await db.execute(sql`insert into blitz_campaigns (workspace_id, team_id, market_slug, name, slug, objective, status, timezone, start_date, end_date, target_doors_per_rep_day, settings, created_by_user_id) select workspace_id, team_id, market_slug, 'Toledo Solar Blitz — S35 browser fixture', ${syntheticCampaignSlug}, objective, 'draft', timezone, start_date, end_date, target_doors_per_rep_day, jsonb_set(settings, '{targetingMode}', to_jsonb('unscored_neutral'::text)), created_by_user_id from blitz_campaigns where id = ${sourceCampaign.id} returning id`);
  const campaign = syntheticCampaignResult.rows[0] as { id: number } | undefined;
  if (!campaign) throw new Error("could not create synthetic browser campaign");
  await db.execute(sql`insert into blitz_campaign_regions (blitz_campaign_id, region_type, region_value, state_code, country_code) select ${campaign.id}, region_type, region_value, state_code, country_code from blitz_campaign_regions where blitz_campaign_id = ${sourceCampaign.id}`);
  await db.execute(sql`insert into blitz_campaign_products (blitz_campaign_id, product_id, role, weight, score_profile_key) select ${campaign.id}, product_id, role, weight, score_profile_key from blitz_campaign_products where blitz_campaign_id = ${sourceCampaign.id}`);
  await db.execute(sql`insert into blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status) select ${campaign.id}, team_membership_id, campaign_role, participation_status from blitz_campaign_members where blitz_campaign_id = ${sourceCampaign.id}`);
  const neighborhoodResult = await db.execute(sql`insert into neighborhoods (name, city, zip, county, start_address, latitude, longitude, knock_score, score_tier, score_breakdown, notes) values (${`S35 Browser Fixture ${randomUUID().slice(0, 8)}`}, 'Synthetic', '00000', 'Synthetic County', '1 Synthetic Way', 41.6528, -83.5379, 0, 'skip', ${JSON.stringify({ synthetic: true, sourceLabel: "isolated browser fixture" })}, 'S35 synthetic browser fixture; delete after acceptance run.') returning id`);
  const neighborhood = neighborhoodResult.rows[0] as { id: number } | undefined;
  if (!neighborhood) throw new Error("could not create synthetic browser neighborhood");
  const originalUser = { password_hash: user.password_hash, must_reset: user.must_reset };
  await db.execute(sql`update users set password_hash = ${hashPassword(SYNTHETIC_PASSWORD)}, must_reset = false where id = ${user.id}`);

  const apiPort = await freePort();
  const chromePort = await freePort();
  const apiBase = `http://${BASE_URL_HOST}:${apiPort}`;
  const server = startProcess(
    `node -e 'const u = new URL(process.env.DATABASE_URL || ""); if (!["localhost","127.0.0.1","::1"].includes(u.hostname) || u.pathname !== "/${EXPECTED_DATABASE}") process.exit(2)' && exec node artifacts/api-server/dist/index.mjs`,
    { ...process.env, DATABASE_URL: databaseUrl, PORT: String(apiPort) },
  );
  const profile = await mkdtemp(`${tmpdir()}/s35-chrome-`);
  const chrome = startProcess(
    `/usr/bin/google-chrome --headless=new --no-sandbox --disable-gpu --no-first-run --no-default-browser-check --user-data-dir=${JSON.stringify(profile)} --remote-debugging-address=${BASE_URL_HOST} --remote-debugging-port=${chromePort} about:blank`,
    process.env,
  );

  let page!: CdpPage;
  try {
    await waitFor("Route Blitzer API health", async () => (await fetch(`${apiBase}/api/healthz`)).ok);
    page = await chromePage(chromePort);

    await page.setViewport(390, 844);
    await page.navigate(`${apiBase}/login`);
    await waitFor("login form", async () => (await page!.bodyText()).includes("Sign in"));
    await page.fill("input#username", SYNTHETIC_USERNAME);
    await page.fill("input#password", SYNTHETIC_PASSWORD);
    await page.clickText("Sign in");
    await waitFor("authenticated app", async () => !(await page!.evaluate<string>("location.pathname")).includes("/login"));

    for (const viewport of [{ width: 390, height: 844, label: "390px" }, { width: 1440, height: 900, label: "desktop" }]) {
      await db.execute(sql`delete from blitz_campaign_regions where blitz_campaign_id = ${campaign.id}`);
      await db.execute(sql`delete from blitz_campaign_products where blitz_campaign_id = ${campaign.id}`);
      await db.execute(sql`delete from blitz_campaign_members where blitz_campaign_id = ${campaign.id}`);
      await db.execute(sql`insert into blitz_campaign_regions (blitz_campaign_id, region_type, region_value, state_code, country_code) select ${campaign.id}, region_type, region_value, state_code, country_code from blitz_campaign_regions where blitz_campaign_id = ${sourceCampaign.id}`);
      await db.execute(sql`insert into blitz_campaign_products (blitz_campaign_id, product_id, role, weight, score_profile_key) select ${campaign.id}, product_id, role, weight, score_profile_key from blitz_campaign_products where blitz_campaign_id = ${sourceCampaign.id}`);
      await db.execute(sql`insert into blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status) select ${campaign.id}, team_membership_id, campaign_role, participation_status from blitz_campaign_members where blitz_campaign_id = ${sourceCampaign.id}`);
      await db.execute(sql`update blitz_campaigns set status = 'draft', settings = jsonb_set((select settings from blitz_campaigns where id = ${sourceCampaign.id}), '{targetingMode}', to_jsonb('unscored_neutral'::text)) where id = ${campaign.id}`);
      await page.setViewport(viewport.width, viewport.height);
      await page.navigate(`${apiBase}/campaigns/${campaign.id}`);
      await waitFor(`${viewport.label} campaign detail`, async () => (await page!.bodyText()).includes("Toledo Solar Blitz"));
      if (!(await page.bodyText()).includes("43551")) throw new Error(`${viewport.label} campaign detail omitted the 43551 target ZIP`);
      await page.assertNoOverflow(`${viewport.label} campaign detail`);
      await page.navigate(`${apiBase}/campaigns/${campaign.id}/edit`);
      await waitFor("campaign editor", async () => (await page!.bodyText()).includes("Campaign basics"));
      const editorText = await page.bodyText();
      for (const required of ["Toledo Solar Blitz"]) {
        if (!editorText.includes(required)) throw new Error(`${viewport.label} editor missing ${required}`);
      }
      await page.assertNoOverflow(`${viewport.label} campaign editor`);
      await page.clickText("Next");
      await waitFor("region step", async () => (await page!.bodyText()).includes("ZIPs are normalized"));
      await page.clickText("Next");
      await waitFor("product mix step", async () => (await page!.bodyText()).includes("Unscored neutral"));
      const productMixText = await page.bodyText();
      if (!productMixText.includes("Unscored neutral") || !productMixText.includes("hides scores") || !productMixText.includes("Solar") || !productMixText.includes("HVAC")) {
        throw new Error(`${viewport.label} did not expose the unscored-neutral safety mode`);
      }
      await page.clickText("Next");
      await waitFor("team step", async () => (await page!.bodyText()).includes("Team and capacity"));
      if (!(await page.bodyText()).includes("Erica")) throw new Error(`${viewport.label} did not expose the selected synthetic manager`);
      await page.clickText("Next");
      await waitFor("campaign review", async () => (await page!.bodyText()).includes("Save & preview"));
      await page.clickText("Save & preview");
      await waitFor("readiness preview", async () => (await page!.bodyText()).includes("Territory:"));
      const reviewText = await page.bodyText();
      if (!reviewText.includes("territory-not-loaded") && !reviewText.includes("Territory not loaded")) {
        throw new Error(`${viewport.label} readiness review did not show territory_not_loaded`);
      }
      const activation = await page.evaluate<boolean>(`(() => Array.from(document.querySelectorAll('button')).some((button) => (button.textContent ?? '').includes('Activate campaign') && button.disabled))()`);
      if (!activation) throw new Error(`${viewport.label} exposed an enabled activation control while territory was not loaded`);
      await page.assertNoOverflow(`${viewport.label} readiness review`);
    }

    await page.setViewport(390, 844);
    await page.navigate(`${apiBase}/neighborhoods/${neighborhood.id}`);
    try {
      await waitFor("synthetic neighborhood", async () => (await page!.bodyText()).includes("Log This Door"));
    } catch (error) {
      const apiProbe = await page.evaluate<string>(`(async () => { const response = await fetch('/api/neighborhoods/${neighborhood.id}'); return JSON.stringify({ status: response.status, body: await response.text() }); })()`);
      throw new Error(`${error instanceof Error ? error.message : String(error)}; url: ${await page.evaluate<string>('location.href')}; api: ${apiProbe.slice(0, 1000)}; html: ${(await page.evaluate<string>('document.documentElement?.outerHTML ?? ""')).slice(0, 1000)}`);
    }
    await page.evaluate(`navigator.geolocation = { getCurrentPosition(_success, error) { error({ code: 1, PERMISSION_DENIED: 1 }); } }`);
    await page.clickText("Log This Door");
    await waitFor("manual visit form", async () => (await page!.bodyText()).includes("Log Door Knock"));
    await page.fill('input[placeholder="123 Main St"]', "1 Synthetic Way");
    await page.clickText("Not Home");
    await waitFor("draft key", async () => (await page!.evaluate<string[]>("Object.keys(localStorage).filter((key) => key.includes('visit-draft'))")).length > 0);
    const draft = await page.evaluate<{ key: string; clientRequestId: string }>(`(() => { const key = Object.keys(localStorage).find((item) => item.includes('visit-draft')); const value = key ? JSON.parse(localStorage.getItem(key) ?? '{}') : {}; return { key: key ?? '', clientRequestId: value.clientRequestId ?? '' }; })()`);
    if (!draft.key || !draft.clientRequestId) throw new Error("visit draft did not contain its retry-safe client request ID");
    await page.evaluate("window.dispatchEvent(new Event('offline'))");
    if (!(await page.bodyText()).includes("Offline — this visit draft remains on this device")) throw new Error("offline draft notice did not render");
    await page.clickText("Cancel");
    await page.clickText("Log This Door");
    await waitFor("reopened draft form", async () => (await page!.bodyText()).includes("Log Door Knock"));
    const restoredAddress = await page.evaluate<string>('document.querySelector(\'input[placeholder="123 Main St"]\')?.value ?? ""');
    if (restoredAddress !== "1 Synthetic Way") throw new Error(`manual address draft was not restored: ${restoredAddress}`);

    const consentBefore = await page.evaluate<boolean>(`(() => Array.from(document.querySelectorAll('button')).some((button) => (button.textContent ?? '').includes('Record Conversation') && button.disabled))()`);
    if (!consentBefore) throw new Error("conversation recording was enabled before consent");
    await page.evaluate(`(() => {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
      class FakeMediaRecorder {
        static isTypeSupported() { return true; }
        mimeType = 'audio/webm';
        ondataavailable: ((event: any) => void) | null = null;
        onstop: (() => void) | null = null;
        constructor(public stream: any) {}
        start() {}
        stop() { this.ondataavailable?.({ data: new Blob([new Uint8Array(1200)], { type: 'audio/webm' }) }); this.onstop?.(); }
      }
      window.MediaRecorder = FakeMediaRecorder;
    })()`);
    await page.evaluate(`(() => { const label = Array.from(document.querySelectorAll('label')).find((item) => (item.textContent ?? '').includes('explicitly consented')); label?.querySelector('input')?.click(); })()`);
    const consentAfter = await page.evaluate<boolean>(`(() => Array.from(document.querySelectorAll('button')).some((button) => (button.textContent ?? '').includes('Record Conversation') && !button.disabled))()`);
    if (!consentAfter) throw new Error("conversation recording did not enable after consent");
    await page.clickText("Record Conversation");
    await waitFor("recording started", async () => (await page.bodyText()).includes("Stop recording"));
    await page.clickText("Stop recording");
    await page.clickText("Cancel");
    await page.clickText("Log This Door");
    await waitFor("visit form after recording gate", async () => (await page!.bodyText()).includes("Log Door Knock"));
    await page.clickText("Not Home");
    await page.clickText("Log Visit");
    await waitFor("visit saved", async () => (await page!.bodyText()).includes("Visit logged"));

    const visitId = await page.evaluate<number>(`(async () => { const response = await fetch('/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ neighborhoodId: ${neighborhood.id}, outcome: 'not_home', streetAddress: '1 Synthetic Way', clientRequestId: ${JSON.stringify(draft.clientRequestId)}, productContext: 'solar', solarDisposition: 'ignored_by_occupants' }) }); const body = await response.json(); if (!response.ok) throw new Error(JSON.stringify(body)); return body.id; })()`);
    const retryStatus = await page.evaluate<number>(`(async () => (await fetch('/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ neighborhoodId: ${neighborhood.id}, outcome: 'not_home', streetAddress: '1 Synthetic Way', clientRequestId: ${JSON.stringify(draft.clientRequestId)}, productContext: 'solar', solarDisposition: 'ignored_by_occupants' }) })).status)()`);
    if (retryStatus !== 200) throw new Error(`retry-safe visit request returned ${retryStatus}`);
    const invalidMediaStatus = await page.evaluate<number>(`(async () => (await fetch('/api/visits/${visitId}/media/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'audio', base64: '%%%invalid%%%' }) })).status)()`);
    if (invalidMediaStatus !== 400) throw new Error(`media failure simulation returned ${invalidMediaStatus}, expected 400`);
    const savedVisitStatus = await page.evaluate<number>(`(async () => (await fetch('/api/visits/${visitId}')).status)()`);
    if (savedVisitStatus !== 200) throw new Error("saved visit was not available after media upload failure");

    const visitRows = await db.execute(sql`select id from home_visits where neighborhood_id = ${neighborhood.id} and client_request_id = ${draft.clientRequestId}`);
    if (visitRows.rows.length !== 1) throw new Error(`retry created ${visitRows.rows.length} visits instead of one`);
    await page.assertNoOverflow("390px visit form and saved visit");

    console.log(JSON.stringify({
      result: "PASS",
      checks: [
        "campaign browser verification at 390px and desktop",
        "Solar/HVAC mix and unscored-neutral mode visible",
        "territory_not_loaded keeps activation disabled",
        "GPS denial falls back to manual address",
        "offline draft notice and local restoration",
        "recording disabled before consent and enabled after consent",
        "clientRequestId retry persists exactly one visit",
        "media upload failure leaves saved visit available",
        "no horizontal overflow at required viewports",
      ],
    }));
  } finally {
    await page?.close().catch(() => undefined);
    await stopProcess(chrome);
    await stopProcess(server);
    await db.execute(sql`delete from blitz_campaigns where id = ${campaign.id}`);
    await db.execute(sql`delete from neighborhoods where id = ${neighborhood.id}`);
    await db.execute(sql`update users set password_hash = ${originalUser.password_hash}, must_reset = ${originalUser.must_reset} where id = ${user.id}`);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    const maybePool = (await import("@workspace/db")).pool;
    await maybePool?.end();
  }
}

main().catch((error) => {
  console.error(`S35 browser acceptance failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exitCode = 1;
});
