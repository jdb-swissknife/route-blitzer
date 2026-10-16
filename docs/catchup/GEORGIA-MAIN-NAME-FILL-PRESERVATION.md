# Georgia mainline integration: retain name-fill and newer features

## Owner-approved scope
John approved merging the Georgia work into main, with an explicit existing requirement that the name-fill feature must not be lost when newer features are integrated. This is a source merge, not a deployment, migration, invitation, or live-record operation.

## Integration candidate
- Main before merge: `51342f9b8d2dec5a90fa672b2886737e36250f27`.
- Combined application source: `c02532a0f227c526a88afbea8ab2089020420398`, including the ancestry of PRs #45, #46, #47 and #48.
- Older overlapping proposals #43 and #44 must not be independently re-applied.
- The integration adds this note and `scripts/pilot/test-georgia-name-fill-preservation.mjs`; it does not replace application logic or import private live Git history.

## Name-fill investigation
The live public bundle identified itself as `ga-name-fill-1-49eae3fc7775-2026-10-11T18:46:16.323Z`. GitHub did not resolve the revision prefix. A different build ID alone was not proof of missing functionality.

Inspection found the confirmed-owner name-copy controls and VisitForm callback in both the live public bundle and the candidate source: confirmation is required, first/last fields must be empty, selected names populate both fields, and county-source restrictions remain. The new browser regression directly exercises this behavior in the candidate after exercising the newer map/address workflow. This does not assert byte-for-byte equivalence of the entire live application or recover its private source history.

## Verification
- Workspace typecheck passed.
- 154 focused API pure tests passed.
- 43 map/navigation tests passed.
- 13 address/zone tests passed.
- Normal, connected and pilot API builds passed.
- Frontend production build passed with existing sourcemap/chunk-size warnings.
- Combined browser test passed at 390x844 and 1280x900, using actual compiled UI/MapLibre and explicitly fictional intercepted API, GPS, county and raster fixtures:
  - optional ZIP, provisional address pin, repeat/no-match/clear handling;
  - dirty-draft preservation and no address-triggered visit writes;
  - actual-roof/canonical pin identity and same-roof reuse;
  - Open visit suppresses competing geolocate; closing restores it;
  - owner-name shortcut is disabled until property confirmation;
  - selecting the confirmed fictional owner fills First name and Last name;
  - existing and edited names cannot be overwritten by the shortcut;
  - county-derived restriction remains visible.

No database-backed persistence suite, live customer write, or physical-device acceptance is claimed. Schema/migration and runtime-configuration reviews remain separate deployment requirements. GitHub reported no Actions workflows, repository webhooks or deployment records. The inspected Cloudflare account had no Pages project linked to this repository; historical Railway configuration is not proof of an active auto-deployment integration.

## Repeat the preservation check
Build the frontend, serve its output with Vite preview bound to 127.0.0.1:4319, and run:

```sh
ADDRESS_TEST_ORIGIN=http://127.0.0.1:4319 \
ADDRESS_TEST_EVIDENCE=/tmp/georgia-name-fill-evidence \
PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs \
node scripts/pilot/test-georgia-name-fill-preservation.mjs
```

The harness uses `/usr/bin/google-chrome`. All API and external map requests are intercepted or aborted; it must not be used as evidence of real database persistence. Preserve this test when adding future Georgia features.
