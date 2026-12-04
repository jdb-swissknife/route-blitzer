# Data Router V1 — acceptance and source-rights checklist

Date: 2026-09-07
Status: `Blocked`
Controlling contract: `/root/business/planning/pulsia-homerun-48-hour-launch-contract-2026-09-07.md`
Approved branch base: `676f83b4bf1c2441262d840ccb7c578bd644f6c2`

This checklist converts the current Data Router V1 acceptance contract into reviewable PR evidence. It does not declare V1 complete and does not gate a separately approved current-state Pulsia Field test.

## Baseline and authority evidence

- [x] Four-file clone-context handoff verified at source commit `4a3ea2687a170faee766a15ec9d0d9438c09f457`.
- [x] Four authoritative plan/audit documents verified at source commit `b19b00c2cdd141acf6f979921ec0660cc840ebec`.
- [x] Both source commits have direct parent `676f83b4bf1c2441262d840ccb7c578bd644f6c2`.
- [x] Dedicated worktree and branch created from that approved base.
- [ ] Historical source-of-record commit `81885110ba890102de92ecd34cd3da001c1b24c8`, named inside the handoff documents, is available from GitHub. It is currently unavailable and must not be treated as verified repository evidence.
- [ ] The source registry contains the claimed V1 rows S56-S62. The integrated registry currently has no S56-S62 rows.
- [ ] `docs/plans/2026-09-05-license-verification-memo.md` is present and reviewed. It is currently absent.
- [ ] Non-sensitive validation artifacts referenced by the plan are present and checksum-verifiable. `data/datazapp-validation/` is currently absent.

Controlling-contract resolution: older documents discuss loading phone data, a solar score, and treating single-customer Datazapp use as allowed. The amended 2026-09-07 launch contract is newer and controlling: Data Router V1 proceeds separately and does not gate the current-state field test; solar/third-party propensity is outside V1; and phone serving remains unavailable until written license, DNC/TCPA controls, QA evidence, and John acceptance are present.

## Slice identity

Every Data Router PR must state:

- [ ] repository and GitHub URL
- [ ] dedicated worktree
- [ ] head branch
- [ ] base branch and full base SHA
- [ ] owner
- [ ] isolated synthetic test database/environment, or `none` for docs-only work
- [ ] exact changed files
- [ ] prohibited and overlapping files confirmed untouched
- [ ] accepted-contract impact: `none` or linked owner approval
- [ ] deployment state; merge does not imply release

## V1 boundary

- [ ] Product is a managed, license-aware campaign-data pipeline, not an open provider marketplace.
- [ ] Input is an approved region/ZIP set and vertical.
- [ ] Property tier serves parcel/address/geometry, owner name, and only source-published property facts.
- [ ] Region-aware source selection is deterministic and license-aware.
- [ ] Customer output is server-owned derived routes, scores, badges, and outcomes.
- [ ] Provenance and customer-safe source badges appear on every served outcome.
- [ ] Phone add-on is optional and unavailable by default.
- [ ] No permit ingestion or permit-derived scoring.
- [ ] No solar or third-party propensity scoring.
- [ ] No DeKalb suppressor wiring.
- [ ] No raw vendor record, raw-record download, or owner-plus-phone export.
- [ ] No broad CRM rewrite, installer state-machine work, or autonomous consequential action.

## Source-rights review — one row per used source

Every source row must contain:

- [ ] source ID and provenance display name
- [ ] provider/public authority and canonical source URL
- [ ] dataset/API version, retrieval date, and checksum or immutable evidence reference where applicable
- [ ] geography, resolution, approved use, and known field limitations
- [ ] license tier/verdict: `GREEN`, `AMBER`, or `RED`
- [ ] rights verification date and reviewer
- [ ] permitted serving model
- [ ] commercial prospecting/targeting right
- [ ] raw storage duration and post-termination retention/deletion obligations
- [ ] derived-feature/score storage and serving rights
- [ ] display, map, badge, and attribution requirements
- [ ] bulk/API limits and raw export/redistribution rights
- [ ] PII classification and required controls
- [ ] model-training permission/prohibition
- [ ] unresolved questions and owner gate
- [ ] written terms/license evidence path or durable reference

