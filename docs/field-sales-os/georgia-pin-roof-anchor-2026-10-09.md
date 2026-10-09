# Georgia pin roof anchor — local fix, October 9, 2026

John explicitly approved deployment with “yes deploy” on October 9, 2026. Rollout must use a newly sealed commit and exact-build verification; no migrations, permission changes or live synthetic visits are authorized. The starting live release is `afe10024147c`. Final deployed status and build identifiers are recorded in the operational handoff/evidence directory below.

## Reproduced rendering defect

The custom field marker outer element set inline `position:relative`, overriding MapLibre's absolute marker positioning. Each subsequent 44px marker occupied another row in normal document flow, adding screen displacement to MapLibre's coordinate transform. This is why multiple pins appeared increasingly far from their roofs at normal neighborhood zoom and closer in geographic terms at extreme zoom. The unchanged renderer reproduced a maximum 132.47088933708395px error with four fixture pins.

This is a DOM positioning defect, not a reason to move saved coordinates to GPS, a geocoder or a parcel centroid. The rep-tapped roof coordinate remains the property anchor; this patch does not introduce automatic building-footprint selection or repair bad historical source coordinates.

## Fix

In `artifacts/sales-outreach/src/lib/field-map-pins.ts`:

- Outer marker uses absolute positioning.
- MapLibre anchor is explicitly center with zero pixel offset and subpixel positioning.
- Geographic coordinates, 44px touch targets, flags, pulses, identity reduction and click isolation remain unchanged.
- No API changes, migrations, approvals or live record updates.

## Regression gate

Run from the repository root:

    GEORGIA_PIN_ANCHOR_EVIDENCE=<new-local-evidence-directory> node scripts/pilot/test-field-pin-anchor-browser.mjs

This test bundles the actual TypeScript renderer and runs real MapLibre in Chromium using the built application's CSS. It compares each visible dot's measured DOM center with the projection of its exact geographic coordinate. Four explicitly synthetic roofs cover provisional/home/presence/saved pins, active pulses, open/closed flags, pan, zoom 14/16/17/18/20/22, and mobile/desktop viewports. It verifies actual click isolation and one pin per identity. It has no API/database access and blocks outgoing network requests.

The maximum permitted coordinate error is 1px. Touch/dot dimensions use a separate 0.01px tolerance solely for DOMRect floating-point noise from subpixel transforms.

Final geometry result: PASS across 48 states and 192 pin measurements, maximum error 0.00025300727024802293px. The existing full mobile cleanup suite also passed all 87 checks against real disposable PostgreSQL, with no browser exceptions. Frontend/API typechecks and builds passed.

Final tested LOCAL build: `ga-roof-1-afe10024147c-pin-anchor-local-2026-10-09T16:45:42.468Z`. Uncommitted local build, not a sealed or deployed release.

Evidence and handoff:

    /root/business/operations/pulsia-georgia/pin-roof-anchor-20261009/NEXT-SESSION.txt
    /root/business/operations/pulsia-georgia/pin-roof-anchor-20261009/baseline/RESULT.json
    /root/business/operations/pulsia-georgia/pin-roof-anchor-20261009/final-geometry/RESULT.json
    /root/business/operations/pulsia-georgia/pin-roof-anchor-20261009/final-integration/mobile/RESULT.json

Browser fixture verification is not physical-iPhone/GPS/microphone certification. If deployment is approved, seal a new commit, rebuild/test the exact sealed artifact and use the existing protected release/backup/readback procedure.
