# Data Router V1 pull request

## Status

Use exactly one: `Ready`, `Building`, `Blocked`, `Verified`, or `PR ready`.

## Slice identity

- Outcome:
- Non-goals:
- Owner:
- Worktree:
- Head branch / full SHA:
- Base branch / full base SHA:
- Isolated test database/environment, or `none`:
- Acceptance-contract impact: `none` or linked owner approval

## Changed files

List every changed file and its purpose.

## Overlap and preservation

- Other active worktrees/branches reviewed:
- Prohibited or overlapping files left untouched:
- Unrelated dirty/untracked files preserved:

## Source and rights evidence

For every used source, link the reviewed registry row and evidence for license tier, verified date, allowed serving model, geography/use notes, provenance display name, storage/derived/display/export rights, and unresolved gates.

- Sources used:
- Rights evidence:
- Field-population probe evidence:
- Unavailable/unknown fields:

## V1 guardrails

- [ ] No permit ingestion or permit-derived scoring.
- [ ] No solar or third-party propensity scoring.
- [ ] No DeKalb suppressor wiring.
- [ ] No raw vendor records or owner-plus-phone exports.
- [ ] Unresolved-license data fails closed in customer-facing paths.
- [ ] Provenance/lineage and customer-safe source badges are preserved.
- [ ] Region/vertical selection is deterministic and test-covered.
- [ ] Phone serving remains disabled unless written license, DNC/TCPA, QA, and owner acceptance evidence are all linked.

## Verification

Include exact commands and real results.

- Focused tests:
- Typecheck/build:
- Isolated database evidence and cleanup:
- `git diff --check`:
- Browser/API evidence where applicable:

## Risks and rollback

- Remaining risks/blockers:
- Rollback effect:
- Deployment state: `not deployed` unless separately release-approved
- Production/customer data used: `no` unless separately approved and documented

## Handoff

- Decision/access still required:
- Next owner:
- Exact next action:
- John V1 boundary acceptance: pending / linked
