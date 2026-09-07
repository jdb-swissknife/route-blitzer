# Two-VPS workboard — Pulsia / Route Blitzer

Purpose: lightweight coordination only. Git commits remain the source of truth.
Do not put secrets, raw phone data, customer PII, recordings, or credentials here.

## Active entries

Task: Handoff baseline / Data Router V1 context
Product: Route Blitzer
Owner: primary Hunter
Branch: main
Base commit: 81885110ba890102de92ecd34cd3da001c1b24c8
Worktree: /root/projects/route-blitzer (primary VPS)
Status: handoff-ready
Files/surfaces: docs/plans/2026-09-06-data-router-v1-scope.md; docs/handoffs/; SESSION-PROMPTS/s71-route-blitzer-data-router-v1-clone-handoff.md
Tests: docs/context package written; no application code changed
Approval needed: no for reading; yes before vendor contact, production mutation, or scope change
Last updated: 2026-09-07
Next handoff: clone agent reports local repo path, branch, base SHA, dirty status, and one proposed narrow V1 task

Task: Pulsia development
Product: Pulsia
Owner: assign before editing
Branch: create `vps-primary/<topic>` or `vps-clone/<topic>`
Base commit: record before work
Worktree: record actual local path
Status: unassigned
Files/surfaces: record exact slice/files
Tests: record commands and results
Approval needed: yes if acceptance contract, production, customer-facing behavior, or protected invite is involved
Last updated: 2026-09-07
Next handoff: choose one owner and one non-overlapping slice

## Rules

- One owner per file/slice at a time.
- No concurrent pushes to `main`.
- Clone pushes a topic branch; primary reviews/tests/integrates.
- Every entry must include exact branch and commit SHA.
- Update status to integrated only after the target branch contains the verified commit.
