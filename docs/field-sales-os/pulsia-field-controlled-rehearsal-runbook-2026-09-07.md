# Pulsia Field — controlled field-test rehearsal runbook

Date: 2026-09-07
Readiness tracker: https://github.com/jdb-swissknife/route-blitzer/issues/22
Package issue: https://github.com/jdb-swissknife/route-blitzer/issues/30
Product name: Pulsia Field
Repository/code name: Route Blitzer
Current main: `2ceac38fc28ba5913ea0a0b02a9cc2fa9889151d`
Disposition: PREPARED, NOT AUTHORIZED TO RELEASE

## 1. Objective

Run one bounded, observable rehearsal of the current Pulsia Field manager → setter → manager exception → closer → return visit → sale/attribution loop before any Georgia field test.

Data Router V1 is a separate development track. It is not a prerequisite for this current-state workflow rehearsal or a separately approved bounded field test.

## 2. Evidence already merged

| Control | PR | Merge commit | Verified evidence |
| --- | --- | --- | --- |
| Explicit second-team isolation | https://github.com/jdb-swissknife/route-blitzer/pull/23 | `351e5d8d8e1c3dc6b133badcf632832b974c8537` | Focused isolation, full API, builds, and browser gate |
| Integrated first-shift contract and leader alert correction | https://github.com/jdb-swissknife/route-blitzer/pull/25 | `98194a90212d3de127cd4925e5d7f2d28cc6c6fb` | Full API 112/112; same-team leader alert and foreign exclusion |
| Disposable mobile field-map acceptance | https://github.com/jdb-swissknife/route-blitzer/pull/27 | `cf08ceb120ddcc33e538cae3036f59c34354206c` | S64 15/15; S65 mobile 16/16; combined browser gate passed |
| Voice-note consent, playback, and media isolation | https://github.com/jdb-swissknife/route-blitzer/pull/29 | `2ceac38fc28ba5913ea0a0b02a9cc2fa9889151d` | Consent, synthetic recording, upload, playback, foreign 404, DB/file cleanup |

Repository CI is not configured. The linked PRs and audit files contain the local disposable-database evidence.

## 3. Non-negotiable release gates

The rehearsal remains NO-GO until John separately confirms every applicable item:

- exact Savannah-area boundary or ZIP list;
- exact Augusta-area boundary or ZIP list;
- exact address set and aggregate record count;
- source provenance and legal/contractual field-use rights;
- sanitized manifest and checksums, with no raw parcel, owner, address, or phone data committed to Git;
- named HomeRun manager, setter, closer, and support contacts;
- intended environment, URL, deployment commit, and rollback owner;
- backup-health PASS and a demonstrated restore/rollback path before a production-impacting change;
- rehearsal time window and stop authority;
- actual iOS/Safari and representative Android checks;
- recording-consent language approved for the operating context.

Savannah and surrounding area is first. Augusta and surrounding area is second. Minnesota campaign `242`, Tampa campaign `363`, and the completed/mixed Atlanta campaign `312` are prohibited substitutes.

## 4. Roles

Assign names before starting. One person may perform multiple roles only when intentionally validating that supported manager/setter/closer workflow.

| Role | Named person | Responsibility |
| --- | --- | --- |
| Approval owner | John Bird | Final go/no-go and any scope change |
| Rehearsal controller | ______ | Reads steps, records evidence, calls STOP |
| HomeRun manager | ______ | Creates campaign through UI, roster/territory, assigns closer |
| Setter | ______ | Mobile door workflow, note, consented recording, appointment/callback |
| Closer | ______ | Reads handoff, runs return visit, records outcome/sale |
| Technical observer | ______ | Monitors errors/latency and executes approved rollback |

Never use a first-client account as a substitute HomeRun identity.

## 5. Communication protocol

At every tested, PR-ready, release, approval, or continuation junction:

1. Hunter calls John through Speko first.
2. If unanswered, Hunter sends Telegram/text as fallback.
3. Hunter repeats the decision and scope before acting.
4. Ambiguity is not approval.
5. A new request that expands data, deployment, geography, users, or customer communication requires a new approval.

## 6. Preflight — controller reads every line aloud

### Technical

- [ ] Intended commit equals the approved commit.
- [ ] Working tree/deployment artifact provenance is recorded.
- [ ] API and web health checks pass.
- [ ] No unexpected process, port, tunnel, or database target is in use.
- [ ] Database target is the intended modern local-auth database—not the stale Clerk-era twin.
- [ ] Backup-health reports PASS for `gdrive_jb_trustmvs` with owner `jb@trustmvs.com` if the rehearsal involves a production-impacting change.
- [ ] Rollback command and rollback owner are written on the decision card.
- [ ] Monitoring/log window is open and contains no credentials or raw customer records.

### Identity and isolation

- [ ] HomeRun has an explicit workspace and explicit team.
- [ ] Every participant has exactly the intended active membership and campaign role.
- [ ] No HomeRun user inherited the Route Erica/first-client team.
- [ ] A foreign-team account receives 404 or an empty scoped list for campaign, home, visit, appointment, alert, attribution, and media probes.
- [ ] No shared test credentials are placed in Git, chat, screenshots, or the evidence package.

