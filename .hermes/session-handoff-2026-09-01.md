# Route Blitzer — Session Handoff (post zone-planner deploy)

Date: 2026-09-01
Repo: /root/projects/route-blitzer (branch main, all work merged + deployed)
Live: https://route-blitzer.trustmvs.com (and route-erica.trustmvs.com — same :8099 service)

## What just shipped (all on main, all deployed)
- Slice 1: campaign territory claim ledger (PR #16)
- Slice 2a: zone boundary column + APIs (PR #17)
- Slice 2b: TerraDraw zone planner editor (PR #18)
- PR #19: field map snap-back fix + locate button (user field-tested OK)
- Fix: /territory?zones=1 planner routing + login return-to-deep-link (commits e6854a3, af90ce2)
- 2026-09-01 PM: URL cleanup DONE (a142b8c) — see below

## Where testing stands
- jb@trustmvs is manager on live URL. Temp pw: Blitzer2026! (rotate after test)
- Reps created + login verified: "Erica Rep 1" / EricaRep1-2026! , "Erica Rep 2" / EricaRep2-2026!
- "Excelsior Test Zone" (id 98) exists, assigned to Erica Rep 1, scope smoke-excelsior
- Zone 98 boundary: SAVED via API test (4-pt ring around Excelsior, captures nb 325).
  The earlier failed save was browser-session 401s (auth cookie lost mid-test), NOT an
  API bug. API path verified end-to-end: login -> boundary-preview -> PATCH -> DB.
- NEXT for user: redraw in Safari. Log in FRESH on https://route-blitzer.trustmvs.com
  (single hostname now) and complete draw + save in one logged-in session.
- Safari location permission not yet granted for GPS dot (field map only)

## URL cleanup DONE (2026-09-01 PM)
- route-erica.trustmvs.com and route-blitzer-test.trustmvs.com REMOVED:
  tunnel ingress entries deleted, DNS CNAMEs deleted (authoritative No-answer),
  source refs fixed + rebuilt + redeployed (a142b8c), dists verified clean.
- Sole public URL: https://route-blitzer.trustmvs.com (:8099)
- Config backup: /root/.cloudflared/trustmvs-config.yml.bak-20260901
- Note: deployed marketConfig = Erica/Atlanta HVAC, defaultCampaignId null (handoff's
  "Toledo 191" claim was stale). Active campaign in DB: 242 MN Excelsior field test.
- dashboard.trustmvs.com 502 is PRE-EXISTING (nothing on :3333) — not ours.

## Known UX issues found during test (fix queue)
1. Draw boundary button is on the card BELOW the map — page should auto-scroll
   to the map when planner opens
2. Counter reads doors from scoreBreakdown; Excelsior nb 325 has none (estimatedDoors 0)
   though neighborhoodCount=1 matches. Data coverage, not a bug.
3. GAP for Slice 2c: boundary PATCH does not write zone_neighborhoods (membership is
   preview-only); card neighborhoodCount stays 0 after save. Campaign-zone flow has
   an apply step; planner zones need the equivalent.

## Queued next (user-approved order)
1. User redraws boundary in Safari on route-blitzer.trustmvs.com -> report save behavior
2. Slice 2c: claims conflict shading on planner map (+ membership apply for planner zones)
3. Slice 3: quick-start campaign (GPS + 5mi radius)
4. Rotate jb@trustmvs password after testing

## Fix shipped 2026-09-01 PM #2 (3b627e8)
- User could not see saved boundary: map defaulted to Atlanta and never framed
  boundary-only zones (Excelsior is in MN). Fixed: initial auto-fit now includes
  boundary rings, and clicking Edit/Draw boundary flies the camera to that zone.
- Verified via s64 headless-browser check: all 6 PASS against rebuilt bundle.
- LIVE: app restarted on :8099, serving new bundle.

## User test after 3b627e8 (Safari, evening 2026-09-01) — PARTIAL PASS
- Camera framing now works: "finally i see the planner on excelsior mn, and i see
  the zone you drew". Boundary visible on the territory map.
- REMAINING FAILURES: (1) planner banner sits over the map, (2) map is small,
  (3) cannot draw. Root causes identified in code:
  * planMode prop is DEAD (accepted at territory.tsx:159, never used in body) —
    map never changes size in planner mode.
  * Map height fixed at h-80 sm:h-[28rem]; banner (zone-boundary-editor.tsx:143)
    is absolute bottom-4 centered, w-[min(92vw,480px)] — covers the bottom half
    of a ~320-448px map; taps hit the banner, not the canvas.
  * TerraDraw has polygon mode only (no select mode): existing boundary cannot be
    edited, only redrawn; injected polygon is a finished feature. Possible Safari
    touch/pointer delivery issue on top — needs reproduction.
- NEXT SESSION: SESSION-PROMPTS/s61-zone-planner-draw-ux-and-safari-verification.md
  (workstreams: A plan-mode layout + banner reposition + auto-scroll, B Safari draw
  fix + TerraDrawSelectMode, C extend s64 to actually draw via CDP, D optional
  membership-apply for planner zones).

## Environment facts
- Production = supervised :8099 (route-blitzer-supervise, @reboot cron), DB = route_blitzer_blitz_test
- Migrations applied to blitz_test: campaign_territory_claims, zones.boundary
- Cloudflared tunnels in /root/.cloudflared/trustmvs-config.yml
- s64 (planner browser check), s65 (snapback check) in scripts/src/ — rerunnable
- Untracked in repo: docs/research/2026-08-26-homerun-network-domain-research.md, docs/research/solar/installer-vetting/
