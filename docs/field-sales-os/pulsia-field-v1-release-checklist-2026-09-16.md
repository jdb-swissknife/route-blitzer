# Pulsia Field V1 release checklist

Date: 2026-09-16
Candidate branch: `release/pulsia-field-v1`
Candidate commit: use the target of the RC tag after the candidate branch is pushed
Release tag: `pulsia-field-v1.0.0-rc.1` after verified commit
Owner: John Bird
Default status: NO-GO until required checks are complete

## Product lock

- [x] Rep-facing product name is Pulsia Field.
- [x] Release label is V1.
- [x] V1 product contract is documented.
- [x] Rep and manager canonical workflows are documented.
- [x] Net-new features outside the V1 contract are deferred.
- [x] Role-aware in-app training is included.
- [x] Manager-led onboarding guide and sign-off are included.

## Repository state

- [x] Local `main` fast-forwarded to `origin/main` at `42ffe942dde6c596b4f7629e9083ff9551a8aaa9` before V1 work.
- [x] Candidate changes committed on `release/pulsia-field-v1`.
- [x] Candidate branch pushed to `origin/release/pulsia-field-v1`.
- [x] Pull request opened: https://github.com/jdb-swissknife/route-blitzer/pull/41
- [ ] Candidate commit recorded above.
- [ ] RC tag created from the verified candidate commit.

## Automated verification

- [x] Root typecheck — passed 2026-09-16
- [x] Sales-outreach production build — passed, 2,164 modules; existing sourcemap and large-chunk advisories remain nonblocking
- [x] API production build — passed
- [x] Full API suite on a fresh schema-synchronized disposable PostgreSQL database — 114/114 passed across 32 suites
- [x] Pulsia Field integrated first-shift acceptance — included in the 114/114 pass
- [x] S64 manager-zone browser gate — 15/15 passed
- [x] S65 mobile field-map, voice, media, and isolation browser gate — 26/26 passed
- [x] Disposable databases force-dropped by exit traps; each browser harness also reported zero synthetic fixture residue

## Manual device acceptance

- [ ] iPhone/Safari login and password-reset path
- [ ] iPhone/Safari Field → locate → home → Log Visit
- [ ] Android/Chrome Field → locate → home → Log Visit
- [ ] Location permission denied → manual area fallback
- [ ] Weak/degraded connection → local draft → reconnect → one saved visit
- [ ] Callback appears in Calendar with correct local campaign timezone
- [ ] Book with Manager creates visible unassigned-closer exception
- [ ] Manager assignment reaches the intended closer
- [ ] Closer return visit preserves setter attribution
- [ ] In-app Training checklist works on the field device

## Environment and data gate

Complete a separate decision card for every intended environment/geography.

- [ ] Exact hostname/environment approved
- [ ] Exact database approved
- [ ] Deployment commit pinned
- [ ] Backup health PASS recorded if production-impacting
- [ ] Restore/read-back demonstrated
- [ ] Rollback command and owner recorded
- [ ] Named participants and roles approved
- [ ] Campaign geography approved
- [ ] Data source and field-use rights approved
- [ ] Support owner and shift window recorded
- [ ] Owner separately approves deployment
- [ ] Owner separately approves campaign activation

## Training gate

For every rep or manager receiving access:

- [ ] Individual account created
- [ ] Correct team and role verified
- [ ] Actual field device used for onboarding
- [ ] In-app `/training` checklist completed
- [ ] Synthetic visit persisted after refresh
- [ ] Follow-up appeared in Calendar
- [ ] Connectivity interruption drill completed without a duplicate
- [ ] Stop conditions read back
- [ ] Manager sign-off filed

## Decision

Choose exactly one:

- [x] NO-GO — repository preparation in progress; no deployment or activation implied
- [ ] CONTROLLED REHEARSAL GO — synthetic records only
- [ ] BOUNDED FIELD GO — only for the exact approved environment, participants, campaign, and data scope
- [ ] RELEASED V1
- [ ] ROLLBACK

Decision owner: ______________________________

Decision timestamp/timezone: _________________

Candidate commit: ____________________________

Approval evidence: ___________________________

Notes: ________________________________________________________________
