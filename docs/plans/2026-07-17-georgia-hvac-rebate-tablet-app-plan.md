# Georgia HVAC Rebate Calculator Tablet App Plan

Date: 2026-07-17
Status: first product plan after research
Audience: MindVault internal build / future demo

## Goal

Create a tablet web app for HVAC closers / comfort advisors that turns Georgia rebate complexity into one simple homeowner-facing recommendation screen.

The app should be usable by any Georgia HVAC sales team as a MindVault prospect demo.

## Version 1 product decisions

- Sales motion: in-home close.
- User: closer / comfort advisor, D2D sales rep, or virtual sales rep.
- Market: statewide Georgia.
- Homeowner view: one selected recommendation, not many visible options.
- Rep view: inputs and selectable scenario paths.
- Pricing: editable defaults per sales team.
- Financing: central to the product. The ICP likely finances roughly 75% of deals.
- Incentives: all verified active sources only.
- Current active only: do not include pending/upcoming/expired incentives in homeowner totals.
- Tone: sales-forward, exciting, but verified.
- Platform: tablet web app.

## Core UX

### 1. Rep setup screen

Fields:
- Sales team / brand name.
- Utility provider.
- ZIP / county.
- Contractor approved for Georgia Home Energy Rebates? yes/no/unknown.
- Default financing term and APR.
- Default project price for common paths.

### 2. Home visit input screen

Fields:
- Homeowner name optional.
- ZIP.
- Utility provider.
- Owner/renter status.
- Household size.
- Income band: <80% AMI, 80%-150% AMI, >150% AMI, unknown.
- Categorical eligibility toggles: LIHEAP, Medicaid, SNAP, WIC, SSI, WAP, ALICE, other, none/unknown.
- Current system type.
- Current system age.
- Current monthly electric bill.
- Current monthly gas/propane bill.
- Current repair quote.
- Current comfort issue: bills, reliability, hot/cold rooms, air quality, breakdown risk.

### 3. Rep recommendation builder

Rep selects one path:
- Replace failing AC / furnace with recommended system.
- Convert to air-source heat pump.
- Electric-to-higher-efficiency electric upgrade.
- Dual-fuel path.
- Whole-home comfort bundle / HER path.
- Repair now / wait, used only as comparison.

Rep edits:
- Installed price.
- Down payment.
- Financing term.
- APR.
- Estimated monthly energy savings.
- Rebate assumptions.

### 4. Homeowner presentation screen

One clean recommendation:

Headline example:
"Based on your home, this upgrade can reduce the project cost with active Georgia rebates and turn the decision into a monthly payment conversation."

Cards:
1. Recommended upgrade.
2. Verified rebate estimate.
3. Estimated monthly payment.
4. Estimated monthly energy savings.
5. Net monthly impact.
6. Repair vs replace comparison.

Primary graph:
- "Monthly impact" waterfall or stacked bar.
- Gross payment -> minus estimated savings -> net impact.

Secondary graph:
- "Replace now vs wait" 12-month cost comparison.
- Show current repair quote + estimated old-system operating waste vs new financed plan.

### 5. Details drawer

Only visible if homeowner asks or rep opens it:
- Incentive source links.
- Eligibility rules.
- Contractor/application requirements.
- Expired federal tax credit note.
- Utility-specific rule notes.

## Incentive calculation logic

### Federal

Do not include 25C / air-source HVAC tax credit in 2026 homeowner totals.
Reason: IRS and ENERGY STAR state the credit applies through/before December 31, 2025.

### Georgia HEAR

Input requirements:
- AMI band.
- Selected measure.
- Current system / fuel-switching status.
- Date.
- Contractor approved status.

Rules:
- If household income is >150% AMI or unknown: do not show HEAR as claimable; show "may require eligibility check" only in rep view.
- If <80% AMI: eligible rebate can be up to 100% of total project cost, capped by measure and $14,000 overall.
- If 80%-150% AMI: eligible rebate can be up to 50% of total project cost, capped by measure and $14,000 overall.
- Heat pump space heating/cooling cap: $8,000.
- Electric panel cap: $4,000.
- Electric wiring cap: $2,500.
- Insulation/air sealing/ventilation cap: $1,600.
- Heat pump water heater cap: $1,750.
- Fuel-switching date gate: after 2026-08-10 10:00 AM ET, do not show fuel-switching HEAR as claimable; only electric-to-higher-efficiency electric upgrades.

