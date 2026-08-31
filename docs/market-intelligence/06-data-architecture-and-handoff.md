# Proposed normalized data architecture and Route Blitzer handoff

Date: 2026-08-20
Status: Design only; no migration authorized
Target ownership: MindVault Field Sales OS, tenant-scoped PostgreSQL

## 1. Architecture principles

1. Market Intelligence canonical facts live in Field Sales OS, not Route Blitzer.
2. Route Blitzer remains authoritative for campaigns after draft creation, territory/zones/routes, homes used in execution, visits, appointments, sales and execution attribution.
3. External facts are observations with source/version/effective dates, not mutable columns pretending to be timeless truth.
4. Stable high-value relationships are normalized; immutable decision evidence is snapshotted.
5. Geometry uses canonical IDs and versioned shape records. PostGIS is recommended only after extension/deployment support is verified.
6. Every tenant-owned row includes `company_id`; global public-source rows have explicit global scope and immutable source lineage.
7. Confidential installer economics has field-level/row-level policy separate from operational pathway facts.
8. LLM output is explanation, never the source of record.

## 2. Core entities

Naming is illustrative. Final migration names must be checked against the live MindVault schema.

### 2.1 Source and provenance

#### `mi_sources`

One logical publisher/dataset/API/contract.

- `id`
- `scope`: global or company
- `company_id` nullable only for approved global source
- `key`, `name`
- `publisher`
- `authority_class`
- `access_method`
- `canonical_url`
- `cost_class`
- `license_summary`
- `allowed_uses`
- `storage_policy`
- `derived_data_policy`
- `attribution_text`
- `review_status`
- `owner_member_id`
- timestamps

#### `mi_source_versions`

Immutable acquired release/snapshot.

- `id`, `source_id`
- `external_version`
- `published_at`, `effective_from`, `effective_to`
- `retrieved_at`
- `content_checksum`
- `schema_version`
- `raw_artifact_ref` (approved object-storage reference, not repository path)
- `coverage_summary`
- `license_snapshot_ref`
- `supersedes_id`
- `ingestion_status`
- `validation_report`

#### `mi_source_observations`

Generic sparse facts that do not justify a dedicated domain table.

- subject type/ref
- factor key
- typed numeric/text/boolean/date/JSON value fields
- unit
- geographic resolution
- evidence class
- observed/effective times
- source version/record ID
- confidence and conflict state
- permitted-use state
- correction/supersession lineage

Use dedicated normalized tables for frequently joined domain facts; use this table for extensible evidence.

### 2.2 Canonical geography

#### `mi_geographies`

Stable conceptual geography.

- `id`
- `geography_type`: country, state, CBSA, county, tract, block_group, ZCTA, ZIP input, utility territory, municipality, neighborhood, parcel, address radius, custom polygon
- `authority`
- `external_id` (GEOID/CBSA/provider ID)
- `name`
- parent reference where authoritative

Unique key includes type, authority and external ID.

#### `mi_geography_versions`

- `geography_id`
- `vintage`
- `effective_from`, `effective_to`
- geometry or approved geometry object reference
- geometry checksum
- source version
- precision/resolution
- validation status

#### `mi_geography_crosswalks`

- from/to geography version
- relation: contains, within, intersects, overlaps, centroid_in, address_match
- overlap area/population/parcel count when calculated
- method/version
- confidence

Never assert `contains` from ZIP label equality.

### 2.3 Target-market portfolio

#### `mi_target_markets`

- `company_id`
- key/name/status
- portfolio geography version
- operational definition text
- monitoring enabled
- owner/manager
- default product strategy
- current recommended scenario reference

#### `mi_target_market_versions`

Immutable leader-approved inclusion/exclusion sets and operational assumptions.

#### `mi_saved_market_monitors`

- market/version
- monitored factor/source
- materiality policy
- cadence
- last checked/source version
- state

#### `mi_market_change_events`

- old/new source versions
- changed facts
- affected scenarios/campaigns
- calculated materiality
- leader impact summary
- alert state/disposition

### 2.4 Energy communities

#### `mi_energy_community_designations`

- geography version
- category: statistical_area, coal_closure, brownfield
- qualification status
- qualification/effective interval
- accepted vintage (where relevant)
- tract type/reason for Coal Closure
- official category/source version/record
- supersession/correction

Brownfield records require parcel/site evidence and may not be created from a map color.

#### `mi_energy_community_interpretations`

