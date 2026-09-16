# Pulsia Field V1 product contract

Date locked: 2026-09-16
Product: Pulsia Field
Codebase: `jdb-swissknife/route-blitzer`
V1 release line: `release/pulsia-field-v1`
Status: release candidate until the device, environment, and owner gates below pass

## Decision

The current Route Blitzer field application becomes **Pulsia Field** for V1. Route Blitzer remains the repository and historical project name; it is not the rep-facing product name.

V1 is the smallest reliable manager-to-rep field loop:

`manager prepares campaign` → `rep opens Field` → `rep locates approved campaign area` → `rep selects the actual home` → `rep logs the visit` → `callback/book enters Calendar` → `manager clears assignment exceptions` → `closer records return outcome` → `manager reviews the shift`

“Work wherever they are” means an authorized user can open the same mobile web application in any approved campaign area, use device location to find the closest campaign neighborhood, and log against the correct home. It does **not** mean creating unscoped records outside an approved campaign, team, or territory.

## V1 users

### Representative

A rep can:

- sign in with an individual account;
- see only campaigns, zones, homes, visits, appointments, and jobs allowed for the rep’s team;
- open **Field** and confirm the active campaign;
- use **Locate me and start logging** from an approved campaign area;
- fall back to manually selecting the campaign neighborhood when location permission or GPS is unavailable;
- choose the actual home pin or map location;
- record Not Home, Callback, Book, or Not Interested;
- add factual notes and optional product details;
- create a callback or booked appointment;
- assign the closer to self, a named authorized closer, or Manager;
- retain an unsent visit draft on the same device when connectivity drops;
- review visits, Calendar, Jobs, Coaching, and Pulsia Field Training.

### Manager

A manager can do everything permitted to a rep and can:

- create and review campaigns;
- choose Shared Pool or Exclusive Zones;
- manage the authorized roster and member status;
- assign zones and review campaign territory;
- monitor visit activity and attribution;
- see persistent unassigned-closer exceptions;
- assign or reassign closers in Calendar;
- review return visits, follow-up, jobs, and shift results;
- supervise a rep’s first-shift practice and sign off onboarding.

### Closer

A closer can:

- see assigned appointments;
- read the setter’s appointment brief;
- perform and record the return visit;
- record outcome and follow-up;
- preserve setter/closer attribution.

## V1 navigation

Rep navigation is intentionally bounded:

1. **Field** — start work, locate the campaign area, select a home, and log.
2. **Visits** — review the rep’s field activity.
3. **Calendar** — callbacks and booked appointments.
4. **Jobs** — post-appointment work visible to the rep.
5. **Coaching** — feedback generated from field activity.
6. **Training** — the role-aware first-shift checklist.

Manager-only controls remain available for Zones, Knowledge, Campaigns, Team, and Manager. Hiding these entries from reps simplifies operation; server authorization remains the actual security boundary.

## Canonical rep workflow

1. Sign in and confirm the displayed name and role.
2. Open **Field**.
3. Confirm the campaign shown in the campaign selector or campaign page.
4. Tap **Locate me and start logging**.
5. If prompted, allow location access for the browser.
6. On the field map, select the actual home. If GPS is unavailable, choose the approved campaign neighborhood and home manually.
7. Confirm the street address.
8. Select exactly one visit outcome.
9. Add only information observed or discussed.
10. For Callback or Book, enter the follow-up date and time.
11. For Book, choose the closer or leave the assignment to Manager.
12. Tap **Log Visit** once and wait for **Visit logged**.
13. If follow-up is required, confirm it appears in Calendar.
14. If the device is offline, leave the local draft in place and submit after reconnecting; do not create a second copy.

## Canonical manager workflow

### Before the shift

1. Confirm tenant/team, approved data source, campaign geography, dates, product scope, and timezone.
2. Confirm the campaign is the one intended for the shift.
3. Choose Shared Pool or Exclusive Zones.
4. Confirm each participant’s account, role, and active status.
5. Assign zones when Exclusive Zones is used.
6. Have every rep complete Pulsia Field Training on the actual field device.
7. Observe one synthetic practice visit per rep and verify persistence after refresh.

### During the shift

