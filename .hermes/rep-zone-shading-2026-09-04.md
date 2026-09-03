# S68 — Rep Zone Shading (2026-09-04)

Owner spec: "when John Smith opens his view and zooms in, any home in his
zone is in the shaded gradient color for his zone." Shipped on prod
(route-blitzer.trustmvs.com) at commit <see git log; deployed 2026-09-04.

## What shipped

### A. API — GET /api/blitz-campaigns/:id/my-zone-homes (P0)

- `requireTeamMember` + `requireReadableCampaign` (BOTH scoping axes:
  campaign belongs to caller's team; reps must be selected campaign members;
  cross-team managers get 404 — the route-local helper used by /territory
  skips the team check for managers, which is why the lib function is used
  here. Caught by the new test; fixed before deploy).
- `getRepZoneTint()` in `artifacts/api-server/src/lib/blitz-campaign-territory.ts`.
- Payload:
  - `campaignId`
  - `zones[]`: `{zoneId, name, color, boundary (drawn ring|null), points
    [lng,lat][], homeIds[] (index-aligned with points)}` — the rep's OWNED
    active zones in this campaign.
  - `slicedZoneIds[]`: zone ids with >=1 active sliced home (drives legend).
  - `unslicedPoints[]`: homes in the rep's actively-ASSIGNED neighborhoods
    that are not actively sliced into ANY zone (any owner).
- Managers: pass through; their owned-zone payload is usually empty —
  zero visual change for manager views.

### The unsliced-homes decision (explicit, per prompt)

Shade owned-zone homes in the zone color; render unsliced-assigned homes as
neutral gray dots ("Other doors in your area"); homes in ANOTHER rep's zone
appear NOWHERE in the payload (rep cannot knock them; matches the S67
/api/homes scoping rule exactly — same SQL semantics as
zoneSliceVisibility in routes/homes.ts). If the rep owns no drawn zone,
the map renders exactly as before (fallback to today's behavior).

### B. Field map rendering (P0) — neighborhood-detail.tsx (the map Joe knocks from)

- `zoneTint` prop; query keyed ["my-zone-homes", effectiveCampaignId],
  staleTime 60s, enabled only once the campaign id resolves (from
  ?campaignId= or the first home's blitzCampaignId).
- Zone-owned homes: parcel outline + parcel fill switch to the zone color
  (data-driven `["coalesce", ["get", "tintColor"], "#2563eb"]`) — street
  zoom shows the whole lot tinted; plus halo (circle-blur 1, fades by z15)
  + solid core dot layers, radius zoom-interpolated (2.5px @ z10 → 5.5px @
  z18) so clusters read as one shaded mass zoomed out and crisp dots at
  street level.
- Unsliced: gray #94a3b8 dots, smaller, fade to 0 by z15.5 (parcel outlines
  take over).
- Zone boundary ring (if drawn): zone-color LineString under the dots.
- Legend chip top-right: "Your zone — <name>" + "Other doors in your area".
- ALL styling via maplibre paint props on static GeoJSON sources — no
  per-frame JS, no DOM markers (mobile Safari safe; the map re-init effect
  already rebuilds on data change by design).

### B2. Rep My Territory map (territory.tsx)

- ManagerZonesMap gained optional `zoneTint` → same halo+dot+unsliced
  layers above the neutral campaign-home dots (rep view only; planner
  untouched).
- RepZoneView: legend chips with door counts; RepTerritoryExplorer fetches
  my-zone-homes for the owned zone's campaign.
- s64 browser gate unaffected: 11/11 PASS (legacy planner).

## Verification (all real runs, artifacts in /tmp/s68-*.txt)

- New tests/rep-zone-tint.test.ts: 6/6 pass (owned homes + color + aligned
  coords; empty shape for manager; cross-team 404; non-member rep 404 —
  required modeling activation's member sweep, see note; redraw revokes +
  reclassifies unsliced; boundary-null empties tint).
- Full suite: 129 tests / 98 pass / 17 fail / 14 cancelled vs baseline
  92/17/14 — +6 pass, ZERO new failures (same pre-existing set: coaching
  admin, agent events, route generation, return-visit, team foundation).
- pnpm run typecheck: clean. pnpm -r build: clean.
- s64 zone-planner browser check: 11/11 PASS.
- curl e2e (disposable manager+rep, scratch server :8123, real API paths):
  19/19 PASS — draw → tint payload → /api/homes scoping (4 = 3 owned +
  1 unsliced) → B-home absent → clear → tint empty → cleanup (verified
  0 residue).
- PROD verification (disposable manager+rep on live :8099 via public URL,
  campaign 363): zone drawn over a real cluster sliced 255 real Tampa
  homes; tint as rep: 200, correct color/name/boundary, points+homeIds ==
  255, latency 303ms. Zone + zone_homes + users fully removed after;
  zone_homes back to 0 rows. Joe's own view untouched (he owns only zone
  152, whole-neighborhood, no boundary → his map unchanged until the owner
  carves zones).
- Deploy: pnpm -r build, kill :8099 pid (13022 → revived 15991), root=200,
  /api/health=401 (auth gate).

