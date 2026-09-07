/// <reference lib="dom" />
/**
 * S65 disposable mobile field-map acceptance.
 *
 * Requires a disposable local PostgreSQL database in S65_TEST_DATABASE. The
 * harness creates an explicit synthetic workspace/team/campaign/rep/home,
 * launches the built app on loopback, exercises a 390x844 Chromium viewport,
 * and removes every synthetic row in finally.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { access, unlink } from "node:fs/promises";
import { createServer } from "node:net";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Browser, type BrowserContext } from "playwright-core";

const ROOT = new URL("../..", import.meta.url).pathname;
const TEST_DATABASE = process.env.S65_TEST_DATABASE;
const SHARED_FIXTURE_DATABASE = "route_blitzer_blitz_test";
const HOST = "127.0.0.1";
const TAG = `S65${Date.now()}`;
const PASSWORD = "SyntheticMobile123!";

if (!TEST_DATABASE || TEST_DATABASE === SHARED_FIXTURE_DATABASE) {
  throw new Error("S65_TEST_DATABASE must name a disposable local database (the shared fixture is forbidden)");
}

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

async function stopProcess(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([new Promise<void>((resolve) => child.once("exit", resolve)), delay(1_000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

async function main(): Promise<void> {
  const dbUrl = `postgres://root@localhost/${TEST_DATABASE}?host=/var/run/postgresql`;
  process.env.DATABASE_URL = dbUrl;
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: dbUrl });

  const managerUsername = `Synthetic Mobile Leader ${TAG}`;
  const repUsername = `Synthetic Mobile Rep ${TAG}`;
  const foreignUsername = `Synthetic Foreign Manager ${TAG}`;
  const workspaceSlug = `s65-mobile-${TAG.toLowerCase()}`;
  const teamSlug = `s65-mobile-team-${TAG.toLowerCase()}`;
  const foreignWorkspaceSlug = `s65-foreign-${TAG.toLowerCase()}`;
  const foreignTeamSlug = `s65-foreign-team-${TAG.toLowerCase()}`;
  const campaignName = `Synthetic Mobile Campaign ${TAG}`;
  const neighborhoodName = `Synthetic Mobile Neighborhood ${TAG}`;
  const syntheticAddress = `1 Synthetic Mobile Way ${TAG}`;

  const ids: {
    managerUserId?: number;
    repUserId?: number;
    foreignUserId?: number;
    workspaceId?: number;
    teamId?: number;
    foreignWorkspaceId?: number;
    foreignTeamId?: number;
    managerMembershipId?: number;
    repMembershipId?: number;
    foreignMembershipId?: number;
    campaignId?: number;
    neighborhoodId?: number;
    homeId?: number;
    visitId?: number;
    mediaId?: number;
  } = {};
  let mediaStorageName: string | null = null;

  const results: Array<[string, boolean]> = [];
  const check = (name: string, ok: boolean) => {
    results.push([name, ok]);
    if (!ok) process.exitCode = 1;
  };

  let api: ChildProcess | null = null;
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;

  try {
    const client = await pool.connect();
    try {
      const currentDb = (await client.query<{ current_database: string }>("SELECT current_database()"))
        .rows[0]?.current_database;
      if (currentDb !== TEST_DATABASE || currentDb === SHARED_FIXTURE_DATABASE) {
        throw new Error(`database safety check failed for ${currentDb ?? "unknown"}`);
      }

      const managerRow = await client.query<{ id: number }>(
        `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
         VALUES ($1, 'Synthetic', 'Mobile Leader', 'manager', $2, false)
         RETURNING id`,
        [managerUsername, hashPassword(PASSWORD)],
      );
      ids.managerUserId = managerRow.rows[0].id;

      const repRow = await client.query<{ id: number }>(
        `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
         VALUES ($1, 'Synthetic', 'Mobile Rep', 'rep', $2, false)
         RETURNING id`,
        [repUsername, hashPassword(PASSWORD)],
      );
      ids.repUserId = repRow.rows[0].id;

      const workspaceRow = await client.query<{ id: number }>(
        `INSERT INTO workspaces (name, slug, timezone)
         VALUES ($1, $2, 'America/New_York') RETURNING id`,
        [`Synthetic S65 workspace ${TAG}`, workspaceSlug],
      );
      ids.workspaceId = workspaceRow.rows[0].id;

      const teamRow = await client.query<{ id: number }>(
        `INSERT INTO teams (workspace_id, name, slug, leader_user_id, status)
         VALUES ($1, $2, $3, $4, 'active') RETURNING id`,
        [ids.workspaceId, `Synthetic S65 team ${TAG}`, teamSlug, ids.managerUserId],
      );
      ids.teamId = teamRow.rows[0].id;

      const managerMembership = await client.query<{ id: number }>(
        `INSERT INTO team_memberships (team_id, user_id, role, status, status_reason)
         VALUES ($1, $2, 'leader', 'active', 'Synthetic disposable S65 fixture') RETURNING id`,
        [ids.teamId, ids.managerUserId],
      );
      ids.managerMembershipId = managerMembership.rows[0].id;

      const repMembership = await client.query<{ id: number }>(
        `INSERT INTO team_memberships (team_id, user_id, role, status, status_reason)
         VALUES ($1, $2, 'rep', 'active', 'Synthetic disposable S65 fixture') RETURNING id`,
        [ids.teamId, ids.repUserId],
      );
      ids.repMembershipId = repMembership.rows[0].id;

      await client.query(
        `INSERT INTO team_member_status_events
           (team_membership_id, from_status, to_status, reason, changed_by_user_id)
         VALUES
           ($1, NULL, 'active', 'Synthetic disposable S65 fixture', $3),
           ($2, NULL, 'active', 'Synthetic disposable S65 fixture', $3)`,
        [ids.managerMembershipId, ids.repMembershipId, ids.managerUserId],
      );

      const foreignUserRow = await client.query<{ id: number }>(
        `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
         VALUES ($1, 'Synthetic', 'Foreign Manager', 'manager', $2, false)
         RETURNING id`,
        [foreignUsername, hashPassword(PASSWORD)],
      );
      ids.foreignUserId = foreignUserRow.rows[0].id;
      const foreignWorkspaceRow = await client.query<{ id: number }>(
        `INSERT INTO workspaces (name, slug, timezone)
         VALUES ($1, $2, 'America/New_York') RETURNING id`,
        [`Synthetic foreign S65 workspace ${TAG}`, foreignWorkspaceSlug],
      );
      ids.foreignWorkspaceId = foreignWorkspaceRow.rows[0].id;
      const foreignTeamRow = await client.query<{ id: number }>(
        `INSERT INTO teams (workspace_id, name, slug, leader_user_id, status)
         VALUES ($1, $2, $3, $4, 'active') RETURNING id`,
        [ids.foreignWorkspaceId, `Synthetic foreign S65 team ${TAG}`, foreignTeamSlug, ids.foreignUserId],
      );
      ids.foreignTeamId = foreignTeamRow.rows[0].id;
      const foreignMembershipRow = await client.query<{ id: number }>(
        `INSERT INTO team_memberships (team_id, user_id, role, status, status_reason)
         VALUES ($1, $2, 'leader', 'active', 'Synthetic disposable S65 foreign fixture') RETURNING id`,
        [ids.foreignTeamId, ids.foreignUserId],
      );
      ids.foreignMembershipId = foreignMembershipRow.rows[0].id;
      await client.query(
        `INSERT INTO team_member_status_events
           (team_membership_id, from_status, to_status, reason, changed_by_user_id)
         VALUES ($1, NULL, 'active', 'Synthetic disposable S65 foreign fixture', $2)`,
        [ids.foreignMembershipId, ids.foreignUserId],
      );

      const campaignRow = await client.query<{ id: number }>(
        `INSERT INTO blitz_campaigns
           (workspace_id, team_id, market_slug, name, slug, status, timezone,
            start_date, end_date, created_by_user_id, settings)
         VALUES ($1, $2, $3, $4, $3, 'active', 'America/New_York',
                 current_date, current_date + 7, $5, '{"territoryVisibilityMode":"shared_pool"}'::jsonb)
         RETURNING id`,
        [ids.workspaceId, ids.teamId, `s65-${TAG.toLowerCase()}`, campaignName, ids.managerUserId],
      );
      ids.campaignId = campaignRow.rows[0].id;

      await client.query(
        `INSERT INTO blitz_campaign_members
           (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
         VALUES ($1, $2, 'manager', 'selected'), ($1, $3, 'rep', 'selected')`,
        [ids.campaignId, ids.managerMembershipId, ids.repMembershipId],
      );

      const neighborhoodRow = await client.query<{ id: number }>(
        `INSERT INTO neighborhoods
           (name, city, zip, county, latitude, longitude, start_address,
            knock_score, score_tier, notes)
         VALUES ($1, 'Synthetic Georgia', '99997', 'Synthetic County',
                 32.0809, -81.0912, $2, 80, 'strong',
                 'Synthetic browser fixture; not field data')
         RETURNING id`,
        [neighborhoodName, syntheticAddress],
      );
      ids.neighborhoodId = neighborhoodRow.rows[0].id;

      await client.query(
        `INSERT INTO blitz_campaign_regions (blitz_campaign_id, region_type, region_value, state_code)
         VALUES ($1, 'zip', '99997', 'GA')`,
        [ids.campaignId],
      );
      await client.query(
        `INSERT INTO blitz_campaign_targets
           (blitz_campaign_id, neighborhood_id, status, combined_score, score_tier,
            score_model_version, source_readiness)
         VALUES ($1, $2, 'selected', 80, 'strong', 'synthetic-s65',
                 '{"state":"synthetic"}'::jsonb)`,
        [ids.campaignId, ids.neighborhoodId],
      );
      await client.query(
        `INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
         VALUES ($1, $2, 'primary', $3)`,
        [ids.neighborhoodId, ids.repUserId, ids.managerUserId],
      );

      const homeRow = await client.query<{ id: number }>(
        `INSERT INTO homes
           (neighborhood_id, blitz_campaign_id, display_address, normalized_address,
            latitude, longitude, owner_name, property_type, current_status)
         VALUES ($1, $2, $3, $4,
                 32.0809, -81.0912, 'Synthetic Resident', 'single_family', 'to_knock')
         RETURNING id`,
        [ids.neighborhoodId, ids.campaignId, syntheticAddress, syntheticAddress.toLowerCase()],
      );
      ids.homeId = homeRow.rows[0].id;
    } finally {
      client.release();
    }

    const port = await freePort();
    const base = `http://${HOST}:${port}`;
    api = spawn("node", ["artifacts/api-server/dist/index.mjs"], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        DATABASE_URL: dbUrl,
        SESSION_SECRET: "s65-disposable-local-only-session-secret",
        // A synthetic microphone stream is enough for storage/playback
        // acceptance. Never send harness audio to an external transcription
        // provider.
        SPEKO_ROUTER_API_KEY: "",
      },
      stdio: ["ignore", "ignore", "ignore"],
    });
    await waitFor("local API health", async () => {
      try {
        const response = await fetch(`${base}/api/health`);
        return response.status > 0;
      } catch {
        return false;
      }
    });

    browser = await chromium.launch({
      executablePath: "/usr/bin/google-chrome",
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-gpu",
        "--enable-unsafe-swiftshader",
        "--use-angle=swiftshader",
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    });
    context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: { latitude: 32.0809, longitude: -81.0912, accuracy: 12 },
      permissions: ["geolocation", "microphone"],
      locale: "en-US",
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const apiFailures: Array<{ method: string; path: string; status: number }> = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(message.text());
    });
    page.on("response", (response) => {
      if (response.status() < 400) return;
      try {
        const url = new URL(response.url());
        if (url.hostname === HOST && url.pathname.startsWith("/api/")) {
          apiFailures.push({ method: response.request().method(), path: url.pathname, status: response.status() });
        }
      } catch {
        // Ignore non-HTTP/devtools URLs.
      }
    });
    await page.route("**/api/reverse-geocode", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ address: syntheticAddress }),
      });
    });
    await page.route("**/api/geocode", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ latitude: 32.0809, longitude: -81.0912 }),
      });
    });

    await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
    const loginStatus = await page.evaluate(async ({ username, password }) => {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      return response.status;
    }, { username: repUsername, password: PASSWORD });
    check("rep login 200", loginStatus === 200);

    const session = await page.evaluate(async () => {
      const response = await fetch("/api/auth/me");
      return response.json() as Promise<{ teamId?: number; role?: string }>;
    });
    check("rep session is explicitly scoped to the synthetic team", session.teamId === ids.teamId && session.role === "rep");

    await page.goto(`${base}/neighborhoods/${ids.neighborhoodId}?campaignId=${ids.campaignId}`, {
      waitUntil: "domcontentloaded",
    });
    await page.getByText("You are cleared to knock in this neighborhood.").waitFor({ timeout: 20_000 });
    check("assigned rep field route renders", await page.getByRole("heading", { name: neighborhoodName }).isVisible());

    const openButton = page.getByRole("button", { name: "Open full-screen field map" });
    if (await openButton.isVisible().catch(() => false)) await openButton.click();
    await waitFor("full-screen field map", async () => page.evaluate(() => document.body.style.overflow === "hidden"));
    check("390x844 rep view opens the full-screen field map", await page.getByText("Field map", { exact: true }).isVisible());

    const layout = await page.evaluate(() => ({
      viewportWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      fixedMap: (() => {
        const element = document.querySelector("div.fixed.inset-0.z-40");
        const rect = element?.getBoundingClientRect();
        return rect ? { left: rect.left, right: rect.right, width: rect.width } : null;
      })(),
    }));
    check(
      "mobile field map has no horizontal page overflow",
      layout.scrollWidth <= layout.viewportWidth + 1
        && layout.fixedMap != null
        && layout.fixedMap.left >= -1
        && layout.fixedMap.right <= layout.viewportWidth + 1,
    );

    const logDoor = page.getByRole("button", { name: "Log This Door" });
    const directions = page.getByRole("button", { name: "Get Directions" });
    const logBox = await logDoor.boundingBox();
    const directionsBox = await directions.boundingBox();
    check(
      "primary mobile field actions meet 48px touch-height gate",
      Boolean(logBox && directionsBox && logBox.height >= 48 && directionsBox.height >= 48),
    );

    await waitFor("map hook", async () => page.evaluate(() =>
      Array.from(document.querySelectorAll("*")).some((element) => "__rbMap" in element)), 20_000);
    // Do not confuse the map's one-time load/fitBounds transition with GPS
    // snap-back. Start the camera test only after style and camera settle.
    await waitFor("stable loaded field map", async () => page.evaluate(() => {
      const element = Array.from(document.querySelectorAll("*")).find((candidate) => "__rbMap" in candidate) as
        (Element & { __rbMap?: { isStyleLoaded: () => boolean; isMoving: () => boolean } }) | undefined;
      return Boolean(element?.__rbMap?.isStyleLoaded() && !element.__rbMap.isMoving());
    }), 20_000);
    await delay(1_500);
    const before = await page.evaluate(() => {
      const element = Array.from(document.querySelectorAll("*")).find((candidate) => "__rbMap" in candidate) as
        (Element & { __rbMap?: { getZoom: () => number; getCenter: () => { lat: number; lng: number } } }) | undefined;
      return element?.__rbMap
        ? { zoom: element.__rbMap.getZoom(), center: element.__rbMap.getCenter() }
        : null;
    });
    check("field map is reachable through the public QA hook", before != null);

    const afterZoomOut = await page.evaluate(() => {
      const element = Array.from(document.querySelectorAll("*")).find((candidate) => "__rbMap" in candidate) as
        (Element & { __rbMap?: { getZoom: () => number; easeTo: (value: object) => void } }) | undefined;
      if (!element?.__rbMap) return null;
      const zoom = Math.max(9, element.__rbMap.getZoom() - 5);
      element.__rbMap.easeTo({ zoom, duration: 0 });
      return zoom;
    });
    check("manual mobile zoom-out applies", afterZoomOut != null && afterZoomOut < (before?.zoom ?? 99));

    let finalLatitude = 32.0809;
    let finalLongitude = -81.0912;
    for (let index = 1; index <= 6; index += 1) {
      finalLatitude = 32.0809 + index * 0.00003;
      finalLongitude = -81.0912 + index * 0.00003;
      await context.setGeolocation({ latitude: finalLatitude, longitude: finalLongitude, accuracy: 12 });
      await delay(500);
    }
    const afterFixes = await page.evaluate(() => {
      const element = Array.from(document.querySelectorAll("*")).find((candidate) => "__rbMap" in candidate) as
        (Element & { __rbMap?: { getZoom: () => number; getCenter: () => { lat: number; lng: number }; getSource: (id: string) => unknown } }) | undefined;
      return element?.__rbMap
        ? {
            zoom: element.__rbMap.getZoom(),
            center: element.__rbMap.getCenter(),
            hasLocationSource: Boolean(element.__rbMap.getSource("user-location")),
          }
        : null;
    });
    check("walking GPS fixes do not snap the rep camera back", afterFixes != null && Math.abs(afterFixes.zoom - afterZoomOut!) < 0.05);
    check("live user-location source renders", afterFixes?.hasLocationSource === true);

    const locateButton = page.getByRole("button", { name: "Center map on my location" });
    check("mobile locate control is visible", await locateButton.isVisible());
    await locateButton.click();
    await delay(2_000);
    const afterLocate = await page.evaluate(() => {
      const element = Array.from(document.querySelectorAll("*")).find((candidate) => "__rbMap" in candidate) as
        (Element & { __rbMap?: { getZoom: () => number; getCenter: () => { lat: number; lng: number } } }) | undefined;
      return element?.__rbMap
        ? { zoom: element.__rbMap.getZoom(), center: element.__rbMap.getCenter() }
        : null;
    });
    check(
      "locate control recenters on the latest simulated fix",
      afterLocate != null
        && afterLocate.zoom >= 16.5
        && Math.abs(afterLocate.center.lat - finalLatitude) < 0.001
        && Math.abs(afterLocate.center.lng - finalLongitude) < 0.001,
    );

    await logDoor.click();
    await page.getByText("Log Door Knock", { exact: true }).waitFor({ timeout: 15_000 });
    check("Log This Door opens the mobile visit sheet", await page.getByRole("button", { name: "Log Visit" }).isVisible());
    const formLayout = await page.evaluate(() => ({
      viewportWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    check("mobile visit sheet has no horizontal page overflow", formLayout.scrollWidth <= formLayout.viewportWidth + 1);

    const consent = page.getByRole("checkbox", { name: "Occupant explicitly consented to this recording" });
    const recordConversation = page.getByRole("button", { name: "Record Conversation" });
    check("conversation recording is disabled before explicit consent", await recordConversation.isDisabled());
    await consent.check();
    check("explicit consent enables conversation recording", await recordConversation.isEnabled());
    await recordConversation.click();
    const stopRecording = page.getByRole("button", { name: /^Stop \(/ });
    await stopRecording.waitFor({ state: "visible", timeout: 10_000 });
    check("synthetic microphone recording starts", await stopRecording.isVisible());
    await delay(2_500);
    await stopRecording.click();
    await page.getByText("Ready — will save with this visit", { exact: true }).waitFor({ timeout: 10_000 });
    check("stopped synthetic recording is buffered for post-visit upload", true);

    await page.getByRole("button", { name: "Not Home", exact: true }).click();
    await page.getByRole("button", { name: "Log Visit" }).click();
    await page.getByText("Visit logged", { exact: true }).waitFor({ timeout: 20_000 });
    check("visit saves before its buffered conversation upload", true);
    await page.locator("audio[controls]").waitFor({ state: "visible", timeout: 20_000 });
    check("uploaded conversation renders an audio playback control", await page.locator("audio[controls]").isVisible());

    const uploaded = await pool.query<{
      visit_id: number;
      media_id: number;
      url: string;
      size_bytes: number;
      mime_type: string;
    }>(
      `SELECT hv.id AS visit_id, m.id AS media_id, m.url, m.size_bytes, m.mime_type
       FROM home_visits hv
       JOIN media m ON m.home_visit_id = hv.id
       WHERE hv.home_id = $1 AND hv.rep_user_id = $2 AND m.type = 'audio'
       ORDER BY m.id DESC
       LIMIT 1`,
      [ids.homeId, ids.repUserId],
    );
    const uploadedRow = uploaded.rows[0];
    if (uploadedRow) {
      ids.visitId = uploadedRow.visit_id;
      ids.mediaId = uploadedRow.media_id;
      mediaStorageName = basename(uploadedRow.url);
    }
    check(
      "audio upload persists a nontrivial authorized visit-scoped media record",
      Boolean(uploadedRow && uploadedRow.size_bytes >= 1000 && uploadedRow.mime_type.startsWith("audio/")),
    );
    const mediaResponses = await page.evaluate(async (visitId) => {
      const list = await fetch(`/api/visits/${visitId}/media`);
      const rows = await list.json() as Array<{ type?: string; url?: string }>;
      const audio = rows.find((row) => row.type === "audio");
      const file = audio?.url ? await fetch(audio.url) : null;
      return { listStatus: list.status, fileStatus: file?.status ?? 0, mediaCount: rows.length };
    }, ids.visitId);
    check(
      "authorized rep can retrieve media metadata and playback bytes",
      mediaResponses.listStatus === 200 && mediaResponses.fileStatus === 200 && mediaResponses.mediaCount === 1,
    );
    const foreignContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const foreignPage = await foreignContext.newPage();
      await foreignPage.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
      const foreignResult = await foreignPage.evaluate(async ({ username, password, visitId, mediaUrl }) => {
        const login = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username, password }),
        });
        const list = await fetch(`/api/visits/${visitId}/media`);
        const file = await fetch(mediaUrl);
        return { loginStatus: login.status, listStatus: list.status, fileStatus: file.status };
      }, {
        username: foreignUsername,
        password: PASSWORD,
        visitId: ids.visitId,
        mediaUrl: uploadedRow?.url ?? "/api/media/file/missing",
      });
      check(
        "foreign team cannot list or retrieve the visit audio",
        foreignResult.loginStatus === 200 && foreignResult.listStatus === 404 && foreignResult.fileStatus === 404,
      );
    } finally {
      await foreignContext.close();
    }
    check("no unexpected page or local API errors", pageErrors.length === 0 && apiFailures.length === 0);

    for (const [name, ok] of results) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
    if (results.some(([, ok]) => !ok)) {
      console.error("S65 diagnostic:", JSON.stringify({ pageErrors, apiFailures, before, afterZoomOut, afterFixes, afterLocate }));
      throw new Error("S65 mobile field-map acceptance failed");
    }
  } finally {
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await stopProcess(api);

    const client = await pool.connect();
    try {
      if (ids.mediaId) await client.query("DELETE FROM media WHERE id = $1", [ids.mediaId]);
      if (ids.visitId) await client.query("DELETE FROM home_visits WHERE id = $1", [ids.visitId]);
      if (ids.homeId) await client.query("DELETE FROM homes WHERE id = $1", [ids.homeId]);
      if (ids.neighborhoodId) {
        await client.query("DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1", [ids.neighborhoodId]);
        await client.query("DELETE FROM blitz_campaign_targets WHERE neighborhood_id = $1", [ids.neighborhoodId]);
      }
      if (ids.campaignId) {
        await client.query("DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1", [ids.campaignId]);
        await client.query("DELETE FROM blitz_campaign_regions WHERE blitz_campaign_id = $1", [ids.campaignId]);
        await client.query("DELETE FROM blitz_campaigns WHERE id = $1", [ids.campaignId]);
      }
      if (ids.managerMembershipId || ids.repMembershipId || ids.foreignMembershipId) {
        const membershipIds = [ids.managerMembershipId, ids.repMembershipId, ids.foreignMembershipId]
          .filter((id): id is number => id != null);
        await client.query("DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])", [membershipIds]);
        await client.query("DELETE FROM team_memberships WHERE id = ANY($1::int[])", [membershipIds]);
      }
      if (ids.teamId) await client.query("DELETE FROM teams WHERE id = $1", [ids.teamId]);
      if (ids.foreignTeamId) await client.query("DELETE FROM teams WHERE id = $1", [ids.foreignTeamId]);
      if (ids.workspaceId) await client.query("DELETE FROM workspaces WHERE id = $1", [ids.workspaceId]);
      if (ids.foreignWorkspaceId) await client.query("DELETE FROM workspaces WHERE id = $1", [ids.foreignWorkspaceId]);
      if (ids.neighborhoodId) await client.query("DELETE FROM neighborhoods WHERE id = $1", [ids.neighborhoodId]);
      const userIds = [ids.managerUserId, ids.repUserId, ids.foreignUserId].filter((id): id is number => id != null);
      if (userIds.length > 0) await client.query("DELETE FROM users WHERE id = ANY($1::int[])", [userIds]);

      const residue = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count
         FROM (
           SELECT id FROM users WHERE username IN ($1, $2, $10)
           UNION ALL SELECT id FROM workspaces WHERE slug = $3
           UNION ALL SELECT id FROM workspaces WHERE slug = $11
           UNION ALL SELECT id FROM teams WHERE slug = $4
           UNION ALL SELECT id FROM teams WHERE slug = $12
           UNION ALL SELECT id FROM blitz_campaigns WHERE name = $5
           UNION ALL SELECT id FROM neighborhoods WHERE name = $6
           UNION ALL SELECT id FROM homes WHERE normalized_address = $7
           UNION ALL SELECT id FROM home_visits WHERE id = COALESCE($8::int, -1)
           UNION ALL SELECT id FROM media WHERE id = COALESCE($9::int, -1)
         ) residue`,
        [
          managerUsername,
          repUsername,
          workspaceSlug,
          teamSlug,
          campaignName,
          neighborhoodName,
          syntheticAddress.toLowerCase(),
          ids.visitId ?? null,
          ids.mediaId ?? null,
          foreignUsername,
          foreignWorkspaceSlug,
          foreignTeamSlug,
        ],
      );
      check("synthetic mobile fixture cleanup leaves zero residue", residue.rows[0]?.count === "0");
      const cleanupResult = results.at(-1);
      if (cleanupResult) console.log(`${cleanupResult[1] ? "PASS" : "FAIL"} ${cleanupResult[0]}`);
      if (!cleanupResult?.[1]) throw new Error("S65 synthetic cleanup failed");
    } finally {
      client.release();
      await pool.end();
    }
    if (mediaStorageName) {
      const storagePath = join(ROOT, "data", "uploads", mediaStorageName);
      await unlink(storagePath).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
      const stillExists = await access(storagePath).then(() => true).catch(() => false);
      check("synthetic audio object cleanup removes the uploaded file", !stillExists);
      console.log(`${stillExists ? "FAIL" : "PASS"} synthetic audio object cleanup removes the uploaded file`);
      if (stillExists) throw new Error("S65 synthetic audio file cleanup failed");
    }
  }
}

await main();
console.log("S65_MOBILE_FIELD_MAP_ACCEPTANCE=PASS");
