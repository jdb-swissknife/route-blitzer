# Route Blitzer Next Session -- Daily Route Becomes Zone Ownership

## Date
2026-07-04

## Primary Product Shift
Stop thinking about this as "assigning daily routes."

We now have neighborhood assignment infrastructure. That changes the product model:
- a neighborhood gets assigned to a rep
- that rep owns canvassing progress for that neighborhood over time
- the system should track assigned-and-complete territory ownership, not just day-by-day route generation

This means the center of gravity should move from "build me today's route" toward:
- team-wide territory map
- clear ownership by rep
- progress/completion state per neighborhood
- rep drill-down workflow for knocking/logging inside their own zone

Do not start by polishing the old 2-day route generator UX. Re-evaluate the product from the new ownership model first.

---

## User Vision To Build Around
John's current vision:
- one total map for the sales team
- all target zips visible together
- all neighborhoods visible together
- colored zones by assigned rep
- each zone labeled with the assigned rep initials
- rep can drill into their own assigned zone
- rep works through knocking/logging over time until the neighborhood is actually canvassed/completed

Interpretation:
- "Daily Route" likely becomes either:
  1. a rep's owned territory workspace, or
  2. a thin derived view inside a broader territory ownership product
- ownership and completion state are now the primary objects
- route generation, if it still exists, should be subordinate to zone execution

---

## What Was Just Implemented And Verified
Neighborhood assignment is now real in the auth-enabled app base.

Verified in the previous session:
- reps are blocked from logging visits in unassigned neighborhoods
- reps can request access
- managers can approve/deny requests
- managers can set primary/shared assignment state
- assignment routes exist in backend
- neighborhood detail page exposes assignment/coverage UI

Fresh verification that passed:
- `pnpm run typecheck`
- `pnpm run build`
- `DATABASE_URL='postgresql://root@/route_blitzer?host=/var/run/postgresql' SESSION_SECRET='test-session-secret' pnpm --filter @workspace/api-server exec tsx --test tests/neighborhood-assignments.test.ts`

Recent commit exists locally for the working codebase:
- `d9650f3` feat: add local auth and neighborhood assignments

Do not assume this means the product flow is finished. The assignment slice works, but the UX model now needs to be rethought.

---

## Main Goal For This Session
Design and begin implementing the next vertical slice for the new territory-ownership model.

The first deliverable should not be vague planning only. It should produce a concrete artifact in the product, preferably starting with:
- a team territory map view, and/or
- a clearer ownership/progress model in API + UI

But do the architecture check first so we do not keep extending the old "daily route" assumptions.

---

## Recommended Product Reframe
Think in these objects:

### 1. Territory ownership
Who owns each neighborhood right now?
- unassigned
- assigned primary rep
- optionally shared/supporting reps

### 2. Canvassing progress
How far through the neighborhood is the assigned rep?
Possible future states:
- not started
- active
- paused
- completed
- needs revisit

### 3. Execution workload
Inside a neighborhood, what work remains?
- homes not visited
- follow-ups/callbacks
- booked jobs
- not-home revisit opportunities
- stale homes that need another pass after some time window

### 4. Team visibility
Manager should be able to see the whole board/map at once:
- all neighborhoods
- color by assigned rep
- initials on zone
- completion/progress signal
- unassigned territory called out clearly

### 5. Rep drill-down
Rep should be able to open their zone and act:
- see only their assigned neighborhoods by default
- enter a neighborhood
- log knocks/visits
- see progress and remaining work
- eventually maybe generate a "today's slice" within an owned zone, not across the whole city

---

## Strong Recommendation On Naming
The current phrase "Daily Route" is probably misleading now.

Consider renaming concepts along these lines:
- "Daily Route" -> "My Territory" or "My Zones"
- "Manager" page -> "Territory Control" or "Team Map"
- "Neighborhood coverage" -> "Territory ownership" / "Canvassing progress"

Do not blindly rename everything yet, but explicitly evaluate whether the old terms are now product debt.

---

## First Questions To Resolve With John Early In The Session
Ask these before locking implementation details:

1. What counts as "completed" for a neighborhood?
   Options to discuss:
   - every known home got a logged visit
   - every home got at least one attempt in the current cycle
   - manager manually marks complete
   - hybrid: computed suggestion plus manual override

2. Is ownership exclusive by default?
   Likely yes for primary rep, with optional helpers/shared access.

3. Should reps see only their own zones by default, while managers see the whole map?
   Likely yes.

4. Do we want one global map page as the new default landing page for managers?
   This seems likely.

5. Does "today's route" still matter as a derived tool inside a zone?
   Example: from one assigned neighborhood, suggest the next 20 homes to knock today.

6. Should progress be based on homes, visits, or both?
   Best likely answer: homes for coverage progress, visits for activity history.

7. Does completion reset after a time window for re-canvassing?
   Example: a neighborhood can become active again 30/60/90 days later.

