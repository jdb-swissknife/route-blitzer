import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs";

// Actual built application and MapLibre, with explicitly fictional API fixtures.
// No live authentication, database, customer data, external basemap or writes.
const origin = process.env.ADDRESS_TEST_ORIGIN ?? "http://127.0.0.1:4317";
const out = process.env.ADDRESS_TEST_EVIDENCE;
assert.ok(out, "Set ADDRESS_TEST_EVIDENCE to a local evidence directory");
await fs.mkdir(out, { recursive: true, mode: 0o700 });
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const checks = [], errors = [];
let currentPage;
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: "block" });
    const tilePage = await context.newPage();
    const tileData = await tilePage.evaluate(() => {
      const canvas = document.createElement('canvas');canvas.width=256;canvas.height=256;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#eef2f6';ctx.fillRect(0,0,256,256);
      ctx.fillStyle='#64748b';ctx.font='14px sans-serif';ctx.fillText('Synthetic test tile',40,128);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const tile = Buffer.from(tileData,'base64');await tilePage.close();
    const mutations = [];
    let fail = false, addressCalls = 0;
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "geolocation", { value: {
        watchPosition(_success, failure) { queueMicrotask(() => failure({ code: 1, message: "Synthetic permission denial" })); return 1; }, clearWatch() {},
      } });
      localStorage.setItem("pulsia-field-draft:901:1", JSON.stringify({
        lat: 33.751, lng: -84.391, address: "123 Fictional Ln, Atlanta, GA 30303", parcelKey: JSON.stringify(["fulton_ga", "fulton_arcgis", "fictional-address-proof", ""]),
        dirty: true, left: true, operationId: "00000000-0000-4000-8000-000000000901", updatedAt: Date.now(),
      }));
    });
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.hostname === 'server.arcgisonline.com' && url.pathname.includes('/MapServer/tile/')) {
        await route.fulfill({status:200,contentType:'image/png',body:tile});return;
      }
      if (url.origin !== origin) { await route.abort(); return; }
      if (!url.pathname.startsWith("/api/")) { await route.continue(); return; }
      const p = url.pathname;
      if (p.startsWith('/api/suggestions')) { await route.fulfill({status:404,body:''}); return; }
      let body = {};
      if (req.method() !== "GET") mutations.push({ path: p, method: req.method() });
      if (p === "/api/auth/me") body = { userId: 901, username: "fictional-rep", role: "rep", repName: "Fictional Rep", mustReset: false, pilotMode: true };
      else if (p === "/api/field-capture") body = { enabled: true, neighborhood: { id: 1, name: "Fictional Georgia container", city: "", zip: "", latitude: null, longitude: null, streets: [] } };
      else if (p === "/api/field-capture/readiness") body = { writePaused: true, preflightAllowed: false, members: [] };
      else if (p === "/api/field-capture/presence") body = { presence: [], observedAt: Date.now() };
      else if (p === "/api/my-zones") body = { zones: [] };
      else if (p === "/api/homes") body = [];
      else if (p.endsWith("/my-zone-homes")) body = { zones: [], unslicedPoints: [], slicedZoneIds: [], campaignId: 1 };
      else if (p === "/api/field-capture/address-location") {
        addressCalls++;
        assert.deepEqual(req.postDataJSON(), { campaignId: 1, street: "123 Fictional Ln", city: "Atlanta", zip: "30303" });
        await route.fulfill({ status: fail ? 404 : 200, contentType: "application/json", body: JSON.stringify(fail ? { error: "No matching Georgia street address found. Your draft is unchanged." } : { latitude: 33.75, longitude: -84.39, matchedAddress: "123 FICTIONAL LN, ATLANTA, GA, 30303", source: "census" }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    });
    const page = await context.newPage();
    currentPage = page;
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/my-zone?campaignId=1`);
    await page.getByRole("button", { name: "Start from address", exact: true }).waitFor();
    await page.getByText("GPS unavailable and no saved position", { exact: false }).waitFor();
    const before = await page.evaluate(() => localStorage.getItem("pulsia-field-draft:901:1"));
    await page.getByRole("button", { name: "Start from address", exact: true }).click();
    await page.getByLabel("Street address", { exact: true }).fill("123 Fictional Ln");
    await page.getByLabel("City, Georgia", { exact: true }).fill("Atlanta");
    await page.getByLabel("ZIP (optional)", { exact: true }).fill("30303");
    await page.getByRole("button", { name: "Find on map", exact: true }).click();
    await page.getByText("Showing 123 FICTIONAL LN", { exact: false }).waitFor();
    await page.locator("canvas.maplibregl-canvas").waitFor();
    assert.equal(addressCalls, 1);
    assert.equal(await page.evaluate(() => localStorage.getItem("pulsia-field-draft:901:1")), before);
    assert.deepEqual(mutations.filter(r => r.path !== "/api/field-capture/locate-diagnostics"), [{ path: "/api/field-capture/address-location", method: "POST" }]);
    assert.equal(await page.getByRole("button", { name: "Recenter and follow GPS", exact: true }).count(), 1);
    const layout = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth, controls: [...document.querySelectorAll('section[aria-label="Start from a Georgia address"] input, section[aria-label="Start from a Georgia address"] button')].map(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height })) }));
    assert.ok(layout.width <= layout.viewport, "no horizontal overflow");
    assert.ok(layout.controls.every(c => c.height >= 44), "all address controls have 44px targets");
    await page.screenshot({ path: path.join(out, `address-search-${viewport.width}.png`) });
    fail = true;
    await page.getByRole("button", { name: "Find on map", exact: true }).click();
    await page.getByText("No matching Georgia street address found. Your draft is unchanged.", { exact: true }).waitFor();
    assert.equal(addressCalls, 2);
    assert.equal(await page.evaluate(() => localStorage.getItem("pulsia-field-draft:901:1")), before);
    await page.getByRole("button", { name: "Hide address search", exact: true }).click();
    assert.equal(await page.getByLabel("Street address", { exact: true }).count(), 0);
    checks.push({ viewport, status: "PASS", checks: ["GPS-denied address entry opens actual map", "success/no-match preserve exact dirty draft", "no visit/parcel/presence write from lookup", "44px controls/no horizontal overflow", "address panel collapses; GPS control retained"] });
    await context.close();
  }
  assert.deepEqual(errors, []);
  const report = { status: "PASS", scope: "Actual built app/MapLibre, fictional browser API fixtures; no live DB writes or physical-phone certification", checks, errors };
  await fs.writeFile(path.join(out, "RESULT.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(JSON.stringify({ errors, text: currentPage ? await currentPage.locator('body').innerText() : null }));
  if (currentPage) await currentPage.screenshot({ path: path.join(out, 'failure.png') });
  throw error;
} finally { await browser.close(); }
