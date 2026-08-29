# S38 Toledo Solar Improvement Feedback

Status: feedback captured; implementation planning approved for the items below
Session: S38 — Toledo Solar Blitz Improvement Program
Environment boundary: synthetic Toledo campaign 191 only; preserve the first acceptance-test visit

## Product direction

The primary field experience is a phone in portrait orientation while a rep is door knocking. Initial browser targets are iPhone Safari and Android Chrome. iPad support is a later responsive/admin consideration and must not make the phone workflow harder to use.

The map should become the rep's all-day field workspace. Jobs and Calendar remain available as secondary destinations. The primary map actions are:

- Log this door;
- Get directions.

The existing visit-logging flow is considered good and should be retained in an overlay over the map rather than replaced with a separate campaign-specific workflow.

## Approved implementation backlog

### TOL-001 — Mobile map workspace is too small for field use

Category: P1 workflow defect
Role: Setter/rep
Device target: Phone portrait; iPhone Safari and Android Chrome
Page/route: Campaign → Map / field map
Priority: High
Status: Implemented; public/device workflow verification pending

Observed behavior:

The map is too small. Zooming, finding the area being worked, navigating the neighborhood, and placing a pin feels fiddly and janky.

Expected behavior:

Selecting Map inside a campaign opens a dedicated, map-dominant field mode that uses nearly the full phone viewport.

Requirements:

- Provide a clear Back control to exit field map mode.
- Keep the rep on the map for most of the knocking day.
- Keep Jobs and Calendar accessible as secondary navigation.
- Keep Log this door and Get directions immediately available.
- Open Log this door as an overlay over the map.
- Preserve the campaign, neighborhood, map position, and zoom when the overlay closes and when the rep returns from directions where practical.
- Optimize for portrait phone use before iPad or desktop refinements.
- Support iPhone Safari and Android Chrome.

Acceptance criteria:

1. A rep can enter Map from campaign context and receive a map-dominant portrait layout.
2. The map is substantially larger than the current field view and supports practical pinch, drag, and pin interaction.
3. Log this door opens without navigating away from the map.
4. Closing or completing the overlay returns the rep to the same map context.
5. Back exits map mode predictably.
6. No horizontal overflow or unusable control crowding is introduced on supported phone browsers.

Non-goals:

- Do not create a separate Toledo-only map application.
- Do not replace the existing visit form without a demonstrated workflow need.
- Do not add new map layers before the core map and visit workflow is verified.

### TOL-002 — Google Maps directions for the selected home

Category: P2 usability improvement
Role: Setter/rep
Device target: Phone portrait; iPhone Safari and Android Chrome
Page/route: Campaign → field map → selected home
Priority: High after map workspace baseline
Status: Implemented; public/device workflow verification pending

Expected behavior:

Get directions opens Google Maps by default on both iPhone and Android and navigates to the exact selected home/door.

Requirements:

- Use the selected home's precise coordinates when available.
- Use the selected home's address as a fallback when coordinates are unavailable.
- Do not require the rep to re-enter the destination.
- Returning to Route Blitzer restores the same campaign, neighborhood, map position, and zoom where practical.
- If the Google Maps app is unavailable, provide a usable browser fallback.

Acceptance criteria:

1. Selecting a home and choosing Get directions opens Google Maps.
2. The selected home/door is the destination, not merely the neighborhood center.
3. The rep does not manually re-enter the address.
4. Returning to Route Blitzer restores the prior neighborhood map context.
5. The behavior is verified on iPhone Safari and Android Chrome.

Non-goals:

- Do not change the default mapping provider for this slice.
- Do not build turn-by-turn navigation inside Route Blitzer.

### TOL-003 — One current-state pin per home with revisitable status

Category: Data/integrity concern and P1 workflow defect
Role: Setter/rep; existing manager/closer permissions must remain respected
Device target: Phone portrait; iPhone Safari and Android Chrome
Page/route: Campaign → field map → existing home pin
Priority: Highest data-integrity priority for the map slice
Status: Implemented; public/device workflow verification pending

