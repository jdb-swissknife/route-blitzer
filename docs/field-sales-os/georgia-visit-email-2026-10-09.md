# Optional homeowner email in the visit log

Status: implemented and locally verified; user approved the paired UI/API deployment and the one nullable email column with "i approve". Deployment/public verification evidence will be recorded separately. Approval does not include creating test customer records, sending email, changing permissions or unrelated schema changes.

## Behavior

- Phone and Homeowner email (optional) share the existing two-column row. Product Focus dropdown is removed, not renamed into a nonfunctional field.
- Email input has accessible label, email keyboard/autofill, autocapitalization and spellcheck disabled, 254-character limit, and blank default.
- Email participates in draft persistence, dirty-state protection, X/reopen, and reload recovery. A different home starts blank.
- Shared `lib/visit-email.ts` normalizes optional missing/null/blank values to NULL; trims only outer whitespace, preserving case and plus addressing. Validates common unquoted mailbox syntax and bounded mailbox/domain labels. A syntax check does not verify deliverability, ownership or consent; no email is sent.
- Invalid nonblank email blocks explicit and quick-outcome saves without losing the draft; server rejects malformed/typed injection payloads before writes.
- Visit API stores the email in nullable `home_visits.contact_email`. Existing authorized individual visit reads and home timelines retain the value; bulk visit output, shared map data and team-note history do not gain email. Existing creator/manager/assigned-closer authorization is unchanged.
- Authorized visit revisions validate and audit email updates, distinguish omission (unchanged) from explicit blank/null (cleared), and preserve parcel-derived restrictions.
- Campaign product defaults/restored context remain behind the scenes. Product offerings, qualifications, Products discussed and explicit homeowner interest selection are unchanged. No campaign offering becomes an inferred interest.

## Database/deployment requirement

`scripts/migrations/2026-10-09-visit-contact-email.sql` adds ONLY a nullable text column using `ADD COLUMN IF NOT EXISTS`. Existing data stays unchanged, with NULL email and no guessed backfill. Migration was applied twice against a fictional historical row in disposable PostgreSQL, and API readback verified.

User approval covers the paired API/frontend deployment plus this additive migration. Apply the reviewed migration before starting the new API: its schema selects the new column. Use the existing encrypted-backup, write-pause, protected configuration/service, row-digest and rollback safeguards. No table-wide schema push on production. If rolling back the application, leave the additive column and captured email data intact; the old application ignores the column. No permissions or migrations unrelated to this email field.

## Verification

Frontend/API typechecks and builds PASS.
134 unit tests PASS: new email syntax/optional-value tests plus existing owner/contact/separate-line/prefill/Liberty suites.
34 email workflow checks PASS: built mobile UI and compiled API, real disposable PostgreSQL, fictional actors/data, synthetic signed parcel/GPS fixtures and response-loss injection. Includes migration twice/historical NULL, visible replacement/adjacent phone, invalid quick-save blocking, X/reopen/refresh, actual save/readback, retry idempotency, source restrictions, no invented interest, private-vs-shared output, selected/unselected actor denial, server validation, revisions/clearing and blank-email save.
Existing Greyfield owner-review mobile: 30 checks PASS.
Existing Lakepointe separate-owner choices: 34 checks PASS.
Existing field cleanup mobile: 87 checks PASS.
Parcel/API/bootstrap regression: PASS on three newly created disposable databases.
Roof-pin geometry: 192 measurements PASS, max error 0.00025300727024802293 pixels.
`git diff --check` PASS.

Evidence root: `/root/business/operations/pulsia-georgia/visit-email-20261009/`.

Two pre-existing regression fixtures built campaign start dates from UTC, which after UTC midnight was tomorrow in Georgia and correctly made the fixture campaign inactive. Fixed ONLY fixture date generation in `georgia-capture.test.ts` and `parcel-prefill-api.test.ts` to use America/New_York; all regression suites passed afterward. Production campaign/date/access logic was not changed or weakened.

Pre-approval local testing used base production commit 42d162b7c16b with candidate changes; its base-commit stamp is not a sealed deployable revision. The approved release must be committed, rebuilt, re-exercised and sealed before deployment. Operational evidence and the final handoff live under the evidence root above.
