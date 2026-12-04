# Two-VPS Hermes / Pulsia development sync protocol

Date: 2026-09-07
Participants: primary Hunter VPS + private Hunter-JB clone VPS

## Goal
Allow both Hermes instances to work on Pulsia and related Route Blitzer work without
split-brain Telegram behavior, overwritten files, stale context, or unreviewed
production changes.

## System boundaries

### GitHub is the code/document authority
Use the authenticated repository remote for shared source:
`https://github.com/jdb-swissknife/route-blitzer.git`

Shared through Git:
- application code
- migrations and schemas
- tests
- product plans and decision records
- handoff/context files
- non-sensitive fixtures

Not shared through Git:
- `.env` files and API keys
- owner/Speko profiles
- customer PII, raw phone append files, bills, SSNs
- customer recordings unless explicitly approved and scrubbed
- local runtime state, Telegram state, caches, databases, invite URLs

### Each VPS owns its own working tree
Never point both instances at the same filesystem directory or use blind rsync.
Each VPS must have its own clone and its own branch/worktree.

Recommended branch names:
- `vps-primary/<topic>` for this VPS
- `vps-clone/<topic>` for the private clone

Use one branch per coherent change. Keep commits narrow and descriptive.

## Operating protocol

### Before starting work
1. `git status --short --branch`
2. `git fetch origin --prune`
3. Inspect `git log --oneline --decorate -10` and the relevant decision/handoff files.
4. Create or switch to a topic branch from the current approved base; do not edit
   another agent's branch.
5. Record the task, owner, branch, base commit, and expected files in the coordination
   ledger (template below).

### While working
- Treat the latest committed decision docs as authoritative.
- Do not rewrite or delete another agent's changes.
- Do not use `git reset --hard`, `git clean`, force-push, or broad automated formatting.
- Keep secrets and sensitive customer data local.
- If scope changes, stop and record the question; use the private direct chat with JB
  or the proactive call path for an urgent approval.
- Use OB1 for durable decisions and cross-session context, but include the repository
  path and commit SHA in the note. OB1 is not the source of truth for code.

### Before handoff
1. Run focused tests and any relevant build/typecheck.
2. Check `git diff --check` and `git status --short`.
3. Commit only the intended files on the topic branch.
4. Push the topic branch only when authorized.
5. Report the exact commit SHA, changed files, tests, remaining risks, and next action.
6. Update the coordination ledger.

### Integrating work
The primary owner integrates through a reviewed fast-forward/rebase/PR workflow.
Never have both VPSes push directly to `main` concurrently.

Preferred sequence:
1. Clone agent pushes `vps-clone/<topic>`.
2. Primary fetches it and reviews the diff.
3. Primary runs tests locally against the fetched commit.
4. Primary merges or cherry-picks only the approved commit(s).
5. Primary pushes the integrated result.
6. Clone fetches and fast-forwards its base before beginning the next task.

If the GitHub repo is private, authenticate Git on each VPS independently. Do not put
a GitHub token into a prompt, Telegram message, committed file, or shared config.

## Pulsia coordination rule
Pulsia Launch Room work may be developed by both VPSes, but every task must state:
- Pulsia component / slice
- local worktree path
- database target (isolated staging/dev only)
- tunnel or public URL, if any
- branch and base commit
- whether the task changes the acceptance contract

The Pulsia pilot context currently says technical readiness was verified for Slice A,
while Erica's durable Launch Room response remains a customer-acceptance dependency.
Never consume the protected Erica invite during testing; never expose its local file.
If the clone does not have the Pulsia worktree, it must locate/clone it rather than
assuming `/root/business/pulsia-launch-room-slice-a` exists on every VPS.

Route Blitzer Data Router V1 is a separate scope of record. Keep it in its own commits
and do not accidentally mix permit/scoring V2 work into V1.

## Durable context synchronization
Use three layers:

1. Git decision/context docs — exact technical/product truth.
2. OB1 notes — decisions, blockers, and handoff summaries containing repo+SHA.
3. Direct JB coordination — private Telegram or voice for approvals/urgent blockers.

Do not rely on either agent's local conversation history as shared state.
Do not duplicate large files into OB1. Store the artifact in the repo/local approved
storage and put its path, checksum when useful, and commit SHA in the OB1 note.

## Coordination ledger template
Create/update a small tracked file at:
`docs/coordination/two-vps-workboard.md`

Suggested entry:

```text
Task: <one narrow task>
Product: Pulsia | Route Blitzer | shared
Owner: primary | clone
Branch: <branch>
Base commit: <sha>
Worktree: <absolute path>
Status: active | review | blocked | integrated
Files/surfaces: <paths>
Tests: <commands + result>
Approval needed: yes/no — <one sentence>
Last updated: <UTC timestamp>
Next handoff: <exact action>
```

Keep the ledger factual and short. If both agents need to edit it frequently, prefer
one owner at a time or separate per-agent entries to avoid merge conflicts.

## Recommended first sync
The clone should:
1. Read `docs/handoffs/2026-09-07-route-blitzer-data-router-v1-clone-context.md`.
2. Fetch the latest authenticated `origin`.
3. Confirm its local repo path and branch without changing the primary working tree.
4. Report its Pulsia worktree/branch/base SHA and any uncommitted work.
5. Choose one narrow task; do not begin parallel edits to the same files.
6. Send back a commit-level handoff before the primary integrates anything.
