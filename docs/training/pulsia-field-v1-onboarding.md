# Pulsia Field V1 onboarding and first-shift training

Audience: managers, setters, closers, and representatives
Delivery: 20-minute manager-led session plus one supervised synthetic practice visit
Application training page: `/training`
Product contract: `docs/product-boundary/pulsia-field-v1.md`

## Training outcome

A participant is ready when the participant can use the actual field device to:

1. identify the correct account, role, and campaign;
2. start from the participant’s current approved campaign area;
3. select the correct home;
4. log one accurate visit;
5. create the correct callback or appointment follow-up;
6. verify that the record persisted;
7. explain when to stop and ask a manager.

Training completion alone does not activate a campaign or authorize unapproved customer data.

## What the manager prepares

Before the session:

- [ ] Use a synthetic training campaign or an explicitly approved rehearsal campaign.
- [ ] Create the participant’s individual account; never share credentials.
- [ ] Confirm the participant is in the correct workspace/team.
- [ ] Confirm the role is `rep` or `manager` as intended.
- [ ] Confirm the intended campaign is visible and all unrelated campaigns are absent.
- [ ] If using Exclusive Zones, assign a training zone.
- [ ] Include at least one synthetic home with a safe test address.
- [ ] Include a second authorized participant who can receive a closer assignment.
- [ ] Have the support contact and stop procedure available.
- [ ] Use the same phone and browser the participant will use in the field.

Do not train by entering a real homeowner’s details unless the environment and campaign are explicitly approved for that data.

## Five-minute orientation

Tell the participant:

- The product is **Pulsia Field V1**.
- **Field** is where field work starts.
- **Visits** shows saved activity.
- **Calendar** shows callbacks and appointments.
- **Jobs** shows later-stage work available to the participant.
- **Coaching** shows field feedback.
- **Training** preserves the device checklist.
- The campaign selector determines the work context; always confirm it before logging.
- GPS helps open the closest approved campaign area, but the rep must still verify the actual home.
- A record is not saved until **Visit logged** appears.

## Rep practice: one complete visit

### 1. Sign in

1. Open the Pulsia Field URL supplied by the manager.
2. Sign in with the participant’s own username and password.
3. Complete the password reset if prompted.
4. Read back the name and role in the header.
5. Stop if either is wrong.

Pass condition: correct identity and role are displayed.

### 2. Start Field from the current location

1. Open **Field**.
2. Confirm the correct campaign.
3. Tap **Locate me and start logging**.
4. Allow browser location permission.
5. Confirm the closest approved campaign area opens.

Manual fallback drill:

1. Deny or disable location for the rehearsal if safe to do so.
2. Select the approved campaign neighborhood manually.
3. Re-enable location permission for normal use.

Pass condition: the participant can enter the correct campaign area with and without GPS.

### 3. Select the home

1. Use the map and home pins.
2. Select the synthetic training home.
3. Confirm the displayed street address.
4. Explain that a map tap must identify the actual visit location, not a convenient nearby point.

Pass condition: the selected address matches the practice target.

### 4. Log the outcome

Practice Not Home first:

1. Choose **Not Home**.
2. Add a short synthetic note such as `Onboarding practice — no customer data`.
3. Tap **Log Visit** once.
4. Wait for **Visit logged**.
5. Open **Visits** or refresh the field view and confirm the record remains.

Pass condition: exactly one visit persists with the participant’s attribution.

### 5. Practice follow-up

Using another synthetic home:

1. Choose **Callback** or **Book**.
2. Set an agreed test date and time.
3. For Book, choose the participant, an authorized closer, or **Manager**.
4. Save once and wait for confirmation.
5. Open **Calendar**.
6. Confirm the date, time, address, and owner.

Pass condition: the Calendar item matches the saved visit and has the intended owner or visible manager-assignment exception.

### 6. Practice interrupted connectivity

1. Start a synthetic visit form.
2. Enter an outcome and note.
3. Temporarily place the device offline.
4. Confirm Pulsia Field says the draft remains on the device.
5. Do not claim the visit is saved.
6. Reconnect and submit the same draft once.
7. Confirm exactly one server record exists.