---

## Concrete Architecture Direction
Preferred direction:

### A. Add territory progress model
Likely add backend state for neighborhood execution, not just assignment.
Examples:
- `status`
- `completedAt`
- `completedByUserId`
- `lastActivityAt`
- maybe `cycleStartedAt`
- maybe `notes`

Do not overbuild yet. Start minimal.

### B. Add team territory summary endpoint
Need one manager-friendly map payload that returns for each neighborhood:
- id
- name
- polygon/lat/lng shape inputs already available in current model
- assigned rep
- rep initials
- assignment type
- progress status
- counts: homes total / visited / remaining if available
- maybe last visit timestamp

### C. Add rep-focused territory list/map endpoint or derive from existing data
Rep landing view should easily answer:
- what neighborhoods do I own?
- which one should I work next?
- how complete is each one?

### D. Keep server-side assignment enforcement in place
Do not weaken this. The new UX should sit on top of the enforcement already added.

---

## Best First Vertical Slice
If choosing one implement-first slice, do this:

### Slice 1: Team Territory Map + Ownership Labels
Build a manager-facing map that shows:
- all neighborhoods
- color by primary assigned rep
- initials badge/label on each neighborhood
- clear unassigned styling
- click neighborhood -> drill into detail

Why this first:
- matches John's new vision directly
- makes the assignment system legible
- gives a clean manager control center
- low ambiguity compared with defining full completion semantics immediately

Then next slice:

### Slice 2: Rep Territory Workspace
Rep sees:
- their assigned neighborhoods
- progress summary per neighborhood
- CTA into work/logging flow

Then:

### Slice 3: Completion Model
Add explicit neighborhood progress state and completion UX.

---

## Files Likely Relevant
Backend:
- `artifacts/api-server/src/routes/neighborhood-assignments.ts`
- `artifacts/api-server/src/routes/home-visits.ts`
- `artifacts/api-server/src/routes/homes.ts`
- `artifacts/api-server/src/routes/manager.ts`
- `artifacts/api-server/src/routes/route-plans.ts`
- `artifacts/api-server/src/routes/index.ts`
- `lib/db/src/schema/neighborhood-assignments.ts`
- `lib/db/src/schema/neighborhoods.ts`
- `lib/db/src/schema/homes.ts`
- `lib/db/src/schema/home-visits.ts`

Frontend:
- `artifacts/sales-outreach/src/pages/manager.tsx`
- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- `artifacts/sales-outreach/src/pages/rep-board.tsx`
- `artifacts/sales-outreach/src/pages/daily-route.tsx`
- `artifacts/sales-outreach/src/pages/territory.tsx`
- `artifacts/sales-outreach/src/components/route-map.tsx`
- `artifacts/sales-outreach/src/lib/api.ts`
- `artifacts/sales-outreach/src/lib/use-session.ts`
- `artifacts/sales-outreach/src/App.tsx`

---

## Implementation Guidance
1. Inspect the current manager page and territory/daily-route pages first.
2. Decide whether to repurpose an existing page or add a new dedicated team map page.
3. Prefer minimal schema changes first unless completion state truly requires persistence now.
4. Keep the first UX slice visual and obvious.
5. Do not bury the team map behind too many clicks.
6. Preserve good demo optics: polished labels, readable colors, obvious ownership.
7. Keep backend authorization correct:
   - manager gets all-neighborhood view
   - rep gets scoped/self view by default where appropriate

---

## Constraints / Preferences From John
- terse, solution-first communication
- verified facts only
- proper architecture over hacks
- good demo optics matter
- customer-facing polish matters
- unreadable dark UI is a real bug
- Route Erica changes should go through GitHub PRs and repo updates eventually
- env-var-driven config preferred over hardcoded values

Also:
- do not commit automatically without user approval
- do not pretend the old daily-route framing still fits if it no longer does

---

## Suggested First Actions In The New Session
1. Read this file.
2. Inspect current manager, territory, rep-board, neighborhood-detail, and daily-route pages.
3. Summarize the product reframe back to John in 5-8 bullets.
4. Ask the completion-definition questions above.
5. Recommend the first next slice explicitly.
6. If John agrees, implement the first slice and verify it.

---

## Immediate Open Product Questions
These are not blockers for discussion, but they do need answers soon:
- Is completion manual, computed, or hybrid?
- Should a neighborhood have one active owner only?
- Do shared reps count as collaborators or temporary access only?
- Should a rep be able to relinquish a neighborhood?
- What should happen when a rep finishes a neighborhood?
- Do managers reassign completed neighborhoods later for a re-canvass cycle?

---

## Bottom Line
The assignment feature changed the product.

The app should now evolve from:
- "generate me today's route"

toward:
- "show the team's owned territory"
- "show who owns each zone"
- "let each rep work and complete their zone over time"

Use that as the north star for the session.