Separate, approved interpretations:

- designation reference
- tax-credit/pathway type
- homeowner-applicability state
- installer/pathway-applicability state
- interpretation effective interval
- evidence/approver
- disclaimer

This prevents designation from silently becoming customer benefit or compensation.

### 2.5 Utility, tariffs, programs and incentives

#### `mi_utilities`

Legal/provider identity and regulator identifiers.

#### `mi_utility_territory_versions`

Utility + geography version/geometry + source/effective period.

#### `mi_utility_service_observations`

Address/parcel service matches with method, confidence, source and date.

#### `mi_tariffs` and `mi_tariff_versions`

Stable tariff/rate class plus immutable filed version/effective interval.

#### `mi_tariff_components`

Normalized fixed, volumetric, demand, time, rider, supply, transmission, tax and export components with units/formulas.

#### `mi_interconnection_rules`

Utility, jurisdiction, system class, rule/version, stage requirements, documented clocks, source/effective period.

#### `mi_programs` / `mi_program_versions`

State/utility incentive or program with eligibility, amount formula, block/allocation, effective interval and source.

Do not use a generic `incentive_amount` without eligibility and source version.

### 2.6 Installer and partnership pathway

#### `mi_installers`

Tenant-approved entity identity, legal names/DBAs, public standing references.

#### `mi_partnership_pathways`

One relationship route, even if installer repeats:

- broker/group-to-installer or direct
- governing agreement/version
- status/effective interval
- relationship owner
- trust/history state
- confidentiality policy

#### `mi_installer_market_capabilities`

Normalized join:

- installer
- pathway
- market/geography
- utility
- product/product pathway
- ownership/finance model
- service status
- capacity period
- evidence/source and expiry

#### `mi_installer_quality_periods`

- cohort period and dimensions
- contracts, finance decisions, cancellations, installations, PTO
- stage durations
- quality/warranty/complaint evidence
- sample size/coverage/confidence

#### `mi_pathway_economics_versions`

Restricted table:

- redline/commission/bonus/clawback/payment milestone
- currency/formula
- effective interval
- source agreement
- approval status
- permitted roles

Never copy restricted economics into unrestricted snapshots or Route Blitzer packages.

### 2.7 Product catalog and pathways

#### `mi_products`

Workspace-configurable catalog, not hard-coded HVAC/solar/battery.

#### `mi_product_versions`

Terms, eligibility concepts and active state.

#### `mi_product_pathways`

Examples: new solar, solar-ready, solar+roof, solar+battery, roof-first, existing-solar+battery, HVAC cross-sell, ineligible. Contains required capability and hard-rule keys, not hard-coded UI logic.

### 2.8 ICP and model governance

#### `mi_icp_profiles` / `mi_icp_versions`

- name/status
- versioned hard rules, exclusions and factor weights
- geography/product/pathway constraints
- source minimums
- approved conversational interpretation
- approver/effective interval

Normalize rule identities and weight rows; store the frozen interpreted document as JSON snapshot for audit.

#### `mi_model_definitions` / `mi_model_versions`

- model ID/version/status
- formula/rule registry
- normalization anchors
- minimum coverage/confidence policies
- approved factor weights
- code artifact/version
- validation report

#### `mi_model_rules`

Stable rule key, input contract, severity, output type, explanation template.

### 2.9 Property/home analytical inventory

Field Sales OS should avoid becoming a second Route Blitzer operational home editor.

#### `mi_properties`

Analytical canonical property/building/parcel identity, with restricted address fields if needed.

#### `mi_property_identity_links`

Parcel/address/building/source IDs and later Route Blitzer home reference. Store match method/confidence and avoid display-name joins.

#### `mi_property_factor_observations`

Dedicated high-volume factor observations or partitioned domain tables for solar/roof/property facts.

#### `mi_property_pathway_classifications`

Versioned derived classification by property, ICP, model, product pathway and source snapshot. It is analytical, not an operational disposition.

### 2.10 Analysis and scenarios

#### `mi_analysis_runs`

- market/version
- model/ICP versions
- source snapshot manifest
- started/completed/status
- code version
- validation checksum

#### `mi_market_analysis_snapshots`

Market-level immutable JSON result plus normalized searchable summary columns.

#### `mi_area_analysis_snapshots`

Tract/neighborhood/cluster immutable outputs.

#### `mi_property_analysis_snapshots`

