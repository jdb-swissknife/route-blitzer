# HomeRun Network Finance V2/V3 Plan

## Wingspan benchmark and MindVault-native roadmap

Prepared: 2026-09-04
Audience: Erica / HomeRun Network / MindVault product and engineering
Status: Finance V2 foundation implemented; Wingspan adapter boundary in progress

## Executive recommendation

Use Wingspan as the initial contractor-payment and tax-execution provider while building MindVault Finance V2 as the authoritative commission, payable, approval, reconciliation, and audit layer.

Do not copy Wingspan’s proprietary implementation. Use publicly documented product behavior as a requirements benchmark and build an independent, provider-neutral domain model around HomeRun’s own installer milestones, rep attribution, compensation plans, and accounting controls.

Recommended stack:

- Route Blitzer: field activity, visits, appointments, campaigns, territories, and deal outcomes.
- MindVault Field Sales OS: canonical deal identity, installer data, milestone evidence, attribution, and operational history.
- MindVault Finance V2: commission engine, payable ledger, payout batches, approvals, provider adapters, bank reconciliation, statements, and audit trail.
- Wingspan: contractor onboarding, W-9/TIN workflow, payout execution, and 1099 operations.
- Mercury: operating bank, reserve accounts, payout funding, and bank transaction feed.
- QuickBooks Online: optional CPA/bookkeeper export and reconciliation destination.

Finance V3 is a later decision. It may absorb selected Wingspan-like capabilities, but it should not become a bank or money transmitter. Payment and tax execution should continue to use licensed providers unless MindVault deliberately accepts the legal, compliance, fraud, support, and operational responsibilities.

## 1. Public Wingspan capabilities to use as a benchmark

These are observable product capabilities from public Wingspan pages and documentation. They are requirements references, not a claim that all features are available in every contract or API tier.

### Contractor onboarding and worker records

- Embedded onboarding experience inside a host application.
- W-9 information collection for US contractors.
- TIN verification and mismatch handling.
- Electronic 1099 filing consent.
- Electronic agreement/signature requirements.
- Payout-method configuration during onboarding.
- Separate payout-settings experience for later changes.
- Mobile-friendly onboarding with resumable progress.
- Contractor status visible to the payer.
- External IDs and unique worker identity requirements.
- Ability to add a contractor when payment is made outside the provider.
- Upload of off-platform nonemployee compensation for annual tax totals.

### Payout methods

Public documentation shows support or positioning for combinations of:

- ACH.
- Instant payout to debit card.
- Wingspan wallet.
- Gift cards when explicitly enabled.
- Other payout methods depending on configuration and contract.

HomeRun should not promise a payout method to reps until the selected provider contract confirms eligibility, fees, geographic coverage, limits, settlement timing, and return behavior.

### Payables and payout operations

- Single payable creation for one payee.
- Bulk payable creation for multiple payees.
- Payable line items and descriptions.
- Approval before payment.
- Payment status tracking.
- Payment-in-transit and deposited states.
- Failed, retried, cancelled, disputed, returned, and manually marked-paid states.
- Payment confirmation and receipt/history records.
- Funding the provider before payment execution.
- Payee-facing payment visibility.

### Tax and 1099 operations

- W-9 and tax details connected to the worker record.
- Historical W-9 records and effective-date behavior.
- TIN mismatch detection.
- Year-to-date reportable payment totals.
- Inclusion of payments made outside the provider.
- 1099-NEC creation, reconciliation, filing, and delivery.
- Electronic and physical delivery tracking where supported.
- Correction requests and re-filing history.
- Audit-oriented tax data export.

### Direct-selling and commission positioning

Wingspan markets capabilities for direct-selling and independent-distributor networks, including:

- Commission access.
- Multi-tier commissions.
- Rank bonuses.
- Product-return clawbacks.
- Fast or instant access to earned commissions.
- High-volume distributor onboarding and annual 1099 processing.

For HomeRun, installer-specific rules must remain in MindVault because the commissionable event is not simply a sales transaction. It may depend on installer approval, site survey, installation, PTO, customer payment, cancellation window, or another verified milestone.

### Embedding and access control

Public documentation shows:

- Embedded onboarding and payout-settings interfaces loaded through an iframe.
- Token-based session access.
- Separate administrative and team-member access patterns.
- Role-based authorization scopes such as finance, documents, and payments.
- Parent-frame messages including session loaded, onboarding complete, and error states.
- Configurable payout methods through embed parameters.

