# Session 70 Prompt — Geo-Verified Visit Logging (Action-Time Location Integrity)

Trigger: Erica field report (2026-09-05, via JB). A rep rescheduled an appointment
"for another company" and the third-party app he used time-stamped him in Georgia —
not where he claimed he'd be. The app also showed how far the rep was from the address
when he set the lead / marked a disposition. Erica's ask: route-blitzer should prove
rep actions happened on-turf. Reference app she sent: https://timetreeapp.com/intl/en
(a consumer shared-calendar app — the *pattern* is the value, not the product:
location-stamped actions).

We are NOT integrating TimeTree. We are building the integrity layer natively.

## Live state at session start (verify before building)

- Repo: /root/projects/route-blitzer, branch main. Prod
  https://route-blitzer.trustmvs.com (:8099 supervised, restart = kill pid).
  Verify HEAD and prod 200 before touching anything.
- DB: route_blitzer_blitz_test = PROD. Real users: jb@trustmvs (493, manager),
  Erica Torres (682, manager), Joe Birdo (1045, rep). NEVER touch these rows in tests.
- Suite baseline: whatever S69 closed at — run the full suite solo first and record
  the starting pass/fail numbers before making changes (S69 C-stabilization may have
  moved them).
- Prior art already in the repo (read before designing):
  - `SESSION-PROMPTS/s5-gps-door-logging.md` — the ORIGINAL GPS session (2026).
    It built tap-to-log + reverse geocode as a *convenience* feature. S70 is the
    *integrity* layer on top; do not regress s5 behavior.
  - `artifacts/sales-outreach/src/lib/geolocation.ts` — mature lib. `LocationFix`
    = { latitude, longitude, accuracy, timestamp }. `watchLocationBestFix`
    (converges to ≤25m target, 8s window, rejects stale samples >5s). Reuse this;
    do not write a new geolocation shim.
  - `scripts/src/s65-map-snapback-check.ts` — browser-test pattern using CDP
    geolocation override to simulate GPS fixes. S70's browser gate reuses this.
  - `lib/db/src/schema/home-visits.ts` + `scripts/migrations/2026-08-19-visit-revisions.sql`
    — visit and audit tables to be extended.

## The conflation bug to fix while we're here (P0-adjacent)

`artifacts/api-server/src/routes/home-visits.ts` (~line 675): the visit POST reads
`req.body.latitude/longitude` and uses it as a **home pin-placement candidate**
(`selectedHome?.latitude ?? req.body.latitude`, then parcel/geocode fallbacks).
That is fine for pin placement, but it means "client-supplied coordinates" currently
mean "where the home might be," NOT "where the rep was." If we naively reuse those
fields for verification, a rep (or a tampered client) controls his own alibi.

RULE for S70: **device fix and home pin coordinates are separate fields, separate
names, separate trust paths.** The device fix is evidence; the home pin is cartography.

## A. Schema + capture (P0)

### A1. Migration `2026-09-05-geo-verified-visits.sql`

On `home_visits`:
- `device_latitude real`, `device_longitude real` (nullable — null = denied/
  unavailable/stale; historical rows stay null)
- `device_accuracy_m real` — GPS accuracy radius in meters, as reported
- `device_fix_captured_at timestamptz` — client clock at fix time (for staleness
  analysis only; server `visited_at` remains the authoritative time)
- `distance_from_home_m real` — **SERVER-computed** haversine from device fix to
  the home's stored parcel lat/lng. Never accepted from the client.
- `geo_source text NOT NULL DEFAULT 'none'` — `gps | denied | unavailable | stale |
  none` (historical rows = 'none')

On `visit_revisions` (audit table): same device columns. This is the Georgia case —
every revision (incl. appointment reschedules that materialize as revisions/updates)
carries where the actor was.

On `appointments`: `reschedule_device_latitude/longitude/accuracy_m/fix_captured_at`,
`reschedule_distance_m`, `reschedule_geo_source` — stamped on any reschedule/dispatch
mutation (reschedule, cancel+rebook, handoff), not on read.

### A2. Client capture — action-time only

