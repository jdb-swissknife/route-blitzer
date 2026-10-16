import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs";

// Isolated real MapLibre/renderer geometry test. Synthetic roofs only; no API,
// credentials, live data, network basemap or deployment access.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = process.env.GEORGIA_PIN_ANCHOR_EVIDENCE;
assert.ok(out, "Set GEORGIA_PIN_ANCHOR_EVIDENCE to a new local evidence directory");
await fs.mkdir(out, { recursive: true, mode: 0o700 });
const app = path.join(root, "artifacts/sales-outreach");
const appRequire = createRequire(path.join(app, "package.json"));
const viteRequire = createRequire(appRequire.resolve("vite/package.json"));
const { build } = viteRequire("esbuild");
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "georgia-pin-anchor-"));
const bundle = path.join(temp, "renderer.js");
await build({
  stdin: {
    contents: `import maplibregl from 'maplibre-gl'; import {renderFieldPins} from './src/lib/field-map-pins'; window.__pinHarness={maplibregl,renderFieldPins};`,
    resolveDir: app,
    loader: "ts",
  },
  bundle: true,
  outfile: bundle,
  format: "iife",
  platform: "browser",
  define: { "process.env.NODE_ENV": '"test"' },
});
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const measurements = [], checks = [], errors = [];
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: "block" });
    // Fail closed against any accidental outgoing request.
    await context.route("**/*", route => route.abort());
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.setContent('<div id="map" style="width:100%;height:640px"></div>');
    const assets = path.join(app, "dist/public/assets");
    for (const filename of (await fs.readdir(assets)).filter(f => f.endsWith(".css"))) {
      await page.addStyleTag({ content: await fs.readFile(path.join(assets, filename), "utf8") });
    }
    await page.addStyleTag({ content: await fs.readFile(appRequire.resolve("maplibre-gl/dist/maplibre-gl.css"), "utf8") });
    await page.addScriptTag({ path: bundle });
    await page.evaluate(async () => {
      const { maplibregl, renderFieldPins } = window.__pinHarness;
      const map = new maplibregl.Map({
        container: "map", center: [-84.39128, 33.75125], zoom: 17,
        style: { version: 8, sources: {}, layers: [] },
        attributionControl: false,
      });
      await new Promise(resolve => map.once("load", resolve));
      const pins = ["provisional", "home", "presence", "saved"].map((kind, i) => ({
        key: "synthetic-roof-" + i, lat: 33.75125 + i * 0.00015,
        lng: -84.39128 + i * 0.0002, address: "Synthetic roof " + i,
        kind, status: ["unvisited", "not_home", "callback", "booked"][i],
        active: i === 0 || i === 2, flagOpen: i === 0, action: "Open visit",
      }));
      // Each fixture roof is centered at the exact selected coordinate.
      map.addSource("synthetic-roofs", { type: "geojson", data: {
        type: "FeatureCollection", features: pins.map(p => ({ type: "Feature", properties: {}, geometry: {
          type: "Polygon", coordinates: [[[p.lng - 0.00004, p.lat - 0.00003], [p.lng + 0.00004, p.lat - 0.00003], [p.lng + 0.00004, p.lat + 0.00003], [p.lng - 0.00004, p.lat + 0.00003], [p.lng - 0.00004, p.lat - 0.00003]]],
        } })),
      } });
      map.addLayer({ id: "roofs", type: "fill", source: "synthetic-roofs", paint: { "fill-color": "#d1d5db" } });
      window.__h = { map, pins, toggles: 0, actions: 0, mapClicks: 0, markers: [] };
      map.on("click", () => window.__h.mapClicks++);
      window.__h.draw = () => {
        window.__h.markers.forEach(m => m.remove());
        window.__h.markers = renderFieldPins(map, pins, () => window.__h.toggles++, () => window.__h.actions++, false);
      };
      window.__h.draw();
    });
    for (const flags of [true, false]) {
      await page.evaluate(flags => {
        window.__h.pins.forEach(p => p.flagOpen = flags);
        window.__h.draw();
      }, flags);
      for (const zoom of [14, 16, 17, 18, 20, 22]) {
        for (const panned of [false, true]) {
          await page.evaluate(({ zoom, panned }) => {
            const h = window.__h;
            h.map.jumpTo({ center: panned ? [-84.3911, 33.75135] : [-84.39128, 33.75125], zoom });
          }, { zoom, panned });
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const rows = await page.evaluate(() => {
            const { map } = window.__h, box = map.getContainer().getBoundingClientRect();
            return [...document.querySelectorAll("[data-field-property-key]")].map(el => {
              const point = map.project([Number(el.dataset.pinLongitude), Number(el.dataset.pinLatitude)]);
              const dot = el.querySelector("button > span"), rect = dot.getBoundingClientRect();
              const dx = rect.left + rect.width / 2 - box.left - point.x;
              const dy = rect.top + rect.height / 2 - box.top - point.y;
              const hit = el.querySelector("button").getBoundingClientRect();
              return { key: el.dataset.fieldPropertyKey, kind: el.dataset.pinKind,
                dx, dy, errorPx: Math.hypot(dx, dy), position: getComputedStyle(el).position,
                hitWidth: hit.width, hitHeight: hit.height, dotWidth: rect.width, dotHeight: rect.height };
            });
          });
          measurements.push({ viewport, flags, zoom, panned, rows });
        }
      }
    }
    // Real DOM click must toggle only the existing marker, not select another roof.
    await page.evaluate(() => {
      window.__h.map.jumpTo({ center: [-84.39128, 33.75125], zoom: 18 });
    });
    await page.locator('[data-field-property-key="synthetic-roof-0"] > button').click();
    const events = await page.evaluate(() => ({ toggles: window.__h.toggles, mapClicks: window.__h.mapClicks, count: document.querySelectorAll("[data-field-property-key]").length }));
    assert.deepEqual(events, { toggles: 1, mapClicks: 0, count: 4 });
    checks.push(`Existing-pin click isolation and one pin per identity at ${viewport.width}px`);
    await page.screenshot({ path: path.join(out, `synthetic-roof-pins-${viewport.width}.png`) });
    await context.close();
  }
  const allRows = measurements.flatMap(m => m.rows);
  const maxErrorPx = Math.max(...allRows.map(r => r.errorPx));
  // DOMRect dimensions have floating-point noise with subpixel transforms.
  // Keep the roof-center error independently bounded to one screen pixel.
  const sizeIs = (actual, expected) => Math.abs(actual - expected) < 0.01;
  const geometryPass = allRows.every(r => r.errorPx <= 1 && r.position === "absolute" && sizeIs(r.hitWidth, 44) && sizeIs(r.hitHeight, 44) && sizeIs(r.dotWidth, 24) && sizeIs(r.dotHeight, 24));
  if (geometryPass) checks.push("Every rendered dot center matches its projected roof coordinate within 1px across zoom, pan, flag, status and viewport variations");
  const result = { status: geometryPass && !errors.length ? "PASS" : "FAIL", checks, errors, maxErrorPx, measurements, scope: "Real Chromium + MapLibre + actual field-pin renderer and built application CSS. Explicitly synthetic roof geometry, no network/API/database/live writes; not physical-phone certification." };
  await fs.writeFile(path.join(out, "RESULT.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ status: result.status, measurementStates: measurements.length, renderedPinMeasurements: allRows.length, maxErrorPx, checks, errors }, null, 2));
  assert.equal(result.status, "PASS", "Rendered pin geometry must stay centered on selected roof");
} finally {
  await browser.close();
  await fs.rm(temp, { recursive: true, force: true });
}
