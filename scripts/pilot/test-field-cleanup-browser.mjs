import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { chromium } from "/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs";
assert.equal(process.env.NODE_ENV, "test");
assert.ok(
  process.env.DATABASE_URL.includes("pulsia_ga_disposable"),
  "Never run synthetic roof proof against a live database",
);
const out = process.env.GEORGIA_EVIDENCE_DIR,
  access = JSON.parse(await fs.readFile(out + "/.browser-access.json", "utf8"));
const base = "https://pulsia-georgia.trustmvs.com",
  transport = "http://127.0.0.1:18449",
  checks = [],
  errors = [],
  diagnostics = [];
let campaignId,
  me,
  lookupCalls = 0,
  writes = 0,
  noteCalls = 0,
  lookupMode = "ok",
  index = 0,
  releaseLookup,
  holdPresence = false,
  releasePresence,
  loseVisit = false,
  loseNote = false,
  holdVisit = false,
  releaseVisit,
  failSharing = false,
  lastVisitBody,
  lastNoteBody,
  fixtureZone = false,
  hideHomes = false;
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  timezoneId: "America/New_York",
  serviceWorkers: "block",
  permissions: ["microphone"],
});
const geo = () => {
  window.__geoCalls = 0;
  window.__geoClears = 0;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition(ok, fail) {
        window.__geoCalls++;
        window.__gpsWatch = { ok, fail };
        if (localStorage.getItem("qa-gps-mode") === "denied")
          queueMicrotask(() => fail({ code: 1 }));
        else if (localStorage.getItem("qa-gps-mode") !== "silent")
          queueMicrotask(() =>
            ok({
              coords: { latitude: 33.75, longitude: -84.39, accuracy: 150 },
              timestamp: Date.now(),
            }),
          );
        return window.__geoCalls;
      },
      clearWatch() {
        window.__geoClears++;
      },
    },
  });
  window.__gpsEmit = (accuracy, lat = 33.75, lng = -84.39) =>
    window.__gpsWatch.ok({
      coords: { latitude: lat, longitude: lng, accuracy },
      timestamp: Date.now(),
    });
};
await ctx.addInitScript(geo);
function candidate(point, i = index, actor = me) {
  const p = {
    countyId: lookupMode === "chatham" ? "chatham_ga" : "fulton_ga",
    source: lookupMode === "chatham" ? "chatham_sagis" : "fulton_arcgis",
    parcelId: " FICTIONAL ROOF " + i,
    lookupMode: "tap",
    situsAddress: `${123 + i} FICTIONAL ROOF LN`,
    addressNumber: String(123 + i),
    completeAddress: `${123 + i} FICTIONAL ROOF LN, Atlanta, GA 30303`,
    ownerRaw: "",
    ownerDisplay: "",
    ownerGreeting: "",
    ownerAmbiguous: false,
    isEntity: false,
    taxYear: 2026,
    badges: [],
    restrictions: { noAdvertisingMail: true },
    fetchedAt: new Date().toISOString(),
    confidence: "inside",
    distanceM: 0,
    geometry: {
      rings: [
        [
          [-84.39136, 33.75117],
          [-84.3912, 33.75117],
          [-84.3912, 33.75133],
          [-84.39136, 33.75133],
          [-84.39136, 33.75117],
        ],
      ],
    },
  };
  const { geometry, ...snapshot } = p,
    body = Buffer.from(
      JSON.stringify({
        snapshot,
        context: {
          userId: actor.userId,
          teamId: actor.teamId,
          campaignId,
          point,
        },
        expiresAt: Date.now() + 1800000,
      }),
    ).toString("base64url");
  return {
    ...p,
    confirmationToken:
      body +
      "." +
      createHmac("sha256", process.env.SESSION_SECRET)
        .update(body)
        .digest("base64url"),
  };
}
async function bridge(route, actor = me) {
  const request = route.request(),
    u = new URL(request.url()),
    method = request.method();
  if (hideHomes && u.pathname === "/api/homes") {
    await route.fulfill({ status: 200, json: [] });
    return;
  }
  if (
    fixtureZone &&
    u.pathname === `/api/blitz-campaigns/${campaignId}/zones`
  ) {
    await route.fulfill({
      status: 200,
      json: {
        zones: [
          {
            id: 9001,
            name: "Explicitly fictional QA zone",
            blitzCampaignId: campaignId,
            ownerRep: null,
            boundary: [
              [-84.392, 33.749],
              [-84.388, 33.749],
              [-84.388, 33.751],
              [-84.392, 33.751],
            ],
            hullPolygon: null,
            neighborhoods: [],
          },
        ],
      },
    });
    return;
  }
  if (u.pathname === "/api/parcel-prefill/lookup") {
    lookupCalls++;
    const point = {
        lat: Number(u.searchParams.get("lat")),
        lon: Number(u.searchParams.get("lon")),
      },
      mode = lookupMode,
      i = index;
    if (mode === "hold") await new Promise((r) => (releaseLookup = r));
    if (mode === "fail") {
      await route.fulfill({
        status: 503,
        json: { status: "unavailable", candidates: [] },
      });
      return;
    }
    await route.fulfill({
      status: 200,
      json: {
        status: "ok",
        candidates: [
          candidate(point, i, actor),
          ...(mode === "ambiguous" ? [candidate(point, i + 1, actor)] : []),
        ],
        ambiguous: mode === "ambiguous",
      },
    });
    return;
  }
  if (
    failSharing &&
    u.pathname === "/api/field-capture/presence" &&
    method === "POST"
  ) {
    await route.fulfill({
      status: 503,
      json: { error: "Explicitly injected activity outage" },
    });
    return;
  }
  if (u.pathname === "/api/visits" && method === "POST") {
    writes++;
    lastVisitBody = request.postDataJSON();
    if (holdVisit) {
      holdVisit = false;
      await new Promise((r) => (releaseVisit = r));
    }
  }
  if (
    /\/field-capture\/visits\/\d+\/notes$/.test(u.pathname) &&
    method === "POST"
  ) {
    noteCalls++;
    lastNoteBody = request.postDataJSON();
  }
  if (u.pathname === "/api/field-capture/locate-diagnostics")
    diagnostics.push(request.postDataJSON());
  const delayed =
    holdPresence &&
    u.pathname === "/api/field-capture/presence" &&
    method === "GET";
  if (delayed) holdPresence = false;
  const response = await route.fetch({
    url: request.url().replace(base, transport),
    headers: { ...request.headers(), origin: base },
  });
  if (delayed) await new Promise((r) => (releasePresence = r));
  if (loseVisit && u.pathname === "/api/visits" && method === "POST") {
    loseVisit = false;
    await route.abort("failed");
    return;
  }
  if (
    loseNote &&
    /\/field-capture\/visits\/\d+\/notes$/.test(u.pathname) &&
    method === "POST"
  ) {
    loseNote = false;
    await route.abort("failed");
    return;
  }
  await route.fulfill({ response });
}
await ctx.route(base + "/**", (route) => bridge(route));
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
const check = (name, ok) => {
  assert.ok(ok, name);
  checks.push(name);
  console.log("PASS " + name);
};
async function call(path, method = "GET", data, context = ctx) {
  const cookies = await context.cookies(base),
    r = await context.request.fetch(transport + "/api" + path, {
      method,
      data,
      headers: {
        cookie: cookies.map((c) => c.name + "=" + c.value).join("; "),
        origin: base,
      },
    });
  return {
    status: r.status(),
    body: await r.json().catch(() => null),
    cookie: r.headers()["set-cookie"]?.split(";")[0],
  };
}
async function api(path, context = ctx) {
  const r = await call(path, "GET", undefined, context);
  assert.equal(r.status, 200, path);
  return r.body;
}
const db = (q) =>
  execFileSync(
    "psql",
    [
      "-d",
      process.env.DATABASE_URL,
      "-X",
      "-qAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      q,
    ],
    { encoding: "utf8" },
  ).trim();
