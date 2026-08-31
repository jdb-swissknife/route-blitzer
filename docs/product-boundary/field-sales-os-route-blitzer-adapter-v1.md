# Route Blitzer → MindVault Field Sales OS adapter contract (v1)

Date: 2026-08-17
Status: foundation implemented; authenticated production connector not connected

## System ownership

Route Blitzer remains authoritative for:

- assigned territories, campaigns, homes, and routes;
- field visits and visit outcomes;
- appointment evidence and media;
- recordings and source transcripts;
- setter attribution tied to field activity;
- source links back to the operational record.

MindVault Field Sales OS owns:

- versioned advancement tracks and requirements;
- governed playbook and training content;
- evidence submissions and human training reviews;
- practice assessments and human readiness reviews;
- derived readiness state;
- authenticated rep coaching context;
- human promotion decisions and knowledge governance.

MindVault must not copy Route Blitzer’s visit database, media library, map, territory model, or campaign workflow.

## Implemented source-reference boundary

MindVault migration `042_field_sales_os_advancement.sql` adds tenant-scoped `sales_advancement_metrics` records. Each record includes:

- `company_id`
- `user_id`
- `track_id`
- `metric_key`
- `metric_value`
- `source_system`
- `source_record_id`
- `verification_status`: `pending`, `verified`, or `rejected`
- `observed_at`
- `verified_by` / `verified_at`
- extensible metadata JSON

The supported June Bug metric keys are:

- `appointments_set`
- `setter_attributed_closed_sales`

Only `verified` records count toward advancement. Pending records remain visibly pending. Missing records remain unavailable; MindVault does not infer zero-quality evidence, fake a connector, or claim Route Blitzer is connected.

## Interim ingestion endpoint

MindVault exposes:

`POST /api/sales/advancement/metrics`

This endpoint is tenant-authenticated and leader-only. It exists for controlled verification/import while the production adapter is designed. It is not a claim that an automated Route Blitzer connector exists.

## Future authenticated adapter

A production adapter should:

1. authenticate service-to-service without a rep browser token;
2. map the Route Blitzer company and rep to an authorized MindVault tenant/member;
3. send idempotent source records keyed by `source_system + source_record_id + metric_key`;
4. carry an authoritative Route Blitzer URL/reference rather than media blobs;
5. preserve appointment-setter attribution through closed sale;
6. distinguish source-observed, pending-verification, verified, and rejected states;
7. record retries and reject cross-tenant mappings;
8. support correction/replay without double counting;
9. expose connector health and last successful sync;
10. pass privacy, recording-consent, retention, and least-privilege review before activation.

## Explicit current status

For Twin Cities Solaris / June Bug, Route Blitzer verification is not connected. The Field Sales OS UI states this directly and shows production gates as unverified until real source records are imported or an authenticated adapter is activated.