MindVault should expose a native experience first. If a Wingspan iframe is used, it should be isolated inside a provider adapter and never be treated as the source of truth for HomeRun deal or commission data.

### Webhooks and integration behavior

Public documentation shows webhook configuration for invoice and payable events, including:

- Configurable event subscriptions.
- Shared-secret signing using HMAC-SHA256.
- Event name, entity name, object ID, and data payload.
- Payment states such as approved, sent, in transit, paid, deposited, failed, retried, cancelled, and disputed.
- Document and contractor eligibility events.

The MindVault adapter should treat every webhook as at-least-once delivery, verify signatures, persist the raw event, deduplicate by provider event identity, and make reconciliation retryable.

## 2. What Finance V1 already provides

The current MindVault Finance V1 foundation already provides the correct accounting base:

- Tenant-scoped chart of accounts.
- Contacts/vendors.
- Invoices and bills foundation.
- Double-entry journal entries and lines.
- Database-enforced balanced posted entries.
- Posted-entry immutability with reversal corrections.
- Bank CSV import with duplicate protection.
- Receipt attachment and audit events.
- Portable QuickBooks-shaped export.
- Finance feature gating and owner-oriented finance access.

The V1 model is a good accounting foundation, but it is not yet a contractor commission and payout operating system.

## 3. Finance V2 scope

Finance V2 should make MindVault operationally capable of running HomeRun’s commission workflow while keeping money movement and tax filing with Wingspan.

### V2 product outcome

A finance administrator can:

1. Receive verified installer milestone events.
2. Determine whether a deal is commissionable under the correct plan version.
3. Calculate expected and earned commissions.
4. Review holds, splits, bonuses, clawbacks, and exceptions.
5. Approve a payout run.
6. Send only approved payout instructions to Wingspan.
7. Track provider and bank settlement status.
8. Reconcile the provider and Mercury records.
9. Produce a rep statement and an audit-ready payout package.

### V2 domain model

Add these first-class concepts to MindVault:

- `sales_representative`
- `contractor_profile`
- `installer_partner`
- `compensation_plan`
- `compensation_plan_version`
- `commission_rule`
- `commissionable_event`
- `commission_calculation`
- `commission_adjustment`
- `commission_hold`
- `clawback`
- `payable`
- `payable_line`
- `payout_batch`
- `payout_batch_line`
- `payout_approval`
- `provider_connection`
- `provider_contractor_mapping`
- `provider_payment_mapping`
- `provider_event`
- `bank_account`
- `bank_transaction`
- `reconciliation_match`
- `finance_statement`

Every record must be company-scoped and must retain source system, source ID, canonical MindVault ID, creation time, effective date, and audit history.

### V2 commission rules

The calculation engine must support configuration rather than hard-coded Erica-specific rules:

- Installer-specific plans.
- Product-specific rates.
- Territory or campaign overrides.
- Setter/closer splits.
- Manager or override commissions.
- Flat amounts and percentages.
- Tiered rates and accelerators.
- Bonuses and SPIFs.
- Holdbacks.
- Cancellation windows.
- Installer milestone eligibility.
- Customer payment or PTO eligibility.
- Clawbacks and negative adjustments.
- Effective-dated plan versions.
- Manual adjustments with required reason and approver.
- Calculation explanation showing each input and rule used.

The engine must calculate a result without immediately posting accounting entries. Finance posts the payable only after the payout batch is approved.

### V2 payout state machine

Use explicit states rather than a single paid flag:

`draft -> calculated -> review_required -> approved -> locked -> submitted -> provider_accepted -> funded -> in_transit -> paid`

Exception states:

`blocked`, `rejected`, `failed`, `returned`, `cancelled`, `disputed`, `clawback_required`, `reversed`, `reissued`.

State transitions must retain:

- Actor or system source.
- Timestamp.
- Reason.
- Previous state.
- New state.
- Provider ID, if applicable.
- Linked bank transaction, if applicable.

### V2 provider adapter

Build a provider-neutral interface so Wingspan is the first implementation and Gusto remains a fallback or benchmark.

Required adapter operations:

- Create or invite contractor.
- Read contractor onboarding status.
- Read tax/compliance status without exposing sensitive values.
- Generate or obtain a hosted onboarding session.
- Read payout-method status.
- Create a payable.
- Create a bulk payable or payment group.
- Preview a payable batch.
- Submit an approved payout batch.
- Read payment status.
- Read payment receipt/remittance data.
- Configure or validate webhook subscriptions.
- Import off-platform payment totals for tax reconciliation.
- Read annual tax document status.