const counts = () =>
  JSON.parse(
    db(
      "SELECT json_build_object('homes',(SELECT count(*) FROM homes),'visits',(SELECT count(*) FROM home_visits),'notes',(SELECT count(*) FROM notes WHERE type='field_text'),'memos',(SELECT count(*) FROM media WHERE transcription_metadata->>'recordingPurpose'='rep_memo'))",
    ),
  );
async function mapReady(p = page) {
  await p.getByLabel("Georgia field capture map").waitFor();
  await p.waitForFunction(() =>
    document.querySelector(".maplibregl-map")?.__rbMap?.isStyleLoaded(),
  );
}
async function settled(zoom, p = page) {
  await p.waitForFunction((z) => {
    const m = document.querySelector(".maplibregl-map").__rbMap;
    return (
      !m.isMoving() && (z === undefined || Math.abs(m.getZoom() - z) < 0.01)
    );
  }, zoom);
}
const camera = () =>
  page.evaluate(() => {
    const m = document.querySelector(".maplibregl-map").__rbMap;
    return {
      lat: m.getCenter().lat,
      lng: m.getCenter().lng,
      zoom: m.getZoom(),
    };
  });
async function tap(lat = 33.75125, lng = -84.39128, p = page) {
  await p.evaluate(
    ({ lat, lng }) => {
      const m = document.querySelector(".maplibregl-map").__rbMap,
        e = new MouseEvent("click", { bubbles: true });
      Object.defineProperty(e, "target", { value: m.getCanvas() });
      m.fire("click", {
        lngLat: { lat, lng },
        point: m.project([lng, lat]),
        originalEvent: e,
      });
    },
    { lat, lng },
  );
}
async function toggle(p = page) {
  await p.locator("[data-provisional-pin] button").first().click();
}
async function flag(p = page) {
  if ((await p.locator("[data-field-address-flag]").count()) === 0)
    await toggle(p);
}
async function logger(p = page) {
  await flag(p);
  await p.getByRole("button", { name: "Open visit", exact: true }).click();
  await p.getByLabel("Parcel confirm card", { exact: true }).waitFor();
}
async function close(p = page) {
  await p
    .getByRole("button", { name: "Close visit form", exact: true })
    .click();
}
async function discard() {
  await flag();
  await page
    .getByRole("button", { name: "Wrong home / clear selection", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Discard draft", exact: true })
    .click();
  await page.waitForFunction(
    () => !document.querySelector("[data-provisional-pin]"),
  );
}
async function noteView() {
  if ((await page.locator("[data-field-address-flag]").count()) === 0)
    await page.locator("[data-field-property-key] button").first().click();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await page.getByLabel("Note for next visit", { exact: true }).waitFor();
}
async function selectedRep(firstName, lastName, context) {
  const invited = await call("/manager/invites", "POST", {
    firstName,
    lastName,
    email: firstName.toLowerCase() + "@example.invalid",
    role: "rep",
  });
  assert.equal(invited.status, 200);
  assert.equal(
    (
      await call(
        "/auth/redeem",
        "POST",
        { tokenOrCode: invited.body.token, password: access.password },
        context,
      )
    ).status,
    200,
  );
  const login = await call(
    "/auth/login",
    "POST",
    { username: invited.body.username, password: access.password },
    context,
  );
  assert.equal(login.status, 200);
  const pos = login.cookie.indexOf("=");
  await context.addCookies([
    {
      name: login.cookie.slice(0, pos),
      value: login.cookie.slice(pos + 1),
      url: base,
    },
  ]);
  return api("/auth/me", context);
}
try {
  await page.goto(access.ownerInviteUrl);
  await page.getByLabel("New password", { exact: true }).fill(access.password);
  await page
    .getByLabel("Confirm password", { exact: true })
    .fill(access.password);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Georgia pilot setup", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Prepare / update Georgia map", exact: true })
    .click();
  await page.getByText(/Campaign selection saved and checked/).waitFor();
  campaignId = (await api("/field-capture/readiness")).campaignId;
  me = await api("/auth/me");
  db(`UPDATE blitz_campaigns SET end_date='2026-12-31' WHERE id=${campaignId}`);
  await fs.unlink(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE);
  const ctx2 = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: "block",
    }),
    actor2 = await selectedRep("Julian", "Rodriguez", ctx2),
    ctx3 = await browser.newContext({ serviceWorkers: "block" });
  await selectedRep("Ilia", "Kvasha", ctx3);
  const ready = await api("/field-capture/readiness");
  assert.equal(
    (
      await call("/field-capture/setup", "POST", {
        name: ready.campaignName,
        startDate: ready.startDate,
        endDate: ready.endDate,
        teamMembershipIds: ready.members
          .filter((m) => m.selected || m.userId === actor2.userId)
          .map((m) => m.id),
        acknowledge: "Georgia GPS capture; no imported homes; team-shared pins",
      })
    ).status,
    200,
  );
  await ctx2.addInitScript(geo);
  await ctx2.route(base + "/**", (r) => bridge(r, actor2));
  const teammate = await ctx2.newPage();
  teammate.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/my-zone?campaignId=" + campaignId);
  await mapReady();
  await settled();
  check(
    "One automatic GPS watch, neighborhood zoom, no logger or GPS-selected home",
    (await page.evaluate(() => window.__geoCalls === 1)) &&
      (await camera()).zoom === 16 &&
      lookupCalls === 0 &&
      counts().visits === 0 &&
      (await page
        .getByRole("dialog", { name: "Log Visit", exact: true })
        .count()) === 0,
  );
  check(
    "No normal Pause, Resume-at-door, Leave-home, Cancel or redundant Log-This-Door controls",
    (await page
      .getByRole("button", {
        name: /^(Pause|Resume at door|Leave door|Leave home|Cancel|Log This Door|Resume Visit)$/,
      })
      .count()) === 0,
  );
  check(
    "Clean map omits GPS/roof instructions",
    !/(GPS for orientation|GPS only orients|Tap (?:a|the actual) roof|GPS ±)/.test(
      await page.locator("body").innerText(),
    ),
  );
  const build = await page
      .locator("[data-field-build]")
      .getAttribute("data-field-build"),
    raw = await page
      .locator("[data-field-build]")
      .getAttribute("data-field-build-time"),
    central = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "short",
    }).format(new Date(raw));
  check(
    "Central-Time stamp retains immutable build ID/UTC timestamp on Eastern device",
    build.endsWith(raw) &&
      (await page.locator("[data-field-build]").innerText()).replace(
        /\s+/g,
        " ",
      ) === `${build.match(/^(.+)-[0-9a-f]{12}-/)?.[1]} · ${central}`.replace(/\s+/g, " "),
  );
  await page.evaluate(() => window.__gpsEmit(40));
  await settled(18);
  check(
    "40m GPS progressively zooms to 18",
    Math.abs((await camera()).zoom - 18) < 0.01,
  );
  await page.evaluate(() => window.__gpsEmit(10));
  await settled(20);
  check(
    "10m GPS reaches roof zoom20",
    Math.abs((await camera()).zoom - 20) < 0.01,
  );
  const box = await page.locator(".maplibregl-map").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.evaluate(() => window.__gpsEmit(5, 33.751, -84.391));
  check(
    "GPS cannot move camera while finger held",
    Math.abs((await camera()).lat - 33.75) < 0.00001,
  );
  await page.mouse.move(
    box.x + box.width / 2 + 55,
    box.y + box.height / 2 + 40,
    { steps: 5 },
  );
  await page.mouse.up();
  await settled();
  const panned = await camera();
  check(
    "Pan never selects a roof or opens visit",
    lookupCalls === 0 && Math.abs(panned.lat - 33.75) > 0.000001,
  );
  await page.evaluate(() => window.__gpsEmit(5, 33.7512, -84.3912));
  await settled();
  check(
    "Panned camera remains paused as GPS dot moves",
    Math.abs((await camera()).lat - panned.lat) < 0.00001,
  );
  await page
    .getByRole("button", { name: "Recenter and follow GPS", exact: true })
    .click();
  await settled();
  check(
    "Recenter resumes follow without another watch",
    await page.evaluate(() => window.__geoCalls === 1),
  );
  lookupMode = "hold";
  await tap();
  await page.getByText("Finding address...", { exact: true }).waitFor();
  const during = lookupCalls;
  await tap(33.75126, -84.39129);
  await tap(33.75127, -84.3913);
  check(
    "Double/triple taps during pending lookup start exactly one operation",
    lookupCalls === during,
  );
  await page.evaluate(() => window.__gpsEmit(3, 33.754, -84.394));
  await settled();
  lookupMode = "ok";
  releaseLookup();
  await page.locator("[data-provisional-pin][data-active-door]").waitFor();
  check(
    "First roof produces exactly one provisional marker and one address flag, no visit/home writes",
    (await page.locator("[data-provisional-pin]").count()) === 1 &&
      (await page.locator("[data-field-address-flag]").count()) === 1 &&
      counts().homes === 0 &&
      counts().visits === 0,
  );
  const originalLease = (
      await api("/field-capture/presence?campaignId=" + campaignId)
    ).presence[0],
    originalAnchor = await page
      .locator("[data-provisional-pin]")
      .evaluate((e) =>
        JSON.stringify([e.dataset.pinLatitude, e.dataset.pinLongitude]),
      );
  check(
    "Pulse appears only after real server claim and exact presence readback",
    originalLease.lat === 33.75125 &&
      originalLease.lng === -84.39128 &&
      (await page
        .locator("[data-provisional-pin] .field-presence-pulse")
        .count()) === 1,
  );
  let before = lookupCalls;
  await toggle();
  check(
    "Existing pin click toggles flag without a roof lookup",
    lookupCalls === before &&
      (await page.locator("[data-field-address-flag]").count()) === 0,
  );
  await toggle();
  check(
    "Retapping pin reopens exactly one flag",
    (await page.locator("[data-field-address-flag]").count()) === 1 &&
      lookupCalls === before,
  );
  await tap(33.75129, -84.39125);
  await page.getByRole("button", { name: "Open visit", exact: true }).waitFor();
  check(
    "Another point on same roof reuses pin, lease and anchor",
    (await page.locator("[data-provisional-pin]").count()) === 1 &&
      (await api("/field-capture/presence?campaignId=" + campaignId))
        .presence[0].id === originalLease.id &&
      (await page
        .locator("[data-provisional-pin]")
        .evaluate((e) =>
          JSON.stringify([e.dataset.pinLatitude, e.dataset.pinLongitude]),
        )) === originalAnchor,
  );
  await teammate.goto(base + "/my-zone?campaignId=" + campaignId);
  await mapReady(teammate);
  await teammate.locator("[data-active-door]").waitFor();
  check(
    "Selected teammate sees one active pin without any unfinished notes",
    (await teammate.locator("[data-active-door]").count()) === 1,
  );
  await teammate.locator("[data-active-door] button").first().click();
  check(
    "Teammate flag is tap-to-open and never opens a logger",
    (await teammate.locator("[data-field-address-flag]").count()) === 1 &&
      (await teammate
        .getByRole("dialog", { name: "Log Visit", exact: true })
        .count()) === 0,
  );
  await tap(33.75125, -84.39128, teammate);
  await teammate.getByText(/is already working this home/).waitFor();
  check(
    "Conflict keeps one canonical marker and one server lease; cannot log",
    (await teammate.locator("[data-field-property-key]").count()) === 1 &&
      (await api("/field-capture/presence?campaignId=" + campaignId)).presence
        .length === 1 &&
      (await teammate
        .getByRole("button", { name: "Open visit", exact: true })
        .count()) === 0,
  );
  check(
    "Shared presence contains only approved activity fields",
    Object.keys(originalLease).sort().join(",") ===
      [
        "id",
        "userId",
        "repName",
        "campaignId",
        "parcelKey",
        "lat",
        "lng",
        "address",
        "expiresAt",
      ]
        .sort()
        .join(","),
  );
  await logger();
  check(
    "Flag opens exact verified address with no second lookup",
    (await page
      .getByLabel("Complete property address for confirmation")
      .inputValue()) === "123 FICTIONAL ROOF LN, Atlanta, GA 30303",
  );
  check(
    "Quick outcomes are disabled until explicit property confirmation",
    (await page
      .getByRole("button", { name: "Not Home", exact: true })
      .isDisabled()) &&
      (await page
        .getByRole("button", { name: "Not Interested", exact: true })
        .isDisabled()),
  );
  check(
    "Visit UI omits county/provider/cache clutter",
    !/(Fulton County|Chatham County|fulton_arcgis|chatham_sagis|Tax year|Fetched |GPS ±)/.test(
      await page
        .getByRole("dialog", { name: "Log Visit", exact: true })
        .innerText(),
    ),
  );
  await page
    .locator("textarea")
    .last()
    .fill("FICTIONAL observation typed before outcome");
  await close();
  check(
    "X preserves draft and pulse but collapses address flag; no inferred outcome",
    (await page.locator("[data-active-door]").count()) === 1 &&
      (await page.locator("[data-field-address-flag]").count()) === 0 &&
      counts().visits === 0,
  );
  await logger();
  check(
    "Pin/flag reopen same draft after X",
    (await page.locator("textarea").last().inputValue()) ===
      "FICTIONAL observation typed before outcome",
  );
  await page.locator("[data-visit-backdrop]").first().dispatchEvent("click");
  await logger();
  check(
    "Outside close retains same notes",
    (await page.locator("textarea").last().inputValue()) ===
      "FICTIONAL observation typed before outcome",
  );
  await page.keyboard.press("Escape");
  check(
    "Escape keeps active pulse and collapses flag",
    (await page.locator("[data-active-door]").count()) === 1 &&
      (await page.locator("[data-field-address-flag]").count()) === 0,
  );
  await tap(33.75121, -84.39132);
  await page.getByRole("button", { name: "Open visit", exact: true }).waitFor();
  check(
    "Dirty same-roof re-tap never prompts discard or splits drafts",
    (await page
      .getByRole("dialog", { name: "Keep this draft?", exact: true })
      .count()) === 0 &&
      (await page.locator("[data-provisional-pin]").count()) === 1,
  );
  await logger();
  check(
    "Dirty same-roof re-tap preserves original typed note",
    (await page.locator("textarea").last().inputValue()) ===
      "FICTIONAL observation typed before outcome",
  );
  await close();
  index = 20;
  await tap(33.7517, -84.3917);
  await page
    .getByRole("dialog", { name: "Keep this draft?", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Keep draft", exact: true }).click();
  check(
    "Genuinely different parcel requires Keep/Discard; Keep retains original lease and home",
    (await api("/field-capture/presence?campaignId=" + campaignId)).presence[0]
      .id === originalLease.id &&
      (await page.locator("[data-provisional-pin]").count()) === 1,
  );
  index = 0;
  await page.reload();
  await mapReady();
  await settled();
  await logger();
  check(
    "Refresh restores exact text draft, original roof anchor and operation UUID",
    (await page.locator("textarea").last().inputValue()) ===
      "FICTIONAL observation typed before outcome" &&
      (await api("/field-capture/presence?campaignId=" + campaignId))
        .presence[0].id === originalLease.id,
  );
  await close();
  await call("/field-capture/presence", "DELETE", {
    campaignId,
    id: originalLease.id,
  });
  await page.locator("[data-active-door]").waitFor({ state: "hidden" });
  check(
    "Authoritative removal stops activity without discarding text or auto-reclaiming",
    (await api("/field-capture/presence?campaignId=" + campaignId)).presence
      .length === 0,
  );
  holdPresence = true;
  await page.reload();
  await mapReady();
  await page.waitForFunction(
    () => !!document.querySelector("[data-provisional-pin]"),
  );
  await logger();
  await page.locator("[data-active-door]").waitFor();
  releasePresence();
  await close();
  check(
    "Delayed pre-claim empty snapshot cannot turn X into a grey pin",
    (await page.locator("[data-active-door]").count()) === 1 &&
      (await api("/field-capture/presence?campaignId=" + campaignId)).presence
        .length === 1,
  );
  await logger();
  const sibling = await ctx.newPage();
  await sibling.goto(base + "/my-zone?campaignId=" + campaignId);
  await mapReady(sibling);
  await logger(sibling);
  const siblingDraft = await sibling.evaluate(() =>
    Object.entries(localStorage)
      .filter(([k]) => k.startsWith("route-blitzer:visit-draft:"))
      .map(([k, v]) => ({ key: k, value: JSON.parse(v) })),
  );
  check(
    "Concurrent tab reuses the same canonical draft and operation UUID, not a second lease",
    siblingDraft.length === 1 &&
      siblingDraft[0].value.clientRequestId === originalLease.id &&
      (await api("/field-capture/presence?campaignId=" + campaignId)).presence
        .length === 1,
  );
  await sibling.close();
  await page
    .getByRole("checkbox", {
      name: "Occupant explicitly consented to this recording",
      exact: true,
    })
    .check();
  await page
    .getByRole("button", { name: "Record Conversation", exact: true })
    .click();
  await page.getByRole("button", { name: /Stop \(0:0[2-9]\)/ }).waitFor();
  check(
    "Conversation recording blocks X and outcome save",
    (await page
      .getByRole("button", { name: "Close visit form", exact: true })
      .isDisabled()) &&
      (await page
        .getByRole("button", { name: "Not Home", exact: true })
        .isDisabled()),
  );
  await page.getByRole("button", { name: /Stop \(/ }).click();
  await page
    .getByText("Ready — will save with this visit", { exact: true })
    .waitFor();
  await close();
  await logger();
  check(
    "Stopped audio survives X/reopen with separate homeowner consent",
    await page
      .getByText("Ready — will save with this visit", { exact: true })
      .isVisible(),
  );
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  loseVisit = true;
  await page.getByRole("button", { name: "Not Home", exact: true }).click();
  await page.getByRole("button", { name: "Retry save", exact: true }).waitFor();
  check(
    "Not Home auto-saves without Log Visit; response loss keeps retryable card and one real record",
    counts().visits === 1 && writes === 1,
  );
  await page.getByRole("button", { name: "Retry save", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Log Visit", exact: true })
    .waitFor({ state: "hidden" });
  const visits = await api("/visits?campaignId=" + campaignId),
    detail = await api("/visits/" + visits[0].id),
    savedHomes = await api("/homes?campaignId=" + campaignId),
    savedHome = savedHomes.find((h) => h.id === detail.homeId);
  check(
    "Auto-save retry writes exactly one visit and one home with tapped—not GPS—coordinates",
    counts().visits === 1 &&
      counts().homes === 1 &&
      savedHome.latitude === 33.75125 &&
      savedHome.longitude === -84.39128 &&
      detail.outcome === "not_home" &&
      detail.parcelPrefill.lookupMode === "tap",
  );
  check(
    "Initial typed observation is preserved in visit and shared home history",
    db(`SELECT notes FROM home_visits WHERE id=${detail.id}`) ===
      "FICTIONAL observation typed before outcome" &&
      (
        await api(
          `/field-capture/homes/${savedHome.id}/notes?campaignId=${campaignId}`,
        )
      ).visits[0].notes.length === 1,
  );
  check(
    "Consent-confirmed conversation uploads once, is not relabeled/shared as rep memo",
    detail.media.length === 1 &&
      detail.media[0].transcriptionMetadata.consentConfirmed === true &&
      counts().memos === 0,
  );
  check(
    "Save removes provisional presentation, recovery metadata and pulse; one saved pin remains",
    (await page.locator("[data-provisional-pin]").count()) === 0 &&
      (await page.locator("[data-field-property-key]").count()) === 1 &&
      (await api("/field-capture/presence?campaignId=" + campaignId)).presence
        .length === 0 &&
      (await page.evaluate(
        (k) => localStorage.getItem(k) === null,
        `pulsia-field-draft:${me.userId}:${campaignId}`,
      )),
  );
  await page.screenshot({ path: out + "/not-home-saved-mobile.png" });
  await noteView();
  check(
    "Add note attaches to the exact already-saved visit",
    await page
      .getByText("Add note · Not Home saved", { exact: true })
      .isVisible(),
  );
  await page
    .getByLabel("Note for next visit")
    .fill("FICTIONAL useful yard observation");
  await close();
  await noteView();
  check(
    "Note X/reopen retains unfinished typed observation with no visit creation",
    (await page.getByLabel("Note for next visit").inputValue()) ===
      "FICTIONAL useful yard observation" && counts().visits === 1,
  );
  loseNote = true;
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await page.getByText(/Note not confirmed saved/).waitFor();
  check(
    "Lost note response keeps text; committed record counted once",
    counts().notes === 2 && counts().visits === 1,
  );
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await page.getByText("Note saved to this visit.", { exact: true }).waitFor();
  check(
    "Retry attaches one typed note, never another visit",
    counts().notes === 2 &&
      counts().visits === 1 &&
      (await page.getByLabel("Note for next visit").inputValue()) === "",
  );
  await page
    .getByLabel("Note for next visit")
    .fill("FICTIONAL memo accompanying text");
  await page
    .getByRole("button", { name: "Record my voice note", exact: true })
    .click();
  await page.getByRole("button", { name: /Stop \(0:0[2-9]\)/ }).waitFor();
  check(
    "Rep memo recording blocks closing and saving without homeowner-conversation mode",
    (await page
      .getByRole("button", { name: "Close visit form", exact: true })
      .isDisabled()) &&
      (await page
        .getByRole("button", { name: "Save note", exact: true })
        .isDisabled()) &&
      (await page
        .getByRole("checkbox", {
          name: "Occupant explicitly consented to this recording",
          exact: true,
        })
        .count()) === 0,
  );
  await page.getByRole("button", { name: /Stop \(/ }).click();
  await page
    .getByText("Voice note ready — press Save note", { exact: true })
    .waitFor();
  await close();
  await noteView();
  check(
    "Stopped rep memo and typed text survive X/reopen without saving",
    (await page
      .getByText("Voice note ready — press Save note", { exact: true })
      .isVisible()) && counts().memos === 0,
  );
  loseNote = true;
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await page.getByText(/Note not confirmed saved/).waitFor();
  const retryMemo = lastNoteBody;
  check(
    "Combined note/audio response loss leaves one atomic text and audio attachment",
    counts().notes === 3 && counts().memos === 1,
  );
  const callsBeforeRefresh = noteCalls;
  await close();
  await page.reload();
  await mapReady();
  await noteView();
  await page.getByText("Note saved to this visit.", { exact: true }).waitFor();
  check(
    "Refresh after lost voice-note response verifies original receipt without resaving or fabricating audio",
    counts().notes === 3 &&
      counts().memos === 1 &&
      noteCalls === callsBeforeRefresh,
  );
  const recoveredRetry = await call(
    `/field-capture/visits/${detail.id}/notes`,
    "POST",
    retryMemo,
  );
  assert.equal(recoveredRetry.status, 200);
  check(
    "Combined note/audio retry is idempotent and does not change outcome",
    counts().notes === 3 &&
      counts().memos === 1 &&
      counts().visits === 1 &&
      db(`SELECT outcome FROM home_visits WHERE id=${detail.id}`) ===
        "not_home",
  );
  const parallel = await Promise.all([
    call(`/field-capture/visits/${detail.id}/notes`, "POST", retryMemo),
    call(`/field-capture/visits/${detail.id}/notes`, "POST", retryMemo),
  ]);
  check(
    "Concurrent identical note retries return same receipt without duplicate attachments",
    parallel.every((r) => r.status === 200) &&
      parallel[0].body.mediaId === parallel[1].body.mediaId &&
      counts().memos === 1 &&
      counts().notes === 3,
  );
  check(
    "Reusing note retry ID for changed content is rejected",
    (
      await call(`/field-capture/visits/${detail.id}/notes`, "POST", {
        ...retryMemo,
        content: "changed",
      })
    ).status === 409 && counts().notes === 3,
  );
  const teamHistory = await api(
    `/field-capture/homes/${savedHome.id}/notes?campaignId=${campaignId}`,
    ctx2,
  );
  check(
    "Authorized teammate reads typed notes and rep audio from same home history",
    teamHistory.visits[0].notes.length === 3 &&
      teamHistory.visits[0].audio.length === 1,
  );
  check(
    "Shared note history excludes private customer fields, parcel tokens and consent-conversation media",
    ![
      "contactName",
      "contactPhone",
      "parcelPrefill",
      "ownerContact",
      "confirmationToken",
      "clientRequestId",
    ].some((k) => JSON.stringify(teamHistory).includes('"' + k + '"')) &&
      teamHistory.visits[0].audio.length === 1,
  );
  check(
    "Authorized teammate can retrieve rep memo but not private conversation",
    (
      await call(
        teamHistory.visits[0].audio[0].url.replace("/api", ""),
        "GET",
        undefined,
        ctx2,
      )
    ).status === 200 &&
      (
        await call(
          detail.media[0].url.replace("/api", ""),
          "GET",
          undefined,
          ctx2,
        )
      ).status === 404,
  );
  check(
    "Unselected actor cannot read notes, append notes or retrieve rep audio",
    (
      await call(
        `/field-capture/homes/${savedHome.id}/notes?campaignId=${campaignId}`,
        "GET",
        undefined,
        ctx3,
      )
    ).status === 404 &&
      (
        await call(
          `/field-capture/visits/${detail.id}/notes`,
          "POST",
          { campaignId, requestId: randomUUID(), content: "blocked" },
          ctx3,
        )
      ).status === 404 &&
      (
        await call(
          teamHistory.visits[0].audio[0].url.replace("/api", ""),
          "GET",
          undefined,
          ctx3,
        )
      ).status === 404,
  );
  check(
    "Empty notes and undeclared audio are rejected without inserts",
    (
      await call(`/field-capture/visits/${detail.id}/notes`, "POST", {
        campaignId,
        requestId: randomUUID(),
      })
    ).status === 400 &&
      (
        await call(`/field-capture/visits/${detail.id}/notes`, "POST", {
          ...retryMemo,
          requestId: randomUUID(),
          audio: { ...retryMemo.audio, memoConfirmed: false },
        })
      ).status === 400 &&
      counts().notes === 3,
  );
  check(
    "Legacy conversation upload still requires separate consent",
    (
      await call(`/visits/${detail.id}/media/upload`, "POST", {
        ...retryMemo.audio,
        consentConfirmed: false,
      })
    ).status === 400,
  );
  await page
    .getByLabel("Note for next visit")
    .fill("FICTIONAL refresh-safe typed note");
  await close();
  await page.reload();
  await mapReady();
  await noteView();
  check(
    "Note text recovers after refresh against existing visit, with no phantom records",
    (await page.getByLabel("Note for next visit").inputValue()) ===
      "FICTIONAL refresh-safe typed note" && counts().visits === 1,
  );
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await page.getByText("Note saved to this visit.", { exact: true }).waitFor();
  check(
    "Recovered typed note saves once",
    counts().notes === 4 && counts().visits === 1,
  );
  await close();
  await noteView();
  await page.evaluate(() => {
    window.__qaGetMic = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("Injected denial", "NotAllowedError"));
  });
  await page
    .getByRole("button", { name: "Record my voice note", exact: true })
    .click();
  await page.getByText("Microphone unavailable", { exact: true }).waitFor();
  check(
    "Microphone denial releases close/save guards and creates no audio or visit",
    !(await page
      .getByRole("button", { name: "Close visit form", exact: true })
      .isDisabled()) &&
      counts().memos === 1 &&
      counts().visits === 1,
  );
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = (constraints) =>
      new Promise((resolve) => {
        window.__qaReleaseMic = async () =>
          resolve(await window.__qaGetMic(constraints));
      });
  });
  await page
    .getByRole("button", { name: "Record my voice note", exact: true })
    .evaluate((b) => {
      b.click();
      document.querySelector('button[aria-label="Close visit form"]').click();
    });
  check(
    "Record-and-X in the same event cannot close while microphone permission is pending",
    (await page
      .getByRole("dialog", { name: "Add note", exact: true })
      .count()) === 1 &&
      (await page
        .getByRole("button", { name: "Close visit form", exact: true })
        .isDisabled()),
  );
  await page.evaluate(async () => {
    await window.__qaReleaseMic();
    navigator.mediaDevices.getUserMedia = window.__qaGetMic;
  });
  await page.getByRole("button", { name: /Stop \(0:0[2-9]\)/ }).waitFor();
  await page.getByRole("button", { name: /Stop \(/ }).click();
  await page
    .getByText("Voice note ready — press Save note", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await page
    .locator('audio[aria-label="Rep observation voice note"]')
    .nth(1)
    .waitFor();
  check(
    "Voice-only observation saves to existing visit without requiring text or duplicating a visit",
    counts().memos === 2 && counts().notes === 4 && counts().visits === 1,
  );
  await close();
  before = writes;
  await tap(33.75128, -84.39122);
  await page
    .getByText("Finding address...", { exact: true })
    .waitFor({ state: "hidden" });
  check(
    "Saved-home same-roof re-tap opens existing flag, not new draft/pin/visit",
    (await page.locator("[data-field-property-key]").count()) === 1 &&
      (await page.locator("[data-provisional-pin]").count()) === 0 &&
      writes === before,
  );
  await page
    .getByRole("button", { name: "Log another visit", exact: true })
    .click();
  await page.getByLabel("Parcel confirm card", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  holdVisit = true;
  await page
    .getByRole("button", { name: "Not Interested", exact: true })
    .evaluate((b) => {
      b.click();
      b.click();
      b.click();
    });
  await page.waitForFunction(() =>
    document
      .querySelector("[role=dialog]")
      ?.textContent?.includes("Not Interested"),
  );
  assert.ok(releaseVisit);
  releaseVisit();
  await page
    .getByRole("dialog", { name: "Log Visit", exact: true })
    .waitFor({ state: "hidden" });
  check(
    "Explicit later visit appends history to same home; rapid Not-Interested taps save once",
    counts().homes === 1 &&
      counts().visits === 2 &&
      writes === before + 1 &&
      db(`SELECT current_status FROM homes WHERE id=${savedHome.id}`) ===
        "not_interested" &&
      (await page.locator("[data-field-property-key]").count()) === 1,
  );
  await page
    .getByRole("button", { name: "Log another visit", exact: true })
    .click();
  await page.getByLabel("Parcel confirm card", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Callback", exact: true }).click();
  check(
    "Callback never auto-saves before explicit save",
    counts().visits === 2 &&
      (await page
        .getByRole("button", { name: "Log Visit", exact: true })
        .count()) === 1,
  );
  await page.getByRole("button", { name: "Book", exact: true }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByRole("button", { name: "Log Visit", exact: true }).click();
  await page
    .getByText("Book requires an appointment date and time", { exact: true })
    .waitFor();
  check(
    "Book retains explicit save and required customer/scheduling safeguards",
    counts().visits === 2 &&
      (await page
        .getByRole("button", { name: "Log Visit", exact: true })
        .count()) === 1,
  );
  await close();
  await discard();
  check(
    "Wrong-home explicit cleanup creates no inferred visit",
    counts().visits === 2 &&
      (await api("/field-capture/presence?campaignId=" + campaignId)).presence
        .length === 0,
  );
  index = 20;
  failSharing = true;
  await tap(33.7517, -84.3917);
  await page.getByText(/Team activity was not shared/).waitFor();
  check(
    "Activity failure shows no false pulse and creates no saved data",
    (await page.locator("[data-active-door]").count()) === 0 &&
      counts().visits === 2,
  );
  failSharing = false;
  await logger();
  await page
    .locator("textarea")
    .last()
    .fill("FICTIONAL must not transfer to neighboring roof");
  await close();
  index = 21;
  await tap(33.7518, -84.3918);
  await page
    .getByRole("dialog", { name: "Keep this draft?", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Discard and switch", exact: true })
    .click();
  await page
    .getByText("Finding address...", { exact: true })
    .waitFor({ state: "hidden" });
  await logger();
  check(
    "Discard-and-switch preserves separate roof identity and never transfers text",
    (await page.locator("textarea").last().inputValue()) === "" &&
      (
        await api("/field-capture/presence?campaignId=" + campaignId)
      ).presence[0].address.startsWith("144 "),
  );
  await close();
  await discard();
  lookupMode = "ambiguous";
  index = 30;
  await tap();
  await page.getByLabel("Choose provisional property").waitFor();
  check(
    "Ambiguous lookup requires explicit property choice before presence or log",
    (await page.locator("[data-provisional-pin]").count()) === 0 &&
      (await api("/field-capture/presence?campaignId=" + campaignId)).presence
        .length === 0,
  );
  await page
    .getByRole("button", {
      name: "154 FICTIONAL ROOF LN, Atlanta, GA 30303",
      exact: true,
    })
    .click();
  await page.locator("[data-provisional-pin]").waitFor();
  await logger();
  await page
    .getByRole("button", { name: "Not this house", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Discard draft", exact: true })
    .click();
  await page.locator("[data-provisional-pin]").waitFor({ state: "hidden" });
  check(
    "Not-this-house cleanup does not create a visit",
    counts().visits === 2,
  );
  lookupMode = "chatham";
  index = 40;
  await tap();
  await page.locator("[data-provisional-pin][data-active-door]").waitFor();
  await logger();
  check(
    "Chatham card keeps source/cache details hidden and confirmation explicit",
    !/(Chatham County|chatham_sagis|Tax year|Fetched |cached)/.test(
      await page
        .getByRole("dialog", { name: "Log Visit", exact: true })
        .innerText(),
    ),
  );
  await close();
  await discard();
  lookupMode = "fail";
  await tap();
  await page
    .getByText("Parcel lookup failed. Reconnect and tap the roof again.", {
      exact: true,
    })
    .waitFor();
  check(
    "Failed lookup cannot fabricate a provisional pin or visit",
    (await page.locator("[data-provisional-pin]").count()) === 0 &&
      counts().visits === 2,
  );
  lookupMode = "ok";
  await page.evaluate(() => localStorage.setItem("qa-gps-mode", "denied"));
  await page.reload();
  await mapReady();
  await settled();
  check(
    "Denied GPS restores a real saved position at neighborhood scale",
    (await camera()).zoom === 16 &&
      diagnostics.some((d) => d.phase === "error" && d.code === 1),
  );
  await page.evaluate(
    ({ userId, campaignId }) =>
      localStorage.removeItem(`pulsia-field-position:${userId}:${campaignId}`),
    { userId: me.userId, campaignId },
  );
  await page.reload();
  await mapReady();
  await settled();
  check(
    "Denied GPS without saved position falls back to real mapped campaign home",
    Math.abs((await camera()).lat - savedHome.latitude) < 0.00001 &&
      (await camera()).zoom === 16,
  );
  await page.evaluate(() => localStorage.setItem("qa-gps-mode", "silent"));
  await page.reload();
  await mapReady();
  await page.evaluate(() => window.__gpsEmit(30, 44.9778, -93.265));
  await settled();
  check(
    "Minnesota GPS remains orientation only, with clean map",
    Math.abs((await camera()).lat - 44.9778) < 0.00001 &&
      !/You are outside Georgia|GPS ±/.test(
        await page.locator("body").innerText(),
      ),
  );
  before = lookupCalls;
  await tap(44.9778, -93.265);
  check(
    "Out-of-state tap cannot start lookup or create visits",
    lookupCalls === before && counts().visits === 2,
  );
  await page
    .getByRole("button", { name: "Show Georgia campaign area", exact: true })
    .click();
  await settled(16);
  check(
    "Explicit Georgia area returns from Minnesota without selecting a visit",
    Math.abs((await camera()).lat - savedHome.latitude) < 0.00001,
  );
  await page.evaluate(() => window.__gpsEmit(25, 44.9779, -93.265));
  await settled();
  check(
    "GPS does not fight explicit Georgia-area navigation",
    Math.abs((await camera()).lat - savedHome.latitude) < 0.00001,
  );
  hideHomes = true;
  await page.evaluate(
    ({ userId, campaignId }) => {
      localStorage.setItem("qa-gps-mode", "denied");
      localStorage.removeItem(`pulsia-field-position:${userId}:${campaignId}`);
    },
    { userId: me.userId, campaignId },
  );
  await page.reload();
  await page
    .getByText(/GPS unavailable and no saved position or mapped campaign zone/)
    .waitFor();
  check(
    "No-GPS/no-zone first run never fabricates statewide map",
    (await page.locator(".maplibregl-map").count()) === 0,
  );
  fixtureZone = true;
  await page.reload();
  await mapReady();
  await settled();
  check(
    "Mapped campaign-zone fallback remains neighborhood scale",
    Math.abs((await camera()).lat - 33.75) < 0.00001 &&
      (await camera()).zoom === 16,
  );
  const diagnosticStart = diagnostics.length;
  await page.evaluate(() => localStorage.setItem("qa-gps-mode", "silent"));
  await page.reload();
  await mapReady();
  const deadline = Date.now() + 20000;
  while (
    !diagnostics
      .slice(diagnosticStart)
      .some((d) => d.phase === "timeout" && d.code === 3)
  ) {
    assert.ok(Date.now() < deadline);
    await new Promise((r) => setTimeout(r, 100));
  }
  check(
    "Real 15-second GPS timeout retains campaign fallback",
    (await camera()).zoom === 16,
  );
  check(
    "Diagnostics identify exact build and accuracy without coordinates",
    diagnostics.every((d) => d.buildId === build && !("latitude" in d)) &&
      diagnostics.some((d) => d.accuracy === 10),
  );
  check(
    "API log readback contains tested build and GPS quality",
    (await fs.readFile(out + "/service.log", "utf8")).includes(build),
  );
  check("No browser exceptions", errors.length === 0);
  check(
    "No horizontal mobile overflow",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page.screenshot({ path: out + "/clean-field-map-mobile.png" });
  await fs.writeFile(
    out + "/RESULT.json",
    JSON.stringify(
      {
        status: "PASS",
        checks,
        errors,
        buildId: build,
        lookupCalls,
        writes,
        noteCalls,
        counts: counts(),
        scope:
          "Actual built mobile UI + compiled API + real disposable PostgreSQL records, authenticated second/unselected actors and recorded audio. Explicitly synthetic GPS/signed parcel fixtures and injected response-loss faults. No live visits, no physical-phone/GPS certification.",
      },
      null,
      2,
    ),
  );
} catch (error) {
  await page.screenshot({ path: out + "/FAIL.png" }).catch(() => {});
  await fs.writeFile(
    out + "/RESULT.json",
    JSON.stringify(
      {
        status: "FAIL",
        checks,
        errors,
        writes,
        noteCalls,
        failure: String(error),
        pageText: await page.locator("body").innerText(),
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser.close();
}