Problem statement:

When a rep returns to the map and taps a home that already has a logged pin, the system must not drop a duplicate pin. The existing home pin must open so the rep can review it and, when permitted, revise its status. This applies when the prior pin was placed by the same rep or by another rep on a previous visit.

Approved behavior:

- There is exactly one current-state pin per home per campaign.
- Tapping a home with an existing pin opens the existing home record/status.
- Tapping an existing pin opens the review/status overlay instead of creating another pin.
- A new visit creates a separate visit/history record.
- The home’s current status is updated from the latest permitted visit/status action.
- A second rep may revise a home's status when the current status is anything below Booked.
- Setter/rep users cannot revise a Booked status.
- The map pin color reflects the home’s latest permitted current status.
- Existing history, notes, and rep attribution must not be overwritten.

Data model rule:

The map is a one-pin-per-home current-state view, not a running visit feed:

- Map state: one current status and one current pin per home per campaign.
- Visit history: multiple visits, reps, notes, outcomes, and timestamps may exist for the same home.
- A revisit appends history and updates current state; it must not edit away the prior visit record.

Acceptance criteria:

1. Tapping an unvisited home supports the normal first-visit/logging flow.
2. Tapping a home with an existing pin opens that home's review/status overlay.
3. No second current-state pin is created for the same home and campaign.
4. A rep can review the current status and permitted existing information.
5. A second rep can revise any current status below Booked.
6. A setter/rep cannot change a Booked status.
7. A permitted revision updates the current home status and pin color.
8. The new interaction preserves the earlier visit record, original rep attribution, notes, and timestamp.
9. A revisited home remains associated with the correct campaign and neighborhood.
10. Repeated taps or retries do not create duplicate current pins or duplicate visit records.
11. Concurrent or stale updates cannot silently overwrite a newer current status; the implementation must use the existing authorization/idempotency/concurrency patterns where applicable.

Overlay requirements:

The existing Log this door overlay should support both first visit and existing-home review/revisit contexts. At minimum, the existing-home context should expose:

- current status and pin color;
- last visit information;
- the current rep attribution;
- available visit/history context;
- permitted status revision;
- notes or visit details already supported by the current workflow.

Non-goals:

- Do not delete or rewrite the first Toledo acceptance-test visit.
- Do not silently change manager, closer, appointment, or booked-state permissions.
- Do not turn the map into a multi-pin visit-history display.
- Do not infer new status values or alter campaign status semantics without confirming the existing model.

## Implementation sequence

1. Reproduce the current mobile map and pin behavior on the public Toledo URL.
2. Inspect the existing home, visit, current-status, pin, authorization, and idempotency contracts.
3. Confirm the existing status ordering and identify which statuses are below Booked.
4. Plan the smallest compatible map-mode, overlay, directions, and one-pin-per-home changes.
5. Implement and test TOL-003 data/integrity behavior before visual polish that depends on it.
6. Implement the map-dominant portrait layout and overlay behavior.
7. Implement Google Maps directions with exact selected-home destination and return-context preservation.
8. Run focused tests, typecheck, build, and `git diff --check` without disturbing unrelated working-tree changes.
9. Verify the public workflow on iPhone Safari and Android Chrome or the closest available device/browser acceptance environments.

### TOL-004 — Callback appointments are not appearing in Calendar

Category: Data/integrity concern and P1 workflow defect; currently an evidence gap
Role: Setter/rep; manager/team calendar visibility may also be affected
Device target: Phone portrait initially; verify calendar behavior on desktop/iPad as relevant
Page/route: Campaign visit logging → Calendar
Priority: High pending reproduction
Status: Implemented for future scheduled callbacks; setter ownership and manager assignment queue live; historical backfill pending explicit approval

Observed behavior:

The tester expected two current callback appointments to appear in Calendar, but neither callback was visible there. The cause is unknown. Possible causes include missing user/rep attribution, missing appointment creation, campaign filtering, calendar-view filtering, date/time or timezone handling, or a mismatch between the callback outcome and the appointment model.

Expected behavior:

When a callback is intended to be a scheduled appointment, it should be associated with the correct campaign, home, rep, date/time, and appointment record, then appear in the appropriate Calendar view.

Requirements to verify:

- Confirm whether selecting Callback is supposed to create a calendar appointment automatically.
- If callback scheduling requires a date/time or additional action, make that requirement explicit in the visit flow.
- Preserve campaign 191 attribution.
- Preserve the responsible rep/user association.
- Make the callback visible in the correct Rep or Team calendar view.
- Respect the intended timezone and scheduled date.
- Keep the originating home, visit, notes, and callback details linked to the calendar item.
- Do not create duplicate calendar appointments when a visit is retried or refreshed.

Acceptance criteria, after the existing behavior is confirmed:

1. A callback entered through the supported workflow either creates the expected calendar appointment or clearly indicates that further scheduling information is required.
2. The resulting appointment is associated with the correct campaign, home, rep, and scheduled time.
3. The appointment appears in the appropriate Rep and/or Team calendar view according to the product's intended visibility rules.
4. The appointment remains visible after leaving and reopening the campaign.
5. The appointment does not disappear because of an incorrect user, campaign, date, or timezone filter.
6. Retry-safe behavior prevents duplicate appointments.
7. Existing visit and appointment attribution tests pass.

Before implementation, reproduce and inspect:

- The exact outcome and fields entered for both callback records.
- Whether a callback confirmation was shown after saving.
- Whether an appointment ID or equivalent persisted record was created.
- The authenticated user and rep association, without exposing credentials.
- Campaign and neighborhood association.
- Scheduled date, time, and timezone.
- Rep Calendar versus Team Calendar filters.
- Any relevant public API response and server/runtime log, with secrets redacted.

Clarifying questions:

1. When you logged each callback, did you enter a specific callback date and time, or only choose the Callback outcome?
2. Was there a separate Save appointment, Schedule callback, or similar action after choosing Callback?
3. Were both callbacks created by the same rep, and were they expected to appear in that rep's calendar or the Team calendar?
4. Which calendar view did you check—Rep, Team, day, week, or another filter—and what date/time range?
5. Did the visit flow show a successful save/confirmation for both callbacks?
6. Should every Callback outcome create a calendar item, or only callbacks with a scheduled date and time?

Non-goals:

- Do not fabricate appointments to make the calendar appear complete.
- Do not alter the two existing callback records until their persisted state and intended semantics are understood.
- Do not change Rep/Team visibility rules without confirming the intended product behavior.

### TOL-005 — Solar disposition does not currently inherit the general door outcome

Category: P1 workflow clarity / data consistency concern
Role: Setter/rep
Device target: Phone portrait; iPhone Safari and Android Chrome
Page/route: Visit overlay → general outcome and Solar qualification
Priority: Medium-high pending product-rule confirmation
Status: Implemented for confirmed field rules; shading option refinement may continue

Observed/current behavior:

The visit form has two separate fields:

- General door outcome: Not home, Callback, Book, or Not interested.
- Solar disposition: Not selected, Ignored by occupants, Did not qualify, Pitched, Pitched — roof appears good, Callback, Booked, or Not interested.

If the rep leaves Solar disposition at Not selected, the frontend submits no solar disposition value and the API stores it as null. The general outcome remains stored separately; it is not copied into solar disposition.

Approved direction so far:

The general outcome should be the primary rep-facing disposition. The Solar disposition field should not duplicate choices that are already determined by the general outcome.

- General Callback → automatically resolve Solar disposition to Callback.
- General Book → automatically resolve Solar disposition to Booked.
- General Not home → leave Solar disposition blank because nobody answered and the rep does not know the Solar status.
- General Not interested → provide a Solar-specific follow-up choice only if the team needs to capture why or how the Solar conversation ended.

