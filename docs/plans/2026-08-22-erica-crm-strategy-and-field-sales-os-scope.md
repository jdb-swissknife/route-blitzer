# Erica CRM Strategy and Field Sales OS Scope

Date: 2026-08-22
Owner: JB
Status: Owner discussion brief; no CRM selection or build authorization implied

## 1. Purpose

The purpose of this research is to decide how Erica's sales operation should handle customer and opportunity management:

1. recommend an existing CRM for Erica's team to use alongside Route Blitzer and Field Sales OS;
2. build the focused CRM capabilities Erica actually needs inside MindVault; or
3. use a hybrid approach: a lightweight MindVault-native field CRM with an optional connection to an external CRM.

The working premise is that MindVault is already becoming a light CRM and operating layer. The question is not whether to build a generic Salesforce replacement. The question is which customer, opportunity, follow-up, and lifecycle capabilities are necessary for Erica's field-sales business and where those capabilities should live.

## 2. Executive recommendation

### Recommended direction: hybrid, native-first for Erica's field-sales workflow

Build the minimum CRM capability required for Erica's setter-to-closer operation inside MindVault, while preserving a provider-neutral integration layer for HubSpot, Salesforce, Pipedrive, Close, Zoho, ServiceTitan, or another system when a client already has one.

Do not make an external CRM a prerequisite for the first Erica pilot.

Do not build a general-purpose CRM.

The native MindVault layer should focus on:

- people and households;
- property/customer context;
- field-sales leads and opportunities;
- appointments and setter-to-closer handoffs;
- activities and next actions;
- follow-up tasks;
- opportunity and closed-won state;
- downstream project or installer handoff references;
- owner and manager reporting;
- source-linked coaching and decision intelligence.

Route Blitzer should remain authoritative for field execution: homes, routes, campaigns, visits, visit outcomes, appointments created from field activity, setter attribution, closer assignment, and operational media.

When Erica or another client already uses a CRM, MindVault should connect to it rather than force migration. The external CRM can remain authoritative for customer relationship details, communications, broader pipeline, and downstream customer lifecycle where appropriate.

## 3. Product thesis

MindVault Field Sales OS should be positioned as:

> The operating and intelligence layer for field-sales teams. It connects field execution with customer relationship data, turns verified activity into coaching and management decisions, and provides a focused native CRM when a team does not already have one.

This creates three deployment modes without creating three products.

### Mode A — Existing CRM customer

The client keeps their CRM. MindVault connects Route Blitzer and the CRM, normalizes the important facts, and provides Field Sales OS reporting, coaching, training, and decision support.

### Mode B — No meaningful CRM

The client uses the MindVault-native light CRM for the field-sales workflow. There is no need to purchase or configure a large CRM before the team can operate.

### Mode C — Weak or fragmented CRM

MindVault becomes the operational field-sales layer while selected contacts, opportunities, appointments, and outcomes are synchronized to the existing CRM. The client can improve or replace the CRM later without losing the field-sales history.

## 4. Current implementation reality

MindVault already contains an initial CRM integration foundation:

- Composio-based connection flow;
- supported provider configuration for HubSpot, Salesforce, Pipedrive, Zoho, and Close;
- company-scoped CRM connection records;
- sync audit records;
- contact CRM identifiers and provider fields;
- contact push/sync behavior;
- CRM lookup and interaction tools in the owner/concierge chat surface;
- CRM status and sync surfaces in Settings;
- CRM references in contact UI concepts.

Relevant implementation files include:

- `/root/business/mindvault-platform/server/internal/composio/client.go`
- `/root/business/mindvault-platform/server/internal/handler/crm.go`
- `/root/business/mindvault-platform/server/internal/handler/chat_tools.go`
- `/root/business/mindvault-platform/server/migrations/033_crm_integration.sql`

This is a useful connector foundation, but it is not yet a complete field-sales CRM or a production Route Blitzer synchronization system.

The current CRM implementation is primarily contact-oriented. The next field-sales CRM work must address identity and lifecycle relationships across:

- Route Blitzer home/property;
- field visit;
- appointment;
- setter;
- closer;
- CRM contact/account;
- CRM opportunity/deal;
- closed-won outcome;
- installer or customer project.

## 5. System boundary

### Route Blitzer owns

- campaigns;
- territories, ZIPs, neighborhoods, routes, and homes;
- route assignment and field-day execution;
- visit creation and visit outcomes;
- appointment creation from field activity;
- setter attribution from the originating booking visit;
- closer assignment and return visits;
- field recordings, transcripts, media, and operational notes;
- map and home interaction.

