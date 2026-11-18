# HomeRun Network 1099 Finance Platform Recommendation

Research date: 2026-09-04
Prepared for: Erica / HomeRun Network national field-sales team
Status: Vendor-selection recommendation; confirm commercial, tax, and legal terms before production use

## Executive recommendation

Use a two-layer design:

1. Wingspan Embed as the preferred contractor onboarding, payout, and 1099 operations provider.
2. MindVault Field Sales OS Finance V1 as the canonical commission ledger, approval system, and audit history.
3. Keep QuickBooks Online as an optional external CPA/bookkeeping export and reconciliation destination, not as the commission engine or the canonical operational record.

For a smaller US-only pilot where Wingspan commercial terms are not yet justified, run a parallel proof of concept with Gusto Embedded Payroll. Gusto has the clearest public contractor API documentation and a practical contractor-only product, but it is less specifically aligned with a large direct-selling/distributor network and milestone-driven commission operation.

Do not make QuickBooks Contractor Payments, Rippling, Deel, or Stripe Connect the primary platform for this use case without a narrowly scoped proof of concept.

## Why this fits the existing OS build

The current architecture already defines the correct boundaries:

- Route Blitzer owns field activity, homes, visits, appointments, setter/closer attribution, campaigns, territories, and deals won.
- Field Sales OS in MindVault owns normalized deal identity, installer mappings, lifecycle history, source provenance, cross-installer analysis, commission projections, alerts, and action queues.
- Installers/EPCs remain authoritative for post-sale project status and fulfillment events.
- Finance V1 owns the double-entry ledger, contacts/vendors, bank imports, commission and payout records, reversals, exports, and audit history.

The existing Finance V1 migration already supports tenant-scoped accounts, contacts, bills/invoices, journal entries, immutable posted journals with reversal protection, source references, and finance audit events. Therefore, an external provider should be an execution and tax subledger, not the historical source of truth.

## Important terminology

Payments to 1099 sales representatives are generally contractor payments/accounts payable, not W-2 payroll. The software can administer payments, W-9 collection, 1099 reporting, and direct deposit, but it does not determine whether a rep is legally an independent contractor. National field-sales practices require CPA and employment-law review by state.

## Ranked options

### 1. Wingspan Embed — best strategic fit

Best for: a national, distributed, commission-based contractor network that may scale from dozens to hundreds or thousands of active payees.

Why it fits:

- Wingspan has a dedicated direct-selling/independent-distributor use case.
- It advertises instant or same-day commission access, automated 1099-NEC filing, W-9/TIN workflows, commission balances, multi-tier commissions, bonuses, returns, and clawbacks.
- Wingspan Embed provides API-first integration and embeddable onboarding and payout-settings experiences.
- Contractors can complete W-9 information, consent to electronic filing, sign documents, and configure payout methods inside a branded HomeRun/MindVault flow.
- The pricing model is based on Monthly Active Payees rather than every payment. The public Basic plan starts at $10 per MAP; Standard and Enterprise are quoted. Enterprise includes embedded worker payroll, prebuilt UI SDK components, integration assistance, and revenue-share options.
- Wingspan’s public direct-selling material claims no transfer, monthly maintenance, or dormancy fees for distributors; this must be validated in the commercial proposal.

What it does not replace:

- Installer/EPC status adapters and evidence normalization.
- HomeRun’s versioned commission plans and eligibility rules.
- Setter/closer split attribution.
- Payment reserves, cancellation windows, and clawback accounting.
- MindVault’s approval workflow, canonical IDs, double-entry ledger, and audit history.

Primary concern:

The strongest claims are vendor marketing. Before signing, require a technical and commercial review covering payout APIs, batch approvals, payment status/webhooks, receipts/remittance records, reversals, tax-filing responsibility, state coverage, data retention, API limits, and support SLAs.

Sources:

- https://www.wingspan.app/industry/direct-selling
- https://www.wingspan.app/wingspan-embed
- https://www.wingspan.app/pricing
- https://docs.wingspan.app/docs/embed-wingspan-into-your-app
- https://docs.wingspan.app/docs/add-individual-contractors