Only when needed for approved home-level inventory; access restricted.

#### `mi_scenarios` / `mi_scenario_versions`

- selected region/installer/pathway/product/capacity
- assumption-set reference
- status: draft, ready_for_review, approved, rejected, superseded
- leader disposition

#### `mi_scenario_assumptions`

Normalized assumption key, case, value/unit, source class, range, editable flag, approval.

#### `mi_scenario_outputs`

Searchable summary:

- inventory counts
- attempts/capacity
- funnel ranges
- installed outcomes
- customer benefit state
- team economics restricted reference
- rank/confidence/readiness

#### `mi_readiness_findings`

Blocker/warning/info with rule, source, subject, severity and state.

#### `mi_overrides`

Actor, role, reason, finding, before/after disposition, expiry and approval. No deletion of original finding.

### 2.11 Campaign package, outcomes and returns

#### `mi_campaign_packages`

Approved immutable package and contract version.

#### `mi_campaign_package_deliveries`

Idempotency, target system, request/response references, status and verification. Future only.

#### `mi_outcome_events`

Normalized source-linked events from Route Blitzer and downstream systems with correction lineage and maturity state.

#### `mi_retrospective_snapshots`

Immediate or mature clock, forecast-versus-actual, inventory remaining, execution/market decomposition.

#### `mi_return_campaign_links`

Prior campaign, new scenario/package/campaign, relationship, cooling period, remaining-inventory snapshot. A return is never the old campaign continued.

## 3. Normalized tables versus JSON snapshots

### Normalize when

- identity is stable and reused;
- joins/filtering/permissions are frequent;
- effective dates matter;
- a fact changes independently;
- constraints prevent invalid states;
- monitoring must compare versions;
- corrections and source lineage must be queryable.

Normalize geographies, sources/versions, designations, utilities/territories/tariffs, installers/pathways/capabilities, products, ICP/model versions, assumptions, readiness, overrides, package deliveries and outcomes.

### Snapshot JSON when

- preserving the exact complete input/output of a model run;
- freezing a source manifest;
- retaining a leader-approved scenario/package payload;
- storing factor explanations and sensitivity arrays whose schema evolves with model version;
- preserving external payloads after validation where allowed.

JSON snapshots are immutable, schema-versioned and checksummed. They do not replace normalized identity/effective-date tables.

### Never put only in JSON

- tenant/company scope;
- source identity/version/effective date;
- canonical geography identity;
- installer/pathway/utility/product identity;
- approval/disposition;
- sensitive-access class;
- idempotency/correction keys;
- current readiness severity;
- campaign/outcome links.

## 4. Geometry implementation decision

Recommended: PostGIS geometry/geography columns with GiST indexes for authoritative intersections. Before migration:

- verify production/test extension availability;
- verify backup/restore and migration permissions;
- choose SRID policy (store canonical WGS84 plus projected processing where needed);
- validate topology and invalid polygons;
- establish geometry-size and simplification policies;
- retain source geometry checksum and unmodified raw artifact.

If PostGIS is not available in the first slice, store canonical GEOIDs and versioned GeoJSON object references; perform bounded ingestion-time joins. Do not store ad hoc lat/lng-only approximations as authoritative boundaries.

## 5. Security and permissions

- global public datasets: read-only shared source versions after ingestion validation;
- tenant markets, ICP, scenarios, pathways: `company_id` row isolation;
- property/address data: restricted operational/analyst access;
- commercial terms: owner plus explicitly authorized manager only;
- rep view: approved priority and a few approved reasons, no confidential economics or uncertain personal inference;
- service credentials: environment/secret store only;
- all exports: purpose/role audit;
- source license restrictions: enforced as data policy, not documentation only.

## 6. Future approved campaign-package contract

Contract ID: `field_sales_os.route_blitzer_campaign_draft.v1`

This is a future write contract and is not part of the existing read-only connector. It requires separate authorization, integration credentials/scopes, tests and deployment review.

### 6.1 Payload shape