Visit logger (visit form submit path) and appointment reschedule flow:
- One `watchLocationBestFix` call on submit with a hard 8s budget; do NOT block
  submit longer than that. If the fix hasn't converged, send best-seen with its
  accuracy, or `geo_source: 'stale'`/`'denied'`/`'unavailable'` as appropriate.
- Send as `deviceLatitude`, `deviceLongitude`, `deviceAccuracyM`,
  `deviceFixCapturedAt` — distinct names from the existing pin-placement
  `latitude`/`longitude` body fields, per the RULE above.
- **No background watch, no periodic ping, nothing stored between actions.**
  The existing continuous watch (map locate/snapback) stays UI-only and is never
  persisted. This is an accountability feature, not surveillance — capture happens
  at the moment the rep attests something ("I knocked this door", "move this
  appointment"), which is exactly when the location claim matters.

### A3. Server verification

- Validate ranges (lat ±90, lng ±180, accuracy 0–10000m, fix age ≤120s or mark
  `stale`).
- Compute `distance_from_home_m` server-side via haversine against the home's
  stored coordinates. If the home has no coords (rare legacy), distance = null and
  `geo_source` stays as captured — never fake a distance.
- Store raw; flag nothing at write time. Flags are read-side (B) so thresholds can
  evolve without data migration.

## B. Manager visibility (P0)

Campaign dashboard + visit lists get an integrity chip per visit/revision:
- `✓ on-site` — distance ≤ 150m (config constant, one place)
- `⚠ N12m away` — distance 150–1000m
- `✗ 34km away` — distance > 1000m or cross-state bounding box
- `— no fix` — denied/unavailable/stale. A *pattern* of no-fix from one rep is
  itself a signal: show a per-rep "fix rate" on the manager's team view
  (e.g. "Joe: 96% of visits geo-verified · 4% no fix").
- Sortable/filterable by flag on the campaign visit table; the flagged-visit
  drill-down shows device fix vs home on a mini map (two pins, line, distance
  label) — the "Enzy-style" distance display Erica described.

Disclose in rep onboarding text (one line in first-login flow): visits and
appointment changes record device location at the time of the action.

## C. Tests

- API unit (`tests/geo-verified-visits.test.ts`, existing auth+fixture patterns):
  - known device fix vs known home coords → exact expected distance (hand-computed
    haversine, assert within 1m)
  - client-sent `distance_from_home_m` is IGNORED (send a lying value, assert
    server-computed value wins)
  - stale fix (>120s old) → `geo_source='stale'`, distance still computed but
    flagged read-side
  - denied/unavailable → nulls + source, 200 OK (never block the visit)
  - visit_revisions + appointment reschedule rows carry the same stamps
  - historical rows untouched by migration (idempotent `ADD COLUMN IF NOT EXISTS`)
- Browser gate (`scripts/src/s70-geo-verified-visit-logging-check.ts`, s65 CDP
  pattern): override geolocation to a spot ~80m from a scratch home → log visit →
  manager view shows on-site chip; override to a distant point → chip shows the
  distance; deny permission → visit still saves, chip shows no-fix.

## D. Docs + closeout

1. `.hermes/s70-geo-verified-visit-logging.md` — decisions, thresholds, the
   conflation RULE, privacy posture (action-time only). Handoff pointer updated.
2. Full suite + s64 + s70 gates green (or documented deltas vs the S69 baseline).
3. Deploy (pnpm -r build, kill :8099 pid), prod-verify as Joe on a scratch visit,
   clean up scratch data.
4. Commit, push.

## Non-goals

- No continuous/background tracking, no rep "where are they now" live map.
- No TimeTree integration, no third-party calendar dependency.
- No write-path to MindVault/field-sales-os for geo data this session (the adapter
  contract can carry the new columns later when the read model needs them).
- No retroactive geolocation of historical visits (impossible; they read as 'none').

## Environment facts (carryover)

- API rebuild: `node artifacts/api-server/build.mjs`; frontend:
  `cd artifacts/sales-outreach && pnpm run build`.
- Migrations: psql against route_blitzer_blitz_test with the transaction wrapper
  (BEGIN/COMMIT) per existing migration files.
- s5 established: GPS permission prompt fires on first action-time capture;
  subsequent captures are instant. Keep the "GPS unavailable — still saves" rule
  absolute: verification NEVER blocks logging.