### Data

- [ ] Exact boundary approval is attached.
- [ ] Rights evidence is attached.
- [ ] Sanitized manifest is complete and says `rawCustomerRowsIncluded: false`.
- [ ] Aggregate count and checksums match the approved input outside Git.
- [ ] Addresses outside the approved boundary count as zero.
- [ ] Suppression/do-not-contact handling is confirmed.

### Devices and consent

- [ ] iOS/Safari test device identified and charged.
- [ ] Android/Chrome test device identified and charged.
- [ ] Location and microphone permission prompts are understood.
- [ ] Consent wording is approved and the operator knows recording must remain off without explicit consent.
- [ ] A no-recording fallback is rehearsed.

If any required item is unchecked, stop. Do not create or activate a real campaign.

## 7. Phase A — synthetic rehearsal

Use unmistakably synthetic records in an isolated non-live environment.

1. Manager signs in and reads the displayed workspace, team, and role aloud.
2. Manager confirms only the synthetic rehearsal campaign is visible.
3. Manager reviews Shared Pool and Exclusive Zones controls without changing unrelated campaigns.
4. Setter signs in on iOS/Safari and confirms only permitted synthetic territory is visible.
5. Setter opens the synthetic neighborhood and full-screen field map.
6. Setter verifies pan/zoom is stable, locate works, actions are reachable, and there is no horizontal overflow.
7. Setter opens `Log This Door`.
8. Controller confirms `Record Conversation` is disabled before consent.
9. For a synthetic/private recap only, setter confirms consent and records a short synthetic note with no real person or address.
10. Setter stops recording, selects the agreed synthetic outcome, adds a text note, and submits.
11. Setter refreshes and confirms visit, text note, and audio playback persist.
12. For a booked outcome, setter chooses `manager assigns` and does not silently self-assign unless that is the intended scenario.
13. Manager confirms one unassigned-closer exception appears only to the correct team.
14. Manager assigns the named closer.
15. Closer signs in, opens the appointment, and reads the handoff without verbalizing customer data into evidence recording.
16. Closer runs the return visit and records the agreed synthetic outcome.
17. If testing sale attribution, closer records a synthetic closed-won value explicitly labeled nonfinancial/test.
18. Manager verifies setter attribution, closer attribution, visit history, appointment history, and final outcome.
19. Foreign-team observer repeats denial probes.
20. Controller removes synthetic users/data/files and verifies zero residue.

## 8. Phase B — approved bounded rehearsal

Phase B is separately approved. Do not infer authorization from completion of Phase A.

1. John confirms the exact approved manifest identifier and checksum.
2. Manager creates the Savannah-area campaign through the manager UI. Do not bypass the customer workflow administratively.
3. Manager reads back campaign name, exact region, dates, product scope, roster, and assignment mode.
4. Controller compares campaign preview count and boundary against the approved manifest.
5. Manager activates only after John gives a recorded go decision.
6. Run the same setter/manager/closer loop on the minimum approved records necessary.
7. Do not begin Augusta until Savannah has a documented pass and John separately approves continuation.

## 9. Evidence capture

Capture only:

- timestamp and participant roles;
- environment and deployed commit;
- manifest identifier, aggregate count, and checksums;
- pass/fail for each step;
- scoped HTTP status summaries;
- screenshots with names, addresses, phone numbers, notes, and tokens redacted;
- incident identifiers and rollback timestamps;
- final decision and approver.

Never place raw parcel, owner, address, phone, recording, transcript, cookie, password, API key, or customer note data in GitHub evidence.

## 10. Immediate stop conditions

Call STOP and prevent further writes if:

- any cross-team object, alert, media, or identity becomes visible;
- the displayed workspace/team/role is wrong;
- an unassigned alert reaches a foreign manager or misses the intended manager;
- a visit, note, audio object, appointment, handoff, return visit, or attribution disappears after refresh;
- recording starts without explicit consent;
- an address is outside the approved boundary;
- the device cannot complete the flow reliably;
- unexpected 5xx responses, repeated timeouts, or severe UI lockups occur;
- backup/rollback evidence is missing;
- data rights or source provenance are uncertain;
- any participant requests a pause.

## 11. Rollback

The decision card must contain environment-specific commands before Phase B. At minimum:

1. pause the affected campaign;
2. prevent new field writes;
3. preserve logs and sanitized incident metadata;
4. revoke or deactivate affected HomeRun access if isolation is uncertain;
5. restore the last approved application/database state if authorized;
6. verify health, tenant isolation, and record counts;
7. call John with the repeated rollback result before resuming.

Never invent or improvise production rollback commands during an incident.

## 12. Completion standard

A rehearsal passes only when every required step passes, cleanup/read-back succeeds, no stop condition occurs, and John records GO on the decision card. A technically successful synthetic run does not authorize deployment, data loading, campaign activation, customer communication, or field release.