### MindVault Field Sales OS owns

- normalized cross-system reporting;
- manager Command and decision queues;
- coaching and governed playbook content;
- training and advancement state;
- evidence review and knowledge governance;
- field-sales opportunity projection;
- follow-up and exception management;
- source provenance, confidence, freshness, and correction state;
- owner decision briefs and approval boundaries.

### External CRM owns when connected

- customer/contact/account records according to the client's chosen operating model;
- general relationship history;
- CRM pipeline stages;
- customer communications and CRM activities;
- broader sales or service workflows;
- CRM-native automations approved by the client.

### Installer/project system owns

- post-sale project execution;
- installation milestones;
- permitting, financing, equipment, scheduling, and fulfillment;
- sold-to-installed lifecycle events where that system is authoritative.

MindVault may maintain normalized references and lifecycle projections, but should not silently copy every operational table from another system.

## 6. External CRM options for Erica

The following is a decision framework, not a final vendor selection.

### HubSpot

Best candidate when Erica wants a broadly usable business CRM with contact, company, deal, activity, and follow-up concepts in one familiar product.

Potential fit:

- customer/contact management;
- lead and opportunity pipeline;
- communication history;
- manager visibility;
- future marketing or nurture workflows;
- a relatively accessible starting point for a small or growing team.

Potential concern:

- may become more system than the field team needs;
- field-specific setter/closer attribution and Route Blitzer activity will still require MindVault integration;
- pipeline configuration discipline will be necessary.

Preliminary position: strongest default external CRM candidate if Erica wants to sit on top of an existing general-purpose CRM.

### Pipedrive

Best candidate when the primary requirement is a simple, visual opportunity pipeline with low administrative complexity.

Potential fit:

- straightforward sales stages;
- simple deal ownership;
- manager pipeline visibility;
- fast adoption by a small team.

Potential concern:

- may require more surrounding tooling for field activity, coaching, training, and customer lifecycle;
- Route Blitzer-to-CRM attribution still needs a deliberate integration contract.

Preliminary position: strong alternative if simplicity of pipeline management is more important than a broader customer platform.

### Close

Best candidate when the sales process is heavily phone- and communication-oriented.

Potential fit:

- active inside-sales follow-up;
- call and email workflow;
- lead ownership and pipeline management.

Potential concern:

- may not be the natural center of gravity for a door-to-door field operation;
- does not remove the need for Route Blitzer and MindVault field execution layers.

Preliminary position: consider only if Erica's operation is moving substantially toward phone-based follow-up or inside sales.

### Salesforce

Best candidate for a larger organization with existing Salesforce administration, complex governance, or a requirement to integrate into an established enterprise ecosystem.

Potential fit:

- mature enterprise data model;
- extensive customization;
- complex reporting and integration ecosystem.

Potential concern:

- likely excessive operational and administrative weight for the first Erica pilot;
- higher implementation burden;
- field reps and managers may experience unnecessary complexity.

Preliminary position: do not select for the initial Erica build unless an existing Salesforce deployment already exists and must remain authoritative.

### ServiceTitan

ServiceTitan should be treated primarily as a service/installer/customer-lifecycle system rather than automatically as Erica's top-of-funnel field prospecting CRM.

Potential fit:

- HVAC or home-service customer records;
- sold-to-service lifecycle;
- estimates, jobs, scheduling, and fulfillment;
- downstream installer operations.

Potential concern:

- may not be the best field-sales prospecting and setter-to-closer workspace;
- may require MindVault and Route Blitzer to handle the pre-sale field-sales workflow;
- the right integration depends on what the installer actually uses it for.

Preliminary position: connect ServiceTitan downstream when it is the client's operational system, but do not assume it should replace Route Blitzer or become the sole front-end CRM for Erica's setter team.

## 7. Native light CRM scope for Erica

The native capability should be deliberately small and field-sales-specific.

### Core records

#### Person/contact

- stable MindVault ID;
- name;
- phone and email when permitted;
- communication consent or contactability state;
- external CRM references;
- source and provenance;
- duplicate/merge state.

#### Household/property

- stable property or household ID;
- Route Blitzer home reference;
- address or display location where permitted;
- campaign and neighborhood references;
- property qualification observations;
- customer/contact links;
- source and correction state.

The native CRM must not become a duplicate parcel and route database. Route Blitzer remains authoritative for map and home operations.

#### Opportunity

