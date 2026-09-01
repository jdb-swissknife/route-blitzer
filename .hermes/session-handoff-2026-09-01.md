# Route Blitzer — Session Handoff (post zone-planner deploy)

Date: 2026-09-01 (updated night: S61 + draw-UX rounds 2 & 3 shipped)
Repo: /root/projects/route-blitzer (branch main, all work merged + deployed)
Live: https://route-blitzer.trustmvs.com (sole public URL, :8099)

## S61 + draw-UX rounds SHIPPED (5c97cc2, 00b104b, d413d74 — deployed + verified)

### Root cause of "can't draw" (any browser)
TerraDraw 1.32.3 boots into an internal static no-op mode; the editor never
called setMode(). Verified in minified terra-draw.cjs. Now activated explicitly.

### Draw UX, current state (round 3)
- FREEHAND "Trace" is the default tool: TerraDrawFreehandMode with
  drawInteraction "click-drag" — press & drag to trace, release auto-closes
  and fires finish. Plain taps ignored (no accidental polygons).
  minDistance 16, smoothing 0.35, autoClose on.
- "Points" tool (tap-to-place) kept: pointerDistance 40, 10px dark closing
  point, coordinate points shown.
- "Edit" (select mode) works on both traced and tapped rings: drag whole
  shape, drag vertices + midpoints, delete vertices.
- Traced rings are Douglas-Peucker simplified before preview/save
  (simplifyRing in zone-boundary-editor.tsx, tolerance 1.5% of ring bbox,
  no-turf convention). 120-sample trace -> ~17 vertices. "N pts" chip live.
- FULLSCREEN planner: map section goes fixed inset-0 when planner opens (same
  DOM node so the canvas isn't remounted), map 100dvh + map.resize() on
  toggle, body scroll locked, safe-area top padding on the control strip,
  Escape closes (unless mid-stroke), strip widened to 720px.
- Counter wired to finish + change(commit/style); amber hint when 0
  neighborhoods; per-tool hint lines; dblclick synthesizes Enter for Points.

### Slice 2c seed (in 5c97cc2)
PATCH /api/manager/zones/:id/boundary now derives memberships and writes
zone_neighborhoods transactionally (revoke+insert, blitzCampaignId null,
syncs primary assignments when the zone has an owner) — card
neighborhoodCount updates after save.

### s64 e2e (scripts/src/s64-zone-planner-browser-check.ts)
Now draws with the real default gesture (CDP press + 24-step circular drag +
release), saves, verifies DB persistence. 11/11 PASS (stable across runs).
Test gotchas encoded: click OUR zone card's button (first card can be
campaign-scoped -> 409), TerraDraw needs synthetic mouseMoved between events,
wait for scroll/fitBounds settle before measuring canvas coords, counter is
debounced 400ms (poll, don't sample).
Rerun: pnpm exec tsx scripts/src/s64-zone-planner-browser-check.ts

### User Safari verification so far
- Round 1: "can draw — double tap then drag a dot outwards; a little fiddly
  but works." Zone 98: user-drawn 7-pt ring saved (17:58 UTC).
- Round 2 (freehand default): "definitely getting better" — more tuning
  approved; fullscreen requested for many-rep drawing (shipped in round 3).
- Counter "0 neighborhoods" during round-1 test was CORRECT: nb 325 centroid
  (-93.5939, 44.9053) sat ~800m WEST of the drawn ring. Data note: nb 325
  has no door estimates (doors 0 expected).

## NEXT
1. User Safari pass on round 3: fullscreen planner, trace a loop around the
   Excelsior circle, counter -> 1 neighborhood, Save, card shows
   Neighborhoods 1 + boundary points.
2. Further trace tuning if needed: minDistance / smoothing / simplify
   fraction are the knobs (zone-boundary-editor.tsx).
3. Slice 2c remainder: claims conflict shading on planner map.
4. Slice 3: quick-start campaign (GPS + 5mi radius).
5. Rotate jb@trustmvs password after testing (temp: Blitzer2026!).

## Environment facts
- Production = supervised :8099 (route-blitzer-supervise, @reboot cron), DB = route_blitzer_blitz_test
- Login for testing: jb@trustmvs / Blitzer2026! (manager). Reps: "Erica Rep 1" /
  EricaRep1-2026!, "Erica Rep 2" / EricaRep2-2026!
- Zone under test: id 98 "Excelsior Test Zone", scope smoke-excelsior,
  owner s36-erica-rep-1, 7-pt user-drawn boundary (2026-09-01 evening).
- Migrations applied to blitz_test: campaign_territory_claims, zones.boundary
- Cloudflared tunnel: /root/.cloudflared/trustmvs-config.yml (nohup'd, NOT
  self-healing; relaunch: cloudflared tunnel --config <that file> run)
- dashboard.trustmvs.com 502 is PRE-EXISTING (nothing on :3333) — not ours.
- Untracked in repo: docs/research/2026-08-26-homerun-network-domain-research.md, docs/research/solar/installer-vetting/
