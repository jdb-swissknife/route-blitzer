# Route Blitzer Rep State + Agentic Follow-Up Plan

> For Hermes: use subagent-driven-development if executing this plan task-by-task.

Goal: evolve Route Blitzer from a route-and-log tool into a rep operating system that improves D2D efficiency during knocks, during follow-up, and when planning future D2D days.

Architecture: keep neighborhood scoring honest and separate from home-level operational state. Add a persistent home entity, append-only visit history, and explicit next-step tasks so the rep UI can become status-first and the future agentic backend can reason over clean operational data instead of scraping a flat visit feed.

Tech stack: Postgres, Drizzle ORM, Express API, React/Vite PWA, existing notes/media tables, later adaptation of Sales Visit Log agent tables and coaching profile tables.

---

## 1. Current verified repo reality

Current Route Blitzer state verified from the codebase on 2026-06-30:

- `neighborhoods` is the only persistent routable entity table today
- `home_visits` stores one row per logged door interaction
- `home_visits` currently mixes event data and future-action data in one row:
  - `outcome`
  - `streetAddress`
  - `contactName`
  - `contactPhone`
  - `hvacAge`
  - `hasGas`
  - `heareEligible`
  - `nextActionDate`
  - `notes`
- visit history is rendered as a running list in:
  - `artifacts/sales-outreach/src/pages/door-log.tsx`
  - `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- outcome choices are still hardcoded as:
  - `answered`
  - `not_home`
  - `callback`
  - `sale`
  - `not_interested`
- the schema already has `nextActionDate`, which is useful for booked appointments or callbacks
- there is no persistent `homes` table yet, so there is no clean place to store:
  - current door status
  - booked appointment state
  - revisit eligibility
  - suppression / do-not-knock state
- Route Blitzer does not currently contain the Sales Visit Log agent tables in its live DB schema, even though some inherited test files still reference old SVL callback/agent patterns

Implication:
- the current model is enough for logging visits
- it is not enough for a kanban-style rep operating view or a reliable agentic coaching backend

---

## 2. Product objective from John

Rep-facing product goal:
- help the rep work better in the field
- help the rep follow up better after the field
- help the rep plan future D2D days with less guesswork

Backend goal:
- store data in a way that future agents can analyze outcomes
- generate suggestions and coaching
- organize next steps that move toward booked appointments and closed sales

Non-negotiable product rules learned so far:
- use verified data only unless John explicitly approves development-only placeholders
- do not keep `Answered` as an outcome
- rename `Sale` to `Book`
- `Book` must require appointment date and time capture
- rep UX should be current-state-first, not running-history-first
- full history is still useful, but it should be secondary

---

## 3. Product model to adopt

Separate three things that are currently blended together.

### 3.1 Layer A: area targeting
This remains the neighborhood / subdivision layer.

Purpose:
- decide where reps should knock
- score territory honestly
- group homes for route planning

Source table:
- `neighborhoods`

### 3.2 Layer B: home operational state
This becomes the address/home layer.

Purpose:
- represent the rep's current truth about a specific home
- drive color tags and kanban lanes
- support future revisit planning
- provide a clean anchor for agent suggestions

New source table:
- `homes`

### 3.3 Layer C: interaction history and next-step workflow
This becomes the event/task layer.

Purpose:
- preserve the immutable history of what happened
- track open tasks and due dates
- let the agent distinguish between past events and pending work

Source tables:
- `home_visits`
- new `home_tasks`
- existing `notes`
- existing `media`
- later `events`, `agent_runs`, `agent_suggestions`

---

## 4. Proposed state model

### 4.1 Outcomes captured at visit time
Replace current outcome taxonomy with:
- `not_home`
- `callback`
- `book`
- `not_interested`

Optional future additions, only if truly needed later:
- `needs_decision_maker`
- `follow_up_after_quote`
- `do_not_knock`

For now, keep the taxonomy tight.

### 4.2 Home current-state lanes for rep board
The rep board should be driven by `homes.currentStatus`, not by raw visit rows.

Recommended first lanes:
- `to_knock`
- `retry_not_home`
- `callback_due`
- `booked`
- `not_interested`

Possible future lanes:
- `callback_future`
- `needs_manager_review`
- `quote_pending`
- `stale_follow_up`

### 4.3 Color model
- `to_knock` = slate / neutral
- `retry_not_home` = gray
- `callback_due` = amber
- `booked` = green
- `not_interested` = red

This color belongs to the home card, not just the individual visit row.

---

## 5. Proposed data model

## 5.1 New table: `homes`

Purpose:
- one persistent row per known home/address inside a neighborhood
- stores the current operational truth for rep workflow

Suggested fields:
- `id` serial primary key
- `neighborhoodId` integer not null FK -> `neighborhoods.id`
- `parcelId` text nullable
- `externalHomeKey` text nullable
- `displayAddress` text not null
- `normalizedAddress` text not null
- `latitude` real nullable
- `longitude` real nullable
- `ownerName` text nullable
- `contactName` text nullable
- `contactPhone` text nullable
- `currentStatus` text not null default `to_knock`
- `currentStatusUpdatedAt` timestamp with timezone not null default now
- `lastVisitedAt` timestamp with timezone nullable
- `lastOutcome` text nullable
- `bookedForAt` timestamp with timezone nullable
- `lastRepName` text nullable
- `heareEligible` text nullable
- `hasGas` boolean nullable
- `hvacAge` text nullable
- `suppressedReason` text nullable
- `notesSummary` text nullable
- `createdAt` timestamp with timezone not null default now
- `updatedAt` timestamp with timezone not null default now

Indexes:
- unique index on `(neighborhood_id, normalized_address)`
- index on `(current_status, booked_for_at)`
- index on `(neighborhood_id, current_status)`

Important rule:
- this table stores current state only
- it does not replace append-only visit history

## 5.2 Modify table: `home_visits`

Keep `home_visits` as the immutable event log.

Changes:
- add `homeId` integer nullable at first, later not null FK -> `homes.id`
- keep `neighborhoodId` for easy querying during migration
- change outcome enum set from old values to the new set
- keep visit-specific notes and observations
- keep `visitedAt` immutable

Suggested visit fields to keep:
- `homeId`
- `neighborhoodId`
- `repName`
- `streetAddress`
- `visitedAt`
- `outcome`
- `contactName`
- `contactPhone`
- `hvacAge`
- `hvacBrand`
- `hasGas`
- `heareEligible`
- `financingStatus`
- `notes`
- `createdAt`

Suggested field to de-emphasize here:
- `nextActionDate`

Reason:
- next action belongs better on `home_tasks` than as overloaded state on a historical visit row

## 5.3 New table: `home_tasks`

Purpose:
- represent open work, not historical facts
- drive callback queues and booked appointment follow-up
- give the future agent a clean action surface

Suggested fields:
- `id` serial primary key
- `homeId` integer not null FK -> `homes.id`
- `sourceVisitId` integer nullable FK -> `home_visits.id`
- `repName` text nullable
- `taskType` text not null
- `status` text not null default `open`
- `title` text not null
- `details` text nullable
- `dueAt` timestamp with timezone nullable
- `completedAt` timestamp with timezone nullable
- `assignedBy` text not null default `system`
- `taskData` jsonb nullable
- `createdAt` timestamp with timezone not null default now
- `updatedAt` timestamp with timezone not null default now

Initial `taskType` values:
- `retry_visit`
- `callback`
- `appointment`
- `manager_review`

Initial `status` values:
- `open`
- `completed`
- `cancelled`

Examples:
- outcome `not_home` can create an open `retry_visit` task
- outcome `callback` can create an open `callback` task with `dueAt`
- outcome `book` can create an open `appointment` task with `dueAt`

## 5.4 Existing tables kept as-is for now
- `notes`
- `media`

But their practical anchor should remain the visit record, not the home.

---

## 6. Rep UI model

## 6.1 Replace Visit History page with Rep Board

Current nav item:
- `Visits`

Recommended replacement:
- `Board`

Page goal:
- show the rep's current actionable state by home
- make the next best action obvious
- reduce hunting through a chronological feed

New page concept:
- `artifacts/sales-outreach/src/pages/rep-board.tsx`

Primary sections:
- lane 1: To Knock
- lane 2: Retry / Not Home
- lane 3: Callback Due
- lane 4: Booked
- lane 5: Not Interested

Each home card should show:
- address
- neighborhood
- current status badge / color
- last visit date
- last outcome
- next due action if any
- appointment date/time if booked
- quick actions:
  - Log Visit
  - Mark Callback Done
  - Reschedule
  - Open Map
  - Open History

## 6.2 Neighborhood detail page should stop being history-heavy

Current problem:
- it shows a simple running visit feed under the subdivision

Recommended role after redesign:
- keep the subdivision score and map context
- add a homes list filtered for that subdivision
- show home counts by status
- let the rep open a specific home card and log a visit from there

## 6.3 Daily Route should become state-aware

Future route logic should consider:
- fresh targets in strong neighborhoods
- due callbacks
- due retry visits
- booked appointments that affect the day plan

This implies route generation should eventually combine:
- neighborhood targeting priority
- home current state
- due tasks
- travel grouping

---

## 7. Booking and follow-up behavior

## 7.1 `Book` behavior
When the rep selects `Book`:
- require appointment date
- require appointment time
- create or update the `homes` row
- set `homes.currentStatus = 'booked'`
- set `homes.bookedForAt`
- create an open `home_tasks` row with:
  - `taskType = 'appointment'`
  - `dueAt = bookedForAt`

## 7.2 `Callback` behavior
When the rep selects `Callback`:
- require at least a due date/time or explicit same-day callback intent
- set `homes.currentStatus = 'callback_due'` or future callback state later if split
- create an open `home_tasks` row with:
  - `taskType = 'callback'`
  - `dueAt`

## 7.3 `Not Home` behavior
When the rep selects `Not Home`:
- set `homes.currentStatus = 'retry_not_home'`
- optionally create an open `retry_visit` task
- let future route planning decide when to re-attempt

## 7.4 `Not Interested` behavior
When the rep selects `Not Interested`:
- set `homes.currentStatus = 'not_interested'`
- close open callback/retry tasks for that home unless a rep overrides

---

## 8. Agentic backend path

The future agent should not infer workflow from the UI. It should read explicit tables.

## 8.1 Event feed
Bring over an adapted `events` table from Sales Visit Log.

Purpose:
- record structured activity like:
  - `home.created`
  - `visit.logged`
  - `task.created`
  - `task.completed`
  - `appointment.booked`
  - `note.created`
  - `media.uploaded`
- give Hermes a deterministic feed instead of scraping snapshots

Recommended adapted fields:
- `entityType` should support `home`, `visit`, `task`, `neighborhood`
- include `homeId`, `visitId`, `neighborhoodId`, `repId` or `repName`
- include a JSON `payload`

## 8.2 Agent run tracking
Bring over an adapted `agent_runs` table.

Purpose:
- one row per backend analysis sweep or webhook-triggered run
- track whether the backend processed events successfully

Useful event types later:
- `callback.sweep`
- `rep.debrief`
- `appointment.prep`
- `stale-home-review`

## 8.3 Agent suggestions
Bring over an adapted `agent_suggestions` table.

Purpose:
- store advisory suggestions shown in the app
- keep agent output separate from system state

Suggested Route Blitzer adaptation:
- replace `businessId` with `homeId`
- optionally keep `neighborhoodId` and `visitId`
- types like:
  - `callback_reminder`
  - `coaching`
  - `next_best_action`
  - `appointment_prep`
  - `stale_follow_up`

Important rule:
- agent suggestions are advisory only
- they do not mutate `homes` or `home_tasks` automatically

## 8.4 Coaching profiles and knowledge docs
Bring over adapted `coaching_profiles` and `coaching_knowledge_docs` from Sales Visit Log when the coaching layer begins.

Why:
- Route Blitzer should eventually coach in Erica's style, not generic AI sales talk
- the data model must support rep-specific or global coaching context

---

## 9. Recommended implementation order

### Phase 1: fix the taxonomy and storage foundation
1. remove `Answered`
2. rename `Sale` to `Book`
3. require date/time for `Book`
4. add `homes`
5. add `home_tasks`
6. link future visits to `homeId`

### Phase 2: build the rep board
1. replace the Visits page with a kanban-style rep board
2. drive the board from `homes.currentStatus`
3. show open tasks and booked times on cards
4. make full history secondary

### Phase 3: route planning uses workflow state
1. add due callbacks and retries into future route planning
2. avoid re-knocking homes suppressed by recent status
3. surface booked appointments separately from knocking targets

### Phase 4: agentic backend plumbing
1. add `events`
2. add `agent_runs`
3. add `agent_suggestions`
4. emit structured events from visit/task/home mutations
5. build callback and stale-follow-up sweeps

### Phase 5: Erica-style coaching layer
1. add coaching profile storage
2. add knowledge docs
3. create first coaching prompt/runtime integration
4. show coaching cards per rep/home/visit

---

## 10. Important design rules

- home current state must be easy to query without replaying all visits
- visits must remain immutable history
- tasks must represent pending work explicitly
- route planning must use current state and due work, not just neighborhood score
- agent suggestions must stay advisory, not silently mutate source-of-truth tables
- no fake parcel/home attributes should be introduced to make the board look richer

---

## 11. Open design choices to confirm with John

1. Should `Not Home` automatically create a retry task, or should route planning decide retries later?
2. Should `Callback` require a specific date/time every time, or allow same-day open callback with no exact time?
3. Should `Booked` live only as a `home_tasks` appointment row, or also stay cached on `homes.bookedForAt` for fast UI querying?
4. Should the rep board default to all homes in the active territory, or only homes touched recently plus current route targets?
5. Should `Not Interested` be reversible by the rep from the board, or treated as sticky unless a manager changes it?

My recommendation:
- yes, allow a cached `bookedForAt` on `homes`
- yes, keep `Not Interested` reversible but explicit
- yes, create callback tasks explicitly
- maybe create retry tasks for `Not Home`, but only if Erica wants retries treated as commitments rather than soft possibilities

---

## 12. First implementation slice I recommend next

Build this first, before any agentic automation:

1. add `homes`
2. add `home_tasks`
3. migrate the visit form to:
   - outcomes = `not_home | callback | book | not_interested`
   - require date/time for `book`
4. write API logic so logging a visit updates:
   - the visit event row
   - the home current state
   - the open task set
5. replace `Visits` with a `Board` page driven by home status lanes

That slice gives you:
- better rep usability immediately
- cleaner data for future route planning
- clean inputs for the future agent backend

---

## 13. Suggested file targets for the first slice

Likely DB files:
- `lib/db/src/schema/homes.ts`
- `lib/db/src/schema/home-tasks.ts`
- `lib/db/src/schema/home-visits.ts`
- `lib/db/src/schema/index.ts`

Likely API files:
- `artifacts/api-server/src/routes/home-visits.ts`
- `artifacts/api-server/src/routes/homes.ts`
- `artifacts/api-server/src/routes/home-tasks.ts`
- maybe shared mutation logic in `artifacts/api-server/src/lib/`

Likely frontend files:
- `artifacts/sales-outreach/src/components/visit-form.tsx`
- `artifacts/sales-outreach/src/lib/api.ts`
- `artifacts/sales-outreach/src/components/layout.tsx`
- `artifacts/sales-outreach/src/pages/rep-board.tsx`
- `artifacts/sales-outreach/src/pages/neighborhood-detail.tsx`
- `artifacts/sales-outreach/src/App.tsx`

---

## 14. Verification goals for the first slice

A successful first slice should prove all of this:
- logging a visit creates or resolves a `homes` row for the address
- logging `Book` without date/time is blocked
- logging `Book` creates a visible green booked card on the rep board
- logging `Callback` creates a due follow-up card
- logging `Not Home` moves the home into the retry lane
- logging `Not Interested` suppresses it from active follow-up lanes
- visit history is still preserved and viewable per home

---

## 15. Why this plan fits the bigger vision

This structure lets Route Blitzer become both:
- a better field app for the rep
- a better backend substrate for agent coaching and next-step orchestration

Without this separation, future agent logic would have to guess at meaning from mixed visit rows.
With this separation, the system can reason cleanly about:
- what happened
- what is true now
- what should happen next
