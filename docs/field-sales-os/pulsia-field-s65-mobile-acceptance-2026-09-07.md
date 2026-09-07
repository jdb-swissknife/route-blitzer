# Pulsia Field S65 — disposable mobile field-map acceptance

Date: 2026-09-07
Tracking issue: https://github.com/jdb-swissknife/route-blitzer/issues/26
Parent readiness issue: https://github.com/jdb-swissknife/route-blitzer/issues/22
Base: `98194a90212d3de127cd4925e5d7f2d28cc6c6fb`
Status: PR-ready; isolated verification only

## Purpose

Turn the historical S65 field-map camera check into a current-state, production-shaped mobile acceptance gate without touching a shared database or relying on old campaign/neighborhood fixtures.

## Safety correction

The old `scripts/src/s65-map-snapback-check.ts` was not acceptable as a release gate because it:

- hardcoded shared database `route_blitzer_blitz_test`;
- hardcoded neighborhood id `264`;
- inserted a rep without canonical workspace/team/campaign membership;
- depended on historical records;
- did not prove complete cleanup.

The new harness:

- requires `S65_TEST_DATABASE`;
- explicitly rejects `route_blitzer_blitz_test`;
- confirms `current_database()` is exactly the requested disposable database;
- creates an explicit synthetic workspace, team, leader, rep, campaign, region, target neighborhood, assignment, and home;
- launches only the locally built application on a random loopback port;
- uses a 390x844 Chromium viewport with controlled synthetic geolocation;
- intercepts only the harness's local geocode requests with synthetic responses;
- deletes every synthetic fixture and asserts zero residue;
- relies on the outer runner to force-drop the entire disposable database.

The harness uses ZIP `99997`, `Synthetic Georgia`, and an address containing the per-run S65 tag. None is field data or an approved Georgia campaign boundary.

## Verified mobile flow

The final execution passed 16/16 checks:

1. rep login returns 200;
2. rep session is explicitly scoped to the synthetic team;
3. assigned field route renders;
4. the 390x844 rep view opens the full-screen field map;
5. the field map has no horizontal page overflow;
6. primary actions meet the 48px touch-height gate;
7. the map is reachable through the public QA hook;
8. manual zoom-out applies;
9. six simulated walking GPS fixes do not snap the camera back;
10. the live user-location source renders;
11. the locate control is visible;
12. the locate control recenters on the latest fix;
13. `Log This Door` opens the mobile visit sheet;
14. the visit sheet has no horizontal page overflow;
15. no unexpected page or local API errors occur;
16. synthetic cleanup leaves zero residue.

Final markers:

- `S65_MOBILE_FIELD_MAP_ACCEPTANCE=PASS`
- `PULSIA_FIELD_MOBILE_VERIFICATION=PASS`
- combined S64 manager-zone plus S65 mobile-rep run:
  `PULSIA_FIELD_BROWSER_GATES=PASS`

The final combined disposable run passed all 15 S64 manager-zone checks and all
16 S65 mobile-rep checks. A PostgreSQL read-back after the exit trap found zero
databases matching `pfmobile%`.

Scripts typecheck, API typecheck/build, and sales-outreach typecheck/build also passed on this branch. The sales-outreach build retained the pre-existing nonblocking sourcemap and large-chunk advisories.

## Harness-development failures resolved

Early disposable runs correctly failed while the historical schema assumptions were removed:

- obsolete neighborhood/home column names;
- obsolete campaign membership/region/target column names;
- a strict Playwright locator matching two neighborhood labels;
- a false camera-snapback result caused by testing before the map's one-time load/fit transition settled;
- a local `/api/geocode` 404 caused by the synthetic harness not yet intercepting the page's initial address geocode.

The final run starts the camera test only after the style and camera have settled, then separately updates geolocation six times. This distinguishes actual GPS-induced movement from the expected one-time map initialization.

## Remaining manual field-device gates

This harness does not replace:

- Safari/iOS verification on the actual field device;
- representative Android/Chrome verification;
- real microphone permission, consent UI, voice-note upload, playback, and failure recovery;
- degraded/mobile-network testing;
- outdoor GPS accuracy and battery behavior;
- a manager/setter/closer rehearsal using approved synthetic or field-test inputs.

No deployment, restart, live/shared data mutation, Georgia data load, campaign activation, DNS/tunnel change, or customer communication occurred.