1. Monitor visits and attribution.
2. Clear booked appointments waiting for a closer.
3. Correct wrong campaign, address, owner, or time issues immediately.
4. Stop the shift if cross-team data appears or saved state is lost.

### End of shift

1. Reconcile visits against the team’s field activity.
2. Review callbacks, appointments, unassigned closer exceptions, and jobs.
3. Review incomplete notes or follow-ups with the responsible rep.
4. Record defects and support incidents.
5. Pause campaign access or member access when the work window ends, if required.

## V1 safety and reliability rules

- Tenant/team authorization is mandatory for every field object.
- Users must work only within an approved campaign and data scope.
- GPS is an aid to selecting the correct campaign area; the rep still verifies the actual home.
- Location denial must have a manual campaign-area fallback.
- A client request ID protects a retried visit submission from creating a duplicate.
- Offline mode preserves the form draft locally but does not claim a server save.
- A rep waits for **Visit logged** before leaving the workflow.
- Customer conversations are not recorded unless explicit consent has been confirmed.
- Voice recording is optional and never required to complete a visit.
- A booked visit may be left for Manager assignment, but the exception remains visible until resolved.
- No UI hiding rule substitutes for server-side authorization.

## V1 release scope

Included:

- local authentication and password-reset flow;
- canonical workspace/team membership and role enforcement;
- campaign setup and campaign context;
- Shared Pool and Exclusive Zones;
- campaign territory and mobile field map;
- current-location launch with manual fallback;
- campaign home selection and visit logging;
- visit notes, optional consented media, and persisted location;
- retry-safe visit creation and local unsent drafts;
- callbacks, booked appointments, manager assignment exceptions, and Calendar;
- closer return visits and follow-up;
- manager reporting, attribution, jobs, and coaching already present in the current build;
- in-app Pulsia Field V1 training and onboarding checklist.

## Explicitly deferred from V1

- arbitrary visit records outside an approved campaign or territory;
- background location tracking;
- fully offline server synchronization;
- installable/offline PWA behavior;
- general team events and the shared blitz-calendar extension;
- Google, Apple, or Outlook calendar synchronization;
- automated route generation beyond the currently verified campaign route behavior;
- broad representative Wingman rollout;
- Data Router V1 as a field-work prerequisite;
- autonomous campaign, calendar, or customer-record changes;
- unapproved external property datasets or enrichment.

These items may be planned separately, but they do not expand the V1 contract without an explicit V1 amendment.

## Change-control rule

After this contract is merged:

- V1 accepts P0/P1 correctness, authorization, persistence, onboarding, accessibility, and field-operability fixes.
- Net-new workflows require a documented V1 amendment or move to V1.1/V2.
- Every change must preserve the canonical first-shift contract and mobile field-map acceptance.
- Rep-facing naming remains **Pulsia Field**.
- Repository, internal database, and legacy environment identifiers may remain `route-blitzer` until a separately tested migration is approved.

## Release gates

Automated gates:

- [ ] root typecheck passes;
- [ ] production builds pass;
- [ ] full API suite passes against an explicit disposable database;
- [ ] integrated first-shift contract passes;
- [ ] mobile field-map browser gate passes;
- [ ] manager-zone browser gate passes;
- [ ] no disposable test residue remains.

Manual gates:

- [ ] current release commit recorded;
- [ ] intended environment and database recorded;
- [ ] backup/restore and rollback verified;
- [ ] iOS/Safari device rehearsal passed;
- [ ] Android/Chrome device rehearsal passed;
- [ ] location permission and manual fallback passed;
- [ ] weak/degraded-network draft recovery passed;
- [ ] synthetic rep → manager → closer loop passed;
- [ ] all onboarding participants completed role-specific training;
- [ ] exact live campaign geography and data rights approved;
- [ ] owner gives separate deployment and activation approval.

Until all applicable gates are checked, the build is a **Pulsia Field V1 release candidate**, not a production-approved release.

## V1 acceptance sentence

Pulsia Field V1 is accepted when an onboarded rep can use the actual field phone to open the correct campaign from an approved work area, locate or manually select the correct home, save one visit without duplication, create the right follow-up, and have the manager verify the persisted, correctly attributed result without cross-team exposure.
