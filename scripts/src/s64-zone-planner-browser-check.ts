/**
 * S64 zone-planner browser verification.
 *
 * This is deliberately isolated: it requires a disposable local PostgreSQL
 * database supplied through S64_TEST_DATABASE, launches the built local API on
 * a random loopback port, and removes every synthetic row in finally.
 *
 * The polygon is drawn with Playwright's documented mouse API. The assertions
 * below observe only normal component/UI effects; no TerraDraw store or private
 * callback is accessed or invoked.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Browser, type Page } from "playwright-core";

const ROOT = new URL("../..", import.meta.url).pathname;
const TEST_DATABASE = process.env.S64_TEST_DATABASE;
const SHARED_FIXTURE_DATABASE = "route_blitzer_blitz_test";
const HOST = "127.0.0.1";
const TAG = `S64${Date.now()}`;
const PASSWORD = "TestPassword123!";

if (!TEST_DATABASE || TEST_DATABASE === SHARED_FIXTURE_DATABASE) {
  throw new Error("S64_TEST_DATABASE must name a disposable local database (the shared fixture is not allowed)");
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

async function clickCenter(page: Page, selector: string, name: string): Promise<void> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${name} is not visible`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function main(): Promise<void> {
  // This URL is constructed only for the local Unix-domain PostgreSQL socket
  // and is never printed.
  const dbUrl = `postgres://root@localhost/${TEST_DATABASE}?host=/var/run/postgresql`;
  process.env.DATABASE_URL = dbUrl;
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: dbUrl });
  const username = `Planner Manager ${TAG}`;
  const zoneName = `Planner Zone ${TAG}`;
  const campaignName = `Planner Campaign ${TAG}`;
  const results: Array<[string, boolean]> = [];
  const check = (name: string, ok: boolean) => {
    results.push([name, ok]);
    if (!ok) process.exitCode = 1;
  };

  let userId: number | null = null;
  let zoneId: number | null = null;
  let fixtureCampaignId: number | null = null;
  let fixtureWorkspaceId: number | null = null;
  let fixtureTeamId: number | null = null;
  let createdLegacyFixture = false;
  let api: ChildProcess | null = null;
  let browser: Browser | null = null;


  try {
    const client = await pool.connect();
    try {
      const { rows: userRows } = await client.query(
        `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
         VALUES ($1, 'Planner', $2, 'manager', $3, false) RETURNING id`,
        [username, TAG, hashPassword(PASSWORD)],
      );
      userId = userRows[0].id as number;
      // S70 intentionally stopped implicit login/startup enrollment. The
      // legacy manager-zone planner is visible only to its explicit Route
      // Erica owner team, so establish that fixture context explicitly rather
      // than relying on inheritance or a null-team session.
      const { rows: foundationRows } = await client.query(
        `SELECT t.id AS team_id
         FROM teams t
         JOIN workspaces w ON w.id = t.workspace_id
         WHERE w.slug = 'route-erica' AND t.slug = 'route-erica-sales'`,
      );
      const foundationRow = foundationRows[0] as {
        team_id: number;
      } | undefined;
      if (foundationRow) {
        fixtureTeamId = foundationRow.team_id;
      } else {
        // Some clean S70 clones intentionally contain no historical owner
        // fixture. Create it only inside this disposable database; never
        // create, alter, or use it outside the harness.
        const { rows: existingWorkspaceRows } = await client.query(
          `SELECT id FROM workspaces WHERE slug = 'route-erica'`,
        );
        if (existingWorkspaceRows.length > 0) {
          throw new Error("disposable fixture has a partial Route Erica foundation; refusing to alter it");
        }
        const { rows: workspaceRows } = await client.query(
          `INSERT INTO workspaces (name, slug, timezone)
           VALUES ($1, 'route-erica', 'America/New_York') RETURNING id`,
          [`S64 controlled Route Erica fixture ${TAG}`],
        );
        fixtureWorkspaceId = workspaceRows[0].id as number;
        const { rows: teamRows } = await client.query(
          `INSERT INTO teams (workspace_id, name, slug, leader_user_id, status)
           VALUES ($1, $2, 'route-erica-sales', $3, 'active') RETURNING id`,
          [fixtureWorkspaceId, `S64 controlled Route Erica team ${TAG}`, userId],
        );
        fixtureTeamId = teamRows[0].id as number;
        createdLegacyFixture = true;
      }
      const { rows: membershipRows } = await client.query(
        `INSERT INTO team_memberships (team_id, user_id, role, status, status_reason)
         VALUES ($1, $2, $3, 'active', 'Explicit S64 isolated fixture onboarding')
         RETURNING id`,
        [fixtureTeamId, userId, createdLegacyFixture ? 'leader' : 'manager'],
      );
      await client.query(
        `INSERT INTO team_member_status_events (team_membership_id, from_status, to_status, reason, changed_by_user_id)
         VALUES ($1, NULL, 'active', 'Explicit S64 isolated fixture onboarding', NULL)`,
        [membershipRows[0].id],
      );
      const { rows: campaignRows } = await client.query(
        `INSERT INTO blitz_campaigns
           (workspace_id, team_id, market_slug, name, slug, status, timezone,
            start_date, end_date, created_by_user_id)
         VALUES ($1, $2, $4, $3, $4, 'active', 'America/New_York', current_date, current_date + 7, $5)
         RETURNING id`,
        [fixtureWorkspaceId ?? (await client.query(`SELECT workspace_id FROM teams WHERE id = $1`, [fixtureTeamId])).rows[0].workspace_id,
          fixtureTeamId, campaignName, `s64-${TAG.toLowerCase()}`, userId],
      );
      fixtureCampaignId = campaignRows[0].id as number;
      const { rows: zoneRows } = await client.query(
        `INSERT INTO zones (name, color, planning_scope_key, status, sort_order, created_by_user_id)
         VALUES ($1, '#7c3aed', $2, 'active', 991, $3) RETURNING id`,
        [zoneName, `s64-${TAG}`, userId],
      );
      zoneId = zoneRows[0].id as number;
    } finally {
      client.release();
    }

    const port = await freePort();
    const base = `http://${HOST}:${port}`;
    api = spawn("node", ["artifacts/api-server/dist/index.mjs"], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port), DATABASE_URL: dbUrl, SESSION_SECRET: "s64-local-test-only-session-secret" },
      stdio: ["ignore", "ignore", "ignore"],
    });
    await waitFor("local API health", async () => {
      try {
        const response = await fetch(`${base}/api/health`);
        return response.status !== 0;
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
      ],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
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
        // Non-HTTP/devtools URLs are outside this local API diagnostic.
      }
    });

    await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
    const loginStatus = await page.evaluate(async ({ username, password }) => {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      return response.status;
    }, { username, password: PASSWORD });
    check("manager login 200", loginStatus === 200);

    const campaignId = await page.evaluate(async (expectedName) => {
      const response = await fetch("/api/blitz-campaigns");
      const body = (await response.json()) as { campaigns?: Array<{ id?: number; name?: string }> };
      return body.campaigns?.find((campaign) => campaign.name === expectedName)?.id ?? null;
    }, campaignName);
    check("campaign available for manager Campaigns-page check", campaignId === fixtureCampaignId);
    if (Number.isInteger(campaignId)) {
      await page.goto(`${base}/campaigns`, { waitUntil: "domcontentloaded" });
      const campaignControlVisible = await page.locator('[data-testid="campaign-assignment-type-control"]')
        .waitFor({ state: "visible", timeout: 10_000 })
        .then(() => true)
        .catch(() => false);
      if (!campaignControlVisible) {
        const session = await page.evaluate(async () => fetch("/api/auth/me").then((response) => response.json()));
        console.error("S64 Campaigns-page diagnostic:", JSON.stringify({
          url: page.url(),
          text: (await page.locator("body").innerText()).slice(0, 800),
          session,
        }));
      }
      const campaignAssignmentControl = page.locator('select[aria-label="Rep assignment type"]');
      check(
        "Rep assignment type control renders on Campaigns page",
        campaignControlVisible && await campaignAssignmentControl.count() === 1,
      );
    }

    await page.goto(`${base}/territory?campaignId=${fixtureCampaignId}&zones=1`, { waitUntil: "domcontentloaded" });
    await page.getByText(zoneName, { exact: true }).waitFor({ state: "visible", timeout: 30_000 });
    check("Territory and synthetic zone card render", true);

    const territoryAssignmentControl = page.locator('[data-testid="territory-mode-control"] select[aria-label="Rep assignment type"]');
    check(
      "Rep assignment type control renders below campaign selector",
      await territoryAssignmentControl.count() === 1,
    );

    const allDrawButtons = page.getByRole("button", { name: "Draw boundary", exact: true });
    const syntheticDrawButtonIndex = await allDrawButtons.evaluateAll((buttons, expectedZoneName) => buttons.findIndex((button) =>
      button.parentElement?.parentElement?.textContent?.includes(expectedZoneName) === true,
    ), zoneName);
    const drawButtonPresent = syntheticDrawButtonIndex >= 0;
    check("Draw boundary button present", drawButtonPresent);
    if (!drawButtonPresent) throw new Error("synthetic zone Draw boundary button not found");
    const drawButton = allDrawButtons.nth(syntheticDrawButtonIndex);
    // Locator.click performs Playwright's normal user-like scrolling and
    // pointer click; this avoids a coordinate click on an off-screen card.
    await drawButton.click();

    await page.locator('[data-testid="zone-planner-counter"]').waitFor({ state: "visible", timeout: 15_000 });
    // Opening the planner smoothly scrolls its map section into view. Do not
    // measure or send pointer actions while that user-visible transition moves.
    await delay(1_500);
    check("planner opens", true);
    const saveButton = page.getByRole("button", { name: "Save boundary", exact: true });
    check("Save boundary initially disabled", await saveButton.isDisabled());

    // Scope pointer input to the map inside the open full-screen planner. The
    // territory page may also render a campaign overview map behind it.
    const canvas = page.locator("div.fixed.inset-0.z-40 canvas.maplibregl-canvas").first();
    await canvas.waitFor({ state: "visible", timeout: 15_000 });
    const canvasBox = await canvas.boundingBox();
    check("map canvas present", canvasBox != null && canvasBox.width > 0 && canvasBox.height > 0);
    if (!canvasBox) throw new Error("planner map canvas geometry unavailable");

    // Genuine Playwright pointer actions: the trace begins and ends on the map
    // canvas. This is intentionally not a DOM click, CDP command, TerraDraw
    // store write, or callback invocation.
    const cx = canvasBox.x + canvasBox.width * 0.50;
    const cy = canvasBox.y + canvasBox.height * 0.62;
    const radius = Math.min(canvasBox.width, canvasBox.height) * 0.18;
    await page.mouse.move(cx - radius, cy);
    await page.mouse.down();
    for (let step = 0; step <= 32; step += 1) {
      const angle = Math.PI * 2 * (step / 32);
      await page.mouse.move(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius * 0.82, { steps: 2 });
      await delay(25);
    }
    await page.mouse.up();

    const traceCompleted = await waitFor("normal draw completion enables Save boundary", async () =>
      await saveButton.count() === 1 && !(await saveButton.isDisabled()),
    10_000).then(() => true).catch(() => false);
    const traceDiagnostic = await page.evaluate(`(() => ({
      path: location.pathname,
      plannerOpen: document.querySelector('[data-testid="zone-planner-counter"]') != null,
      buttons: Array.from(document.querySelectorAll("button")).map((button) => ({ text: button.textContent?.trim(), disabled: button.disabled })),
    }))()`) as Record<string, unknown>;
    const browserFailureSummary = {
      apiFailures,
      terraDrawCleanupError: pageErrors.some((error) => error.includes("getSource"))
        ? "TerraDraw/MapLibre cleanup called getSource on undefined after the pointer trace"
        : null,
    };
    console.error("S64 pointer trace diagnostic:", JSON.stringify({ ...traceDiagnostic, browserFailureSummary }));
    check("real browser pointer trace completes a non-degenerate polygon", traceCompleted);
    check("Save boundary enabled after pointer trace", await saveButton.count() === 1 && !(await saveButton.isDisabled()));
    if (!traceCompleted) throw new Error("Playwright pointer trace did not complete through the normal UI path");

    const counter = page.locator('[data-testid="zone-planner-counter"]');
    const counterUpdated = await waitFor("preview counter update", async () => /neighborhood/.test(await counter.textContent() ?? ""), 10_000)
      .then(() => true)
      .catch(() => false);
    check("preview counter updates after pointer trace", counterUpdated);

    if (await saveButton.isDisabled()) throw new Error("pointer trace did not produce a savable boundary");
    await clickCenter(page, 'button:has-text("Save boundary")', "Save boundary");
    const plannerClosed = await page.locator('[data-testid="zone-planner-counter"]').waitFor({ state: "detached", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    check("Save closes the planner", plannerClosed);

    const boundaryPoints = await (async () => {
      const client = await pool.connect();
      try {
        const result = await client.query(`SELECT jsonb_array_length(boundary) AS points FROM zones WHERE id = $1`, [zoneId]);
        return Number(result.rows[0]?.points ?? 0);
      } finally {
        client.release();
      }
    })();
    check("zone boundary persisted with at least three points", boundaryPoints >= 3);
  } finally {
    await browser?.close();
    await stopProcess(api);
    if (userId != null || zoneId != null) {
      const client = await pool.connect();
      try {
        if (fixtureCampaignId != null) {
          await client.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [fixtureCampaignId]);
        }
        if (userId != null) {
          await client.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = $1)`, [userId]);
          await client.query(`DELETE FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = $1)`, [userId]);
          await client.query(`DELETE FROM team_memberships WHERE user_id = $1`, [userId]);
        }
        if (zoneId != null) await client.query(`DELETE FROM zones WHERE id = $1`, [zoneId]);
        if (userId != null) await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
        if (createdLegacyFixture && fixtureTeamId != null) {
          await client.query(`DELETE FROM teams WHERE id = $1`, [fixtureTeamId]);
        }
        if (createdLegacyFixture && fixtureWorkspaceId != null) {
          await client.query(`DELETE FROM workspaces WHERE id = $1`, [fixtureWorkspaceId]);
        }

        const cleanup = await client.query(
          `SELECT
             (SELECT count(*) FROM users WHERE id = $1) AS users,
             (SELECT count(*) FROM zones WHERE id = $2) AS zones,
             (SELECT count(*) FROM team_memberships WHERE user_id = $1) AS memberships,
             (SELECT count(*) FROM team_member_status_events WHERE team_membership_id IN (SELECT id FROM team_memberships WHERE user_id = $1)) AS status_events,
             (SELECT count(*) FROM blitz_campaigns WHERE id = $5) AS fixture_campaign,
             (SELECT count(*) FROM teams WHERE id = $3) AS fixture_team,
             (SELECT count(*) FROM workspaces WHERE id = $4) AS fixture_workspace`,
          [
            userId,
            zoneId,
            createdLegacyFixture ? fixtureTeamId : null,
            createdLegacyFixture ? fixtureWorkspaceId : null,
            fixtureCampaignId,
          ],
        );
        const row = cleanup.rows[0] as Record<string, string>;
        const cleaned = Object.values(row).every((value) => Number(value) === 0);
        check("synthetic cleanup read-back removes user, zone, and dependent memberships/rows", cleaned);
      } finally {
        client.release();
      }
    }
    await pool.end();
    console.log(results.map(([name, ok]) => `${ok ? "PASS" : "FAIL"} ${name}`).join("\n"));
  }
}

main().catch((error) => {
  console.error("S64 FAILED:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