An explicitly selected Solar-specific detail should be stored separately from the general outcome. The system must not infer a qualification such as Did not qualify, Pitched, or Pitched — roof appears good without the rep selecting or confirming it.

The current product question is therefore not whether Callback and Book should be copied from the top-level outcome; they should be automatic. The remaining design question is what additional Solar information, if any, is needed when the general outcome is Not interested.

Updated field-tested direction:

The conditional Solar details should record what happened at the door without pretending to be a final sales or underwriting decision.

- General Not home → show a conditional contact-observation selector:
  - No signs of a person.
  - Signs of a person, but no answer / ignored.
  - Solar disposition remains blank.
- General Not interested → show a conditional conversation-progress selector:
  - Pitched.
  - Not pitched — homeowner unavailable, busy, or the conversation ended before the pitch.
- General Callback → Solar disposition automatically resolves to Callback.
- General Book → Solar disposition automatically resolves to Booked.
- General Not home → must not be translated into Ignored by occupants as a Solar sales disposition; it is a door-contact observation only.

These details are important for a later return to the neighborhood or for a different rep. They should be visible in the home's review overlay and preserved in visit history.

Solar shading/exposure handling:

The rep may record that the home appears to have a Solar shading/exposure concern from the field, but this must be an observation rather than a definitive Solar disqualification. This is distinct from the existing Roof condition section, which remains useful for recording roof age or physical condition.

Recommended representation:

- Keep the existing Roof condition section unchanged.
- Add or adapt a separate Solar shading/exposure observation, clearly labeled as a field observation.
- Use wording such as "Potential Solar shading concern — needs review" rather than labeling the roof or home as bad.
- Do not use "Did not qualify" as a door-level option.
- Do not automatically make the home ineligible, remove it from the territory, or assign a terminal negative status.
- Keep the observation attributable to the rep and visit that recorded it.
- Allow a later rep, manager, qualified closer, or verified workflow to add better evidence or revise the observation.
- If useful, allow an optional photo or note as supporting evidence rather than treating the field selection as authoritative.

The purpose of Not pitched is also continuity, not rejection: a later rep should understand that the Solar opportunity was not evaluated and should still attempt contact on another day.

Requirements to verify:

- Apply fallback only when Solar is the relevant product context/campaign product.
- Preserve an explicitly selected Solar disposition even when it differs from the general outcome.
- Preserve the contact-observation and conversation-progress details separately from the general outcome and Solar disposition.
- Ensure current home state, map pin color, visit history, reporting, and integrations use the resolved Solar disposition consistently.
- Preserve the raw general outcome separately; do not replace it with the Solar value.
- Define behavior when the rep changes the general outcome after selecting a Solar disposition.
- Keep Solar shading/exposure as an attributed, reviewable observation rather than a hard qualification result.

Clarifying questions:

1. Are these labels acceptable: “No signs of a person,” “Signs of a person, but no answer,” “Pitched,” and “Not pitched — homeowner unavailable / no pitch completed”?
2. Should the Not home and Not interested secondary choices remain optional? Current direction: yes.
3. What Solar shading/exposure choices should the rep see? A possible set is: No obvious shading, Possible shading concern, Significant shading observed — needs review, and Unknown/not assessed.
4. Should the Solar shading/exposure observation be visible to all reps as a caution indicator while remaining revisable by later reps and managers?
5. Should an optional photo or note be encouraged when the rep records a possible shading concern?
6. Should the UI hide the duplicate Solar disposition selector for Callback, Book, and Not home, showing the resolved value as read-only only when useful?
7. When General Callback or Book is selected, should the backend store the resolved Solar value automatically while preserving the raw general outcome?
8. Should this behavior apply only when Product focus is Solar, or also when Product focus is Solar + HVAC?
9. If the rep changes from Callback or Book to another general outcome before saving, should the automatic Solar value clear or recalculate immediately? I recommend it recalculate and clear when Not home is selected.

Acceptance criteria, after the rule is confirmed:

1. A visit with no explicit Solar disposition produces the approved fallback from the general outcome.
2. A visit with an explicit Solar disposition preserves that explicit value.
3. General outcome and Solar disposition remain separately queryable fields.
4. Not home and Not interested expose the approved conditional field choices.
5. Contact/conversation details remain visible on later home review and in visit history.
6. Roof appearance is stored as an attributed, revisable observation and never as automatic disqualification.
7. The resolved state is consistent across the visit record, home current state, map pin, calendar/reporting consumers, and authorized integrations.
8. Existing general Route Blitzer workflows without Solar remain unchanged.
9. Tests cover all four general outcomes, conditional details, explicit Solar overrides, roof observations, retry/idempotency, and non-Solar product contexts.

Non-goals:

- Do not silently invent a Solar qualification such as Pitched or Did not qualify.
- Do not offer Did not qualify as a door-level Solar option.
- Do not change the existing four general outcome semantics.
- Do not overwrite historical visit records when the fallback rule is introduced.
- Do not turn one rep's roof opinion into a permanent home exclusion or final qualification decision.

### TOL-006 — Remove the Homeowner / decision-maker field from the rep visit form

Category: P2 usability improvement / workflow simplification
Role: Setter/rep
Device target: Phone portrait; iPhone Safari and Android Chrome
Page/route: Visit overlay → Solar qualification / visit details
Priority: Medium
Status: Implemented; public/device workflow verification pending

Observed behavior:

The Homeowner / decision-maker field is considered superfluous for the field workflow. The rep should determine and record relevant contact information in notes as part of the normal conversation record rather than completing a separate status selector.

Approved behavior:

- Remove the Homeowner / decision-maker selector from the rep-facing visit form.
- Do not replace it with another mandatory field.
- Keep Notes available for the rep to capture context such as who answered, whether they were the homeowner or decision-maker, whether someone else needs to be present, and what the next rep should know.
- Do not make the rep repeat information that is already captured in contact name, phone, notes, or outcome details.

Data/API boundary:

The current `homeownerStatus` field exists in the homes and home-visits database schemas, API payloads, home-state derivation, and client API types. For this slice:

- Stop presenting or requiring the field in the new rep UI.
- Stop adding it to new client draft state and visit submissions unless an existing compatibility path requires it.
- Retain the database columns and read compatibility so historical records are not destroyed and existing API consumers do not break.
- Do not bulk-clear or migrate existing homeowner-status values.
- Revisit schema/API removal only as a separate approved cleanup after dependent consumers are audited.

Acceptance criteria:

1. The Homeowner / decision-maker selector is no longer visible in the mobile visit form.
2. A rep can complete and save a visit without selecting a homeowner-status value.
3. Notes remain available and usable for recording decision-maker context.
4. Existing contact name, contact phone, outcome, notes, and Solar workflow behavior remain unchanged.
5. Existing historical homeowner-status data remains readable where currently displayed or consumed.
6. New visits do not fail because `homeownerStatus` is absent.
7. Existing general Route Blitzer workflows without Solar remain unchanged.
8. Mobile layout has no gap or awkward spacing after the field is removed.

Non-goals:

- Do not delete the database columns in this UI simplification slice.
- Do not erase historical homeowner-status data.
- Do not add a new mandatory notes template unless separately approved.
- Do not remove contact name or phone fields.

### TOL-007 — Auto-format phone numbers for readable entry

Category: P2 usability improvement
Role: Setter/rep
Device target: Phone portrait; iPhone Safari and Android Chrome
Page/route: Visit overlay → Contact Phone
Priority: Medium
Status: Implemented; public/device workflow verification pending

Observed/requested behavior:

When the rep types a phone number, the field should automatically format it as `xxx-xxx-xxxx` so the rep can quickly read and verify that the number was entered correctly.

Approved direction:

