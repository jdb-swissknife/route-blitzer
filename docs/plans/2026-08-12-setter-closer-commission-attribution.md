# Future Slice Note — Setter/Closer Deal Attribution and Commission Splits

Status: captured for a future development slice; no payout logic is implemented in the current return-visit slice.

## Product decision

A booked opportunity can involve at least two distinct sales actors:

- Setter / appointment setter: creates the first door visit and books the appointment.
- Closer: joins the appointment, owns the return-visit conversation, and records the deal outcome.

The system must preserve both identities because the relationship matters for client ownership, reporting, audit history, and future commission splits.

## Current implementation boundary

The current workflow already preserves the core attribution chain:

1. The first `home_visits` row stores the authenticated setter in `repUserId`.
2. The `appointments` row stores the assigned closer in `closerUserId`.
3. Each return `home_visits` row stores the authenticated closer in `repUserId` and links to the appointment with `appointmentId`.
4. Reassignment changes the appointment's closer without rewriting the original setter visit.
5. Closed-won value is stored on the appointment and site-survey readiness is created for the closer.

Do not infer the setter from `appointments.createdByUserId` after a manager creates or reassigns an appointment. The authoritative setter is the authenticated actor on the original booking visit.

## Recommended future data model

Add a deal/opportunity layer rather than putting commission fields directly on visits:

- `deals`
  - `id`
  - `homeId`
  - `originatingVisitId`
  - `originatingAppointmentId`
  - `status`
  - `grossValueCents`
  - `currency`
  - `closedAt`
  - `createdAt` / `updatedAt`
- `deal_participants`
  - `dealId`
  - `userId`
  - `role` (`setter`, `closer`, later `manager`, `source_partner`, etc.)
  - `assignedAt`
  - `endedAt`
  - `source` (`system`, `manager`, `import`)
- `commission_plans`
  - workspace/team scope
  - effective date range
  - role/rule configuration
  - version and approval metadata
- `commission_entries`
  - `dealId`
  - `participantId`
  - `planVersion`
  - `basisCents`
  - `rateBasisPoints` or fixed amount
  - `amountCents`
  - `status` (`projected`, `approved`, `paid`, `voided`)
  - audit timestamps and approval actor

## Business rules to settle before implementation

1. Is the setter determined at booking time, or can a manager correct it later with an audit record?
2. Is the closer the person assigned at appointment time, the person who completes the return visit, or both with effective-dated handoffs?
3. Does reassignment split credit by time, appointment ownership, or final closer?
4. Are commissions calculated at closed-won, site-survey completion, installation completion, collection, or multiple milestones?
5. How are cancellations, no-shows, lost deals, change orders, refunds, and chargebacks handled?
6. Can multiple setters or closers participate in one deal?
7. Who can approve or override a commission entry?
8. Which source becomes authoritative when ServiceTitan/CRM data arrives?

## Slice recommendation

Before calculating money, implement an auditable participant ledger:

- create a `deal` when an appointment becomes `closed_won`;
- snapshot the setter from the original booking visit;
- snapshot the closer from the authenticated close/return visit;
- record manager reassignment events without deleting prior assignment history;
- expose setter and closer on manager deal views;
- add read-only projected split placeholders only after the team confirms the commission rules.

No commission amount should be shown as final until the company approves the rule version and the downstream installer/CRM milestone is known.
