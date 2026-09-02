# Session 61 Prompt — Zone Planner Draw UX: Plan-Mode Map Layout, Banner Overlap, and Safari Draw Verification

Continuation of the Route Blitzer app-UX track (S60+). The zone planner (Slice 2b) is
deployed and the user can finally SEE it in the right place — but cannot actually draw.
This session makes drawing work end-to-end in the user's real browser (Safari).

## Live state at session start (all verified 2026-09-01)

- Repo: /root/projects/route-blitzer, branch main, HEAD 3b627e8, deployed and healthy.
- Sole public URL: https://route-blitzer.trustmvs.com (route-erica + route-blitzer-test
  hostnames were removed earlier today: tunnel ingress + DNS CNAMEs deleted, commit a142b8c).
- Production: supervised :8099 via /usr/local/bin/route-blitzer-supervise (sources .env,
  exports DATABASE_URL=postgresql://root@/route_blitzer_blitz_test?host=/var/run/postgresql,
  NODE_ENV=production). Restart = kill the node pid; supervisor revives in 2s.
- Frontend rebuild: pnpm run build inside artifacts/sales-outreach (vite), then restart app.
- Login for testing: jb@trustmvs / Blitzer2026! (manager). Reps: "Erica Rep 1" /
  EricaRep1-2026!, "Erica Rep 2" / EricaRep2-2026!.
- Zone under test: id 98 "Excelsior Test Zone", scope smoke-excelsior, owner s36-erica-rep-1,
  has a 4-point boundary saved via API (box around Excelsior MN, ~[-93.60,44.90]).
  DB check: SELECT jsonb_array_length(boundary) FROM zones WHERE id=98;  (expect 4)
- Campaign 242 "MN 55331 Excelsior Field Test" is the active campaign. The old handoff
  claim "Toledo / defaultCampaignId 191" is stale — deployed marketConfig is Atlanta/Erica
  with defaultCampaignId null. Do not chase 191.

## User test result (Safari, 2026-09-01 evening) — the input for this session

> "ok finally i see the planner on excelsior mn, and i see the zone you drew, but i can't
> draw. couple things the zone planner banner remains over the map, the map is small and
> I can't draw."

So: camera framing fix (3b627e8) WORKS. Remaining failures, in the user's words:
1. the zone planner banner stays over the map (covers part of it);
2. the map is small;
3. drawing does not work (taps produce nothing visible).

ASK the user FIRST whether that Safari is iOS/iPadOS or macOS — the draw failure differs
(touch vs mouse) and the fix differs.

## Verified code facts (read today, with line numbers at HEAD 3b627e8)

All in artifacts/sales-outreach/src unless noted:

1. `planMode` is a DEAD prop. pages/territory.tsx: ManagerZonesMap accepts planMode
   (lines 159/164), lists it in a dep array (line 408), receives it (line 546) — but the
   component body NEVER uses it. The map was never going to change size or behavior when
   the planner opens. This is the root of "map is small".
2. Map height is fixed: `h-80 sm:h-[28rem]` (territory.tsx ~line 466). ~320–448 px tall
   in a page section, no plan-mode enlargement.
3. The planner banner: components/zone-planner/zone-boundary-editor.tsx line 143 —
   `pointer-events-auto absolute bottom-4 left-1/2 z-30 w-[min(92vw,480px)]` centered
   OVER the bottom half of that small map. On a phone, 92vw × ~120px covers most of the
   usable map area; taps there hit the banner, not the canvas. Likely main "can't draw"
   contributor, but not necessarily the only one (see 5).
4. TerraDraw setup (zone-boundary-editor.tsx lines 64–105): TerraDraw with ONLY
   TerraDrawPolygonMode, no TerraDrawSelectMode. The saved boundary is injected as an
   ALREADY-FINISHED polygon feature (`draw.addFeatures` with properties.mode "polygon").
   Consequences: (a) user cannot drag/edit the existing polygon — no select mode;
   (b) to change it they must draw a whole new polygon (allowed) or Clear first;
   (c) if taps appear dead, it may be TerraDraw event delivery on Safari, or taps landing
   on the banner. terra-draw ^1.32.3, terra-draw-maplibre-gl-adapter ^1.4.1.
5. The only automated browser check, scripts/src/s64-zone-planner-browser-check.ts,
   verifies buttons/counter/canvas but NEVER draws a polygon (it clicks "Draw boundary"
   and checks the overlay renders). So "draw works" is currently untested by CI.
6. Map has layer-scoped click handlers (zone-neighborhood-circles etc., territory.tsx
   ~383) — they only fire on neighborhood circle features; Excelsior zone has none, so
   they are NOT swallowing draw taps in this case.