```json
{
  "contract_version": "field_sales_os.route_blitzer_campaign_draft.v1",
  "package_id": "immutable-uuid",
  "package_version": 1,
  "idempotency_key": "package-id:version",
  "generated_at": "RFC3339",
  "approved_at": "RFC3339",
  "approval": {
    "mindvault_company_ref": "server-owned-ref",
    "approved_by_member_ref": "server-owned-ref",
    "approved_fields": [
      "region",
      "installer_pathway",
      "customer_economics",
      "team",
      "draft_creation"
    ]
  },
  "source_snapshot": {
    "analysis_run_id": "uuid",
    "model_version": "field_sales_market_intelligence.expert_scenario.v0",
    "icp_version_id": "uuid",
    "manifest_checksum": "sha256"
  },
  "campaign": {
    "name": "leader-approved name",
    "objective": "leader-approved objective",
    "timezone": "America/New_York",
    "start_date": null,
    "end_date": null,
    "product_pathways": [
      {
        "product_code": "workspace-catalog-code",
        "pathway_code": "new_solar",
        "role": "targeting"
      }
    ],
    "installer_pathway_ref": "opaque-approved-ref",
    "capacity": {
      "selected_member_refs": [],
      "doors_per_rep_day": null,
      "reserve_percentage": null,
      "retry_policy_version": "uuid"
    }
  },
  "territory": {
    "market_ref": "uuid",
    "geography_version_refs": [],
    "approved_cluster_refs": [],
    "property_set_ref": null,
    "unique_property_count": null,
    "reserve_property_count": null
  },
  "readiness": {
    "state": "approved_for_draft_only",
    "warnings": [],
    "blockers": []
  },
  "restrictions": {
    "contains_confidential_economics": false,
    "auto_activate": false,
    "route_blitzer_may_edit_draft": true
  }
}
```

Unknown dates/team/capacity remain null and block activation in Route Blitzer. They are not invented to satisfy payload validation.

### 6.2 Explicit exclusions

Do not send:

- commissions, redlines, bonuses, broker contracts or customer-benefit calculations;
- source API keys or restricted raw data;
- model weights not needed for execution;
- unapproved personal/proxy attributes;
- Google or other provider data beyond contractual rights;
- homeowner bill/finance details;
- an activation command.

### 6.3 Route Blitzer behavior

- authenticate dedicated scoped integration identity;
- derive workspace/team server-side;
- reject cross-tenant or unknown member/property mappings;
- validate contract/schema/checksum/idempotency;
- create a **draft only**;
- map product codes through approved catalog mapping;
- map canonical property/territory refs without silently creating wrong homes;
- preserve package reference and source snapshot on campaign;
- return authoritative draft ID/deep link;
- require Route Blitzer manager approval for activation;
- never update an active/historical campaign from a revised package.

### 6.4 Write verification

A successful HTTP response is insufficient. Field Sales OS must read back the exact draft and verify:

- source package/version;
- workspace/team;
- product pathways;
- dates/team/capacity null/value behavior;
- territory/property counts and mapping rejects;
- status `draft`;
- no activation;
- no confidential fields.

## 7. Route Blitzer outcome contract extension

Extend the existing normalized read model later with:

- package/scenario reference on campaign facts;
- unique home and total-attempt measures;
- mature downstream event references;
- installer/pathway reference as an opaque approved identity;
- stage-specific outcome timestamps;
- return-campaign prior-campaign link;
- source correction/replay lineage.

MindVault should consume facts and references, not Route Blitzer map/media/home tables.

## 8. Migration sequence

No single giant migration.

1. source registry/version and canonical market/geography metadata;
2. geometry versions/crosswalks after PostGIS gate;
3. designation tables and ingestion runs;
4. market portfolio/monitoring;
5. utility/tariff/program entities;
6. installer/pathway/product/ICP governance;
7. analysis/scenario/snapshot/readiness/override entities;
8. property analytical identity/observations after privacy/license gate;
9. packages/deliveries after connector design approval;
10. outcomes/retrospectives/returns after downstream contract approval.

Every migration requires tenant isolation, rollback/forward-fix strategy, indexes, constraints, fixtures and isolated database tests.

## 9. Architecture acceptance tests

- no cross-tenant market/pathway/scenario read or write;
- source version/effective interval required for every external fact;
- prior analysis reproduces after a source update;
- 11-digit tract GEOIDs preserve leading zeroes;
- overlapping geographies coexist without ZIP coercion;
- unavailable facts remain unavailable;
- restricted pathway economics cannot reach manager/rep responses without permission;
- override preserves original finding;
- correction supersedes rather than double-counts;
- campaign package is immutable and idempotent;
- Route Blitzer draft read-back matches package and remains non-active;
- retrospective has distinct immediate/mature clocks;
- return campaign links to, but never mutates, prior campaign.
