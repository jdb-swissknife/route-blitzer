# Export-path audit — no-raw-export rule (pre-wiring audit)

Date: 2026-09-05
Auditor: Hermes agent (session 2026-09-05)
Scope: /root/projects/route-blitzer — API routes, frontend, scripts
Trigger: approved next-action 4 from 2026-09-05-campaign-data-router-decision.md:
  "Write the no-raw-export product rule into Route Blitzer's export/CSV features (audit current export paths)."
Rule being audited for: no customer-accessible path may bulk-export raw third-party records
(owner names, phone numbers, mailing addresses, vendor permit fields). Derived scores, badges,
routes, and aggregate statistics are exempt. Rep-facing single-home views inside the app are
exempt (display, not export).

## 1. Finding: NO export paths exist today

API routes (artifacts/api-server/src/routes/): 23 route files reviewed via search for
csv / export / res.download / text/csv patterns.

- Zero CSV endpoints.
- Zero file-download endpoints for home/owner/contact data.
- The only router-level "export" hits are TypeScript `export` keywords (modules, functions),
  not data export features.
- mindvault-integration.ts exposes a ConnectorSnapshotV1 analytical feed to the MindVault
  platform (our own backend, paginated, watermark-controlled) — internal system-of-record
  flow, not a customer export. No restriction needed (it stays inside MindVault's systems).

Frontend (artifacts/sales-outreach/src/): searched for csv / Blob / download / toBlob /
createObjectURL.

- Only Blob usage is audio recording chunks (visit logger, knowledge captures, return-visit
  conversation upload). No data export UI.
- No client-side CSV generation.

Scripts (scripts/src/): importers and QA harnesses (internal, ops-only, no customer access).

## 2. Data currently served to clients (display-only surface)

homes.ts selects per-home: displayAddress, ownerName, contactPhone (currently null for
Atlanta — phones not yet purchased), homeownerStatus, hvacAge, heareEligible, etc. These are
single-record displays inside the authenticated rep app — display use, consistent with the
router model. Not exports.

## 3. Conclusion

The no-raw-export rule is currently satisfied BY ABSENCE — there is nothing to turn off.
Risk is therefore FUTURE-facing: the first CSV/export feature added to Route Blitzer is where
the rule must be enforced.

## 4. Product rule (adopted, to be referenced in PR reviews)

R1. No endpoint or UI may return a bulk list of raw third-party records (owner name, phone,
    mailing address, vendor permit rows) to customer-authenticated users.
R2. Bulk exports may contain ONLY: derived scores and score breakdowns, tiers/badges, route
    order, aggregate counts, and addresses/geometry needed for canvassing operations of the
    customer's own campaign (site address is operational, not third-party enrichment).
    Owner/phone fields are excluded from any bulk format.
R3. Single-home drill-down views inside the app remain allowed (display tier).
R4. Any new export feature requires a PR note citing this rule and listing fields checked.
R5. The MindVault connector feed is internal and exempt; if it is ever exposed to a customer
    tenant, it must be filtered to the R2 field set first.

## 5. Recommended guardrail (implementation ticket, not today)

Add a shared `assertExportSafeFields()` helper used by any future bulk endpoint, plus a lint
test that fails a route file if it selects ownerName/contactPhone into a list response with
`format=csv` or a download content-type. Estimated small (<1 day). Defer until the first
export feature is designed.

## 6. Audit artifacts

- Search outputs in session log: routes dir listing (23 files), frontend Blob search (9 hits,
  all audio), homes.ts select review.
- homes schema fields confirmed: ownerName, contactName, contactPhone present; phones null
  until Datazapp pilot purchases.
