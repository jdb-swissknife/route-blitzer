# Pulsia Field — current-state first-shift runbook and acceptance map

Date: 2026-09-07
Parent tracking issue: https://github.com/jdb-swissknife/route-blitzer/issues/22
Integrated acceptance slice: https://github.com/jdb-swissknife/route-blitzer/issues/24
Base: `351e5d8d8e1c3dc6b133badcf632832b974c8537` (merged S70 second-team isolation)
Status: PR-ready — isolated verification only

## Purpose

Prove the current Route Blitzer product as `Pulsia Field` through the complete manager, setter, manager-exception, closer, and return-visit loop before a bounded HomeRun field test. Data Router V1 is a separate track and is not a prerequisite for this workflow verification.

This runbook does not authorize Georgia data loading, campaign activation, deployment, restart, customer communication, or live/shared database mutation.

## Confirmed field-test direction

- HomeRun geography: Savannah and surrounding area, plus Augusta and surrounding area.
- Do not substitute Minnesota campaign `242`, Tampa campaign `363`, or completed/mixed Atlanta campaign `312`.
- Exact area/ZIP boundaries, addresses, source rights, and dataset approval remain open gates.
- Recommended operating test: Hunter prepares only an approved bounded input and verification evidence; John creates and activates the campaigns through the manager UI so the customer workflow itself is tested.

## Intended actors

- Manager/leader: creates the campaign, selects Shared Pool or Exclusive Zones, reviews territory, manages the roster, sees unassigned-closer exceptions, and assigns a closer.
- Setter/rep: sees only permitted homes, logs a visit, persists text or voice notes, books or schedules a callback, and may choose `manager assigns` for the closer.
- Closer/rep: receives the assigned appointment, reads the appointment brief, records the return visit and outcome, and owns the follow-up.
- Foreign team: must not see or mutate any HomeRun campaign, home, visit, appointment, alert, attribution, invite, zone, or route.

## Automated first-shift contract

`artifacts/api-server/tests/pulsia-field-first-shift.test.ts` uses only synthetic records in an explicit disposable team/workspace and verifies one connected scenario:

1. manager, setter, closer, and foreign manager authentication;
2. explicit team membership and role state;
3. manager campaign creation, target build, activation, and Shared Pool default;
4. permitted setter home visibility;
5. booked visit with text-note and location persistence;
6. appointment created with no closer (`manager assigns`);
7. persistent exception alert to the same-team manager only;
8. manager unassigned-count visibility;
9. foreign-team 404/list isolation before closer assignment;
10. manager closer assignment and alert resolution;
11. closer appointment brief;
12. closer return visit and callback/follow-up task;
13. setter/closer attribution and persisted notes;
14. foreign-team attribution denial;
15. deletion and zero-residue cleanup of all synthetic records.

## Defect found by the integrated contract

The first run found that an explicitly onboarded team `leader` did not receive the unassigned-closer alert. The alert query recognized only membership role `manager`; when no manager row was found, it fell back to unrelated global manager accounts. This could recreate the exact user-reported symptom and cross a tenant boundary.

The focused correction:

- treats active team roles `leader` and `manager` as manager-alert recipients;
- uses global-manager fallback only for genuinely legacy sessions with no team context;
- fails closed for a canonical team that has no active leader/manager;
- leaves appointment behavior unchanged otherwise.

## Verification evidence

Executed against disposable PostgreSQL databases cloned from
`route_blitzer_test_attribution_clean`; every database was force-dropped by an
exit trap.

- Focused integrated/regression run: 7/7 passed.
- Full API suite: 112/112 passed across 32 suites.
- API typecheck: passed.
- Library build and scripts typecheck: passed.
- Sales-outreach typecheck: passed.
- Sales-outreach production build: passed (2,163 modules; pre-existing
  sourcemap and large-chunk advisories remained nonblocking).
- API production build: passed.
- Chromium/Playwright zone-planner gate: 15/15 passed.
- Remaining disposable databases matching `pfshift%` or `pfaccept%`: 0.

A fresh worktree initially lacked generated `lib/db/dist` declarations,
causing `TS6305` in scripts typecheck. Explicitly building the referenced DB
TypeScript project generated the declarations; scripts typecheck then passed.
This was a worktree build-order issue, not an application failure.

## Manual controlled field-test sequence

Do not perform these steps until every precondition below is checked and John approves activation.

1. Manager signs in and confirms the displayed workspace/team and role.
2. Manager creates the Savannah-area and Augusta-area campaigns from the approved bounded inputs.
3. Manager confirms campaign names, exact regions, source label/limitations, roster, dates, and product scope.
4. Manager selects the intended rep assignment type and confirms the Territory page reflects it.
5. Manager draws or reviews zones and checks mobile map readability.
6. Setter signs in on the actual field device and confirms only permitted work is visible.
7. Setter opens one approved home, logs a visit, enters a text note, records a short consented voice note, and verifies both persist after refresh.
8. Setter records a callback and verifies the task/date persist.
9. Setter books an appointment using `manager assigns` and confirms no closer is silently selected.
10. Manager confirms the visible unassigned-closer badge/alert and assigns the closer.
11. Closer confirms the appointment and brief, performs the return-visit workflow, and records the outcome/follow-up.
12. Manager verifies setter/closer accountability, visit history, appointment state, remaining exceptions, and daily pace.
13. Support owner records defects and stop/go status. John alone records field-test acceptance.

## Activation preconditions

- PR for issue #24 merged and automated verification green.
- Exact Savannah/Augusta boundaries or ZIPs approved.
- Exact address dataset and source/field-use rights approved.
- No unresolved owner-plus-phone or enrichment data in the test dataset.
- Named users and roles approved.
- Real iOS/mobile browser smoke test passed.
- Voice-note browser permission and persistence tested with consented synthetic audio.
- Backup, restore/read-back, start/stop, and rollback procedures verified for the intended runtime.
- Support owner, test date/window, and stop conditions recorded.
- John explicitly approves data loading, campaign activation, and any deployment as separate actions.

## Stop conditions

Stop and preserve evidence if any of the following occurs:

- cross-team data appears;
- a team leader/manager misses a required assignment exception;
- a foreign manager receives an alert;
- visit, note, callback, appointment, closer assignment, or return-visit state is lost after refresh;
- the field device cannot complete the workflow reliably;
- data provenance or permitted use is uncertain;
- rollback or backup read-back cannot be demonstrated.

## Remaining manual evidence gaps

- exact Georgia region and dataset approval;
- real Safari/iOS and representative Android viewport/device coverage;
- real browser microphone permission and voice-note upload/playback;
- field support/test window and named participant confirmation;
- intended-runtime backup/restore and rollback drill;
- owner activation/release approval.

Passing the integrated API contract is necessary but does not by itself make the field test `Release approved`, `Released`, or `Accepted`.
