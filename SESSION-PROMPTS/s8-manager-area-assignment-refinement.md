# Route Blitzer Next Session -- Refine Manager Area Assignment Workflow

## Date
2026-07-04

## Start Here
Before writing code, ask John to explain his new ideas for refining how managers assign areas to reps.

The point of the next session is not to re-verify the just-shipped slice from scratch. It is to turn John's new manager-workflow ideas into the next concrete product slice.

Do this first:
1. Ask John to dump the workflow ideas in plain language.
2. Convert them into specific product behaviors and acceptance criteria.
3. Only then decide the smallest architecture-correct implementation slice.

---

## What Is Live And Verified Right Now
Live URL:
- https://route-erica.trustmvs.com

Deployment state:
- PR merged to `main`: `c6ceb24` feat: add local auth, assignments, and territory controls (#7)
- Deployed from clean worktree: `/root/projects/route-blitzer-pr-territory`
- Public health check passed: `/api/healthz` returned 200
- Public HTML is serving bundle: `index-CeKhTIt3.js`
- John manually unregistered the service worker and verified that assigning the test rep worked in the live app

This means:
- manager territory control is live
- local auth is live
- server-enforced neighborhood assignment is live
- the current assignment model works end-to-end at least for the tested rep-assignment path

---

## Critical Repo State Warning
There are two local trees right now.

### Clean source of truth for deployed code
- `/root/projects/route-blitzer-pr-territory`
- reset to `origin/main`
- commit: `c6ceb24`

### Dirty older working tree
- `/root/projects/route-blitzer`
- branch: `chore/stabilize-current-state`
- contains older uncommitted work and should NOT be treated as the deploy truth

For next session, do not blindly extend the dirty root tree.
Use the clean mainline worktree, or first realign the root repo to `origin/main` before doing product work.

---

## Current Product Model
The new territory model is:
- one owner rep per neighborhood
- optional additional reps are "approved to knock"
- unassigned reps are blocked from logging visits
- reps can request access
- managers can approve access
- manager has territory control visibility
- neighborhood coverage has computed status plus manager override support

Coverage states currently supported:
- `not_started`
- `active`
- `paused`
- `completed`
- `needs_revisit`

Current coverage logic:
- computed suggestion is based on visited homes vs total homes
- manager can override that computed state

---

## What Was Just Proven
Verified in code and/or live this session:
- PR #7 merged successfully
- deploy succeeded
- local health check passed after restart
- public health check passed
- public bundle hash matched local deployed dist hash
- manager assignment flow worked in the live app after SW unregister

Fresh verification used during merge/deploy work:
- `pnpm run typecheck`
- `pnpm run build`
- `DATABASE_URL='postgresql://root@/route_blitzer?host=/var/run/postgresql' SESSION_SECRET='test-session-secret' pnpm --filter @workspace/api-server exec tsx --test tests/home-state.test.ts tests/neighborhood-assignments.test.ts tests/manager-territory.test.ts`

---

## Main Goal For Next Session
Refine the manager workflow for assigning areas to reps so it becomes easier and faster to use in practice.

The user explicitly said he has ideas about how to improve manager-side area assignment. Build around those ideas first.

Do not assume the current assign-one-neighborhood-at-a-time flow is the final product.

---

## What To Clarify With John Early
Ask focused questions that turn his ideas into implementable rules.
Likely topics:

1. What is painful in the current manager assignment flow?
   - too many clicks?
   - too much drilling into neighborhood detail?
   - not enough map-level control?
   - hard to see unassigned gaps?
   - hard to rebalance ownership?

2. What should the manager be able to do faster?
   Examples to probe:
   - assign directly from the big territory map
   - assign multiple neighborhoods at once
   - assign by rep first, then click areas
   - assign by drawing/selecting contiguous areas
   - filter unassigned only
   - filter by zip / status / rep
   - move ownership from one rep to another in bulk

3. Does John want assignment to optimize for territory shape?
   Questions:
   - should neighborhoods for a rep be contiguous when possible?
   - should we avoid scattered ownership?
   - does the manager want simple balancing by neighborhood count or by home count?

4. What is the right manager mental model?
   Possible models:
   - map-first control center
   - list/table with bulk actions
   - rep roster with assigned zones under each rep
   - hybrid map + side panel

5. What should happen when a neighborhood is already active or partially worked?
   - allow reassignment freely?
   - warn the manager?
   - require explicit transfer action?

6. How should helpers be handled?
   - keep owner plus helpers?
   - make helper approval lighter weight?
   - support temporary overlap?

---

## Recommended First Implementation Direction
After John explains the desired workflow, choose the smallest high-leverage slice.

The most likely next slice is one of these:

### Option A: Map-first assignment UX
- click neighborhood on the territory map
- quick assign popover / side panel
- assign owner without leaving the map
- optional approve-helper action in same panel

### Option B: Bulk assignment workflow
- checkbox / multi-select neighborhoods
- assign selected areas to one rep
- possibly filter to unassigned or one zip first

### Option C: Rep-centric assignment board
- select rep first
- then claim / assign neighborhoods onto that rep
- strong for balancing and territory planning

Do not implement all three at once.
Pick the one that best matches John's ideas after he explains them.

---

## Architecture Guidance
Prefer extending the existing assignment/territory foundation, not replacing it.

Likely rule:
- keep server-side enforcement exactly as-is
- add faster manager interaction surfaces on top
- only change schema/API if John's new workflow truly requires it

Possible backend additions if needed:
- bulk assignment endpoint
- rep territory summary endpoint optimized for assignment UI
- transfer/reassign endpoint with clearer semantics
- unassigned/assigned-by-rep filters at API level

Possible frontend additions if needed:
- assignment side panel on territory map
- bulk-select state
- rep filter chips / roster panel
- manager-focused unassigned queue

---

## Relevant Files
Backend:
- `artifacts/api-server/src/routes/manager.ts`
- `artifacts/api-server/src/routes/neighborhood-assignments.ts`
- `artifacts/api-server/tests/manager-territory.test.ts`
- `artifacts/api-server/tests/neighborhood-assignments.test.ts`
- `lib/db/src/schema/neighborhoods.ts`
- `lib/db/src/schema/neighborhood-assignments.ts`
- `lib/db/src/migrate-territory-ownership.ts`

Frontend:
- `artifacts/sales-outreach/src/pages/territory.tsx`
- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- `artifacts/sales-outreach/src/pages/rep-board.tsx`
- `artifacts/sales-outreach/src/components/layout.tsx`
- `artifacts/sales-outreach/src/lib/api.ts`
- `artifacts/sales-outreach/src/App.tsx`

Operational:
- live runtime path: `/root/projects/route-blitzer`
- clean build/deploy worktree: `/root/projects/route-blitzer-pr-territory`
- supervisor: `/usr/local/bin/route-blitzer-supervise`
- live port: `8099`

---

## Suggested Next-Session Flow
1. Get John's refinement ideas first.
2. Restate them as concrete requirements.
3. Inspect current `territory.tsx` and `manager.ts` behavior.
4. Identify the smallest UX/API slice that removes the biggest manager pain.
5. Implement it in the clean mainline worktree.
6. Run real verification.
7. If deployed, remind John the PWA can still appear stale until SW/site data are cleared.

---

## Verification Standard
Do not stop at file edits.
Verify with real outputs.

Minimum expected checks after next change:
- `pnpm run typecheck`
- `pnpm run build`
- relevant API tests
- if manager assignment UX changes, do at least one live behavior verification path

---

## Deployment Notes
Latest successful deploy backup from this session:
- `/root/deploy-backups/route-blitzer/20260704-194051`

Latest deployed frontend bundle during this session:
- `index-CeKhTIt3.js`

If John says he does not see the new changes later, suspect the PWA service worker first, not the backend.

---

## Bottom Line
The core assignment model is now working live.
The next session should focus on making manager-side area assignment faster, clearer, and easier to operate, using John's new workflow ideas as the driver.