- stable opportunity ID;
- person/household links;
- originating campaign;
- originating visit;
- originating appointment;
- setter;
- closer;
- product or offering interest;
- current stage;
- estimated value;
- close outcome;
- next action;
- source authority;
- external CRM opportunity reference;
- downstream project reference.

#### Activity

- visit reference;
- appointment reference;
- call, email, note, or follow-up activity;
- actor;
- timestamp;
- next-action date;
- source system;
- authoritative deep link;
- privacy and retention state.

Raw Route Blitzer recordings, transcripts, and media should remain in Route Blitzer unless a separately approved consent, retention, and transfer policy allows otherwise.

#### Task/follow-up

- owner;
- due date;
- task type;
- linked opportunity/contact/appointment;
- status;
- escalation state;
- completion evidence;
- source or creator.

### Required workflows

1. A rep logs a field visit in Route Blitzer.
2. A booked outcome creates or updates an opportunity projection.
3. Setter attribution is preserved from the original booking visit.
4. A manager assigns or confirms a closer.
5. The handoff contains the required information.
6. The opportunity enters a follow-up queue.
7. Appointment outcomes update the opportunity projection.
8. Closed-won attribution remains linked to setter and closer.
9. The opportunity can be linked to an external CRM record if one exists.
10. The opportunity can be handed off to an installer/project lifecycle.
11. Managers can see leakage, overdue follow-up, and incomplete handoffs.
12. Every important fact shows source, freshness, and correction state.

## 8. What should not be built initially

Do not build these as part of Erica CRM v1:

- a generic Salesforce clone;
- a second route planner;
- a second home map;
- a second campaign editor;
- a duplicate visit logger disconnected from Route Blitzer;
- full marketing automation;
- mass outbound email campaigns;
- billing or accounting;
- quoting and contract generation;
- full installer ERP functionality;
- autonomous CRM stage movement;
- autonomous customer messaging;
- opaque rep scoring;
- commission payout calculation before compensation rules are approved;
- unrestricted import of recordings, transcripts, or homeowner notes.

## 9. Recommended architecture

### Normalized internal model

MindVault should have a provider-neutral model for:

- contact/person;
- household/account;
- opportunity;
- appointment;
- activity;
- task;
- deal/project reference;
- external identity mapping;
- source observation;
- synchronization status.

### External identity mapping

A mapping record should link stable identities across systems without relying on display names:

- `source_system`;
- `source_record_type`;
- `source_record_id`;
- `mindvault_record_type`;
- `mindvault_record_id`;
- `provider`;
- `external_record_id`;
- mapping status;
- match method;
- confidence;
- created/verified/updated timestamps;
- correction or merge lineage.

### Connector strategy

Use an internal adapter interface with provider-specific implementations.

Composio is useful for initial OAuth and common CRM operations. It should not be the only abstraction for the normalized contract. Reliable synchronization still requires:

- deterministic mappings;
- idempotency keys;
- cursor or event handling;
- field-mapping versioning;
- retries and replay;
- correction handling;
- health and freshness reporting;
- tenant-safe authorization;
- provider-specific validation.

### Direction of synchronization

Initial synchronization should be explicit and controlled:

- Route Blitzer to MindVault: field facts and attribution;
- CRM to MindVault: customer and opportunity references, selected stages, activities;
- MindVault to CRM: approved appointment, handoff, opportunity, and activity updates;
- MindVault to Route Blitzer: no operational writes in the first connector version unless separately authorized.

The system must show whether a value is:

- source observed;
- normalized;
- pending verification;
- verified;
- rejected;
- stale;
- unavailable;
- corrected.

## 10. Decision criteria for Erica

Before selecting an external CRM or authorizing native build scope, document the answers to these questions:

### Current operation

1. Does Erica already use a CRM today?
2. If yes, which one and who actually uses it?
3. Is it used by setters, closers, managers, installers, or office staff?
4. What records are currently kept there?
5. What is routinely missing or out of date?
6. Is the main problem data entry, follow-up, manager visibility, customer communication, or post-sale handoff?

### Sales motion

1. How many setters and closers are active?
2. Are setters and closers separate roles every day?
3. How are appointments assigned and reassigned?
4. Which events must produce a follow-up task?
5. What does a complete handoff require?
6. What is the true definition of closed won?
7. When should setter credit be considered final?
8. What happens after a sale: installer, service company, financing partner, or another system?

### Customer data

1. What contact information is collected at the door?
2. What consent is required for phone, SMS, and email follow-up?
3. Are homeowner notes or recordings retained?
4. Which users are allowed to view customer information?
5. Which data should never leave Route Blitzer?

### Commercial requirements

