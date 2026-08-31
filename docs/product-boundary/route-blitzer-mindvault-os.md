# Route Blitzer MVP and MindVault OS Boundary

## Product relationship

Route Blitzer is the field-sales execution MVP that feeds MindVault OS.

Route Blitzer is not the complete MindVault OS. It is the operational source for
field activity, territory ownership, visits, appointments, setter/closer
handoffs, closed-won attribution, deals, job stages, and team participation.
MindVault OS will consume and build on those verified operational records.

## Route Blitzer MVP scope

The Route Blitzer MVP establishes a reliable field-sales workflow:

- authenticated manager, setter, and closer users;
- territory, zones, neighborhood assignments, and compatibility with the
  supervised legacy database;
- setter visit logging with notes, recordings, transcription, and coaching data;
- appointment creation and manager closer assignment;
- closer handoff and return-visit execution;
- closed-won outcome, setter/closer attribution, deal participants, and job
  stage creation;
- team roster foundation with leader, manager, and rep semantics;
- active, paused, and deactivated membership behavior where canonical team
  tables are available;
- preservation of historical visits, appointments, assignments, deals,
  campaigns, coaching, and job records.

The MVP is complete when this execution path remains reliable and its outputs
are trustworthy enough to feed the next operating-system layer.

## MindVault OS scope

MindVault OS is the broader reusable operating layer for sales organizations.
The next development track begins after the Route Blitzer MVP release and is
not a reason to expand Route Blitzer without limit.

Initial MindVault OS modules:

1. owner dashboard: business-level visibility into activity, pipeline,
   revenue, leakage, team health, and operational exceptions;
2. manager dashboard: team, territory, appointment, coaching, and execution
   oversight;
3. rep dashboard: personal priorities, assigned territory, appointments,
   feedback, and next actions;
4. reusable sales-team training module: configurable for MindVault's own team
   first, while remaining adaptable to D2D, phone, solar, HVAC, and other sales
   motions;
5. shared coaching and knowledge surfaces that connect training to verified
   field outcomes.

The training module should be reusable and configurable rather than hardcoded
for one leader, market, or vertical.

## Data contract between the products

Route Blitzer should publish verified operational facts, including:

- who performed a visit;
- which territory and neighborhood were involved;
- what appointment and closer handoff occurred;
- whether an appointment was won or lost;
- setter and closer attribution;
- deal and job-stage state;
- team membership and operational eligibility where available.

MindVault OS may aggregate, explain, coach, and present these facts, but it
must not silently replace them with invented attribution, unsupported scoring,
or unverified business outcomes.

## Development workflow after MVP

- Route Blitzer MVP release work is reviewed through GitHub pull requests.
- Bugs and Route Blitzer maintenance changes use focused branches and PRs.
- MindVault OS modules should be developed as separate, reviewable slices with
  explicit contracts to Route Blitzer data.
- Production deployment is performed from a clean checkout of the merged
  release commit, never from an ad hoc dirty worktree.