The adapter must never allow an unapproved MindVault payout to be submitted.

### V2 bank integration

Use Mercury as the first bank target, but keep the bank interface provider-neutral.

The bank layer should support:

- Account registration and external account IDs.
- Available and posted balances.
- Bank transaction ingestion.
- ACH and wire reference IDs.
- Pending, posted, returned, and reversed states.
- Daily reconciliation.
- Transfer records.
- Balance alerts.
- Payout-funding reserve checks.
- CSV fallback when API access is unavailable.

Use a dedicated clearing account in the ledger for money sent to the contractor-payment provider. Never mark a rep as paid merely because MindVault submitted a payout request.

### V2 approval controls

Require separate permissions for:

- Editing compensation plans.
- Making manual commission adjustments.
- Approving payout batches.
- Funding a provider account.
- Reversing or clawing back a payout.
- Viewing sensitive tax or bank details.
- Downloading tax exports.

For production, require two-person approval or owner approval above configurable thresholds.

### V2 rep and manager experience

Representatives should see:

- Commissionable deal and milestone.
- Plan version used.
- Gross commission.
- Holdback.
- Adjustments.
- Clawback.
- Net payable.
- Current payout status.
- Provider receipt/reference.
- Statement period.

Representatives should not see another rep’s financial or tax information.

Managers should see team-level totals and exceptions but not unrestricted W-9 or bank-account data.

### V2 minimum acceptance tests

- The same installer event cannot create duplicate commission payable lines.
- A payout cannot be submitted without an approved and locked batch.
- A posted journal cannot be edited; corrections create reversals or adjustments.
- A duplicated provider webhook does not duplicate a payout or journal entry.
- A returned payment creates an explicit exception and reconciliation task.
- A clawback links to the original payout and never silently changes history.
- A changed compensation plan does not change a prior calculation.
- Bank funding and provider settlement reconcile to the same payout batch.
- Sensitive tax and bank fields are encrypted or tokenized and never appear in ordinary logs.
- Every amount is traceable from installer event to deal, rep, commission rule, payout line, provider ID, bank reference, and journal entry.

## 4. Finance V3 scope

Finance V3 should be considered only after Finance V2 is proven with real HomeRun payout volume and provider reconciliation.

### V3 candidate capabilities

- Multiple payout providers with routing and failover.
- Native contractor self-service portal.
- Document requirements and agreement tracking.
- More complete tax-status lifecycle, including W-9 updates and historical periods.
- Off-platform payment ingestion and annual tax reconciliation.
- Advanced tax-document correction workflow.
- Real-time commission availability calculation.
- Optional earned-commission access before the normal payout date.
- Contractor support case management.
- Fraud and duplicate-payee detection.
- Payout risk scoring and anomaly review.
- Multi-entity and multi-currency support if the business expands outside the US.
- More complete bank API integration and automated cash forecasting.
- Finance operations dashboard for failed payments, tax mismatches, missing documents, and reserve shortfalls.

### V3 boundaries

Do not build these casually inside MindVault:

- A deposit-taking bank account.
- An unlicensed wallet or stored-value product.
- A money-transmission service.
- Direct custody of contractor funds without licensed partners.
- Homegrown KYC/TIN verification without an appropriate compliance provider.
- Tax filing responsibility without a formal tax-service contract and tax counsel.
- Direct storage of raw bank credentials or unencrypted account/routing numbers.

If V3 requires instant payouts or stored balances, use an appropriately licensed infrastructure provider and obtain legal, banking, tax, privacy, and fraud guidance before development.

## 5. Data authority model

MindVault remains the authoritative system for:

- Canonical deal identity.
- Installer mappings.
- Rep attribution.
- Installer evidence.
- Commission-plan versions.
- Commission calculation explanations.
- Holds, adjustments, and clawbacks.
- Approval history.
- Finance journal entries.
- Reconciliation lineage.

Wingspan is authoritative for:

- Provider-side contractor onboarding completion.
- Provider-side payout method status.
- Payment execution status.
- Provider receipts.
- 1099 processing and delivery status, subject to the signed contract.

Mercury is authoritative for:

- Bank-account balances.
- Bank transactions.
- Funding and settlement references.
- Bank-side returns and reversals.

QuickBooks Online is an optional reporting and bookkeeping destination, not the operational commission authority.

## 6. Initial implementation slices

### Slice A: provider-neutral foundations

