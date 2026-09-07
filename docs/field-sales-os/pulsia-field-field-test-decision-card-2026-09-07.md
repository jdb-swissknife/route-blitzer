# Pulsia Field — field-test decision card

Date prepared: 2026-09-07
Readiness issue: https://github.com/jdb-swissknife/route-blitzer/issues/22
Rehearsal package: https://github.com/jdb-swissknife/route-blitzer/issues/30
Default decision: NO-GO

This card must be completed for each environment and each geography. Blank fields and unchecked required gates mean NO-GO. The Savannah-region and Augusta-region campaigns are intended to operate simultaneously only after each has its own fully approved card; neither campaign is approved by this template.

## Decision identity

- Decision timestamp: ____________________
- Decision owner: John Bird
- Controller: ____________________
- Preferred environment label/URL: `pulsia-field-test` or `____________________-field-test` (exact hostname/target still approval-gated)
- Deployed commit: ____________________
- Release/change identifier: ____________________
- Geography: [ ] Savannah area  [ ] Augusta area
- Exact boundary approval reference: ____________________
- Sanitized manifest identifier: ____________________
- Approved aggregate address count: ____________________
- Input checksum reference: ____________________
- Rights/provenance evidence reference: ____________________

## Participants

- Manager-capable participants: John Bird; Erica Torres; Julian Rodriguez
- Rep participant: Ilia Kaz (`rep`; no manager capability)
- Setter-capable participants: John Bird; Erica Torres; Julian Rodriguez; Ilia Kaz
- Closer-capable participants: John Bird; Erica Torres; Julian Rodriguez; Ilia Kaz
- Participant-scope approval: Speko session `736768d1-c884-410f-9d02-41ecf7e98c29`
- Technical observer: ____________________
- Support contact and channel: ____________________
- Target date window: 2026-09-07 through 2026-10-07, `America/New_York`
- Exact daily start time/shift duration: ____________________

## Required evidence

### Product and isolation

- [ ] PR #23 / `351e5d8d8e1c3dc6b133badcf632832b974c8537` included
- [ ] PR #25 / `98194a90212d3de127cd4925e5d7f2d28cc6c6fb` included
- [ ] PR #27 / `cf08ceb120ddcc33e538cae3036f59c34354206c` included
- [ ] PR #29 / `2ceac38fc28ba5913ea0a0b02a9cc2fa9889151d` included
- [ ] Explicit HomeRun workspace/team and participant memberships verified
- [ ] Foreign-team denial probes passed
- [ ] Manager unassigned-closer alert reached only the intended team
- [ ] John Bird, Erica Torres, and Julian Rodriguez proved manager, setter, and closer actions in their own team
- [ ] Ilia Kaz proved setter and closer actions as `rep` and received manager denial
- [ ] Paused/deactivated membership, invite/redeem, login, session invalidation, and logout checks passed

### Data and rights

- [ ] Exact boundary approved
- [ ] Exact addresses approved outside Git
- [ ] Source provenance documented
- [ ] Legal/contractual field-use rights confirmed
- [ ] Suppression/do-not-contact handling confirmed
- [ ] Sanitized manifest says no raw customer rows included
- [ ] Aggregate counts and checksums match
- [ ] Out-of-boundary record count is zero

### Operations

- [ ] Intended environment and database target confirmed
- [ ] Backup-health PASS recorded when production-impacting change is contemplated
- [ ] Restore/rollback path demonstrated
- [ ] Health and monitoring checks passed
- [ ] iOS/Safari rehearsal passed
- [ ] Android/Chrome rehearsal passed
- [ ] Location permission and map/locate behavior passed
- [ ] Synthetic/self-authored tester voice-note consent and no-recording fallback passed
- [ ] No homeowner, prospect, customer, or other third-party conversation was recorded
- [ ] Voice upload and playback passed
- [ ] Manager → setter → closer → return-visit → attribution loop passed

## Rollback card

- Rollback owner: ____________________
- Campaign pause procedure: ____________________
- Write-stop procedure: ____________________
- Application rollback command/reference: ____________________
- Database restore command/reference: ____________________
- Access revocation procedure: ____________________
- Verification probes after rollback: ____________________
- Maximum tolerated recovery time: ____________________

If these are not written and tested for the intended environment, the decision remains NO-GO.

## Bounded release limits

- Maximum active pilot campaigns: 2 total—one Savannah-region and one Augusta-region campaign
- Maximum approved records: no arbitrary numeric cap; exactly the boundary-approved, rights-cleared, minimized, counted, and checksummed records in the applicable approved manifest
- Maximum concurrent participants: 4—John Bird, Erica Torres, Julian Rodriguez, and Ilia Kaz
- Target test duration: 2026-09-07 through 2026-10-07; exact daily time/shift duration remains unapproved
- Stop authority: John Bird and ____________________
- Each geography requires its own decision and may operate simultaneously only after both are GO: [ ] acknowledged

## Exceptions

List every known warning, waived check, or deviation. “None” must be explicit.

____________________________________________________________________

____________________________________________________________________

A waiver cannot override tenant isolation, data rights, consent, boundary, backup/rollback, or explicit approval requirements.

## Decision

Choose exactly one:

- [ ] NO-GO — do not deploy, load, activate, or communicate release
- [ ] PHASE A GO — synthetic controlled rehearsal only
- [ ] SAVANNAH BOUNDED GO — exact approved scope above only
- [ ] AUGUSTA BOUNDED GO — exact approved scope above only
- [ ] ROLLBACK

Decision statement, read back aloud:

____________________________________________________________________

Approver signature/name: ____________________

Controller repeat-back: ____________________

Recorded call/session or written approval reference: ____________________

## Post-run closeout

- [ ] End timestamp recorded
- [ ] Pass/fail and incidents recorded
- [ ] Synthetic/test residue removed and read back
- [ ] Access and campaign state verified
- [ ] Sanitized evidence linked to issue #22
- [ ] John called with the result
- [ ] Next action explicitly approved or work paused

Final closeout disposition: ____________________