7. Carryover gap (NOT this session's primary bug but adjacent): PATCH
   /api/manager/zones/:id/boundary saves the ring but does NOT write zone_neighborhoods,
   so the card's neighborhoodCount stays 0 after save (preview counter is live-only).
   Campaign-zone flow (blitz-campaign-territory.ts ~422) has an apply step; planner zones
   need the equivalent. Slice 2c territory.

## Workstream A — plan-mode map layout (fixes "map is small" + banner overlap)

In pages/territory.tsx ManagerZonesMap + zone-boundary-editor.tsx:

1. Implement the planMode prop for real: when planMode is true, enlarge the map container
   (e.g. h-[32rem] sm:h-[36rem], or a near-fullscreen planner overlay — owner's call if
   it comes to that; default to a taller inline map first).
2. When planMode is true, also auto-scroll the map into view (the original fix-queue item:
   "Draw boundary button is on the card BELOW the map — page should auto-scroll to the
   map when planner opens"). map.scrollIntoView({behavior:"smooth", block:"center"}) or
   equivalent when plannerZoneId transitions null→id.
3. Reposition or resize the banner so it does not cover the map center/bottom work area:
   options — dock it to the TOP of the map, make it a slim collapsed bar that expands,
   or move Save/Cancel/counter into a header strip. Keep pointer-events-auto only on the
   control strip itself, never over the drawing area.

## Workstream B — make drawing actually work in Safari

1. Reproduce FIRST, cheaply: load https://route-blitzer.trustmvs.com/territory?zones=1,
   log in as jb@trustmvs, open the Excelsior planner. If on macOS Safari, try a quick
   click-draw; if the user is on iOS, ask what exactly happens on tap (nothing? point
   appears? pan/zoom only?). Symptom detail decides the fix.
2. Confirm TerraDraw pointer-event delivery on Safari (both flavors if possible):
   terra-draw maplibre adapter v1.4.x uses pointer events on the map canvas. Known rough
   edges: iOS Safari double-tap zoom and touch-action. If taps dead on iOS: try
   `touch-action: none` on the canvas while in draw mode (map.getCanvas().style.touchAction)
   and disable doubleClickZoom on the map while planning.
3. Add TerraDrawSelectMode alongside polygon mode so an EXISTING boundary can be
   selected/dragged/edited instead of redrawn from scratch. Update the finish handler to
   read the edited feature. Verify addFeatures-injected polygon is selectable (give it a
   valid feature id and mode properties; see terra-draw docs for updateModes/features).
4. Keep the debounced preview counter wired to ANY ring change (draw-finish AND select-
   mode change events), not just "finish".

## Workstream C — extend s64 so "can draw" is actually tested

scripts/src/s64-zone-planner-browser-check.ts: after opening the planner, synthesize real
clicks on the map canvas via CDP (Input.dispatchMouseEvent at canvas coordinates over the
Excelsior area — the test DB zone is synthetic; compute 3–4 pixel points via
map.unproject if needed or just click 3 distinct canvas spots), then assert:
- ring state turns saveable (Save boundary button enabled),
- counter text updates from the preview API,
- Save round-trip: PATCH succeeds and zone.boundary length > 0 in the response,
- cleanup already exists in the script's finally block.
This is the regression net for everything in Workstreams A/B. Rerunnable:
`pnpm exec tsx scripts/src/s64-zone-planner-browser-check.ts` from repo root.

## Workstream D — boundary -> membership apply (Slice 2c seed, only if A–C land cleanly)

Add the planner-zone equivalent of the campaign apply step: after saving a boundary,
derive memberships (server already has deriveMembership + boundary-preview logic in
api-server/src/routes/manager.ts and lib/zone-boundary.ts) and write zone_neighborhoods
for planner (non-campaign) zones, updating neighborhoodCount/estimatedKnocks on the card.
Keep it behind the existing PATCH (same request, transactional) or a follow-up endpoint —
match repo conventions in blitz-campaign-territory.ts.

## Verification (all must pass before calling it done)

1. pnpm run typecheck (repo root) clean; pnpm run build in artifacts/sales-outreach.
2. Restart :8099 app (kill node pid; supervisor revives) and confirm 200s on
   localhost:8099 and https://route-blitzer.trustmvs.com.
3. s64 browser check: all PASS including the new draw assertions.
4. Manual Safari pass by the OWNER (user): open planner on Excelsior, see bigger map,
   banner not covering the work area, draw a fresh polygon, counter shows
   "1 neighborhood" (Excelsior nb 325; doors 0 is expected — no door estimates in data),
   Save, card shows boundary points > 3. If iOS: also verify pan/zoom still work when
   NOT drawing.
5. Commit to main with a descriptive message; push. Update
   .hermes/session-handoff-2026-09-01.md (or write the new day's handoff) with what
   shipped and what remains.

## Environment facts

- Production = supervised :8099, DB route_blitzer_blitz_test (local postgres, unix socket).
- Logs: /var/log/route-blitzer.log (pino JSON; boundary PATCHes and auth 401s are greppable).
- Tunnel: /root/.cloudflared/trustmvs-config.yml (route-erica/route-blitzer-test entries
  REMOVED; backup at trustmvs-config.yml.bak-20260901). Tunnel process is nohup'd, NOT
  self-healing — if you restart it, relaunch:
  cloudflared tunnel --config /root/.cloudflared/trustmvs-config.yml run
- SESSION_SECRET lives in /root/projects/route-blitzer/.env (sessions are stateless HMAC
  cookies; app restarts do NOT log users out).
- Historical route-erica references in SESSION-PROMPTS/ and docs/ are records — leave them.