## Perf ceiling (documented per prompt)

Tampa ceiling ~17.4k homes. my-zone-homes returns owned points + unsliced
points ≤ total campaign homes. Measured: 255-home zone → 303ms end-to-end
(TLS + auth + 3 queries). The S67 homes-points endpoint measured ~236ms for
17,442 points; a rep owning the WHOLE ZIP approaches that. No tiling needed
at Tampa scale; revisit if a market import exceeds ~50k homes or payload >
5MB (points at 2 numbers/home ≈ 40 bytes JSON → 17.4k ≈ 700KB).

## Residual risks / notes

1. Map re-init: the tint query resolves after first paint → the field map
   rebuilds once when tint data lands (existing behavior for homes/hull
   data; camera preserved via viewStateRef). Acceptable; not new.
2. No zone DELETE API exists (S67 gap, still open): "manager deletes the
   zone" in the acceptance bar is served by boundary-null (tint empties,
   verified) or direct DB archival. A DELETE /zones/:zoneId route is a
   natural S69 item.
3. activation sweeps ALL active team members into a campaign as "selected"
   (createCampaign → activateCampaign paths in blitz-campaigns.ts). So
   "rep not a campaign member" only occurs after manual removal — the
   my-zone-homes 404 for non-members is still correct, just rarely hit
   organically. (This is also why backfillRouteEricaTeam must not run
   once team #2 exists — same sweep family.)
4. Multi-zone reps: payload supports N zones; UI renders per-zone colors +
   legend chips per zone. Untested with >2 zones on prod (fine per test).
5. scripts-tmp/ (e2e + prod-verify + scratch server) left in repo root,
   untracked, per S67 convention (scripts deleted after use in S67; these
   are kept for S69 reuse — delete if the owner prefers).

## Session prompts

- This session: SESSION-PROMPTS/s68-rep-zone-shading.md (HEAD before work:
  5632d63 = S68 prompt commit on top of fbc76dd S67).

## S68 addendum — live tint test + manager alert for unassigned closers

### Live tint test (owner-verified)
- Zone 255 "Tampa 33647 — Joe Test Zone" (#7c3aed) carved via the real prod
  API over the densest 33647 cluster: 620 homes sliced, owner Joe Birdo.
  Disposable carve-manager removed; zone kept. Owner logged in as Joe and
  confirmed the purple zone renders (My Territory + field map).
- Joe's login is the username "Joe Birdo" (id 1045, no email on the account).

### CRITICAL FIX: appointments schema drift (root cause of the missing alert)
- The appointments drizzle schema carries handoff_acceptance_state /
  handoff_preparation_state (return-visit feature) but the ALTER TABLE was
  NEVER applied to prod — every appointments query 500'd ("column does not
  exist"). Prod had ZERO appointments ever: every "manager assigns" booking
  silently failed, so the unassigned-closer alert never had a chance to fire.
- Fix: lib/db/src/migrate-appointment-handoff.ts (additive, IF NOT EXISTS),
  applied to prod 2026-09-04. Bookings now persist.

### Manager alert rework (appointments.ts)
- OLD: alert targeted ONE manager via .limit(1) over the whole users table —
  with 17 leaked test-fixture managers in prod it effectively never reached
  the real manager. Never resolved on assignment either.
- NEW: alert targets EVERY active manager of the booker's TEAM
  (team_memberships join); per-manager dedupe keys
  (calendar-unassigned:<apptId>:<managerId>); re-arms if the appointment
  becomes unassigned again; PATCH resolves (status acted) on closer
  assignment / cancel / lost.
- GET /api/appointments/unassigned-count (manager-only; team + legacy rows).
- Layout: persistent amber "N to assign" badge on the Calendar nav item for
  managers on every page (30s poll + focus refetch); drops instantly on
  assign (query invalidation in calendar.tsx).
- Owner's escalation note: the end-state is the agent CALLING the manager
  (voice capability in progress separately); this persistent in-app flag is
  the interim layer.

### Verification
- tests/manager-unassigned-alert.test.ts 3/3 (team manager alerted, foreign
  manager NOT, unread; count endpoint manager-1/rep-403; assign → acted + 0).
- Full suite: 100 pass / 15 fail / 17 cancelled (failures all pre-existing:
  coaching-admin 401 family, agent-events, route generation, team-foundation
  400 race/parallel FK sweep). Passes up from 92 baseline; no new failures.
- s64 gate 11/11. typecheck clean. Deployed (pid 23917).
- PROD e2e (disposable manager+rep, campaign 363): booked unassigned →
  alerts to disposable manager + Erica Torres + jb@trustmvs (real manager),
  ZERO fixture accounts; count 0→1→0; assignment resolved all alerts; full
  cleanup verified (users=0, appointments=0).

### Hygiene item (S69 candidate)
- 17 leaked test-fixture manager rows in prod users (Slice 4 Manager S4-*,
  Manager A/B S66-*) from test suites that didn't clean up. They no longer
  receive alerts (team scoping) but pollute the user table; a purge script
  is a quick S69 win. backfillRouteEricaTeam team-1 sweep FK race in
  parallel test runs also worth fixing when the second team arrives.
