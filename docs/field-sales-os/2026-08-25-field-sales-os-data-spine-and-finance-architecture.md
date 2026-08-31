# Field Sales OS Data Spine and Finance Architecture

**Status:** Agreed architecture
**Date:** 2026-08-25
**Scope:** Route Blitzer, Field Sales OS, installer/EPC integrations, and Finance V1

## 1. Architectural objective

Field Sales OS is the normalized data, storage, analysis, and intelligence layer for the complete field-sales-to-installation lifecycle.

It is not merely a dashboard link to Finance V1. It operates as the middleware and governed data spine between field execution, installer fulfillment, payment progression, and owner-level analysis.

## 2. System responsibilities

### Route Blitzer

Route Blitzer remains the field-execution system. It supplies operational sales activity, including:

- leads and homes;
- visits and visit tags;
- appointments;
- setter/closer attribution;
- campaigns, territories, and neighborhoods;
- deals won and related field outcomes.

### Field Sales OS

Field Sales OS resides in MindVault and owns the normalized analytical and lifecycle layer, including:

- unified deal records;
- installer and external-system mappings;
- lifecycle and status history;
- source provenance and synchronization state;
- cross-installer reporting;
- action queues, alerts, escalations, and coaching;
- owner, manager, rep, and operations views;
- AI analysis and next-action recommendations.

Field Sales OS should maintain a synchronized copy/read model of external operational data for analysis while preserving the source system of record for each operational domain.

### Installer/EPC systems

Connected installers remain the source of installer-side fulfillment and payment progression. Field Sales OS must support multiple installers per client/team, with installer-specific:

- integrations and credentials;
- status mappings;
- required fields and documents;
- transition rules;
- SLAs and escalation policies;
- compensation and payment rules;
- synchronization methods.

The first integration will likely use an API, but the integration boundary must also support other methods such as webhooks, CSV, or controlled manual intake when required.

### Finance V1

Finance V1 resides inside MindVault as the financial-control module. It must not be moved into Route Blitzer.

Finance V1 owns:

- double-entry ledger records;
- chart of accounts;
- income and expenses;
- contacts and vendors;
- bank imports;
- financial corrections and reversals;
- commission and payout records where applicable;
- financial exports and audit history.

Current standalone route:

`/dashboard/finance`

Intended Field Sales OS experience:

`Field Sales OS → Owner Access → Finance`

The owner-facing Field Sales OS navigation should expose Finance V1 while the underlying finance APIs, tables, and accounting controls remain a distinct MindVault module.

## 3. Unified deal identity

Every deal receives a generated Field Sales OS deal ID, for example:

`FSOS-DEAL-000123`

The Field Sales OS deal record maps all external identifiers, including:

- Route Blitzer lead, visit, appointment, and deal IDs;
- installer project and CRM record IDs;
- customer/contact IDs;
- campaign, territory, neighborhood, rep, team, and manager IDs;
- Finance V1 transaction, commission, invoice, and payment references.

External IDs must remain preserved and searchable. They must not replace the Field Sales OS-generated canonical identifier.

## 4. Lifecycle model

The high-level lifecycle is:

`Lead → Visit/activity history → Appointment → Deal won → Installer approved → Installer-specific fulfillment stages → Installation complete → Payment/commission settlement`

The stage sequence between installer approval and installation is not universal. Solar installers may have substantial intermediate steps involving customer confirmation, site surveys, engineering, permitting, financing, utility/interconnection, scheduling, and document completion.

The normalized Field Sales OS lifecycle must therefore include:

1. a common lifecycle taxonomy for cross-installer reporting;
2. installer-specific stage definitions;
3. versioned mappings from installer statuses to normalized stages;
4. append-only stage transition history;
5. required documents, dependencies, owners, and SLAs per stage;
6. support for installer-specific exceptions and cancellation/fallout paths.

Illustrative normalized stages may include:

- Approved
- Customer confirmation required
- Site survey pending
- Site survey complete
- Engineering/design pending
- Engineering approved
- Permit required
- Permit submitted
- Permit approved
- Financing pending
- Contract/document issue
- Utility/interconnection pending
- Installation scheduled
- Installation in progress
- Installation complete
- Inspection/PTO pending
- PTO complete
- Payment pending
- Paid
- Cancelled/fallen out

These are categories, not a final installer status list. The first installer integration must provide the authoritative stage values and transition rules.

## 5. AI tracking and action management

The AI agent monitors every installer stage and evaluates:

- current stage and supporting evidence;
- time in stage versus expected SLA;
- missing data or documents;
- blocked dependencies;
- required response or action;
- responsible party;
- due date and escalation threshold;
- impact on installation, revenue, commission, and forecast.

Each generated action must be linked to:

- the Field Sales OS deal ID;
- the lifecycle stage;
- the source record/event;
- the required action;
- the owner (rep, manager, operations/CSM, installer, or other role);
- the due date/SLA;
- evidence and confidence;
- escalation status.

The system should notify the rep when rep action or response is required, notify managers when a deal is at risk or stalled, and support centralized installer/CSM communication with a complete history.

AI recommendations may identify and prioritize actions, but sensitive lifecycle, financial, or customer-facing state changes require explicit authorization according to role and workflow policy.

## 6. Financial event model

Field Sales OS and Finance V1 must distinguish operational forecasts from accounting facts:

- expected revenue when a deal is won;
- expected commission;
- installer approval;
- contracted revenue;
- installation-qualified revenue;
- invoice/payment events;
- actual cash received;
- rep commission payable;
- cancellations, clawbacks, and reversals.

Route Blitzer activity should not automatically become a posted accounting entry. Financial entries must be generated from verified financial events and remain subject to Finance V1’s balanced, immutable, auditable ledger rules.

## 7. Data integrity and history

All imported updates and corrections must preserve historical context. The system must be able to answer:

- When did the deal change stage?
- Which source reported the change?
- What was the external source status?
- What normalized status did Field Sales OS assign?
- What action was required and who owned it?
- Was the action completed within SLA?
- Who corrected or overrode the data?
- What did the system believe about the deal at a prior point in time?

Source identity, retrieval time, payload/version metadata, mapping version, and correction lineage must be retained.

## 8. Owner access experience

The owner view should present the combined commercial and operational picture without forcing the owner to work across separate systems:

- field funnel and deal outcomes from Route Blitzer;
- installer pipeline and bottlenecks;
- installation and payment progression;
- revenue and commission forecast versus actual;
- stalled-deal action queue;
- installer performance comparison;
- campaign and territory economics;
- Finance V1 controls and exports;
- AI-generated decisions, risks, and next actions.

Representatives should see the deal and action information relevant to their assigned work. Manager and operations access should be configurable by role. Finance permissions must remain separate and more restrictive than ordinary field visibility.

## 9. Reference model

The Merdeka AI description supplied on 2026-08-25 is a product reference for the desired middleware behavior, including:

- real-time project visibility from submission to installation;
- automated notifications;
- commission reminders and validation;
- escalation and CSM collaboration;
- multi-EPC CRM synchronization;
- hierarchy reporting;
- installer-level operational metrics;
- AI bottleneck detection and next-action suggestions;
- centralized resources and communication history.

It is a reference model, not a source of authoritative stage names or implementation data.

## 10. Agreed implementation direction

Build a governed Field Sales OS data spine with:

1. generated canonical deal IDs;
2. Route Blitzer ingestion and normalized read models;
3. installer integration adapters with configurable mappings;
4. append-only lifecycle events and synchronization history;
5. stage-specific ownership, SLA, notification, and escalation rules;
6. AI monitoring and next-action generation;
7. Finance V1 linked through explicit financial events;
8. owner-level combined reporting and controls;
9. tenant isolation and installer-specific configuration;
10. human approval boundaries for sensitive status and accounting changes.

The next implementation discovery gate is the first installer/EPC integration: obtain its API or sample payloads, enumerate authoritative statuses, define mappings, identify required fields/documents, and establish notification/escalation ownership.