Pass condition: the participant understands the difference between a local draft and a saved visit and does not create a duplicate.

## Manager practice

The manager demonstrates:

1. opening the correct campaign;
2. confirming Shared Pool or Exclusive Zones;
3. confirming the participant in Team;
4. assigning a zone when required;
5. seeing the participant’s saved practice visit;
6. seeing a booked visit waiting for closer assignment;
7. assigning the closer in Calendar;
8. confirming the closer can read the brief;
9. reviewing attribution and follow-up;
10. pausing work or access if a stop condition occurs.

Pass condition: the manager can clear the entire rep-to-closer loop without a technical operator.

## Closer practice

The closer demonstrates:

1. opening Calendar;
2. finding the assigned appointment;
3. reading the setter’s brief;
4. opening the return-visit workflow;
5. recording a synthetic outcome and follow-up;
6. confirming both setter and closer attribution remain visible.

Pass condition: the return visit persists and the original setter attribution is not overwritten.

## Consent and notes rules

- Do not record a conversation unless the occupant explicitly consents.
- Voice is optional; text notes are always an acceptable fallback.
- Do not use customer audio during synthetic onboarding.
- Record facts, not assumptions.
- Confirm the address before saving.
- Do not place secrets, passwords, payment details, government identifiers, or unrelated private information in notes.
- If unsure what may be stored, stop and ask the manager.

## Stop conditions

Stop field work and contact the manager when:

- the wrong identity, role, campaign, zone, or address appears;
- another team’s information appears;
- a visit disappears after refresh;
- more than one record appears for a single submission;
- an appointment has the wrong time or owner;
- GPS points to an implausible area and the correct location cannot be verified manually;
- the device cannot reconnect and save before the shift closes;
- recording consent is unclear;
- the app reports an authorization or server error that prevents accurate logging.

The manager records the issue and decides whether the participant may continue.

## Rep knowledge check

The rep answers these aloud:

1. Where do you begin a shift? **Field.**
2. What do you check before logging? **Identity, campaign, actual home/address, and outcome.**
3. What does GPS decide? **The closest approved campaign area; the rep still verifies the home.**
4. Is an offline draft saved to the server? **No.**
5. How do you prevent a duplicate after reconnecting? **Continue the same draft and submit once.**
6. Where do callbacks and booked visits appear? **Calendar.**
7. What do you choose when the manager should assign the closer? **Manager.**
8. When can you record a customer conversation? **Only after explicit consent.**
9. What proves the visit saved? **The Visit logged confirmation and persisted record after refresh.**
10. What do you do if another team’s data appears? **Stop and contact the manager.**

Pass score: 10/10 after coaching and correction.

## Manager sign-off

Rep/participant: ______________________________

Manager: _____________________________________

Role:  [ ] Rep  [ ] Manager  [ ] Closer

Device/browser: ______________________________

Training campaign: ____________________________

Release commit: _______________________________

Date/time/timezone: ___________________________

Checks:

- [ ] Correct account and role
- [ ] Correct campaign visibility
- [ ] Location flow passed
- [ ] Manual location fallback passed
- [ ] Synthetic visit persisted after refresh
- [ ] Callback or appointment appeared in Calendar
- [ ] Closer assignment or manager exception worked
- [ ] Interrupted-connectivity drill produced no duplicate
- [ ] Consent and notes rules understood
- [ ] Stop conditions read back correctly
- [ ] In-app `/training` checklist completed on field device

Disposition:

- [ ] Ready for the specifically approved campaign
- [ ] Coaching required before field access
- [ ] Technical issue blocks field access

Notes/support ticket: _________________________________________________

Manager signature: __________________________  Date: _________________

## First live shift follow-up

At the end of the participant’s first approved shift, the manager reviews:

- visit count and timestamps;
- address accuracy;
- outcomes and notes;
- callbacks and booked appointments;
- unassigned closer exceptions;
- duplicate or missing records;
- participant questions and coaching needs.

The manager records whether the participant remains cleared for independent Pulsia Field use.
