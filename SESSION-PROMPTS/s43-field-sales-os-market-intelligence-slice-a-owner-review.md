# New Session Prompt — Field Sales OS Market Intelligence Slice A Owner Review

Copy everything inside the block below into a new Hermes session.

---

OBJECTIVE

Perform a bounded owner review and acceptance decision for the completed local/isolated Field Sales OS Market Intelligence Slice A. Inspect the actual implementation evidence and working interface, verify the key claims independently, record the owner disposition, and stop.

This is not Slice B. Do not add solar/property, utility, installer, scenario, economics, package, outcome, campaign, connector, worker, production migration, or deployment work.

APPROVED BASELINE AND IMPLEMENTATION EVIDENCE

Read completely before reviewing:

1. `/root/projects/route-blitzer/docs/plans/2026-08-20-field-sales-os-market-intelligence-objective.md`
2. `/root/projects/route-blitzer/docs/market-intelligence/README.md`
3. `/root/projects/route-blitzer/docs/market-intelligence/03-geography-and-utility-brief.md`
4. `/root/projects/route-blitzer/docs/market-intelligence/06-data-architecture-and-handoff.md`
5. `/root/projects/route-blitzer/docs/market-intelligence/07-market-intelligence-ux-ia.md`
6. `/root/projects/route-blitzer/docs/market-intelligence/08-phased-development-plan.md`
7. `/root/projects/route-blitzer/docs/market-intelligence/11-slice-a-implementation-report.md`
8. the dated Slice A continuation at the end of `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

Repository safety:

- implementation repository: `/root/business/mindvault-platform`;
- planning/reference repository: `/root/projects/route-blitzer`;
- run `git status --short --branch` in both before review;
- do not pull, push, commit, reset, clean, stash, rebase, switch branches, or create a worktree;
- preserve all pre-existing dirty and untracked work;
- do not modify Route Blitzer implementation/data/API;
- do not connect to or mutate production/shared/unknown databases;
- no deployment, tunnel/DNS/configuration change, worker, connector, or campaign.

WORKING REVIEW SURFACE

If the isolated review processes from Slice A are still running, inspect:

`http://127.0.0.1:3014/field-sales-preview/`

Select **Market Intelligence** in the manager navigation. If the isolated origin initially shows `permission_denied`, click **Start isolated owner review**. The button is available only on the explicitly enabled development/loopback review server; it verifies the server-configured owner membership before creating the local MindVault session. Do not use or enable this bootstrap on production/shared infrastructure.

The isolated API is expected at `http://127.0.0.1:18081`, backed by disposable database `s42_mi_review` on local socket `/tmp/s42-mi-pgsocket`, port `55442`, with `DISABLE_BACKGROUND_WORKERS=true`.

If the review processes are not running, inspect the implementation report and existing local process/database artifacts first. Restart only the documented isolated targets. Never fall back to production, a shared database, representative market fixtures, a public tunnel, or an alternate deployment.

OWNER REVIEW CHECKLIST

Exercise and decide whether each item is accepted:

1. The first view leads with a useful research/readiness action rather than a score or campaign recommendation.
2. Expected revenue is explicitly withheld because verified economics is missing.
3. Western PA, Buffalo, and Rochester remain in the approved sequence; none is discarded as a loser.
4. The rendered/API totals are exactly:
   - Western PA `786/283`;
   - Buffalo `327/15`;
   - Rochester `309/3`.
5. Greene `42059`, Indiana `42063`, and Lawrence `42073` are the Western PA Statistical Area qualifying counties under at least one accepted vintage.
6. Buffalo and Rochester have no Statistical Area qualifying county.
7. Rochester's three Coal Closure tracts are in Orleans `36073`.
8. Market-card and map-market selection stay synchronized.
9. County and tract boundaries are visibly real TIGER/Line geometry, with separate Coal Closure and Statistical Area layers.
10. `CC`/dot and `SA`/hatch cues make the legend color-independent.
11. The table provides an equivalent county/count/category view without requiring the map.
12. Source cards expose authority, version, checksum, publication/effective/retrieval dates, geography, coverage, and confidence.
13. Utility, home inventory, roof/solar, installer/pathway, municipal compliance, customer economics, and team economics appear as unavailable blockers—not zero.
14. Designation is never presented as homeowner incentive, eligible homes, commission, economics, score, or campaign readiness.
15. The Notice 2026-39 / section 25D guardrail is understandable and prominent.
16. Source/database failure shows unavailable with no fixture fallback.
17. A rep receives no market cards or leader research controls/data.
18. Desktop and mobile have no page-level horizontal overflow or broken map/source interaction.
19. The interface clearly says local/isolated and production not connected.
20. No Market Intelligence action creates or activates a Route Blitzer campaign.

INDEPENDENT TECHNICAL SPOT CHECKS

Use the existing repository tools and isolated targets. At minimum:

- rerun the focused Go Market Intelligence and handler tests;
- rerun the Python official-source generator tests with `/tmp/s42-mi-source-artifacts` if those artifacts remain available;
- rerun `npx tsc --noEmit`;
- inspect the built interface in a real desktop and mobile browser;
- compare at least one market's API count and map feature count with the rendered UI;
- inspect the source-unavailable and rep-denied states;
- verify no Route Blitzer implementation path changed;
- verify no production/shared database or deployment changed.

Do not treat the known pre-existing root Go duplicate-`main` conflict in `reset_pass.go` and `clear_tasks.go` as a Slice A regression. Relevant focused packages must pass.

OWNER DISPOSITION

Record exactly one disposition:

- `accepted` — Slice A satisfies the owner and may be closed;
- `accepted_with_followups` — Slice A is accepted, with explicitly nonblocking follow-ups;
- `changes_requested` — list concrete Slice A corrections and keep the next session bounded to those corrections;
- `rejected` — state the material reason.

For accepted/accepted-with-followups, explicitly decide:

- whether the command brief is useful enough to guide the next research decision;
- whether the map/list/source experience is understandable;
- whether the source-honesty language is strong enough;
- whether the GeoJSON fallback is accepted for local Slice A review;
- whether to close the isolated processes after review;
- what the next approved objective is.

Do not assume the next approved objective is Slice B. It may be a Slice A correction, production-readiness design review, source refresh/operability review, or a separately approved next slice.

DOCUMENTATION

Append a short dated owner-review disposition to:

`/root/projects/route-blitzer/docs/market-intelligence/11-slice-a-implementation-report.md`

Also append one targeted owner-review disposition paragraph to:

`/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`

Preserve all prior history. Do not rewrite unrelated S23–S42 state.

If and only if the owner explicitly authorizes a next objective, create a new bounded prompt derived from that decision. Do not start it in this session.

FINAL CHECKS

Run:

- targeted tests used during review;
- `git diff --check` for tracked changes;
- whitespace checks for any new untracked review files;
- final `git status --short --branch` in both repositories.

Report:

- owner disposition;
- checklist exceptions, if any;
- commands and actual results;
- files modified;
- isolated process close/keep-running decision;
- explicit statement that Slice B was not started.

STOP

Stop after owner disposition and documentation. Do not implement the next slice or deploy anything.

---