### 2. Gusto Embedded Payroll — best practical US launch alternative

Best for: a smaller or growing US-only operation that wants a well-documented contractor payment API and may later add W-2 payroll.

Verified capabilities:

- Contractor creation and self-onboarding.
- Address, bank-account, payment-method, onboarding-status, and contractor-document APIs.
- Direct deposit, check, and historical/reporting-only payments.
- Contractor payment groups for batch payments.
- Preview endpoint that returns expected debit date, submission blockers, and an idempotent creation token.
- Payment records with fixed compensation/bonus fields that can represent a calculated commission amount.
- Funded direct-deposit payment receipts.
- Contractor and contractor-payment webhooks, along with document events.
- Gusto states that contractor APIs support 1099 form workflows; exact embedded filing responsibility, state coverage, and commercial terms must be confirmed.

Standard public pricing observed:

- Contractor Only: $35/month plus $6 per person per month; the page also showed a limited-time $0 base-price promotion.
- Includes domestic contractor payments, four-day pay, and Form 1099 creation/filing.
- Embedded Payroll pricing is not the same as ordinary self-serve pricing and is not publicly established in the reviewed material.

Primary concern:

Gusto is a payment/tax execution layer, not an installer milestone or commission-plan engine. HomeRun must keep commission eligibility, approvals, reserves, clawbacks, and audit history in MindVault. Also confirm that payment metadata can carry or be reconciled to HomeRun deal and milestone IDs.

Sources:

- https://docs.gusto.com/embedded-payroll/docs/onboard-a-contractor
- https://docs.gusto.com/embedded-payroll/docs/process-contractor-payments
- https://docs.gusto.com/embedded-payroll/docs/webhook-events
- https://docs.gusto.com/embedded-payroll/reference/post-v1-companies-company_id-contractor_payment_groups
- https://gusto.com/product/pricing
- https://gusto.com/product/solutions/size/contractor

### 3. Stripe Connect — best programmable payout rail, highest responsibility

Best for: a product company that deliberately wants to own the contractor-payment experience, compliance orchestration, and tax responsibility.

Strengths:

- Strong hosted, embedded, and custom onboarding.
- Connected accounts, bank verification, configurable payout timing, platform reporting, and broad webhooks.
- Highly programmable funds routing and payout primitives.
- Public pricing is more transparent than enterprise alternatives.

Limitations:

- It is not a contractor payroll/commission product.
- W-9 collection, contractor master data, commission ledgering, receipt generation, clawback logic, and tax responsibility depend on the selected Connect configuration and what HomeRun builds.
- 1099-K and 1099-NEC responsibilities can differ based on who controls pricing and fees. Do not assume Stripe will issue the form required for HomeRun’s commission payments.

Recommendation: use only if HomeRun accepts substantially more compliance and product responsibility than Wingspan or Gusto require.

Sources:

- https://stripe.com/connect/onboarding
- https://stripe.com/connect/pricing
- https://stripe.com/connect/1099
- https://docs.stripe.com/connect/tax-reporting
- https://docs.stripe.com/connect/modify-tax-forms

### 4. Tipalti — best enterprise AP/control option

Best for: an organization with substantial finance/AP requirements, global payees, formal approval workflows, and budget for a quoted enterprise platform.

Strengths:

- Payee onboarding, W-9/W-8 collection, tax validation, global payments, AP controls, and reconciliation orientation.
- API and mass-payout positioning.
- Stronger finance-control profile than ordinary SMB payroll tools.

Limitations:

- More AP/supplier-oriented than field-sales/worker-experience-oriented.
- Likely excessive for an early Erica pilot.
- Confirm the exact commission-only workflow, API access, payout timing, webhooks, receipt records, and pricing.

Sources:

- https://tipalti.com/mass-payments/payout-api/
- https://tipalti.com/mass-payments/self-service-onboarding/
- https://tipalti.com/ap-automation/automated-tax-compliance/
- https://tipalti.com/pricing/

### 5. QuickBooks Online Contractor Payments — best small-business accounting convenience

Best for: a small operation already living in QuickBooks and willing to run a mostly manual approval process.

