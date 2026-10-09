# Georgia field cleanup — approved October 9, 2026

John approved implementation and deployment with “excellent, go”, and subsequently explicitly requested deployment of the newest cleanup.

## Rep workflow

Tap a Georgia roof, verify the address flag, open the visit from that flag, and explicitly confirm the property. Not Home and Not Interested save immediately. Callback and Book retain explicit save and existing scheduling/customer validation. X, Escape, and outside close keep the unfinished draft and current acknowledged activity; they collapse the address flag. There are no normal Pause/Resume/Leave-home buttons. Wrong-house cleanup remains secondary and explicitly confirmed.

After a saved outcome, Add note accepts text, the rep’s own recorded observations, or both. Notes attach to that exact saved visit and are readable by authorized active selected campaign teammates with applicable county/territory access. This does not create another visit or change the outcome. Homeowner-conversation recording retains separate consent and private media access. Automatic transcription/provider processing remains off.

## Duplicate prevention

Property keys preserve county/source/parcel identifiers and distinguish explicit units. Coordinates, token bytes and address-label formatting are not deduplication keys. One reducer combines saved status, shared activity and the local selection into one marker per identity. Marker events cannot propagate into roof selection. Lookup is serialized with generation/abort guards. Same-property taps reuse the draft, operation ID, presence and original anchor; truly different properties require explicit Keep/Discard when information is unfinished. Presence snapshots older than acknowledged evidence cannot overwrite current activity. Timed expiry remains authoritative.

A stable operation ID survives close/reopen, refresh and concurrent tabs. Existing visit idempotency prevents save retries from creating duplicate official records. Field notes use a transactional per-visit/actor lock and durable receipts in existing visit revisions; text and rep audio are committed together. Retry IDs with changed payloads are rejected. No schema migration or new database table is required.

Text recovery is account/campaign/visit scoped. Unsaved audio remains in memory only. Refresh after a committed but unacknowledged memo reads the original receipt/history rather than inventing recovered audio. Failed saves retain information; explicit local discard does not delete saved visits or notes.

## Verification and release gate

The cleanup mobile browser suite exercises the compiled application/API with real disposable PostgreSQL records, authenticated second/unselected actors, browser MediaRecorder audio, rapid taps, late snapshots, response-loss faults, and exact database counts. GPS and signed parcel fixtures are explicitly synthetic and prohibited against live pilot data. This is not physical-iPhone/GPS certification.

Run:

    pnpm --filter @workspace/sales-outreach run typecheck
    pnpm --filter @workspace/api-server run typecheck
    GEORGIA_FIELD_CLEANUP_BROWSER=true GEORGIA_PARCEL_BROWSER=true python3 scripts/pilot/test-door-log-browser.py mobile
    python3 scripts/pilot/test-parcel-regression.py

The historical test-parcel-browser.mjs assumes GPS-selected addresses, manual location pinning and Log This Door controls, all retired by roof-truth/provisional workflow changes. It is not an acceptance suite for this release. Its old selectors fail; this is recorded rather than reported as a passing legacy run. Current roof truth/navigation, presence, property identity, time-format and parcel/API regression tests remain release gates.

Release evidence is under /root/business/operations/pulsia-georgia/field-cleanup-20261009. Deploy only the sealed commit/build after PASS. Use the established no-prune encrypted backup and protected code-only rollback mechanism. Preserve all existing tables/rows, county tester configuration, owner approval, unrelated services and write-pause safeguards. Verify exact live assets and authenticated public UI without creating live test visits.