Blocking rule: any unresolved right affecting targeting, storage, derivation, customer display/serving, audit retention, deletion, or PII handling keeps that source unavailable to customer-facing paths.

## Public county/property field-population probe

For each candidate public source and approved test geography:

- [ ] probe date/time, endpoint/file version, and exact region/ZIP
- [ ] deterministic query or script reference
- [ ] residential parcel definition and count
- [ ] address population count/rate
- [ ] parcel ID population count/rate
- [ ] geometry and coordinate population count/rate
- [ ] owner-name population count/rate
- [ ] build-year population count/rate
- [ ] homestead/owner-occupied signal population count/rate
- [ ] assessed/market value population count/rate
- [ ] sale date/price population count/rate
- [ ] unavailable fields recorded as `unknown`, never inferred or fabricated
- [ ] sample/aggregate evidence contains no unapproved customer or private data
- [ ] adapter decision and reviewer recorded

## Deterministic source selection

- [ ] Selection inputs are explicit: region/ZIP, vertical, approved use, requested fields, freshness requirement, and serving model.
- [ ] Only rights-approved and field-probed sources are eligible.
- [ ] Tie-break order is documented and deterministic.
- [ ] Unknown/unsupported geography returns an explicit unavailable state, not a silent fallback.
- [ ] Newly approved county onboarding is documented and can complete within one working day.
- [ ] Tests cover eligible winner, rights-blocked source, absent fields, unknown region, stable tie-break, and newly added county.

## Lineage and provenance

- [ ] Internal lineage links source ID/version/retrieval through normalization to derived campaign output.
- [ ] Transform/scoring/config version is retained.
- [ ] Customer-visible outcome carries the approved source badge and freshness state.
- [ ] Stale/unavailable source states remain explicit.
- [ ] Corrections do not erase prior lineage/audit evidence.

## Output guardrails

- [ ] No endpoint, UI, report, file generation, or script can provide raw vendor records to a customer.
- [ ] No owner-plus-phone export path exists.
- [ ] Unresolved-license data is excluded from customer-facing queries and derived outputs.
- [ ] Authorization and tenant/campaign scope are server-owned.
- [ ] Tests prove forbidden raw/export paths fail closed.
- [ ] Manual imports are not represented as live API integrations.

## Optional phone gate

All boxes are mandatory before phone serving can be enabled:

- [ ] written Datazapp rights permit the exact campaign use and serving model
- [ ] approved campaign parcel list only
- [ ] lawful purpose and source linkage recorded
- [ ] DNC/TCPA scrub design, implementation, and evidence attached
- [ ] suppression provenance/version retained
- [ ] match/fill/owner-agreement QA thresholds declared and passed
- [ ] phone data is tenant/campaign scoped and access-controlled
- [ ] no owner-plus-phone export
- [ ] retention/deletion and incident handling documented
- [ ] John’s rights/boundary acceptance linked

If any item is unchecked, phone serving remains disabled.

## Verification evidence

- [ ] focused unit/integration test commands and results attached
- [ ] typecheck/build commands and results attached where applicable
- [ ] isolated synthetic database target and cleanup evidence attached where applicable
- [ ] `git diff --check` passed
- [ ] `git status --short --branch` attached
- [ ] GitHub PR read-back confirms head, base, commit SHA, and exact changed files
- [ ] no production deploy/restart/migration/data mutation occurred without separate approval

## Review and handoff

- [ ] PR description states outcome and non-goals.
- [ ] PR/SHA and exact changed files are recorded.
- [ ] Source/rights evidence and unresolved gates are explicit.
- [ ] Risks and rollback effect are explicit.
- [ ] Deployment state and next owner/action are explicit.
- [ ] John reviewed source/rights evidence and accepted the V1 boundary before status becomes `Accepted`.