Strengths:

- Contractor records, W-9 collection/self-setup, payment tracking, direct deposit, QuickBooks accounting, and 1099 e-filing.
- Public product page observed: $25/month for up to 20 contractors plus $2 per additional contractor; promotional pricing and plan details can change.
- Strong destination for CPA/bookkeeper reporting and bank reconciliation.

Limitations:

- No verified modern embedded contractor-payment API or white-label onboarding flow for the HomeRun product.
- Not a purpose-built commission engine.
- Not a good primary system for installer-specific milestones, setter/closer splits, payment reserves, cancellation windows, clawbacks, and line-level commission statements.

Recommendation: use as an optional GL/CPA destination, or as a temporary manual payment tool for a very small pilot—not as the national payout architecture.

Sources:

- https://quickbooks.intuit.com/payroll/contractor-payments/
- https://quickbooks.intuit.com/learn-support/en-us/help-article/payroll-setup/set-contractors-track-1099s-quickbooks/L4wX1Ge0e_US_en_US
- https://developer.intuit.com/app/developer/qbo/docs/get-started

### 6. Rippling and Deel — not preferred for this design

Rippling is attractive when the primary requirement is an HCM/HR/IT platform spanning employees and contractors, but public evidence reviewed did not establish an embedded contractor-payment API, commission-specific workflow, or HomeRun-friendly white-label model.

Deel is attractive for international contractor management and employer-of-record use cases, but its published contractor pricing and global orientation make it a poor economic and architectural fit for a primarily US national commission network that already has its own operating system.

## Capability matrix

| Capability | Wingspan Embed | Gusto Embedded | Stripe Connect | Tipalti | QuickBooks |
|---|---|---|---|---|---|
| US contractor onboarding | Strong | Strong | Strong KYC; W-9 role must be confirmed | Strong payee onboarding | Basic/self-service |
| W-9/TIN workflow | Strong; verify contract scope | Strong; documented contractor APIs | Configuration-dependent | Strong; verify exact API | Basic/accounting-led |
| ACH/direct deposit | Strong; same-day/instant claims | Strong; timing/configuration dependent | Strong payout rails | Strong/global | Next-day advertised |
| 1099 workflow | Strong direct-selling positioning | Strong US contractor workflow | Available but responsibility depends on Connect setup | Strong; verify scope | Available |
| Embedded/white-label | Strongest strategic fit | Strong partner program | Strongest programmable rail | Available/enterprise-oriented | Not verified |
| Installer milestone logic | Must remain in MindVault | Must remain in MindVault | Must be built in MindVault | Must remain in MindVault | Weak |
| Commission clawbacks | Advertised support; verify API/control detail | Must remain in MindVault | Must be built in MindVault | Possible AP workflow; verify | Manual/custom |
| Finance audit/GL | Execution subledger; retain OS ledger | Execution subledger; retain OS ledger | Payment records; retain OS ledger | Strong AP orientation | Strong accounting destination |
| Public pricing | $10/MAP Basic; higher tiers quoted | $35 + $6/person standard; Embedded quoted | Published usage pricing | Quote-based/enterprise | Published SMB plans |
| Best scale profile | National/high-volume 1099 | Small-to-growing US | Platform-owned payments | Enterprise AP/global | Small manual operation |

## Recommended money and data flow

1. Route Blitzer sends field facts and attribution to Field Sales OS.
2. Installer adapters ingest API, webhook, CSV, or controlled manual status updates.
3. Field Sales OS creates canonical deal/project records and maps installer statuses to normalized lifecycle stages.
4. A versioned compensation engine calculates expected and earned commission without posting accounting entries.
5. Finance/operations verifies the installer event and confirms that any customer cancellation, financing, PTO, or payment conditions are satisfied.
6. A manager reviews splits, overrides, exceptions, and large amounts.
7. Finance locks the payout run and posts the payable to Finance V1.
8. HomeRun sends only approved payout instructions to Wingspan Embed (or Gusto Embedded during the alternative pilot).
9. Provider status/webhooks update the provider execution state.
10. Finance V1 reconciles provider acknowledgements, settlement/debit records, receipts, and bank activity.
11. The OS produces rep statements and owner reporting with the original deal, installer milestone, plan version, gross commission, holdback, clawback, net payout, provider ID, and status.
12. Corrections are append-only adjustments/reversals, never edits to a posted commission or journal entry.

