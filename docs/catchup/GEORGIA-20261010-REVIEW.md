# Pulsia Field: tested Georgia source catch-up — 2026-10-10

## Scope

This is a review-only source catch-up onto route-blitzer main, retaining the already-sanitized PR #43 catch-up and PR #44 retry-safety work. Neither older PR is modified, closed, merged or retargeted. Review this consolidated proposal before choosing an integration path; do not merge overlapping proposals blindly.

No merge, deployment, database connection/change, deletion or force-push is performed by this catch-up. SQL migrations and operational scripts are included as source only. Do not execute them merely because this branch exists. Publishing this branch is not a production rollout.

## Exact tested baseline preserved

Tested/deployed Georgia source commit: `29b0c0b4522f7f78d5d85eb74e7fab4a0a888e47`.

Original tracked tree: `b1031c977e5581a08581676de37a342694a0a01f`.

An exact Git bundle and tracked-file manifest are preserved privately outside the repository. Bundle SHA-256: `b11b1f857cb8b56f8654bfb185aaa48a99ba06b51e14a19ccd94912cd19ed7f0`. The original Georgia source worktree remains unchanged. Raw historical objects are deliberately not pushed: retaining exact private evidence is different from publishing unreviewed history.

`GEORGIA-20261010-PROVENANCE.json` records the source comparison and prior upstream heads. Of 754 original tracked paths, 746 are byte-identical in the review candidate. Seven differ intentionally:

- API build script: retains the prior normal/connected/pilot build split and pilot bootstrap CLI packaging.
- Visit API and form: retain PR #44 retry authorization/receipt handling while incorporating latest parcel, location, notes and optional-email behavior. Submitted payloads remain locked across uncertain retries.
- Capture test: preserves retry-safety assertions alongside the latest Georgia fixtures; database-backed tests were not rerun under this scope.
- Visit schema: preserves the prior retry schema while adding the nullable contact-email field.
- Two older operational test/verification scripts: retain the previous reviewed sanitization.

The historical `ARTIFACT-MANIFEST.json` is retained in the private exact baseline, not published as though it describes this newly built candidate. No existing upstream file is deleted.

This candidate is a reconciled review build, not a claim that the deployed application has changed or that it is byte-identical to the original Georgia source.

## Included Georgia functionality

- Optional homeowner email beside Contact Phone; Product Focus removed from the visible form. Products discussed and campaign defaults remain.
- Email normalization rejects invalid syntax without implying consent/verification. Empty email remains absent/null and is not broadcast into shared map/team-note data.
- Reviewed ambiguous county-name handling, separate-owner choices and confirmation safeguards; no guessed owner-name splits.
- Roof-anchored map pins, map navigation/GPS cache and mobile field UI improvements.
- Appointment attention, authorized field notes, parcel lookup/cache/boundaries and related regression tests.
- Older visit retry-safety work is retained and extended to distinguish changed email, parcel selection and confirmed location.

Georgia-specific host/provider/pilot configuration remains explicit. Runtime/customer data and credentials are not imported from the live deployment.

## Verification actually executed on this source

- Workspace typecheck: PASS.
- API pure unit tests: 154 passed, zero failures/skips.
- Map/navigation pure unit tests: 38 passed, zero failures/skips.
- API normal, connected and pilot builds: PASS; pilot bootstrap CLI exists.
- Sales-outreach frontend production build: PASS.
- DOM-only roof renderer browser test: 192 rendered-pin measurements across 48 states, all within 1 px of projected roof centers; interaction isolation checks pass.
- Gitleaks: exact tracked candidate tree and proposed publication commit range scanned with defaults and inline allow-comments disabled. Three reviewed non-secret identifiers have exact-value AND exact-file exclusions in `.gitleaks.toml`; no folder-wide suppression.

Database-backed/browser persistence tests are deliberately not rerun because database changes were prohibited. The original deployed Georgia verification evidence is preserved separately and does not substitute for future integration/staging approval of this reconciled branch. No API server or production test records are created here.

Commands for the source-only suite:

```sh
pnpm install --ignore-scripts --frozen-lockfile
pnpm run typecheck
pnpm --filter @workspace/api-server exec tsx --test tests/visit-email.test.ts tests/visit-retry.test.ts tests/parcel-owner-review.test.ts tests/parcel-owner-separate-lines.test.ts tests/parcel-owner-contact.test.ts tests/parcel-prefill.test.ts tests/parcel-liberty.test.ts tests/parcel-prefill-egress.test.ts tests/appointment-attention.test.ts tests/field-presence.test.ts
pnpm --filter @workspace/api-server exec tsx --test ../../tests/georgia-field-build-time.test.ts ../../tests/georgia-field-pins.test.ts ../../tests/georgia-location-cache.test.ts ../../tests/georgia-roof-navigation.test.ts
PULSIA_BUILD_CONNECTED=false PULSIA_BUILD_PILOT=false pnpm --filter @workspace/api-server build
PULSIA_BUILD_CONNECTED=true PULSIA_BUILD_PILOT=false pnpm --filter @workspace/api-server build
PULSIA_BUILD_CONNECTED=false PULSIA_BUILD_PILOT=true pnpm --filter @workspace/api-server build
pnpm --filter @workspace/sales-outreach build
```

The existing roof-browser harness requires Playwright/Chrome and a fresh `GEORGIA_PIN_ANCHOR_EVIDENCE` directory. It uses synthetic roofs and no API/database. Local QA preserved generated API outputs by rename between build modes rather than deleting existing work.

## Review gates before any later integration/rollout

- Review the substantial consolidated diff, prior PR provenance, authorization/privacy and canonical retry payload changes.
- Choose one integration path for #43, #44 and this draft; merging all three without reconciliation is not advised.
- Separately approve fresh database-backed staging/mobile workflow tests and migration/rollout plans if desired.
- Confirm pilot configuration is not promoted to an unintended default for other teams.
- No production change is authorized by this source catch-up.
