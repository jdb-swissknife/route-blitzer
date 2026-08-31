# Field Sales OS Architecture Map

**Date:** 2026-08-25  
**Status:** Agreed architecture visualization  
**Related decision record:** `2026-08-25-field-sales-os-data-spine-and-finance-architecture.md`

## Mermaid architecture map

```mermaid
flowchart LR
  %% ================================================================
  %% EXTERNAL SYSTEMS
  %% ================================================================
  subgraph EXT[External systems and actors]
    RB[Route Blitzer\nField execution system]
    INST[Installer / EPC network\nMultiple installer systems]
    BANK[Bank and payment sources\nCSV / bank feeds]
    ACCT[Optional accounting destinations\nQuickBooks / Xero / Wave / FreshBooks]
    USERS[Users\nReps · Managers · Owners · Ops/CSM]
    MSG[Notification channels\nIn-app · Email · SMS]
  end

  RB_DATA[Leads · homes · visits · appointments\ncampaigns · territories · deals won]
  INST_DATA[Installer project status · documents\nengineering · permits · financing · scheduling\ninstallation · PTO · payment · fallout]
  RB --> RB_DATA
  INST --> INST_DATA

  %% ================================================================
  %% MINDVAULT / FIELD SALES OS
  %% ================================================================
  subgraph MV[MindVault: Field Sales OS operating layer]
    subgraph EDGE[Integration and ingestion boundary]
      API[Authenticated API gateway]
      RBA[Route Blitzer adapter\nAPI · webhook · polling]
      IA[Installer adapter framework\nAPI · webhook · CSV · manual intake]
      RAW[Source capture and provenance\nraw payloads · retrieval time · source version]
      MAP[Installer mapping registry\nstatus · field · document · SLA mappings]
    end

    subgraph SPINE[Canonical Field Sales data spine]
      ID[Identity and record resolution\ncanonical FSOS deal ID]
      DEAL[Unified deal record\nFSOS-DEAL-xxxxxx]
      LIFE[Lifecycle event store\nappend-only stage history]
      REF[External ID registry\nRoute Blitzer · installer · customer · finance IDs]
      DOC[Document and evidence index\nsource-linked artifacts]
    end

    subgraph OPS[Operational intelligence and workflow]
      RULES[Workflow rules and SLA engine]
      AGENT[AI lifecycle agent\nbottleneck detection · next action]
      ACTIONS[Action queue and escalation manager\nowner · due date · evidence · status]
      ANALYTICS[Analytics and decision intelligence\nfunnel · conversion · installer · territory · ROI]
      COS[Chief of Staff / owner decision layer\nrisks · recommendations · scenarios]
    end

    subgraph FIN[Finance V1: MindVault financial-control module]
      FEV[Verified financial-event bridge\nforecast · contract · install · invoice · payment]
      LEDGER[Double-entry ledger\nimmutable posted entries]
      COA[Chart of accounts · contacts · commissions]
      BANKIMP[Bank import and reconciliation]
      EXPORT[Transfer-ready exports\nCSV / audit package]
    end

    subgraph UX[Role-based Field Sales OS experience]
      REP[Rep workspace\nassigned deals · required actions · alerts]
      MGR[Manager workspace\nteam · campaign · installer health]
      OWNER[Owner Access\ncommercial command center]
      FINUI[Owner Access → Finance\nFinance V1 interface]
    end

    subgraph GOV[Cross-cutting controls]
      AUTH[Tenant isolation and RBAC\nowner · manager · rep · ops/CSM]
      AUDIT[Audit and correction lineage]
      HEALTH[Connector health and sync status]
      KNOW[Governed knowledge and policies]
    end
  end

  %% Inbound Route Blitzer flow
  RB_DATA --> RBA
  RBA --> RAW
  RBA -. deep links / operational actions .-> RB

  %% Inbound installer flow
  INST_DATA --> IA
  IA --> RAW
  IA <--> MAP
  IA -. outbound requests / status questions .-> INST

  %% Common ingestion path
  RAW --> ID
  MAP --> ID
  ID --> DEAL
  ID --> REF
  ID --> LIFE
  RAW --> DOC
  LIFE --> DOC

  %% Workflow and intelligence
  DEAL --> RULES
  LIFE --> RULES
  DOC --> RULES
  RULES --> AGENT
  DEAL --> AGENT
  LIFE --> AGENT
  KNOW --> AGENT
  AGENT --> ACTIONS
  ACTIONS --> LIFE
  ACTIONS --> REP
  ACTIONS --> MGR
  ACTIONS --> OWNER
  ACTIONS --> MSG
  ACTIONS -. rep / manager / ops response .-> API
  API -. authorized operational action .-> RBA
  API -. authorized installer follow-up .-> IA

  %% Analytics
  DEAL --> ANALYTICS
  LIFE --> ANALYTICS
  REF --> ANALYTICS
  DOC --> ANALYTICS
  ANALYTICS --> COS
  ANALYTICS --> OWNER
  ANALYTICS --> MGR
  ANALYTICS --> REP
  COS --> OWNER

  %% Finance flow
  DEAL --> FEV
  LIFE --> FEV
  INST_DATA -. verified payment / settlement facts .-> FEV
  FEV --> LEDGER
  COA --> LEDGER
  BANK --> BANKIMP
  BANKIMP --> LEDGER
  LEDGER --> EXPORT
  LEDGER --> ANALYTICS
  LEDGER --> FINUI
  FINUI --> LEDGER
  EXPORT --> ACCT

  %% User/UI/API boundary
  USERS --> API
  API --> REP
  API --> MGR
  API --> OWNER
  API --> FINUI
  REP --> API
  MGR --> API
  OWNER --> API

  %% Governance overlays
  AUTH -. controls .-> API
  AUTH -. controls .-> RBA
  AUTH -. controls .-> IA
  AUTH -. scopes .-> DEAL
  AUTH -. scopes .-> LEDGER
  AUDIT -. records .-> RAW
  AUDIT -. records .-> LIFE
  AUDIT -. records .-> LEDGER
  HEALTH -. monitors .-> RBA
  HEALTH -. monitors .-> IA
  KNOW -. governed context .-> AGENT

  %% Styles
  classDef external fill:#e8eef7,stroke:#315b8a,color:#10243e
  classDef edge fill:#eaf7f4,stroke:#16806a,color:#103d35
  classDef spine fill:#fff4d6,stroke:#b7791f,color:#4a2d05
  classDef intelligence fill:#f2eaff,stroke:#7546a8,color:#2c1747
  classDef finance fill:#e8f5e9,stroke:#3d8248,color:#173d1c
  classDef ux fill:#ffe9e2,stroke:#b74b32,color:#4a1d14
  classDef gov fill:#f1f1f1,stroke:#606060,color:#222

  class RB,INST,BANK,ACCT,USERS,MSG,RB_DATA,INST_DATA external
  class API,RBA,IA,RAW,MAP edge
  class ID,DEAL,LIFE,REF,DOC spine
  class RULES,AGENT,ACTIONS,ANALYTICS,COS intelligence
  class FEV,LEDGER,COA,BANKIMP,EXPORT finance
  class REP,MGR,OWNER,FINUI ux
  class AUTH,AUDIT,HEALTH,KNOW gov
```