Recommended internal state machine:

`expected -> installer_approved -> install_complete -> payment_received -> commission_payable -> approved_for_payout -> submitted -> funded -> paid`

Exception states:

`blocked -> cancelled -> failed -> returned -> clawback_created -> applied_to_future_payout -> receivable -> forgiven -> reversed -> reissued`

## Minimum canonical payout record

Every payout line should include:

- `fsos_deal_id`
- `route_blitzer_source_ids`
- `installer_id`
- `installer_project_id`
- `installer_status_observation_id`
- `milestone_id`
- `milestone_verified_at`
- `commission_plan_id`
- `commission_plan_version`
- `setter_id`
- `closer_id`
- `payee_id`
- `gross_commission`
- `holdback_amount`
- `clawback_amount`
- `net_payout`
- `eligibility_reason`
- `approval_state`
- `approved_by` and `approved_at`
- `provider_name`
- `provider_contractor_id`
- `provider_payment_id`
- `provider_payment_status_history`
- `provider_receipt_reference`
- `finance_journal_entry_id`
- `idempotency_key`
- `correction/reversal lineage`

## Finance V1 chart-of-accounts additions

The existing seed chart is a useful foundation but should be extended for this workflow, subject to CPA approval:

- Sales commissions—new business
- Sales commissions—installation milestone
- Sales commissions—activation/PTO/payment
- Sales commissions—setter/closer overrides
- Commission holdback payable
- Commission payable—1099 contractors
- Payment-provider clearing
- Clawback receivable
- Commission clawback recovery/expense offset
- Bad debt or waived clawback expense

Use dimensions rather than creating a separate GL account for every installer, territory, campaign, or rep. Suggested dimensions: legal entity, state, installer, campaign, territory, product, rep/payee, customer/project, and source-system ID.

The CPA should determine whether commissions are expensed when payable or treated as deferred contract-acquisition costs under the applicable accounting policy.

## Pilot acceptance gates

Do not choose the production provider until it passes a real-data sandbox or controlled pilot covering:

- contractor self-onboarding and sensitive data handling;
- W-9 collection, TIN mismatch, correction, and missing-form block;
- individual and batch commission payments;
- duplicate submission prevention and idempotent retries;
- payment cutoff and expected debit date;
- failed ACH, returned payment, cancellation, and reissue;
- cancellation before payout and clawback after payout;
- setter/closer splits and manager override;
- plan version change mid-cycle;
- installer status correction and source-event replay;
- provider webhook replay and out-of-order events;
- provider receipt/remittance retrieval;
- annual paid-total reconciliation against provider 1099 totals;
- state and federal filing responsibility;
- finance approval segregation of duties;
- export of immutable approval and payment history;
- API limits, support response, and disaster recovery;
- rep-facing statement clarity.

## Tax and legal guardrails

- A W-9 and 1099 platform do not establish contractor status.
- IRS classification considers behavioral control, financial control, and the relationship of the parties.
- National field-sales practices can trigger different state tests and obligations.
- Commissions should be reported from actual payments, not merely accrued payables; confirm treatment of reversals, netted clawbacks, foreign payees, and entity payees with a CPA.
- Make reporting thresholds tax-year configurable; do not hard-code a threshold into the Field Sales OS.
- The IRS states that businesses with 10 or more information returns generally must e-file; confirm current filing rules and deadlines each tax year.

Sources:

- https://www.irs.gov/newsroom/worker-classification-101-employee-or-independent-contractor
- https://www.irs.gov/businesses/small-businesses-self-employed/reporting-payments-to-independent-contractors
- https://www.irs.gov/instructions/i1099mec

## CaptivateIQ comparison and possible role

CaptivateIQ belongs in a different category from Wingspan and Gusto. It is an incentive-compensation/commission-management platform, not a documented 1099 contractor payment and tax-filing provider.

Where CaptivateIQ is stronger:

- Complex commission-plan design using no-code logic and effective-dated plan inputs.
- Tiered rates, accelerators, bonuses, SPIFs, split crediting, adjustments, and clawback modeling.
- Data ingestion from CRM, ERP, HRIS, data warehouses, APIs, SFTP, CSV, and custom sources.
- Payee lifecycle and plan assignment workflows.
- Commission calculation, payout statements, inquiry/dispute workflows, reporting, and audit logs.
- Export templates and APIs for sending approved payout data to payroll, accounting, or payment systems.
- ASC 606/IFRS 15-related reporting support.

Where Wingspan remains stronger:

- Embedded contractor onboarding.
- W-9/TIN and payout-method workflow.
- ACH, instant/same-day payout claims, and contractor-facing payment experience.
- 1099-NEC administration and filing claims.
- Direct-selling/independent-distributor positioning.
- White-label or embedded worker operations.

Where Gusto remains stronger:

- Clear public contractor onboarding and payment APIs.
- Contractor payment groups, payment previews, direct deposit, payment receipts, and contractor-payment webhooks.
- Straightforward US contractor payment and 1099 workflow for a smaller initial operation.

The best comparison is therefore not “CaptivateIQ versus Wingspan.” It is:

- CaptivateIQ = commission calculation and compensation administration.
- Wingspan or Gusto = contractor onboarding, payment execution, and 1099 operations.
- MindVault Finance V1 = canonical ledger, milestone evidence, approval history, reversals, and accounting audit trail.

CaptivateIQ’s official material describes a “commissions to payroll” workflow and payout exports. The reviewed first-party material does not document CaptivateIQ holding funds, initiating ACH/check payments, acting as a payroll processor, or filing 1099-NEC forms. Do not assume it can replace Wingspan or Gusto.

### CaptivateIQ decision for HomeRun

Use CaptivateIQ only if Erica’s compensation rules become too complex or too frequently changing for the MindVault-native engine. It could calculate commissions from MindVault-validated installer milestone facts, then return a locked payout export for Finance approval and Wingspan/Gusto execution.

For the current build, adding CaptivateIQ immediately would create a second commission authority beside Finance V1. That creates reconciliation and dispute risk. Start with MindVault-native calculation and test CaptivateIQ against the same cases. Add it later if it materially reduces commission administration without taking authority away from MindVault.

If adopted, require:

- API access to payees, plans, assignments, variables, calculations, adjustments, and processed payouts.
- Effective-dated plan versions and deterministic reruns.
- Import of installer milestone facts with source IDs and correction lineage.
- Export of payee, deal, milestone, gross commission, holdback, clawback, and net payable IDs.
- Approval and inquiry history with actor and timestamp.
- Reconciliation of CaptivateIQ output against MindVault expected calculations.
- A clear handoff into Wingspan/Gusto, including idempotency and payment-status feedback.
- Written confirmation that CaptivateIQ has no responsibility for HomeRun’s 1099 filing unless an additional tax product is explicitly contracted.

Sources:

- https://www.captivateiq.com/product/automate
- https://www.captivateiq.com/explainer/sales-commission-software
- https://www.captivateiq.com/explainer/commission-automation-software
- https://www.captivateiq.com/blog/enterprise-workflow-automation
- https://www.captivateiq.com/blog/export-payout-data-with-customizable-templates
- https://www.captivateiq.com/blog/our-open-api-is-now-available
- https://www.captivateiq.com/pricing

## Online banking layer for options 1, 2, and 3

The online bank should fund Wingspan or Gusto, hold operating cash and reserves, provide controlled team access, and feed reconciliation into Finance V1. It should not replace MindVault’s commission ledger or the contractor-payment provider.

### Recommended primary bank: Mercury

Mercury is the best overall banking layer for all three options:

- Option 1: MindVault + Wingspan Embed
- Option 2: MindVault + CaptivateIQ + Wingspan Embed
- Option 3: MindVault + Gusto Embedded

Current public Mercury information shows:

- Free business checking and savings with no minimum balance or required monthly fee.
- ACH, domestic wires, checks, and real-time payments.
- QuickBooks Online, Xero, and NetSuite integrations.
- User-level permissions, payment approvals, card controls, scheduled payments, and automatic transfers.
- Public API, CLI, and related developer capabilities for balances, transactions, and financial automation; exact production API scope must be validated.
- Treasury option advertised with yield up to 3.89%, with a current $250,000 minimum for Treasury eligibility; rates are variable.
- Up to $5 million in FDIC insurance through partner banks and sweep networks, subject to pass-through requirements.
- Banking services are provided through Choice Financial Group and Column N.A.; Mercury itself is a financial technology company, not an FDIC-insured bank.
- Core banking is free; optional advanced financial workflows start at $35/month, and mass payments through the API may incur fees.

Mercury should maintain enough liquid checking balance for the next one or two payout cycles. Only excess cash that is not needed for near-term installer, commission, tax, or operating obligations should move into Treasury or other reserve products.

Sources:

- https://mercury.com/business-banking
- https://mercury.com/faq
- https://mercury.com/pricing

### Best alternative: Relay

Relay is the better choice when cash separation is more important than API depth or treasury yield.

Current public Relay information shows:

- Up to 20 checking accounts on Starter and Grow; up to 50 on Scale.
- Automatic transfers by percentage or dollar amount into operating, payroll, travel, tax, and other accounts.
- Role-based access for owners, employees, accountants, and bookkeepers.
- ACH, wires, checks, cards, receipt storage, and detailed transaction descriptions.
- Direct QuickBooks Online and Xero synchronization.
- Publicly advertised Gusto integration with detailed payroll data, shortfall warnings, and connected team-member management.
- Starter at $0/month, Grow at $30/month, and Scale currently displayed at $90/month on the reviewed pricing page, with promotion and transaction terms subject to change.
- Banking services provided through Thread Bank, Member FDIC; Relay itself is a financial technology company, not an FDIC-insured bank.

Relay is especially attractive for Option 3, MindVault + Gusto, if Erica wants dedicated accounts for commissions, taxes, operating expenses, installer reserves, and marketing. However, validate Relay’s API capabilities before selecting it for a programmatic Finance V1 integration; its public materials emphasize banking and accounting integrations more than a developer API.

Sources:

- https://relayfi.com/product/
- https://relayfi.com/pricing/
- https://quickbooks.intuit.com/app/apps/appdetails/relay/en-us/

### Where Ramp and Brex fit

Ramp and Brex should be considered spend-management and corporate-card layers, not the primary operating bank for this architecture.

Ramp is useful if HomeRun needs:

- Field-marketing and travel cards.
- Per-user or per-role limits.
- Receipt collection.
- Strong approval policies.
- Bill-pay and AP workflows.

Brex is more appropriate later if HomeRun has substantial funding, revenue, or card spend and qualifies for its underwriting requirements. Neither should be the first choice for holding Erica’s commission and tax reserves unless a banking review establishes that their account structure and protections meet her needs.

A practical pattern is Mercury for cash and treasury, with Ramp added later for internal cards and controlled employee/vendor spend. Contractor payouts should still flow directly through Wingspan or Gusto from the approved bank funding path rather than through a card platform.

## Banking recommendation by stack

### Option 1: MindVault + Wingspan Embed

Recommended:

- Primary bank: Mercury.
- Payout/tax provider: Wingspan Embed.
- Ledger and approval: MindVault Finance V1.
- Optional card layer: Ramp after meaningful internal spend develops.

Reason: this is the national contractor model. Mercury provides the cleanest general-purpose funding and treasury hub; Wingspan provides contractor onboarding, payment, and 1099 operations.

### Option 2: MindVault + CaptivateIQ + Wingspan Embed

Recommended:

- Primary bank: Mercury.
- Commission calculation: CaptivateIQ only if its additional plan-management value is justified.
- Payout/tax provider: Wingspan Embed.
- Ledger and final authority: MindVault Finance V1.
- Optional card layer: Ramp.

Reason: CaptivateIQ generates or exports approved commission data, but should not hold HomeRun cash or execute contractor payments. Mercury funds Wingspan after MindVault locks and approves the payout batch.