- Format a standard 10-digit US phone number as `xxx-xxx-xxxx` while the rep types or after the field loses focus.
- Keep the display readable on a phone keyboard and portrait screen.
- Support paste and editing without making the field frustrating to correct.
- Normalize the value before API/database submission so formatting is presentation-only and existing phone searches/comparisons remain reliable.
- Preserve a clear validation state for incomplete or invalid numbers without blocking the rep from saving a visit when the phone field is optional.

Acceptance criteria:

1. Typing ten US digits displays as `xxx-xxx-xxxx`.
2. Pasting digits, spaces, parentheses, or an existing hyphenated number produces the same readable format where possible.
3. Backspacing and editing an individual digit remains predictable on mobile.
4. The stored/API value remains normalized according to the existing phone contract rather than depending on display punctuation.
5. Existing phone values load into the formatted display correctly.
6. An incomplete phone number is visibly identifiable but does not break the optional visit workflow.
7. No change is made to contact name, notes, outcome, or campaign attribution behavior.
8. Existing general Route Blitzer workflows without Solar remain unchanged.

Non-goals:

- Do not add international phone-number support in this slice unless separately requested.
- Do not make phone entry mandatory.
- Do not discard a rep-entered number solely because it contains punctuation or spaces.

Implementation note:

The current visit form stores the phone as a string and submits it with the visit. The formatting should be implemented at the form/input boundary, with normalization handled before submission or by the existing API contract, without changing historical phone data in the database.

### TOL-008 — Further map-quality improvements after workflow validation

Category: P3 product enhancement / evidence-informed map improvement
Role: Setter/rep; manager planning later
Device target: Phone portrait first, then iPad/admin
Page/route: Campaign → field map
Priority: Deferred until the field workflow is validated
Status: Deferred backlog item

Current baseline:

The testing version uses MapLibre with OpenStreetMap raster tiles. It is sufficient for validating campaign entry, neighborhood navigation, home pin interaction, visit logging, and directions, but it is not the final map-quality experience.

Future map-quality areas to evaluate after Erica's team tests the workflow:

- sharper and more legible map tiles at field zoom levels;
- improved rooftop/parcel/home positioning;
- better neighborhood and zone boundary presentation;
- clearer home-pin clustering and tap targets;
- current-location and route context;
- faster mobile tile loading and offline/weak-signal behavior;
- map provider/style options appropriate for production field use;
- improved labels, street visibility, and solar-relevant geographic context.

Non-goals for the current field-test slice:

- Do not replace MapLibre before the visit workflow is validated.
- Do not add map complexity that makes pin selection or logging slower.
- Do not treat visual map polish as a blocker for the synthetic Toledo workflow test.

### TOL-009 — Closer selector includes synthetic fixture users

Category: P1 manager assignment data integrity
Role: Manager
Page/route: Calendar → Unassigned appointments → Choose closer
Priority: High before field testing
Status: Implemented

Observed behavior:

The closer selector was populated from every active user in the database, including historical test and workflow-fixture accounts such as `Return Alternate Closer` and `Rep NB-ASSIGN-*`.

Resolution:

The manager team-user endpoint now returns only non-deactivated users with an active membership in the authenticated manager's canonical team. Pending invites are scoped to the same team. The current Toledo test team resolves to John Bird, the Erica manager test account, and the two Erica synthetic rep accounts.

### TOL-010 — Setters need to revise prior visit information

Category: P1 visit-data correction and auditability
Role: Setter/rep; manager oversight
Page/route: Board → home detail → Visit History
Priority: High before field testing
Status: Implemented

Resolution:

Each visit-history row now has `Open full log` and `Revise` actions. `Open full log` reopens the existing visit by ID so the setter can continue the field workflow with photos, voice recording, existing media review, and structured field revision. `Revise` provides the focused correction form. The setter who originally logged the visit can update the visit's outcome, contact information, callback/appointment date, Solar observations, property details, and notes. Managers can revise team visits. Setter edits to a booked home's outcome remain protected, while notes and contact corrections remain available.

