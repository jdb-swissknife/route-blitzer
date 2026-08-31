# Session 51 Prompt — Live Erica Source Assessment, Mapping Proposal, and Rep Login Audit (Read-Only)

Use this prompt after JB's 2026-08-26 agreement on the Erica-pilot MVP definition:

- Erica-only, read-only, manager-first, pull-based connector activation;
- owner + managers consume Command, per-rep numbers reports, and decision briefs;
- reps capture their numbers in Route Blitzer and consume nothing in MindVault at pilot stage;
- full membership mapping including reps is prepared now so later rep access is a handler change, not a retrofit.

This session produces the owner-approval inputs for gates S50-OWN-001 and S50-DATA-001. It authorizes no pilot activation, no live credential, no configuration change, and no code change.

---

You are continuing the Field Sales OS build after S50 (isolated synthetic acceptance, conditional pass, remediation complete).

## Mission

Assess the real live Erica Route Blitzer source and produce, without changing anything:

```text
live volume evidence against connector collection bounds
  → exact proposed workspace/team/membership mapping (including reps)
  → confirmed approved source hostname
  → rep login readiness audit
  → field allowlist confirmation
  → owner decision packet
```

This is a read-only live-source assessment and mapping-proposal phase.

It is not:

- enabling the connector against live Route Blitzer or MindVault;
- issuing any credential;
- changing any account, password, configuration, DNS, tunnel, or service;
- modifying either repository's code;
- a rep-facing MindVault surface or RBAC change;
- continuation/pagination implementation;
- an Erica pilot activation.

## Authoritative documents

Read before starting:

- `/root/projects/route-blitzer/docs/plans/2026-08-26-erica-pilot-mvp-session-plan.md` — the sequenced plan this session belongs to
- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s50-security-privacy-owner-review.md` — gates S50-OWN-001 and S50-DATA-001
- `/root/projects/route-blitzer/docs/field-sales-os/s50-security-privacy-remediation.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s50-connector-contract-v1.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s32-erica-pilot-config.md`

Inspect actual live source before writing the proposal. Do not rely on stale assumptions.

## Verified starting state

- S50 acceptance, remediation, and isolated deployment QA all passed (see handoff).
- Connector remains disabled outside disposable tests; all connector env vars unset.
- No live Erica mapping has been approved (S50-OWN-001 open).
- The 500-per-collection / 15-day-window bounds stand with no continuation implementation (S50-DATA-001 open).

## Mandatory repository and system safety

1. Record `git status --short --branch` and HEAD in both repositories before any action; make no edits, commits, pushes, pulls, resets, rebases, or branch switches.
2. Live database access is READ-ONLY. Prefer `SELECT`, `COUNT`, and catalog views. If any statement would write, stop and note it instead of running it.
3. Route Blitzer live database: use the unix-socket instance via `sudo -u root psql route_blitzer` (new local-auth integer-id schema). Never query the old Clerk-era instance at `127.0.0.1:5432` for current state.
4. Do not read or print password hashes, credential values, session tokens, or bearer material. The login audit must determine hash FORMAT (e.g. scrypt prefix vs bcrypt) and status only — never dump the hash column values themselves.
5. Do not modify accounts, statuses, or passwords. Accounts needing reset are reported, not fixed in this session.
6. Do not change DNS, tunnels, stable hostnames, `/opt/mindvault`, live services, or any production/shared configuration.
7. Preserve all unrelated tracked and untracked work in both repositories.

## Workstream A — volume evidence against connector bounds (S50-DATA-001 analysis)

Using read-only queries on the live Route Blitzer database:

1. For the most recent four complete 15-day windows, count per collection the facts the connector would return: visit facts, appointment/attribution facts, campaign facts, deal facts, job-stage facts, and member facts.
2. Report each window's maximum collection count against the 500-per-collection bound, with explicit margin.
3. Identify collection-level seasonality or spikes (e.g. campaign launches, blitz days) that could push any collection near the bound.
4. Project volumes at 2x and 5x the current active membership count, assuming per-rep activity rates stay at the observed average.
5. Verdict, with numbers: (a) proceed without continuation — every projected collection stays below bound with ≥2x safety margin; or (b) schedule continuation — any projection can plausibly reach the bound. State the recommendation explicitly.

## Workstream B — exact mapping proposal (S50-OWN-001 input)

1. Enumerate the real Erica workspace(s) and team(s): IDs, names, and which one is the intended pilot scope. If more than one candidate exists, list them and identify the recommended single scope; do not merge.
2. Enumerate every team membership with: membership ID (the canonical `membership:<id>`), linked user ID (metadata only), display role (leader/manager/rep), and status (active/paused/deactivated). Include reps explicitly.
3. Confirm from live configuration and deployment records which hostname actually serves Erica's team today (`route-erica.trustmvs.com` vs `route-blitzer.trustmvs.com`). Record the evidence, and name it the proposed approved source host.
4. Produce the proposed integration mapping JSON (the artifact the owner will approve):
   - exactly one workspace, one team;
   - every active membership listed, reps included, each with role and status;
   - paused/deactivated memberships explicitly excluded with reason;
   - MindVault company/member correspondence for each person who will hold owner/admin/manager access in the pilot;
   - `user:<id>` references present only as metadata, never as authorization identity.
5. Note explicitly: mapping reps now grants them nothing. Rep access remains handler-gated (403) until a separately authorized rep phase.

## Workstream C — rep login readiness audit

For every user linked to an active membership on the Erica team:

1. Report account status, hash format classification (current scrypt vs stale bcrypt/other), and last-login timestamp where available.
2. Classify each account: ready / needs password reset / needs activation / inactive.
3. Produce the list to remediate before pilot launch, and a proposed standard "activate Route Blitzer account" onboarding step for new reps (to be executed in a later authorized session, not this one).

## Workstream D — field allowlist confirmation

1. Re-read the frozen v1 contract's field set and `excluded_fields`.
2. Confirm the per-rep numbers managers need (doors, conversations, bookings, booking rate, closed-won, revenue per member per period) are all derivable from permitted fields in the normalized read model (`RepPeriodDimension`).
3. Confirm nothing Erica's manager-first pilot requires is inside the excluded set; if a genuine gap exists, report it as a finding — do not expand the contract in this session.

## Required deliverables

Create:

- `/root/projects/route-blitzer/docs/field-sales-os/s51-live-erica-mapping-and-volume-assessment.md` containing:
  - exact queries used and their results (counts only; no personal contact data, no credentials, no hash values);
  - volume tables per window with margins and 2x/5x projections;
  - the continuation verdict with recommendation;
  - the exact proposed mapping JSON block;
  - confirmed source hostname with evidence;
  - rep login readiness table and remediation list;
  - field allowlist confirmation;
  - explicit list of owner decisions requested;
- updated `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md` (S51 results; next phase = S52 runbook pending owner mapping approval).

## Verification requirements

- Every number in the report must come from an executed query; no estimates presented as measurements.
- Include the actual query text so results are reproducible.
- Record the read-only nature of every action taken (statement classes used).
- Confirm at session end: both repositories unchanged (`git status` identical to start), no account/config/DNS/tunnel changes, connector still disabled.

## Hard boundaries

Do not:

- write to any database, reset any password, or activate any account;
- print or store any hash value, credential, token, or contact detail;
- enable the connector, issue a secret, or change any environment variable;
- modify code, commit, push, or alter deployment topology;
- present synthetic or projected numbers as live measurements.

## Owner decisions requested at close

1. Approve the exact one-workspace/one-team mapping and membership list (S50-OWN-001).
2. Approve the source hostname.
3. Accept the volume verdict: proceed without continuation, or schedule S53 first.
4. Confirm rep mapping inclusion as prepare-only (no access change).