### Option 3: MindVault + Gusto Embedded

Recommended default:

- Primary bank: Mercury for the strongest overall bank/API/treasury profile.
- Alternative primary bank: Relay if Erica prioritizes multiple cash buckets and the published Gusto integration.
- Commission calculation: MindVault Finance V1.
- Payout/tax provider: Gusto Embedded.

If the team is small and the immediate operational need is “separate money into clearly labeled buckets and run Gusto,” Relay may be the easier operating experience. If the goal is national scale, API-driven reconciliation, higher cash balances, and treasury management, Mercury remains the stronger default.

## Suggested online-account structure

Whether Erica chooses Mercury or Relay, create separate controlled buckets/accounts for:

1. Operating checking.
2. Commission payout reserve.
3. Tax reserve.
4. Installer/EPC settlement reserve.
5. Marketing and lead spend.
6. Payroll/contractor funding clearing.
7. Emergency operating reserve.

The bank account names are for cash control only. Finance V1 should still use dimensions for installer, territory, campaign, product, rep, legal entity, and source-system ID. Do not create a separate bank account for every rep or every deal.

## Bank-to-OS integration contract

The bank integration should feed Finance V1:

- Account IDs and account type.
- Current and available balances.
- Bank transactions and pending transactions.
- ACH/wire/check IDs.
- Counterparty and memo information.
- Transfer status, return, and reversal events.
- Reconciliation timestamps and source references.

For every contractor payout batch, retain:

- MindVault payout-batch ID.
- Provider payment-group ID.
- Bank transaction or debit reference.
- Amount and settlement date.
- Provider status history.
- Finance V1 journal-entry ID.
- Reversal or clawback linkage.

Do not assume a direct native Mercury-to-Wingspan or Mercury-to-Gusto integration exists. Design this as a provider-neutral funding and reconciliation path, then confirm each vendor’s supported bank-link, ACH debit, API, webhook, and statement-feed behavior during implementation.

## Banking diligence checklist

Before opening the production account, confirm:

- Legal-entity and EIN eligibility.
- ACH debit and credit limits for the expected weekly payout volume.
- Wire limits, cutoff times, and return handling.
- Whether the account supports the exact funding method required by Wingspan or Gusto.
- API access for balances, transactions, transfers, and webhooks.
- Bank-feed stability into Finance V1 and optional QuickBooks Online/Xero.
- User permissions and dual approval for payout funding.
- FDIC pass-through structure and sweep-bank details.
- Treasury liquidity and transfer timing.
- Account closure, reserve, fraud-review, and support procedures.
- Whether contractor payout providers can be funded without placing all operating cash at risk.


Select Wingspan Embed as the target payment and tax integration for the national HomeRun Network architecture, pending a successful technical/commercial diligence process.

Do not select CaptivateIQ as the standalone financial or payroll system. Treat it as an optional commission-management layer. The present recommendation is to keep commission calculation in MindVault Finance V1 for the initial pilot, benchmark the calculations against CaptivateIQ, and add CaptivateIQ only if its plan-management and audit benefits justify the cost and an additional system boundary.

Run Gusto Embedded in parallel as the cost and implementation benchmark. If Wingspan cannot provide acceptable API access, approval controls, tax responsibility, or pricing, use Gusto Embedded for the first US phase while keeping the provider-neutral adapter contract so the system can later switch to Wingspan.

Keep MindVault Field Sales OS and Finance V1 authoritative for installer evidence, commission calculation or approved commission output, approvals, ledger entries, reversals, and audit history. Add QuickBooks Online only as an optional accounting/CPA synchronization target where Erica’s bookkeeper needs it.

Banking decision: use Mercury as the default online bank for the pilot and national architecture. Evaluate Relay as the Option 3 alternative if Gusto integration and many labeled cash accounts are more valuable than Mercury’s API and treasury advantages. Add Ramp later only for internal card/AP control; do not use it as the contractor-payout bank.

This recommendation is based on public vendor documentation and research retrieved on 2026-09-04. Vendor pricing, API access, tax services, and legal requirements must be re-verified before purchase or production launch.