Every successful revision updates the current visit and re-derives the home pin state, while storing the prior values, changed fields, revising user, timestamp, and optional reason in `visit_revisions`.

### TOL-011 — Voice recordings were analyzed but not promoted to the Coaching feed

Category: P1 coaching workflow continuity
Role: Setter/rep; manager coaching review
Page/route: Reopened visit log → voice recording → Coaching
Priority: High before field testing
Status: Implemented

Finding:

Voice uploads were not disconnected from AI analysis. The upload route correctly sent audio to Speko, and completed recordings received transcripts and structured reports stored on the media record. However, those reports were shown only inside the visit's MediaGallery; they were not written to the main `agent_suggestions` Coaching feed. This made voice coaching appear incomplete or missing.

Resolution:

Completed voice analyses now also create/update a deduplicated `Voice note coaching` card in Coaching, with the visit/media context and a link to Coaching. The same path runs for recordings added later from `Open full log` during revision. Existing completed audio records were backfilled without re-uploading or re-transcribing them.

Current data check:

- Six completed audio records were backfilled into six voice-coaching cards.
- Both recordings attached to visit 142 produced separate cards.
- One older audio record remains marked unavailable because it failed before the Speko Router key was configured.
- MediaGallery remains the detailed evidence view with transcript and structured report; Coaching is now the summarized team feed.

## S38 implementation checkpoint

Implemented in the existing Route Blitzer runtime:

- Callback visits with a scheduled date now create a Calendar appointment.
- Callback appointments default the callback person to the setter who logged the visit, enforced in the form and API.
- Managers now have an all-scheduled Unassigned Appointments queue with direct closer assignment and a link into the full appointment sheet.
- Setters can revise their prior visit records from Board home detail; revision history preserves the previous values and home state is re-derived.
- Appointment creation is retry-safe and backfills the source visit `appointmentId`.
- Setters/reps cannot downgrade a booked home; booked pins open in review-only mode.
- Existing home pins open the review/log overlay rather than creating duplicate current pins.
- Map position and zoom are retained across home-list refreshes.
- Full-screen field-map mode with Back control is available for portrait field use.
- Google Maps directions from an existing home target the selected home's coordinates/address.
- Callback/Booked Solar values derive from the general outcome.
- Not-home contact observations and Not-interested pitch status are optional and preserved in visit/home history.
- Homeowner / decision-maker was removed from the rep form while historical API/database compatibility remains.
- Phone entry formats US numbers as `xxx-xxx-xxxx` and normalizes before submission.
- Solar shading is presented as an optional, non-authoritative field observation; the existing roof-condition field remains separate.

Verification completed:

- API typecheck: PASS.
- Sales UI typecheck: PASS.
- API production build: PASS.
- Sales UI production build: PASS, with existing sourcemap/chunk-size warnings only.
- Home-state focused tests: 7 passed.
- Database migration: PASS on disposable `route_blitzer_blitz_test`.
- Local runtime restarted by the existing supervisor on port 8099.
- Public `/api/healthz`: HTTP 200, `{"status":"ok"}`.
- Public app shell: HTTP 200 and new production bundle served.
- Headless Chrome portrait shell smoke test at 390×844: PASS.
- Disposable database currently exposes two unassigned scheduled bookings to the manager queue: appointments 43 and 44; no historical rows were modified.
- Historical Toledo callback rows were inspected and left unchanged. Visit 138 has no scheduled date; visit 139 has a scheduled date but no appointment and awaits explicit backfill approval.

## Explicit boundaries

- Work only in `/root/projects/route-blitzer`.
- Use the existing Route Blitzer runtime and campaign 191 synthetic fixture.
- Preserve the existing first Toledo visit.
- Do not switch to the legacy `route_blitzer` database.
- Do not change Cloudflare routing, credentials, production systems, or the MindVault connector.
- Do not reset, clean, discard, or overwrite unrelated working-tree changes.
- Never include credentials, session cookies, bearer tokens, database URLs, or other secrets in reports; use `[REDACTED]`.