## Simplified branch view

```text
                         ┌──────────────────────────┐
                         │       ROUTE BLITZER       │
                         │ field execution + deals   │
                         └────────────┬─────────────┘
                                      │ API/webhook/poll
                                      ▼
┌────────────────────────────────────────────────────────────────────────┐
│                    MINDVAULT / FIELD SALES OS                          │
│                                                                        │
│  Ingestion → Provenance → Identity resolution → FSOS canonical deal    │
│                                      │                                 │
│                                      ▼                                 │
│                 Append-only lifecycle + external ID map                 │
│                         │              │                               │
│                         │              ├── Analytics / COS              │
│                         │              ├── AI workflow agent             │
│                         │              └── Rep / Manager / Owner UI      │
│                         │                                               │
│                         ▼                                               │
│       Installer-specific stage mappings, SLAs, actions, escalations      │
│                         ▲                                               │
│                         │ API/webhook/CSV/manual                         │
└─────────────────────────┼──────────────────────────────────────────────┘
                          │
                          ▼
              ┌────────────────────────────┐
              │     INSTALLER / EPC CRM     │
              │ design → permits → install  │
              │ PTO → payment → settlement  │
              └────────────────────────────┘

       Verified financial events only
       ┌─────────────────────────────────────────────────────────────────┐
       │ Field Sales OS deal/lifecycle events                            │
       │ + installer payment/settlement facts                            │
       └──────────────────────────────┬──────────────────────────────────┘
                                      ▼
                  ┌────────────────────────────────┐
                  │ FINANCE V1 — inside MindVault   │
                  │ ledger · accounts · commissions │
                  │ bank import · reversals · export│
                  └───────────────┬────────────────┘
                                  │
                     ┌────────────┴─────────────┐
                     ▼                          ▼
          Owner Access → Finance       QuickBooks/Xero/etc. export
```

