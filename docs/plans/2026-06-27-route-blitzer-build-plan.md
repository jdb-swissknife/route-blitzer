# Route Blitzer - Build Plan
## Daily D2D Route Planning for Erica's HVAC/Solar Team

Date: 2026-06-27
Owner: John / MindVault
For: Erica's Atlanta HVAC D2D reps
Clone base: Sales-Visit-Log (/root/projects/sales-visit-log)

---

## 1. THE PROBLEM

Erica's reps are evaluating neighborhoods one at a time in ChatGPT. Bob's ChatGPT conversation shows exactly what they need: a "Bob Knock Score" that ranks subdivisions by HVAC replacement + solar opportunity, then refines by HEAR eligibility likelihood. Right now this is manual, slow, and not repeatable.

They need a tool that says, every morning:
"Here are today's 3 neighborhoods, the route between them, and why each scored high."

## 2. TARGETING STRATEGY (confirmed)

Layer 1 - HVAC Replacement Opportunity (the gate):
- Homes built 1985-2005 (20-40 year old HVAC systems at replacement age)
- Gas neighborhoods (gas furnace = replacement target)
- Owner-occupied (not rentals)
- Home value up to $300K (proxy: hasn't already upgraded HVAC)

Layer 2 - HEAR Likelihood Refiner (the ranker within the gate):
- Neighborhoods with lower median incomes (higher % likely to qualify)
- Gwinnett/DeKalb AMI context: 150% AMI for family of 4 is ~$156K
- Target income sweet spot: $50K-$95K median HH income
- Below $50K: may have financing friction
- Above $95K: HEAR qualification less likely
- This is neighborhood probability only. Individual HEAR qualification is confirmed at the door.

## 3. ZIP CODE INTEL (initial data)

Census ACS data pulled 2026-06-27:

| ZIP   | City          | Median HH Income | Avg HH Income | % >$200K | County    |
|-------|---------------|------------------|---------------|----------|-----------|
| 30039 | Snellville    | $93,701          | $106,441      | 8.3%     | Gwinnett  |
| 30087 | Stone Mtn area| $96,491          | $120,957      | 14.9%    | DeKalb    |
| 30047 | Lilburn       | $88,652          | $113,248      | 12.0%    | Gwinnett  |
| 30084 | Tucker        | $81,304          | $110,924      | 12.5%    | DeKalb    |
| 30021 | Doraville     | TBD              | TBD           | TBD      | DeKalb    |
| 30071 | Norcross      | TBD              | TBD           | TBD      | Gwinnett  |

Observations:
- 30084 (Tucker) and 30047 (Lilburn) have the lowest median incomes = highest HEAR likelihood
- 30039 (Snellville) has the lowest % of high earners (8.3%) = also strong
- 30087 has the highest incomes = lowest HEAR likelihood but may have more financing-qualified homeowners
- Home values in 30039 are ~$360K (city-data) which is above the $300K cap the rep mentioned. Need subdivision-level filtering, not zip-level.

PRICE RANGE CHECK: The rep said $300K max. Census/city-data shows median home values in these zips are $360K+. The rep is not a real estate professional and is likely guessing based on individual listings or older data. Do NOT bake his $300K into the model as a hard filter. Instead:
- Use actual parcel-level data to compute real subdivision-level median values
- Make home value a configurable threshold in settings (default wide open, not capped)
- Score downward for very high values ($450K+) since those homeowners likely already upgraded HVAC
- Score upward for moderate values ($200K-$350K) = sweet spot for old HVAC + financing capacity
- The tool SHOWS reps the real median values so they stop guessing

The rep's $300K was really a proxy for "homes that haven't been upgraded yet." The data should determine that, not a guessed number. Older subdivisions with lower values are the real signal, and parcel data will find them regardless of what zip they're in.

## 4. THE "KNOCK SCORE" MODEL

Based on Bob's ChatGPT scoring model, adapted for the confirmed strategy:

| Factor                          | Max Points | Data Source              |
|---------------------------------|------------|--------------------------|
| Built 1985-2005                 | 20         | County parcel data       |
| Gas neighborhood                | 20         | Utility maps / ACS fuel  |
| Owner occupancy > 75%           | 15         | Census ACS               |
| Median HH income $50K-$95K      | 15         | Census ACS               |
| Long ownership (15+ years)      | 10         | County parcel / ACS      |
| Home value under $300K          | 10         | Parcel / Zillow Zestimate|
| Roof quality (solar)            | 5          | Satellite / Google       |
| English-speaking likelihood     | 5          | Census ACS               |
| **TOTAL**                       | **100**    |                          |

Scoring tiers:
- 90-100: Priority knock (green)
- 80-89: Strong (green)
- 70-79: Backup (yellow)
- Below 70: Skip (red)

## 5. WHAT TO CLONE FROM SVL

Reuse from Sales-Visit-Log:
- Full pnpm monorepo structure
- Express 5 + Drizzle ORM + PostgreSQL backend
- React 19 + Vite + Tailwind + shadcn/ui frontend
- MapLibre GL map component (adapt center to Atlanta area)
- Visit logging + notes + outcomes system
- Geocoding pipeline
- OpenAPI spec + Orval codegen

Do NOT reuse:
- Business target schema (SVL targets businesses, not residential homes)
- Minneapolis coordinates
- Seed data

## 6. NEW SCHEMA (what changes from SVL)

### Table: neighborhoods
Replaces SVL businesses table. One row per subdivision/neighborhood.

```
id: serial PK
name: text (e.g., "Eagle Point Landing")
city: text
zip: text
county: text
startAddress: text (entrance street address for routing)
latitude: real
longitude: real
knockScore: integer (0-100)
scoreTier: text (priority / strong / backup / skip)

# Scoring factors
yearBuiltMin: integer (earliest home in subdivision)
yearBuiltMax: integer
yearBuiltAvg: integer
isGas: boolean
ownerOccupancyPct: real
medianIncome: integer
medianHomeValue: integer
longOwnershipPct: real (% owned 15+ years)
roofScore: integer (1-10)
englishSpeakingPct: real

# Route planning
routeDay: integer (0=Mon ... 6=Sun)
routePriority: integer (order within day)
lastKnockedAt: timestamp
doorsKnnocked: integer (running count)

# Metadata
notes: text
createdAt: timestamp
updatedAt: timestamp
```

### Table: route_plans
New. A daily route covering multiple neighborhoods.

```
id: serial PK
repId: text
routeDate: date
neighborhoodIds: integer[] (ordered list)
status: text (planned / active / completed)
totalDoors: integer
estimatedTimeMin: integer
createdAt: timestamp
```

### Table: home_visits
Replaces SVL visits. Logs individual door knocks.

```
id: serial PK
neighborhoodId: integer FK -> neighborhoods.id
repId: text
streetAddress: text
visitedAt: timestamp
outcome: text (answered / not_home / not_interested / callback / sale)
contactName: text
contactPhone: text
hvacAge: text (confirmed at door)
hvacBrand: text
hasGas: boolean
heareEligible: text (yes / no / unknown)
financingStatus: text
nextActionDate: timestamp
notes: text
createdAt: timestamp
```

### Tables reused from SVL (unchanged):
- notes
- media (voice notes, photos of equipment)
- coaching_profiles / coaching_knowledge_docs (Erica's coaching brain)

## 7. DATA PIPELINE

### Phase A: Seed neighborhoods (one-time + refreshable)

Gwinnett County parcel data (free):
- https://www.gwinnettcounty.com/portal/gwinnett/Departments/ TaxAssessor/PropertyRecords
- Bulk parcel export with year built, owner, value

DeKalb County parcel data (free):
- https://dekalbcountyga.gov/tax-commissioner

Census ACS (neighborhood demographics):
- Requires free API key: https://api.census.gov/data/2022/acs/acs5
- Use key for: median income, owner occupancy, heating fuel type, language
- Query at census tract level (more granular than zip)

Gas availability:
- ACS table B25040 (House Heating Fuel) tells us % using utility gas per tract
- Atlanta Gas Light service area map confirms pipeline coverage

Script: scripts/src/seed-neighborhoods.ts
1. Fetch parcel data for target zips
2. Group parcels into subdivisions by subdivision name field
3. For each subdivision, compute: avg year built, owner occupancy, avg value
4. Join census tract data for income, heating fuel, language
5. Calculate Knock Score
6. Insert into neighborhoods table

### Phase B: Score calculator

Script: scripts/src/calculate-scores.ts
- Reads all neighborhoods
- Applies scoring model
- Updates knockScore + scoreTier
- Can be re-run after data corrections

### Phase C: Route optimizer

Endpoint: POST /routes/generate
Input: { date, repId, maxNeighborhoods (default 3), maxDriveMin (default 30) }
Logic:
1. Get unscored neighborhoods for target zips, sorted by knockScore desc
2. Filter out neighborhoods already knocked in last 14 days
3. Greedy nearest-neighbor routing: pick highest score, then next closest high score, etc.
4. Output ordered route plan with drive estimates

Routing: OSRM (open source, self-hostable) or OSRM demo server for dev
- API: http://router.project-osrm.org/route/v1/driving/{coords}
- Returns drive time + distance between points

## 8. FRONTEND PAGES

### Page 1: Daily Route (home page)
- Shows today's route plan for the logged-in rep
- Map with numbered markers showing neighborhood order
- List below: neighborhoods in route order with score, drive time to next
- "Start Route" button
- Each neighborhood card: score breakdown, # doors knocked previously, key stats

### Page 2: Neighborhood Detail
- Full score breakdown (the 8 factors with values)
- List of streets to knock
- Previous visit history for this neighborhood
- Quick-log: tap to record outcome per door
- Map zoomed to subdivision with parcel outlines

### Page 3: Territory Map (manager view)
- All neighborhoods plotted by score tier (green/yellow/red)
- Filter by zip, score range, gas/electric
- Click to see detail or assign to route
- Heat map overlay option

### Page 4: Door Log (adapted from SVL map page)
- Per-door knock logging
- Voice note recording (reuse SVL voice recorder)
- Photo upload (nameplate, old equipment)
- Outcome buttons: Sale / Callback / Not Home / Not Interested
- HEAR qualification checkbox

## 9. BUILD SEQUENCE

### Sprint 1: Foundation (Days 1-2)
1. Clone SVL repo, rename project
2. Strip Minneapolis-specific data and business schema
3. Create neighborhoods, route_plans, home_visits schema
4. Set Atlanta center coordinates on map
5. Update API routes for new schema
6. Basic typecheck + build passing

### Sprint 2: Data Pipeline (Days 3-4)
7. Get Census API key
8. Write seed-neighborhoods.ts for Gwinnett County
9. Score calculator script
10. Seed 50-100 subdivisions across the 6 target zips
11. Verify scores against the ChatGPT analysis (Eagle Point Landing should score 85+)

### Sprint 3: Route Engine (Days 5-6)
12. Route generation endpoint with OSRM integration
13. 14-day dedup logic
14. Greedy nearest-neighbor optimizer
15. 2-week route generation (10 working days of routes)
16. Verify no neighborhood repeats within 14 days

### Sprint 4: Frontend (Days 7-9)
17. Daily Route page (home)
18. Map with route markers + drive times
19. Neighborhood detail with score breakdown
20. Door log page (adapted from SVL map page)
21. Territory map for manager view

### Sprint 5: Polish + Deploy (Days 10-11)
22. Mobile responsive pass (reps use phones in field)
23. Rep identity (simple: name select on login, no Clerk yet)
24. Deploy to erica-route subdomain
25. Seed with real data
26. 2-week route plan pre-generated

## 10. TECH DECISIONS

Database: Separate PostgreSQL instance (not shared with SVL prod)
Deploy: New VPS or shared with Erica portal (erica.mindvaultstudio.net)
Domain: route.erica.mindvaultstudio.net (or similar)
Routing: OSRM self-hosted (free) vs Google Maps Directions API (paid)
  - OSRM: free, open, less accurate drive times
  - Google: $0.005/route, 12-month free trial credit
  - Recommend OSRM for MVP, Google optional later

Parcel data refresh: Monthly (property records don't change often)
Census data refresh: Annual (ACS updates yearly)

## 11. WHAT THE REP SEES (daily flow)

Morning:
1. Open app on phone
2. See today's route: 3 neighborhoods, ordered by score + drive efficiency
3. Each shows: score, why it scored high (gas homes, built 2001, income in range)
4. Tap first neighborhood -> see streets to walk, map

At the door:
5. Tap "Log Visit" -> select outcome
6. Record voice note if conversation happened
7. Check HEAR qualification question if relevant
8. Photo of existing equipment nameplate if allowed

End of day:
9. Manager sees all door logs
10. App suggests tomorrow's route based on today's results
11. Callbacks auto-scheduled

## 12. ANSWERED QUESTIONS

1. Login/auth: NO. Single rep, no login. Shared tool for MVP.
2. Number of reps: 1 for initial test.
3. Route loading: 2 DAYS AT A TIME. Generate today + tomorrow so if day 1 neighborhoods underperform, rep has day 2 ready.
4. Manager access: NOT FOR MVP. Just the rep tool.
5. Manager dashboard: later. No managerial access now.

## 13. DATA SOURCES BUDGET

Free:
- Census ACS API (with key): $0
- Gwinnett County parcel data: $0
- DeKalb County parcel data: $0
- OSRM routing: $0 (self-hosted)
- OpenStreetMap tiles: $0

Optional paid (for scaling):
- PropStream: $150/mo (property intelligence, pre-foreclosures, equity)
- Regrid API: $250/mo (parcel boundaries + owner data, API access)

MVP cost: $0 (all free sources)
Next level: PropStream for richer per-home data

## 14. SUCCESS METRICS

For Erica:
1. Reps stop asking ChatGPT where to knock
2. Every rep has a clear route within 30 seconds of opening the app
3. Door knock productivity increases (more doors/hour from better territory selection)
4. HEAR-qualified leads identified faster
5. Callback tracking prevents lost leads

Technical:
6. 50+ neighborhoods scored across 6 zips
7. Route generation completes in <5 seconds
8. 14 days of unique routes without neighborhood repeats
9. Mobile-responsive on field phones

---

## 15. 2026-09-16 SHARED BLITZ TEAM CALENDAR EXTENSION

Status: Approved planning direction; add to the operational Route Blitzer build

### 15.1 Product decision

The operational calendar remains the priority and the source of truth for field appointments, visits, setter/closer handoffs, deals, and appointment outcomes.

Add a shared team-schedule layer so Erica and the team can coordinate a specific blitz in one place. This layer should extend the existing Route Blitzer calendar; it should not become a separate TimeTree clone or a second operational system.

The unified calendar will contain two clearly distinct event classes:

1. Operational appointments
   - Linked to a home visit, homeowner, setter, closer, campaign, and downstream outcome where applicable.
   - Remain authoritative in Route Blitzer.
   - Continue to support assignment, handoff, rescheduling, cancellation, no-show, closed-won, lost, notes, and outcome details.

2. Shared team events
   - Not required to have a Home Visit ID.
   - Used for blitz kickoff, daily huddles, training, coaching, travel, meetings, campaign deadlines, and other team coordination.
   - May link to a blitz/campaign, territory, training item, route, or appointment, but must not replace the linked operational record.

### 15.2 P0 shared-blitz calendar requirements

#### A. Blitz-scoped shared calendar

- Every active blitz/campaign can have a shared team calendar.
- Authorized blitz members can see the calendar for that blitz.
- Managers can create and edit team events for the blitz.
- Reps can see all events authorized for the blitz and their own appointments.
- Cross-tenant and unauthorized cross-team visibility is prohibited.
- The active blitz/campaign filter must apply consistently to appointments and team events.

#### B. Calendar views and filters

- Preserve Rep View: only the current rep's appointments and permitted events.
- Preserve Team View: all permitted appointments and team events for the team/blitz.
- Add named calendar layers that can be toggled independently:
  - Appointments
  - Team events
  - Training/coaching
  - Availability
  - Time off
- Keep campaign/blitz filtering visible so users know which shared schedule they are viewing.
- Use a unified day/week view while visually distinguishing appointments from team events.

#### C. General team event creation

Minimum fields:

- Title
- Event type
- Start and end time, or all-day flag
- Explicit timezone
- Location and optional map link
- Description
- Organizer
- Blitz/campaign association
- Authorized participants or visibility scope
- Optional reminder

Initial event types:

- Blitz kickoff
- Daily huddle
- Team meeting
- Training
- Coaching
- Travel
- Territory/route assignment
- Campaign deadline
- Other team event

#### D. Team availability

- Extend the existing personal availability and time-off model to an authorized Team Availability view.
- Show which reps are available by day and time window.
- Show time-off blocks and scheduling conflicts.
- Use availability when assigning or rescheduling appointments where supported.
- Do not expose private calendar details beyond the user's approved availability/visibility settings.

#### E. Appointment coordination

- Appointment assignment, reassignment, rescheduling, and cancellation must update the Team View.
- A changed appointment must not create a duplicate calendar item.
- Unassigned appointments remain visible in the manager assignment queue.
- Callback appointments must retain campaign, home, rep, scheduled time, timezone, and originating visit links.
- The calendar must clearly distinguish an operational appointment from a general team event.

#### F. Basic reminders and change visibility

Initial reminders should cover:

- New appointment assignment
- Appointment reassignment
- Appointment change or cancellation
- New team event
- Upcoming appointment or team event
- Unassigned appointment
- Time-off or availability conflict

Start with deterministic reminders such as event creation, 24 hours before, 2 hours before, and 30 minutes before. The Wingman may later recommend reminders, but the base calendar reminder behavior must remain explicit and auditable.

#### G. Event history and lightweight collaboration

- Record who created, changed, assigned, rescheduled, or cancelled an event.
- Provide a lightweight event comment/activity thread for team events.
- Keep structured appointment notes, handoff briefs, outcome notes, and attribution as the authoritative operational fields.
- Do not replace structured sales data with chat messages.

### 15.3 Reuse from the existing calendar

The current implementation already provides the foundation for this workstream:

- Rep View and Team View
- Week strip and day timeline
- Campaign filtering
- Appointment creation and editing
- Closer assignment and reassignment
- Unassigned appointment queue
- Appointment status and outcome flow
- Setter/closer attribution
- Handoff brief display
- Conflict checking
- Personal availability windows
- Personal time-off blocks
- Mobile-responsive calendar layout
- Per-rep visual identity on appointment cards

The first extension should fill the gaps rather than rebuild these capabilities:

- General events not tied to a Home Visit ID
- Blitz-scoped calendar membership and visibility
- Toggleable calendar layers
- Team availability view
- Basic reminders and event-change visibility
- Event audit history
- Lightweight event collaboration

### 15.4 Minimal data model direction

Keep operational appointments in their existing model. Add separate team-calendar entities with explicit links to operational records where needed.

Conceptual entities:

- calendar_spaces: blitz/campaign, name, visibility, owner, membership scope
- calendar_events: title, type, start/end, timezone, all-day flag, location, description, organizer, priority, recurrence, linked records
- event_participants: event, user, role, visibility/response state
- event_comments: event, author, body, created time
- event_reminders: event, recipient, reminder type, scheduled time, delivery/read state
- event_audit: event, actor, action, before/after summary, timestamp

The implementation must preserve stable user IDs, blitz/team membership, tenant scope, source links, and auditability. Display names alone must not determine access or attribution.

### 15.5 Implementation order

Build this workstream in the following order:

1. Verify and preserve existing appointment Rep View, Team View, campaign filtering, callback visibility, timezone behavior, and duplicate protection.
2. Add blitz-scoped shared calendar membership and authorization.
3. Add general team-event creation and editing without requiring a Home Visit ID.
4. Add unified day/week rendering with appointment/team-event distinction and toggleable layers.
5. Add team availability and time-off visibility for authorized users.
6. Add deterministic reminders, event-change notifications, and audit history.
7. Add lightweight event comments/activity history.
8. Pilot with Erica and one small blitz team before adding external calendar integrations.

### 15.6 Explicitly defer

Do not block the operational calendar or Erica's first blitz pilot on:

- Google/Apple/Outlook two-way synchronization
- Public calendars
- Widgets
- Shared albums
- Broad file-attachment support
- Full personal-calendar replacement
- Autonomous calendar changes by the Wingman

If external calendar support is later required, start with read-only/free-busy or ICS-based integration and define timezone, privacy, and write-authority rules first.

### 15.7 Shared-calendar acceptance criteria

The shared blitz calendar is ready for Erica's pilot when:

1. Erica can create a blitz kickoff, huddle, training event, and coaching event without a Home Visit ID.
2. Authorized blitz members can see the same team schedule from mobile and desktop.
3. A rep can switch between Rep View and Team View without losing the active blitz context.
4. Users can toggle appointments, team events, training/coaching, availability, and time-off layers.
5. Appointment assignment, rescheduling, and cancellation are reflected without duplicate calendar items.
6. Unassigned appointments are visible to the manager and remain actionable.
7. Team availability and time-off blocks are visible according to role and privacy rules.
8. Event changes and reminders are attributable to a specific user and timestamp.
9. All event and appointment visibility is restricted to the authorized tenant, team, and blitz.
10. The calendar handles explicit timezone and scheduled-date behavior correctly for teams operating in multiple states.
11. The routine manager action of creating a team event takes less than one minute.
12. No team event mutation silently changes the authoritative appointment, visit, deal, or job-stage record.

### 15.8 Updated priority placement

The shared blitz calendar is a P0 parallel workstream to field visit logging and the operational appointment lifecycle. It should be completed before broad representative Wingman rollout because the Wingman will need reliable schedules, commitments, availability, and appointment changes to produce useful daily briefs.

The priority stack is therefore:

P0: Field visit logging and verified operational appointment lifecycle.
P0: Shared blitz team calendar and authorized team availability.
P1: Erica's read-only Wingman daily/weekly briefs and coaching workflow.
P1: Voice capture, reminders, and governed event/knowledge updates.
P2: Small representative Wingman cohort.
P2: External property-data and external-calendar evaluation from pilot evidence.
