# S50 Isolated Deployment and Deployed QA

QA time: 2026-08-24
Authorization: JB approved isolated deployment and deployed QA. This environment is synthetic/local-only and does not authorize live Erica data, production credentials, production routing, or broader rollout.

## Deployment boundary

Two isolated application processes were started on non-production loopback ports:

- MindVault server/UI: `http://127.0.0.1:18180`
- Route Blitzer API: `http://127.0.0.1:18199`

MindVault:

- disposable database: `s50_mindvault_deploy_20260824_2206`;
- static UI directory: `/root/business/mindvault-platform/ui/out`;
- background workers disabled;
- connector flag: `MINDVAULT_ROUTE_BLITZER_CONNECTOR_ENABLED=false`;
- Route Blitzer source URL/token/mapping variables were unset.

Route Blitzer:

- disposable database: `s50_route_blitzer_e2e_20260824_221200_30123`;
- server-owned integration configuration: `[]`;
- connector disabled outside disposable requests;
- no production/shared database, DNS, Cloudflare route, stable hostname, or live service was changed.

The isolated application processes remain running for local QA. The temporary Chrome process used for automated QA was stopped after verification.

## HTTP deployment verification

MindVault:

- `/health`: HTTP 200, `{"status":"ok"}`;
- `/`: HTTP 200;
- `/field-sales-preview/`: HTTP 200;
- preview response: 82,312 bytes;
- preview title: `Field Sales OS — Command, My Field Day, Governance & Advancement Preview`.

Route Blitzer:

- `/api/healthz`: HTTP 200, `{"status":"ok"}`;
- connector capabilities with disabled configuration: HTTP 503, `CONNECTOR_DISABLED`;
- connector snapshot with disabled configuration: HTTP 503, `CONNECTOR_DISABLED`;
- connector POST attempt: HTTP 401;
- connector snapshot response: explicit `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate`;
- isolated connector audit rows after disabled-path verification: 0.

## Authenticated deployed API verification

A disposable owner account and disposable member account were created only in the isolated MindVault database. Their credentials are not recorded here.

Owner session:

- `GET /api/sales/route-blitzer/read-model`: HTTP 200 unavailable/rejected source state;
- `GET /api/sales/chief-of-staff/decision-briefs`: HTTP 403/conflicted because no source mapping was configured;
- no fixture fallback;
- no-store headers present.

Representative/member session:

- `GET /api/sales/chief-of-staff/decision-briefs`: HTTP 403 from role enforcement;
- no owner briefs, options, impact estimate, or fixture fallback;
- no-store headers present.

## Browser QA

Chrome 146 CDP QA exercised the deployed URL `http://127.0.0.1:18180/field-sales-preview/` at:

- desktop: 1440 × 900;
- mobile: 390 × 844.

Result: PASS.

Verified:

- deployed Field Sales OS navigation rendered;
- authenticated source mode rendered from real deployed API requests;
- owner unavailable state rendered without representative fixture fallback;
- member/representative 403 state rendered without fixture fallback;
- zero authenticated decision briefs when the source was unavailable or role-denied;
- zero unexpected browser console/page errors;
- no desktop or mobile horizontal overflow;
- authenticated API requests were direct GETs with no redirect;
- screenshots were captured at:
  - `/tmp/s50-deployed-owner-desktop.png`;
  - `/tmp/s50-deployed-owner-mobile.png`;
  - `/tmp/s50-deployed-member-mobile.png`.

Machine-readable result:

- `/tmp/s50-deployed-browser-qa.json`

## Gate result

The isolated deployment and deployed browser-QA gate is complete for the disabled/synthetic boundary.

This does not close the live-data gates:

- exact Erica company/workspace/team/member mapping and field allowlist;
- approved HTTPS live Route Blitzer endpoint and proxy boundary;
- owner-managed live secret issuance, rotation, revocation, and recovery;
- audit retention/access/incident ownership and production edge alerting;
- live volume/continuation proof;
- approval to enable the connector for actual Erica data.

No live source request was made by this deployment.