- Add provider connection table and encrypted secret storage reference.
- Add external ID mappings.
- Add provider event inbox with idempotency and raw payload retention policy.
- Add bank-account and bank-transaction concepts to Finance V1.
- Add payout-batch ID and source-reference support to existing journal records.
- Add role/permission checks for finance operations.

### Slice B: commission and payable engine

- Add compensation plans and versions.
- Add installer milestone eligibility rules.
- Add calculation explanations.
- Add payable and payout-batch tables.
- Add holds, adjustments, and clawback links.
- Add approval and lock workflow.
- Add rep statements.

### Slice C: Wingspan adapter

- Add contractor mapping.
- Add hosted onboarding session generation.
- Add onboarding-complete callback handling.
- Add payable creation and bulk payment-group submission.
- Add signed webhook verification.
- Add provider-status reconciliation.
- Add provider receipt references.
- Add off-platform payment export/import workflow.

### Slice D: Mercury and reconciliation

- Connect bank transaction feed or controlled CSV import.
- Map Mercury accounts to Finance V2 accounts.
- Add payout-funding clearing account.
- Match bank debits to provider funding and payout batches.
- Add reserve shortfall alerts.
- Add daily reconciliation report.

### Slice E: production hardening

- Dual approval for payout funding.
- Encryption and redaction review.
- Rate limits and replay protection.
- Dead-letter queue for failed provider events.
- Full audit export.
- Staging/sandbox test harness.
- Operational runbooks for failed, returned, disputed, and clawback payments.
- CPA and legal review.

## 7. Commercial and technical diligence with Wingspan

Before signing, request written answers and test credentials for:

1. Exact API endpoints included in the proposed contract.
2. Staging/sandbox availability and data-reset process.
3. API rate limits, batch limits, timeout behavior, and pagination.
4. Idempotency support for payable creation and payment submission.
5. Webhook signature format, event retention, retries, and replay support.
6. Payment-group approval and locking behavior.
7. Funding model: prefunding, ACH debit, bank link, or other mechanism.
8. ACH, instant payout, wallet, and debit-card eligibility and fees.
9. Same-day/instant payout settlement and failure behavior.
10. Contractor onboarding completion fields available by API.
11. W-9/TIN verification details exposed to the payer.
12. 1099-NEC filing responsibility, deadlines, corrections, and off-platform payments.
13. State and entity coverage.
14. Data retention, deletion, export, and breach-notification terms.
15. Support SLA and escalation process for failed payments and tax issues.
16. Ability to include MindVault deal ID, payout-batch ID, and payout-line ID in metadata or memo fields.
17. Reconciliation reports that tie payable, payment, receipt, and tax totals together.
18. All fees paid by HomeRun versus fees charged to the rep.
19. Contract termination and data portability.
20. Exact legal entity responsible for payment and tax services.

## 8. Recommended decision

Proceed with Finance V2, not a full Wingspan replacement.

Build the HomeRun-specific intelligence and accounting control plane in MindVault, integrate Wingspan for execution, and keep Mercury as the bank layer.

Only begin V3 replacement work after the following are demonstrated:

- At least two complete payout cycles.
- Successful reconciliation of provider and bank records.
- Real installer milestone data from at least one production-like integration.
- Verified handling of holds, cancellations, returns, and clawbacks.
- A complete annual tax-data reconciliation test.
- Measured provider costs and support burden.
- Evidence that owning a feature will reduce cost, improve rep experience, or create strategic product value.

## Sources reviewed

Wingspan public product and documentation pages:

- https://www.wingspan.app/wingspan-embed
- https://www.wingspan.app/industry/direct-selling
- https://www.wingspan.app/platform/tax-compliance
- https://docs.wingspan.app/docs/embed-wingspan-into-your-app
- https://docs.wingspan.app/docs/add-individual-contractors
- https://docs.wingspan.app/docs/processing-payables
- https://docs.wingspan.app/docs/file-deliver-1099s
- https://docs.wingspan.app/docs/configure-a-webhook-for-payment-events-in-wingspan
- https://docs.wingspan.app/docs/llms.txt

Existing MindVault architecture and Finance V1 references:

- /root/projects/route-blitzer/docs/field-sales-os/2026-08-25-field-sales-os-data-spine-and-finance-architecture.md
- /root/projects/route-blitzer/docs/research/2026-09-04-homerun-network-1099-finance-platform-recommendation.md
- /root/business/mindvault-platform/server/migrations/040_finance_foundation.sql
- /root/business/mindvault-platform/server/migrations/041_finance_receipt_metadata.sql
- /root/business/mindvault-platform/server/internal/handler/finance.go