### Georgia HER

Input requirements:
- AMI band.
- Modeled savings percent.
- Contractor approved status.
- Whole-home energy assessment path.

Rules:
- Requires modeled savings >=20%.
- <80% AMI and 20%-34% savings: up to 98%, max $10,000.
- <80% AMI and >=35% savings: up to 98%, max $16,000.
- >=80% AMI and 20%-34% savings: up to 50%, max $2,000.
- >=80% AMI and >=35% savings: up to 50%, max $4,000.

### Utility modules

Start with:
- Georgia Power.
- Sawnee EMC.
- GreyStone Power.
- Habersham EMC.

Utility modules must be source-backed and optional. If the homeowner's provider is not in the registry, show no utility rebate by default and allow the rep to enter a manually verified custom incentive.

### Stacking guard

GEFA FAQ says local utility rebates can be used with Georgia Home Energy Rebates, but funds cannot be applied to the same single upgrade.

Implementation rule:
- Tag every incentive by measure_id.
- If Georgia state rebate and utility rebate apply to the same measure_id, either:
  - exclude utility rebate from automatic total, or
  - show "potential utility rebate, verify stacking" in rep-only details.
- Do not double-count on homeowner screen unless stacking is verified for that measure.

## Data model sketch

```ts
type Incentive = {
  id: string;
  name: string;
  sourceType: 'state' | 'utility' | 'federal' | 'manufacturer' | 'dealer';
  provider: string;
  activeFrom?: string;
  activeUntil?: string;
  sourceUrl: string;
  appliesToMeasures: string[];
  maxAmount?: number;
  percentOfCost?: number;
  requiresApprovedContractor?: boolean;
  requiresIncomeBand?: '<80_ami' | '80_150_ami' | 'any' | 'unknown_not_allowed';
  requiresFuelSwitching?: boolean;
  fuelSwitchingAllowedUntil?: string;
  stackingNotes: string;
  homeownerCopy: string;
  repNotes: string;
};
```

## Recommended graph formulas

Monthly payment:
- Standard amortized payment using financed amount, APR, and term.
- financed_amount = installed_price - down_payment - upfront_rebates_applied_to_invoice.

Rebate handling:
- If rebate is point-of-sale or contractor-applied: subtract before financing.
- If rebate is later reimbursement: show as separate "expected rebate after approval" and do not reduce payment unless rep toggles "apply rebate to principal."
- If tax credit: do not reduce payment. For 2026 HVAC federal, not included.

Net monthly impact:
- net_monthly_impact = monthly_payment - estimated_monthly_energy_savings.

Replace-now vs wait:
- wait_12_month_cost = repair_quote + estimated_extra_energy_cost_12_months + expected_breakdown_risk_cost_manual_input.
- replace_12_month_cost = monthly_payment * 12 - estimated_monthly_energy_savings * 12 - applicable_upfront_rebates.

Use clear labels so this is a sales estimate, not a guarantee.

## First demo slice

Build a polished static tablet demo with editable inputs and live calculations:
- React/Vite or standalone HTML if speed matters.
- Dark MindVault-style UI.
- Tablet-first layout.
- Source-backed incentive registry hardcoded in JSON.
- One homeowner presentation screen.
- Print/share button can be a later slice.

Acceptance criteria:
- Rep can enter a homeowner scenario.
- Rep can select one recommendation path.
- App calculates Georgia HEAR/HER estimate using verified rules.
- App calculates Georgia Power/Sawnee/GreyStone/Habersham utility incentives only when selected provider and rules match.
- App does not show expired federal HVAC tax credits in 2026 totals.
- Homeowner screen shows one simple recommendation and graph.
- Every shown incentive has a source badge.
- No placeholder savings claims without editable/default-labeled assumptions.

## Open decisions before build

1. Where should the demo live: new standalone trustmvs.com subdomain or local artifact first?
2. Should we brand it as "MindVault HVAC Savings Close Tool" or a generic white-label HVAC brand?
3. Should default sample scenario target Georgia Power first, since it has strong active verified HVAC-adjacent rebates?
4. Should the first demo include editable AMI thresholds by county, or just ask the rep to select income band after using Georgia's eligibility calculator?
