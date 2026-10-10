# Georgia Field: GPS orientation / roof truth

Implemented on branch `georgia-roof-truth-20261008` in the Georgia parcel-prefill worktree. Local build and disposable verification only; no public deployment, service restart, real homeowner write, county coverage expansion, feature activation, or production migration.

## Behavior

- One high-accuracy GPS watch on map open. First usable Georgia fix centers at zoom16; subsequent accuracy maps proportionally to zoom16–20. An excellent stationary first fix stages into roof detail after700ms without another locate call. Stale/invalid/non-Georgia samples are ignored.
- An independent15000ms deadline handles browsers that never return a fix. Orientation fallback is the rep/campaign-scoped saved position, then a mapped campaign zone. Saved orientation is not a blue dot or a door selection.
- The Georgia administrative container has no real neighborhood coordinates. With neither GPS nor a saved position/mapped zone, show a recovery screen with My zones and GPS retry; do not invent a center or render the former statewide default.
- GPS updates the blue dot/accuracy ring and camera only. Pointer down stops animation before drag; panning/zooming/tapping pauses follow. Explicit recenter resumes. Walking auto-resumes after15s and movement beyond max(120m, twice the sum of pause/current GPS accuracy radii); never during a gesture or active parcel lookup/form review.
- Georgia taps resolve the exact tapped coordinates in mode=tap, including taps near existing street-interpolated saved pins. Do not substitute a nearby saved-pin coordinate or raw GPS.
- Synchronous lookup lock ignores repeat taps. The tapped orange pin has an always-visible Finding address... label while the request is pending. Failure/timeout unlocks retry without permitting a GPS/manual-only save.
- A successful parcel result opens the existing visit logger/confirmation workflow. The result is passed into the parcel panel, avoiding a second lookup. Ambiguous candidates require explicit choice. Numberless records retain house-number confirmation. Resident identity, recording consent, restricted owner provenance, and no-advertising-mail protections remain intact.
- The API signs lookupMode into parcel proof. Georgia door visits must carry a confirmed signed tap parcel bound to user/team/campaign/tapped coordinates. Missing proof, GPS proof, tampering, and another roof's proof are rejected. Appointment return visits retain their separate authorized workflow.
- Corner stamp includes version, build timestamp, and full build ID in its title/data attribute. /api/field-capture/locate-diagnostics validates authorized campaign, strictly permits build/attempt/timestamp/accuracy/status fields, rate-limits, and writes narrow server telemetry. No coordinates, address, owner records, or arbitrary client-error payloads are accepted. The narrow diagnostic route remains available during write pause without unlocking visit writes.

## Verification

Real verification outputs live under:
`/root/business/planning/georgia-roof-truth-20261008/`

- Frontend and API TypeScript checks: PASS.
- Frontend production build and pilot API build: PASS. Vite retains pre-existing dependency sourcemap and large-chunk warnings.
- Navigation/GPS/cache suites:29 tests PASS.
- Parcel/owner/cache/egress unit suites:59 tests PASS.
- Three newly created disposable PostgreSQL regression databases: Georgia capture113 checks, bootstrap83 checks, parcel API75 checks PASS. Regression fixture proofs are explicitly fictional and never used by application code.
- Built mobile Chromium UI + compiled pilot API + disposable PostgreSQL:26 checks PASS. Includes browser pointer pan/hold, instrumented MapLibre taps, instrumented GPS, synthetic signed county data, actual save/readback, actual15s timeout, mapped-zone and saved-position fallback, and server-log readback.

Evidence files:
- mobile/RESULT.json
- mobile/service.log
- mobile/finding-address-mobile.png
- mobile/roof-navigation-mobile.png
- regression/REGRESSION-RESULT.json
- regression/PARCEL-API-RESULT.json
- regression/georgia-capture.test.ts.log
- regression/georgia-bootstrap.test.ts.log
- regression/parcel-prefill-api.test.ts.log

The browser result records the exact tested bundle build ID. GPS and county responses are synthetic test inputs; no physical-phone GPS behavior, permission-prompt persistence, or live county uptime is certified by these tests.

## Operational implications

- GPS can no longer open a Georgia visit form, even with an accurate fix.
- Unsupported/disabled county lookup now fails closed rather than allowing raw GPS/manual capture. Coverage and tester gates were not broadened.
- Old GPS-origin parcel tokens do not satisfy the new Georgia save rule. Client and API artifacts must be released together; stale clients should reload.
- Before a field rollout, verify real campaign zone fallback or a saved orientation exists for reps whose GPS may be denied, and exercise on an actual field phone.
- No deployment or public URL change is implied by this source change.
