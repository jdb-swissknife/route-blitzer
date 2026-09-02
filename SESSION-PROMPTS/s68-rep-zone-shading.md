Session 68 Prompt — Rep Zone Shading: homes tinted by zone color on the rep map

Continuation of the Route Blitzer rollout-prep track. S67 (2026-09-03, HEAD
fbc76dd) shipped the campaign zone planner: draw-to-create zones with home
slicing (zone_homes), overlap protection, rep scoping (reps see/knock only
homes in zones they own), home dots on the planner map, and a service-worker
kill switch that unblocked the owner's stale browser. The owner then drew and
deleted a test zone successfully. This session gives reps the visual payoff:
their zone, shaded, at street level.

Owner's spec (verbatim intent from live sessions): "when John Smith opens his
view and zooms in, any home in his zone is in the shaded gradient color for
his zone." Rep-facing, campaign-scoped, touch-friendly.

## Live state at session start (verify all before building)

- Repo: /root/projects/route-blitzer, branch main. HEAD should be fbc76dd
  ("fix: kill stale PWA service worker..."). git status clean apart from
  docs/research/* (leave untracked).
- Production: https://route-blitzer.trustmvs.com (:8099 supervised; restart =
  kill node pid, revives ~2s). Running S67 code. Verify 200 + login.
- DB: route_blitzer_blitz_test (local postgres, unix socket, user root).
  THIS IS PROD — every row is real data.
  - Campaigns: 242 MN Excelsior (active, legacy zone model, dev-only),
    312 Atlanta prototype (completed, inert), 363 "JB Tampa test" (ACTIVE,
    team 61 "MindVault Field Sales" — renamed from S33 Toledo in S67, slug
    unchanged s33-toledo-solar-managers, do NOT "fix" the slug).
  - Campaign 363: ONE neighborhood 477 ("Tampa operational map — ZIP 33647",
    centroid 28.142433/-82.342995, ~2.5km NW of the actual home cluster —
    homes, not the centroid, are the truth), 17,442 homes ALL with lat/lng.
  - Zones for 363: 152 "Tampa 33647 — Full Zone" (active, owner Joe Birdo
    userId 1045, whole-neighborhood, NO boundary, NO zone_homes). The owner's
    "Tampa North" test zone (206) was drawn (16 pts, 1,882 homes, owner Joe)
    and then deleted at owner request — zone_homes is back to 0 rows.
  - Users: jb@trustmvs (493, manager, owner's own password), Erica Torres
    (682, manager, must_reset true), Joe Birdo (1045, rep, test account).
    NEVER assume passwords; use disposable users for testing.
  - Assignment: neighborhood_assignments id 355, primary 477→1045, active.
- Creds file: /root/.route-blitzer-credentials-2026-09-02.txt (root 0600).
  NEVER commit credentials.
- e2e login pattern: disposable manager/rep via scrypt hash (node crypto
  scryptSync, insert user + team 61 membership), delete after. See
  scripts-tmp patterns in S67 history (scripts were deleted; re-create from
  tests/campaign-zone-slicing.test.ts before() which has the exact pattern).
- Tests: cd artifacts/api-server && ../../node_modules/.bin/tsx --test
  tests/*.test.ts with DATABASE_URL (unix socket, blitz_test) + SESSION_SECRET.
  S67 baseline: 92 pass / 17 pre-existing failures / 14 cancelled. Do not
  regress below 92.
- Browser gate: pnpm exec tsx scripts/src/s64-zone-planner-browser-check.ts
  must stay 11/11 (legacy planner untouched).
- Frontend: pnpm --filter ./artifacts/sales-outreach run build, then restart
  (supervisor). NOTE: the PWA plugin is REMOVED (S67) — /sw.js is a server
  kill switch; do not re-add precaching.
- Typecheck: pnpm run typecheck — keep clean after every file.

## Context: what exists and what's missing

S67 shipped:
- zone_homes (zone_id, home_id, blitz_campaign_id, revoked_at; unique active
  per zone+home; additive Design B). Migration lib/db/src/migrate-zone-homes.ts
  ALREADY APPLIED (table exists on prod).
- Draw API: POST /api/blitz-campaigns/:id/zones/:zoneId/boundary,
  POST .../zones/boundary-preview (team-scoped), create-with-boundary.
  GET /api/blitz-campaigns/:id/homes-points (manager-only, team-scoped,
  17,442 pts in ~236ms) feeds the planner's home dots.
- Rep scoping: GET /api/homes + POST /api/visits enforce zone_homes ownership
  for reps (managers bypass; unsliced homes keep whole-neighborhood rule).
- ManagerZonesMap (territory.tsx) renders optional homePoints as gray dots
  (campaign-home-dots layer) and frames the camera on homes (zoom 12).
- CampaignZoneSummary carries boundary + homeCount; /my-zones returns the
  rep's owned zones (zone-owned; team-scoped).

What's missing (the gap): the REP map. When Joe opens his territory view:
- He sees neighborhood centroids/circles, not his zone's homes.
- Nothing is tinted with his zone color. At street level there is no
  "this cluster is mine" signal. The owner's spec: homes in his zone shaded
  in the zone's color/gradient, visible as he zooms.

## What to build

### A. Rep home points + zone tint API (P0)

Rep-scoped endpoint, e.g. GET /api/blitz-campaigns/:id/my-zone-homes:
- requireTeamMember; campaign readable via requireReadableCampaign (rep must
  be a selected campaign member).
- Returns the rep's zone(s) with: zone id/name/color, boundary ring if
  drawn, and the rep's OWNED home coordinates as compact [lng, lat][] (join
  zone_homes active → zones active owner_rep_user_id = req.userId).
- Also return UNSLICEED visibility truth: today a rep with a neighborhood
  assignment sees ALL that neighborhood's homes. Decide explicitly and
  document: does the rep map shade only owned-zone homes, or also show
  unsliced homes neutrally? Recommendation: shade owned-zone homes in zone
  color; render unsliced-assigned homes as neutral gray dots (consistent
  with the manager planner and the /api/homes scoping rule). If the rep owns
  no drawn zone, fall back to today's behavior (neighborhood circles).
- Performance: 17,442 homes is fine as one payload (~236ms measured). If a
  rep's zones cover most of the ZIP, that's the ceiling. No tiling needed
  for Tampa scale; note the ceiling in the audit doc.
- Do NOT ship a per-home zone lookup in /api/homes list responses (payload
  bloat); the tint layer is a separate map-only fetch.

### B. Rep map rendering (P0)

Find the rep's map surface: RepTerritoryExplorer / RepTerritoryMap in
territory.tsx, and check neighborhood-detail.tsx (the field map Joe
actually knocks from — "Start from where you are" lands there). The shading
must appear on the FIELD map, not only a dashboard:
- Zone-owned homes: circle layer in the zone's color, radius scaling with
  zoom (small at z12, larger at z16+), slight glow/gradient (circle-blur or
  two-layer stack: soft fill + solid core) so clusters read as "my zone"
  when zoomed out and individual homes stay crisp zoomed in.
- Unassigned/unsliced homes (if rendered): neutral gray, smaller, no glow.
- Zone boundary ring (if drawn): subtle outline in zone color under the
  home dots.
- Legend chip: "Your zone — <zone name>" with the color swatch.
- Keep it FAST on mobile Safari (Joe tests on phone): no per-frame JS
  filtering; everything through maplibre layer paint props.

### C. Acceptance bar (owner will test as Joe on mobile)

1. Manager draws a zone (or zones) over a Tampa cluster, assigns Joe.
2. Joe logs in on mobile, opens his map: his zone's homes are visibly
   tinted in the zone color at street zoom; legend shows zone name.
3. Joe taps/opens a home in his zone: it's in his /api/homes list (S67
   scoping — already true).
4. A home NOT in any zone (or in another rep's zone) is not tinted as his.
5. Manager deletes the zone → tint disappears for Joe after refresh.

### D. Regression tests (mandatory, same bar as S66/S67)

- New tests/rep-zone-tint.test.ts (S67 test patterns): rep owns a drawn
  zone → my-zone-homes returns exactly the sliced homes + zone color;
  rep without zones → empty/fallback shape; cross-team campaign 404;
  revoked membership/revoked zone_homes excluded; unsliced homes handling
  per the documented decision.
- Full suite ≥ 92 pass; s64 gate 11/11.
- Browser-check if time permits (s64 pattern); at minimum curl-level e2e as
  disposable manager+rep: draw zone → assign rep → my-zone-homes as rep →
  delete zone → verify gone. CLEAN UP all test rows (S67 discipline: the
  owner treats every prod row as real).

## Session flow

1. Verify state (git fbc76dd, prod 200, campaign 363, zone 152 intact,
   zone_homes 0 rows, suite baseline 92/17/14).
2. Read the rep field-map surfaces (territory.tsx RepTerritory*,
   neighborhood-detail.tsx) BEFORE designing the payload — the field map
   may already fetch homes; reuse that path if it can carry the tint.
3. Build A (API) → tests → B (UI) → browser/curl e2e → full suite → s64.
4. Deploy (pnpm -r build, kill :8099 pid, verify 200 + login + tint as
   disposable rep).
5. Write .hermes/rep-zone-shading-2026-09-04.md (design, endpoints, the
   unsliced-homes decision, residual risks) and add an S67+S68 pointer to
   .hermes/session-handoff-2026-09-02.md (S67's pointer was never added —
   .hermes write was blocked that session; add both now).
6. Commit with a descriptive message, push.
7. End by asking the owner: carve real Tampa zones now with the tint live
   (name them together), or leave the Full Zone for Joe's first field day?
   Also re-offer: manager alert for unassigned closers (owner's open item).

## Environment facts (carryover, still true)

- Rollout phases: P1 FL GA PA MD IL OH; P2 VA CO AZ NY NJ; P3 TX SC NC AL.
  MN dev/test only. import:market creates campaigns in 'ready' with regions
  + verified breakdown.
- Multi-team guard: backfillRouteEricaTeam sweeps all users into team 1 at
  boot — MUST NOT run once team #2 exists. Second team NOT safe yet.
- Logs: /var/log/route-blitzer.log (pino JSON; client errors = level 50;
  req/res JSON per request — grep '"url"' for traffic forensics).
- Prod DB = blitz_test. No shortcuts, no manual fixes to live rows without
  documenting them. Owner tests live with jb@trustmvs + Joe Birdo.
- PWA is REMOVED; /sw.js is a server-side kill switch (app.ts) — if pages
  ever serve stale code again, check /sw.js reachability + no-store headers
  first before suspecting the bundle.