## Main internal branches

### 1. Integration branch

Connects Route Blitzer and installer systems to Field Sales OS through authenticated, tenant-scoped adapters. It preserves raw source payloads and synchronization metadata before normalization.

### 2. Canonical data-spine branch

Creates the Field Sales OS deal ID and maintains the normalized deal, external-ID registry, lifecycle events, documents, and correction lineage.

### 3. Installer workflow branch

Maps each installer’s statuses into the common lifecycle, applies installer-specific SLAs and dependencies, and creates actions or escalations when a deal is stalled or requires a response.

### 4. AI and decision-intelligence branch

Reads lifecycle, installer, field, financial, document, and governed-knowledge data. It produces explanations, risk signals, next actions, coaching, and owner-level recommendations. It does not silently make sensitive financial or customer-facing changes.

### 5. Finance branch

Receives verified financial events rather than treating every operational event as an accounting transaction. It maintains the authoritative MindVault ledger and provides owner-facing financial controls and transfer-ready exports.

### 6. Experience branch

Provides separate views for representatives, managers, owners, and operations/CSM users. All views use the Field Sales OS API and permission model; users do not connect directly to external installer or Route Blitzer databases.

### 7. Governance branch

Applies tenant isolation, role-based access, source provenance, audit history, synchronization health, correction lineage, document evidence, and human approval boundaries.

## Interconnectivity rules

1. External systems communicate through adapters, never directly with the UI.
2. Every external record is mapped to a generated Field Sales OS deal ID.
3. Raw source data is retained with source, retrieval time, version, and synchronization metadata.
4. Installer stages are configurable and mapped into normalized Field Sales OS categories.
5. Lifecycle changes are append-only events; corrections create new lineage rather than erasing history.
6. AI actions reference a deal, stage, source evidence, responsible owner, due date, and escalation state.
7. Route Blitzer remains authoritative for field-execution facts.
8. Each installer remains authoritative for its own fulfillment status until synchronized and verified.
9. Finance V1 remains authoritative for posted accounting entries.
10. Route Blitzer events create forecasts or operational metrics; verified financial events create Finance V1 entries.
11. All tenant, role, and source boundaries are enforced server-side.
12. Owner Access combines operational, installer, analytical, and financial views without merging their underlying authorities.

## Key URLs and module locations

- Route Blitzer operational application: `https://route-blitzer.trustmvs.com`
- Field Sales OS preview shell: `https://app.trustmvs.com/field-sales-preview/`
- Current Finance V1 route: `https://app.trustmvs.com/dashboard/finance`
- Field Sales OS architecture record: `docs/field-sales-os/2026-08-25-field-sales-os-data-spine-and-finance-architecture.md`
