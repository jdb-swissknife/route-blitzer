# S63 — Full-screen field map default (mobile, rep-first)

Date: 2026-08-29
Status: PASS
Evidence: `docs/field-sales-os/s63-fullscreen-map-default-acceptance.json`, `s63-fullscreen-map-mobile.png`
Run: `pnpm s63:fullscreen-map` in `scripts/` (isolated `route_blitzer_blitz_test` DB, disposable rep user, headless Chrome CDP).

## Change

Field reps on phones (≤767px) now land directly in the full-screen field map
when they open a neighborhood — matching Sales Rabbit / Spotio map-first UX —
instead of a 420px collapsed map with a manual "Open full-screen field map"
button.

- Auto-open runs once session + neighborhood data resolve, gated on the
  neighborhood having coordinates (the map section is coordinate-gated; a
  full-screen shell with no map would trap the user), and only once per visit
  (closing it stays closed).
- `?map=full` deep-links the full-screen map for any role on any viewport.
- `?map=detail` pins the summary-first layout (suppresses auto-open).
- Managers and desktop keep the summary-first layout.
- Esc closes the full-screen map.
- Collapsed map gained a floating expand control (top-left) next to the
  existing full-width button.

Layout rebalance (from layout probe `scripts/src/s63-probe-layout.ts`):
in the full-screen workspace on a 390×844 phone the map canvas grew
289px → 611px of 820px by hiding the map-key legend and tap-hint there
(both remain on the detail view) and putting Log This Door / Get Directions
side-by-side.

## Verified checks (headless Chrome, 390×844 and 1440×900)

1. rep@mobile auto-opens: full-screen wrapper present, 820px tall, body scroll locked — PASS
2. Back → detail view, collapsed map + expand button visible — PASS
3. Expand button re-opens full-screen map — PASS
4. Esc closes — PASS
5. `?map=detail` suppresses auto-open for rep@mobile — PASS
6. manager@mobile does NOT auto-open — PASS
7. `?map=full` opens full-screen on desktop for manager — PASS
8. console errors: none — PASS

## Regressions

- s60 map-quality acceptance: PASS (0 console errors, tap delegation
  pin/building/parcel/context/empty-street all correct, no null-island jump,
  OpenFreeMap only).
- s61 jank sweep: all 24 pages render, 0 console errors, 0 API failures.
  One pre-existing-data overflow appeared on `/coaching` (18px, 34 feedback
  cards accumulated since the last run) — untouched by this change, tracked
  separately.

## Known follow-ups

- s60/s61 `guardedDatabaseUrl()` only accepts TCP `DATABASE_URL` forms; run
  them with `postgres://root:<pw>@127.0.0.1:5432/route_blitzer_blitz_test`
  (s63 accepts the unix-socket form too).
- The QA fixture user is a manager, so acceptance scripts that navigate
  without `map=` params exercise the summary-first path by design.
