# Pulsia Field — isolated voice-note consent and playback acceptance

Date: 2026-09-07
Tracking issue: https://github.com/jdb-swissknife/route-blitzer/issues/28
Parent readiness issue: https://github.com/jdb-swissknife/route-blitzer/issues/22
Base: `cf08ceb120ddcc33e538cae3036f59c34354206c`
Status: PR-ready; isolated synthetic verification only

## Approval

John approved merging mobile acceptance PR #27 and continuing this isolated voice-note slice during Speko session `aa6e436c-5bbb-4e49-be24-5f5c0665dd6e`. The approval retained the no-deployment, no-live-data, no-Georgia-load, and no-campaign-activation boundary.

## Purpose

Verify the actual browser path from explicit recording consent through visit-first persistence, buffered audio upload, authorized retrieval, playback presentation, foreign-team denial, and complete cleanup.

## Synthetic-media controls

- Chromium runs with `--use-fake-device-for-media-stream` and `--use-fake-ui-for-media-stream`.
- No person, customer, ambient environment, or physical microphone is recorded.
- The browser context receives microphone permission only inside the local test process.
- The spawned API explicitly clears `SPEKO_ROUTER_API_KEY`; synthetic harness audio is never sent to an external transcription provider.
- Local geocode calls are fulfilled with synthetic fixture responses.
- The app is served from a random loopback port against a disposable PostgreSQL database.

## Verified path

The extended S65 harness proves:

1. recording is disabled before the consent checkbox is selected;
2. explicit consent enables recording;
3. Chromium's synthetic microphone stream starts recording;
4. stopping produces the `Ready — will save with this visit` buffered state;
5. the visit is created before the buffered conversation is uploaded;
6. the uploaded audio renders a browser playback control;
7. the media row is linked to the authorized visit, has an audio MIME type, and contains at least 1,000 bytes;
8. the authorized rep can list the media and retrieve the playback bytes;
9. a manager authenticated to a foreign explicit team receives 404 for both media metadata and file retrieval;
10. no unexpected page or local API errors occur;
11. all synthetic database rows are removed;
12. the uploaded synthetic audio object is deleted and its absence is read back.

The prior mobile field-map checks remain in the same run: explicit rep scoping, 390x844 map-first layout, overflow and touch gates, GPS camera stability, live-location rendering, locate control, and opening the visit sheet.

Final markers:

- `S65_MOBILE_FIELD_MAP_ACCEPTANCE=PASS`
- `PULSIA_FIELD_VOICE_ACCEPTANCE=PASS`

Scripts typecheck, API build, and sales-outreach production build passed in the implementation run. The existing sales-outreach sourcemap and large-chunk advisories remained nonblocking.

## Cleanup evidence

- The harness read back zero synthetic users, workspaces, teams, campaign, neighborhood, home, visit, and media rows after cleanup.
- The harness deleted the generated upload object and confirmed the file no longer existed.
- An outer shell exit trap force-dropped the disposable database.

## Remaining real-device gate

This synthetic-media test does not replace a short consented rehearsal on the actual Safari/iOS and representative Android devices. That manual rehearsal must validate permission prompts, recording clarity, interruption handling, upload behavior on the intended mobile network, playback volume, and user understanding of the consent language.

No deployment, restart, live/shared database mutation, human audio, customer data, Georgia data load, campaign activation, DNS/tunnel change, or customer communication occurred.