1. Does Erica need CRM selection advice for her own team or for future clients?
2. Does the client want to own their CRM subscription directly?
3. Is the desired offer a managed MindVault implementation, software subscription, or both?
4. How much configuration can the team maintain without JB/MindVault support?
5. What must work in the first customer pilot?

## 11. Provisional decision matrix

| Situation | Recommended path |
|---|---|
| Erica has no usable CRM | Build/use MindVault light CRM first |
| Erica has a simple existing CRM and wants minimal change | Connect it; keep MindVault as Field Sales OS |
| Erica wants a broad general-purpose CRM | Evaluate HubSpot first, then Pipedrive based on simplicity needs |
| Erica's operation is phone-heavy | Evaluate Close |
| Erica already has enterprise Salesforce | Integrate; do not force migration |
| Erica's installer uses ServiceTitan | Treat ServiceTitan as downstream/service lifecycle authority and connect it |
| Erica needs field routes, home visits, and setter attribution | Keep Route Blitzer authoritative |
| Erica needs manager intelligence, coaching, and advancement | Keep MindVault Field Sales OS authoritative |

## 12. Build sequence

### Phase 0 — Erica workflow discovery

Output:

- current-system inventory;
- lifecycle map from door to installation;
- required fields and permissions;
- CRM decision scorecard;
- explicit data-retention and consent requirements.

### Phase 1 — Native field-sales opportunity layer

Build:

- opportunity and handoff model;
- contact/household references;
- tasks and next actions;
- setter/closer participant ledger;
- source-linked timeline;
- manager follow-up queue;
- Route Blitzer deep links;
- verified/unavailable/stale states.

### Phase 2 — Route Blitzer connector

Build and activate only after Route Blitzer field identity is trustworthy:

- server-to-server authentication;
- workspace/team/member mapping;
- snapshot and changes contract;
- visits, appointments, attribution, and closed-won facts;
- correction/replay behavior;
- connector health and freshness.

The current Altoona home-selection and building-footprint issue should be resolved before CRM downstream synchronization is treated as reliable.

### Phase 3 — External CRM adapter

Start with one provider selected from Erica's actual need. The likely first candidates are:

1. HubSpot for broad general-purpose customer and pipeline needs;
2. Pipedrive for a simple pipeline-centered workflow;
3. ServiceTitan downstream when the installer/service lifecycle requires it.

Do not implement every provider at once. Prove one complete lifecycle from field visit to CRM record to manager report.

### Phase 4 — Closed-won and installer handoff

Add:

- deal/project reference;
- setter and closer attribution ledger;
- downstream project event mapping;
- sold-to-installed visibility;
- exception ownership across rep, installer, customer, financing, permitting, and equipment.

### Phase 5 — Chief of Staff decision intelligence

Once the normalized facts are trustworthy, the Chief of Staff can produce evidence-backed recommendations around:

- funnel leakage;
- overdue follow-up;
- appointment and handoff risk;
- territory allocation;
- campaign pace;
- representative coaching priorities;
- sold-to-installed readiness.

The LLM should explain and orchestrate from source-linked facts. It must not author facts or autonomously mutate CRM stages, customer records, or Route Blitzer operations.

## 13. Definition of success

This strategy is successful when Erica can:

1. operate the field day in Route Blitzer without duplicate route or visit workflows;
2. see every meaningful opportunity from originating visit through handoff and outcome;
3. preserve setter and closer attribution;
4. see who needs follow-up and why;
5. connect to an existing CRM without losing Field Sales OS functionality;
6. operate without an external CRM when necessary;
7. move to another CRM later without losing the normalized MindVault history;
8. provide managers with current, source-linked, evidence-backed reports;
9. keep customer data, recordings, and operational records within approved boundaries;
10. avoid paying for or administering a general-purpose CRM that the team will not use.

## 14. Immediate discussion decision

For the next Erica conversation, the proposed position is:

> We do not need to choose between Route Blitzer and a CRM. Route Blitzer is the field execution system. MindVault Field Sales OS is the management, coaching, and intelligence layer. If Erica already has a CRM, we connect it. If she does not, we provide the small amount of CRM functionality her setter-to-closer workflow actually needs. HubSpot is the first external CRM candidate to evaluate, but it should not be imposed before we understand her current process and downstream installer system.

The first decision to make with Erica is therefore not “Which CRM do you prefer?” It is:

> Which customer and opportunity lifecycle does Erica need to manage from the first door visit through the final installation, and which existing system, if any, is genuinely trusted at each step?

That answer determines whether the next build is a connector, a native opportunity layer, or both.
