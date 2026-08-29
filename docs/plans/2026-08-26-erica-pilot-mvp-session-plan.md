# Erica Pilot MVP — Sequenced Session Plan

Date: 2026-08-26
Owner: JB
Status: Proposed sequence; each session requires its own authorization before execution
Program source of truth: `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
Current verified state: `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md` (S50 complete, connector isolated-test-only)

## Locked MVP definition (agreed 2026-08-26)

Erica-only, read-only, manager-first, pull-based:

- Connector enabled for exactly one Route Blitzer workspace/team (Erica's), over approved HTTPS.
- Owner + managers get Command, per-rep numbers reports, and decision briefs on real data.
- Reps capture their numbers in Route Blitzer (visits, outcomes, appointments) and consume nothing in MindVault at pilot stage. Rep-facing "My Field Day" is the first fast-follow.
- No writes to Route Blitzer, no recurring worker, no persistence layer, no autonomous actions.
- Full membership mapping (all reps included) is built during the pilot prep so rep access later becomes a handler change, not a retrofit.

## Gate inventory this plan closes

From `s50-security-privacy-owner-review.md` (as amended by the 2026-08-24 remediation):

| Finding | Gate | Closed by |
|---|---|---|
| S50-OWN-001 | Exact live Erica workspace/team/member mapping + field allowlist approved | S51 + owner decision |
| S50-DATA-001 | Prove live window stays below collection bounds (500/collection, 15-day) or build continuation | S51 evidence; S53 only if needed |
| S50-SEC-003 | Owner-managed secret lifecycle: issuance, storage, rotation, revocation, compromise response | S52 |
| S50-OPS-001 | Live-source deployed topology QA + rollback drill under the live mapping | S54 |
| Production ops | Audit retention/access/incident ownership; edge rate-limit/alert behavior | S52 (runbook) + S54 (verification) |
| Pilot activation | Separate owner authorization to enable the live connector | S54 start |

Already remediated and re-tested (no session needed): S50-SEC-001, S50-SEC-002 (in-process), S50-PRIV-001 (table + write path), S50-PRIV-002, S50-OPS-002 (lint), disabled/synthetic isolated deployment QA.

## Session sequence

### S51 — Live Erica source assessment, mapping proposal, rep login audit  (read-only)

Purpose: produce everything the owner must approve, from the real live source, without changing anything.

1. Volume evidence (closes S50-DATA-001 analysis):
   - Read-only queries against the live Route Blitzer database (unix-socket instance, `sudo -u root psql route_blitzer`; never the old Clerk-era 5432 instance).
   - Count visits, appointments, deals, job stages per collection for recent 15-day windows; report the margin against the 500-per-collection bound.
   - Project headroom at 2x and 5x Erica team growth; recommend accept-vs-build for continuation.
2. Exact mapping proposal (feeds S50-OWN-001):
   - Enumerate the real Erica workspace, team, and every membership incl. reps with role and status (active/paused/deactivated).
   - Confirm which live hostname serves Erica (`route-erica.trustmvs.com` vs `route-blitzer.trustmvs.com`) and record it as the proposed approved source host.
   - Produce the proposed one-workspace/one-team mapping JSON: every `membership:<id>` ↔ MindVault company/member identity, incl. reps (mapping only; reps get no access at pilot).
3. Rep login readiness audit:
   - Read-only check of every member account: active status, hash format (scrypt vs stale bcrypt), last login.
   - Output the list of accounts needing password reset or activation, plus a proposed standard "activate RB account" step for new-rep onboarding.
4. Field allowlist review: confirm the frozen v1 excluded-fields contract matches what Erica's pilot needs (nothing more, nothing less).

Deliverables: `docs/field-sales-os/s51-live-erica-mapping-and-volume-assessment.md`; proposed mapping JSON; login readiness list; updated handoff.

Boundaries: strictly read-only on both databases; no code changes; no credential issuance; no configuration changes.

Owner decision at close: approve exact mapping + allowlist + source host (S50-OWN-001), and accept the volume verdict (proceed without continuation, or schedule S53).

### S52 — Secret lifecycle and production operations runbook  (build/docs only, no live secrets)

Purpose: make the operational controls owner-executable before any live credential exists.

1. Credential lifecycle (S50-SEC-003):
   - Generation procedure (high-entropy bearer, SHA-256 hash into Route Blitzer integration config; raw value never in a repo, log, or report).
   - Approved storage location for the raw secret (owner-chosen secret store).
   - Rotation with old/new overlap; revocation; expiry; suspected-compromise response; recovery.
2. Audit operations:
   - Retention period, access control, rotation/export of `mindvault_connector_access_events`; incident-response ownership.
3. Edge topology:
   - Review (read-only) the approved proxy/tunnel configuration for rate limiting, logging of bodies/headers, and alert routing to the owner.
   - Confirm in-process limiter defaults (60/min, 4 concurrent) are appropriate for the pilot or propose adjusted values.
4. Deploy topology decision (owner): pilot on the existing authenticated preview host vs an isolated pilot host. Record the choice and its DNS/proxy implications.

Deliverables: `docs/field-sales-os/s52-pilot-operations-runbook.md`; any small helper scripts with tests; updated handoff.

Boundaries: no live credential issued; no live service, DNS, or tunnel changed; docs and tooling only.

### S53 — Continuation support  (CONDITIONAL — run only if S51 says volume can exceed bounds)

Run only if the S51 projection shows a plausible collection overflow at approved growth, or if S54 monitoring later approaches a bound.

- Design cursor/continuation or window-splitting as contract `route_blitzer_field_sales.v1.1` (additive only).
- Producer (Route Blitzer) + strict consumer (MindVault) + updated shared golden fixture + failure injection (cursor replay, gap, overlap, truncation).
- Full disposable E2E re-run.
- If S51 evidence shows ample headroom, skip this session and record the skip in the handoff.

### S54 — Pilot deployment and live QA  (requires S51 approval + S52 runbook + explicit owner authorization)

Purpose: the only session that changes live state.

1. Pre-flight: record both repos' git state; confirm kill switch off; confirm rollback procedure in hand.
2. Activate:
   - Owner issues the production credential per the S52 runbook; raw value enters only the approved secret store and Route Blitzer hash config.
   - Configure Route Blitzer integration JSON with the approved live mapping and rate limits; configure MindVault connector env (approved HTTPS source URL, mapping, flag on) for Erica's tenant only.
   - Deploy to the topology chosen in S52.
3. Live QA (S50-OPS-001):
   - Real owner/manager browser session: Command, reports, decision briefs render real Erica data with correct source states.
   - Representative login attempt: 403, zero briefs, no fixture fallback.
   - Source links resolve only to the approved host; `no-store` verified at the proxy; browser storage/screenshots clean; audit rows written and read back.
   - Volume spot-check: live snapshot completeness=complete within bounds.
4. Rollback drill: kill switch off → verify visible unavailable state and read-back → re-enable → verify recovery. Record timing.

Deliverables: `docs/field-sales-os/s54-pilot-deployment-report.md`; updated handoff; owner acceptance record.

Stop conditions: any cross-tenant exposure, sensitive-field leak, audit write failure, or unexplained partial snapshot → immediate kill switch, document, end session.

### S55 — Pilot monitoring and stabilization  (1–2 weeks, may run as one or two sessions)

- Monitor: manager pull cadence, data-as-of freshness, rate-limit hits, rejected/partial counts, audit growth.
- Close S50-DATA-001 with production volume evidence.
- Bounded defect fixes only; anything structural becomes a new phased plan.
- Owner pilot-acceptance review at the end → authorizes widening.

### S56+ — Rep fast-follow: "My Field Day"  (post-pilot build phase)

- Rep role handler: own scoreboard (doors, conversations, bookings, booking rate), own appointments/follow-ups, visit debrief references; mobile-first.
- RBAC tests: rep sees only own facts; no team funnel, no briefs, no cross-rep records. Managers who knock get manager views + own rep view.
- No new connector scope: same team pull, handler-side per-rep filtering via the membership mapping built in S51.
- After S56 the next increments follow the standing roadmap: training/governed knowledge (S26 arc), data-spine persistence, installer adapters, Finance bridge.

## Cross-session protocol (unchanged)

- One bounded phase per fresh Hermes session; `/goal` inside it only; stay under the ~150–180K token comfort ceiling.
- Record both repositories' `git status`/HEAD before edits; preserve dirty trees; no pull/reset/rebase/commit/push unless separately authorized.
- Never print or store secrets; synthetic identities in tests; disposable databases only, verified dropped.
- Each session ends by updating `FIELD-SALES-OS-HANDOFF.md` and generating the next session prompt from verified state.

## Decision points for JB

1. After S51: approve exact mapping, source host, allowlist, and the volume verdict.
2. During S52: choose pilot topology (preview host vs isolated host); approve retention period and secret storage.
3. Before S54: explicit pilot activation authorization.
4. After S55: pilot acceptance and authorization for rep fast-follow.

## Track numbering (added 2026-08-27)

Two parallel tracks share the SESSION-PROMPTS folder:

- S51–S56: Field Sales OS pilot track (this plan). Numbers reserved as written above.
- S57–S59: buffer for pilot-track addenda.
- S60+: Route Blitzer app-UX track (map quality, mobile interaction, field capture). Independent of the connector/pilot gates; runs in parallel with no live-state authority.

The pilot region is NOT yet determined. No session may assume a specific pilot region (Altoona, Toledo, or otherwise); existing regional datasets are test fixtures only. Region selection is a separate owner decision, ideally informed by S51 evidence.

## Pilot-era backlog (region-agnostic)

Homeowner/property data enrichment in Route Blitzer — decided 2026-08-27 to add "at some point during pilot":

- Purpose: give reps/manager richer per-home context (owner name where legally available, roof/parcel attributes, building facts) inside Route Blitzer.
- Source: TBD once the pilot region is determined. Candidates identified: county/municipal GIS open data (e.g., PA counties via PASDA), Regrid parcel API (paid, per-county or nationwide).
- Hard boundary: homeowner data lives in Route Blitzer only. The frozen connector contract (`route_blitzer_field_sales.v1`) explicitly excludes homeowner contact data from MindVault sync; enrichment changes nothing on the MindVault side.
- Sequencing: after pilot activation (S54+) and after the pilot region decision; needs its own data-licensing and privacy review before import.
