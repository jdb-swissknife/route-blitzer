# Georgia HVAC Rebate Calculator Research

Date: 2026-07-17
Use case: tablet web app for HVAC in-home closes, statewide Georgia, sales-forward with verified numbers only.

## Executive takeaways

1. The strongest active homeowner-facing rebate source is Georgia's Home Energy Rebates, run through energyrebates.georgia.gov / GEFA.
2. For 2026 installs, the federal Energy Efficient Home Improvement Credit should NOT be shown as an active air-source HVAC savings item. IRS and ENERGY STAR both state the credit applies to qualifying property placed in service through / before December 31, 2025.
3. Georgia state rebates are active and meaningful, but require program-approved contractors and eligibility/application workflow. The calculator should present them as "estimated eligible rebate" until contractor/application verification is complete.
4. Utility rebates are provider-specific. Georgia Power has large active HVAC-adjacent rebates. Some EMCs have smaller heat pump/HVAC conversion rebates. The tool should ask for utility provider and only show verified incentives attached to that provider.
5. The homeowner screen should stay simple: selected recommended path, monthly payment impact, active verified rebates, estimated annual energy savings, and "cost of waiting" / repair-vs-replace framing. Keep the detailed rules behind a "how this was calculated" drawer.

## Source registry

### Georgia Home Energy Rebates, active statewide

Source: https://energyrebates.georgia.gov/

Verified facts:
- Georgia's Home Energy Rebates provide household incentives for electric appliances, insulation, air sealing, HVAC, and other improvements.
- Eligible households can get up to $16,000 in savings depending on household income and/or expected energy savings.
- The program has two pathways:
  - HER: Home Efficiency Rebates, for whole-home energy efficient retrofits.
  - HEAR: Home Electrification and Appliance Rebates, for electrification/appliance measures.
- Workflow: check eligibility, contact a program-approved contractor, complete application through Neighborly.
- Contractors begin applications and invite households to enter income and household information.

### HER: Home Efficiency Rebates

Source: https://energyrebates.georgia.gov/home-efficiency-rebates

Use in calculator:
- Best for whole-home retrofit projects where modeled energy savings can be shown.
- Requires a program-approved contractor and home energy assessment.
- Incentive amount depends on Area Median Income (AMI) and expected energy savings.

Verified incentive table:

| AMI category | Modeled savings range | Incentive limit | Max incentive |
| --- | --- | --- | --- |
| Less than 80% AMI | 20%-34% savings | Up to 98% | $10,000 |
| Less than 80% AMI | >=35% savings | Up to 98% | $16,000 |
| >=80% AMI | 20%-34% savings | Up to 50% | $2,000 |
| >=80% AMI | >=35% savings | Up to 50% | $4,000 |

Sales-tool rule:
- Show HER only when the rep selects a whole-home/energy-assessment path and can estimate 20%+ savings.
- Do not present HER as automatic. Label: "Requires approved contractor assessment and application approval."

### HEAR: Home Electrification and Appliance Rebates

Source: https://energyrebates.georgia.gov/home-electrification-and-appliance-rebates

Use in calculator:
- Best for low/moderate-income households and electrification/appliance upgrades.
- For HVAC, the main item is "Heat Pump for Space Heating or Cooling."
- Requires approved contractor for the HVAC-related measures.

Verified income eligibility:

| Income eligibility | Rebate |
| --- | --- |
| Below 80% AMI | Up to 100% of total project cost |
| 80% to 150% AMI | Up to 50% of total project cost |

Verified incentive limits:

| ENERGY STAR qualified product / measure | Incentive limit | Installer requirement |
| --- | ---: | --- |
| Heat Pump Water Heater | $1,750 | Approved contractor |
| Heat Pump for Space Heating or Cooling | $8,000 | Approved contractor |
| Electric Stove, Cooktop, Range, Oven, Heat Pump Clothes Dryer | $840 | Approved contractor |
| Electric Load Service Center | $4,000 | Approved contractor |
| Insulation, Air Sealing, Ventilation | $1,600 | Approved contractor |
| Electric Wiring | $2,500 | Approved contractor |
| Maximum rebate | $14,000 |  |

Important 2026 fuel-switching update:

Source: https://energyrebates.georgia.gov/hear-program-update

- DOE Program Notice 26-2 must be implemented by August 31, 2026.
- Fuel-switching HEAR scopes of work and associated homeowner profiles must be submitted online by 10:00 AM ET on August 10, 2026.
- After that date, fuel-switching projects will no longer be accepted, and only electric-to-higher-efficiency electric upgrades will be eligible.

Sales-tool rule:
- Before 2026-08-10 10:00 AM ET: allow HEAR fuel-switching eligibility, but show deadline warning.
- After that deadline: do not show fuel-switching HEAR as claimable. Only show electric-to-higher-efficiency electric HEAR.
- This rule needs a date gate in the tool.

### Georgia Home Energy Rebates eligibility / required documents

Source: https://energyrebates.georgia.gov/eligibility

Required/likely application inputs:
- Georgia primary residence.
- Approved energy efficiency/electrification upgrade.
- Proof of identification: Georgia Real ID, driver's license, or U.S. passport.
- Proof of residency: utility bills or government-issued documents.
- Proof of ownership: property tax document, tax record, or property insurance document.
- Renters need landlord authorization.
- Income-based rebates require proof of income, e.g. W-2, 1099, 1040.
- Georgia also considers categorical eligibility such as LIHEAP, Medicaid, SNAP, Head Start, WIC, SSI, WAP, ALICE, and related programs.

Sales-tool rule:
- Rep should ask for income band and household size, but not collect sensitive documents in the calculator.
- Homeowner view should say: "Final rebate requires documentation and program approval."

### Federal Energy Efficient Home Improvement Credit, not active for 2026 installs

Sources:
- IRS: https://www.irs.gov/credits-deductions/energy-efficient-home-improvement-credit
- ENERGY STAR air source heat pump page: https://www.energystar.gov/about/federal-tax-credits/air-source-heat-pumps

Verified facts:
- IRS says the Energy Efficient Home Improvement Credit can be claimed for improvements made through December 31, 2025.
- IRS says the credit is allowed for qualifying property placed in service on or after January 1, 2023 and before December 31, 2025.
- ENERGY STAR says the air source heat pump tax credit was effective for products purchased and installed between January 1, 2023 and December 31, 2025.

Sales-tool rule:
- For a 2026 sales tool, do not include federal 25C air-source heat pump / central AC / furnace credit in the homeowner savings total.
- Optional: show a small internal note to the rep: "Federal HVAC tax credits ended for new 2026 installs; not included."

### Federal Residential Clean Energy Credit, mostly not a standard HVAC closer item in 2026

Source: https://www.irs.gov/credits-deductions/residential-clean-energy-credit

Verified facts:
- IRS page says the Residential Clean Energy Credit equals 30% of costs for qualified clean energy property installed from 2022 through December 31, 2025, and is not available for property placed in service after December 31, 2025.
- Geothermal heat pumps were listed as qualified clean energy property, but the credit is also not available after December 31, 2025 per the IRS page reviewed.

Sales-tool rule:
- Do not include this as an active 2026 savings item unless a later official source changes it.

## Utility incentives

### Georgia Power Home Energy Improvement Program

Source: https://www.georgiapower.com/residential/solutions/home-solutions/heip.html

Verified active rebates from Georgia Power's HEIP page:

Services / installed improvements:

| Rebate amount | Improvement |
| ---: | --- |
| Up to $50 | HVAC Maintenance and Tune-up |
| Up to $150 | Home Energy Assessment, affiliated installer required |
| Up to $200 | Ceiling/Attic Insulation, DIY option available |
| Up to $250 | Solar Water Heater |
| Up to $300 | Air Sealing, affiliated installer required |
| Up to $300 | Conversion to Ground Source Heat Pump |
| Up to $400 | Duct Sealing |
| Up to $1,000 | Conversion to Air Source Heat Pump |
| Up to $1,250 | Home Comfort Bundle, affiliated installer required |

Home Comfort Bundle table:

| Improvement | Electric heated homes | Gas heated homes |
| --- | ---: | ---: |
| Bundle bonus | $200 | $200 |
| Air sealing | $300 | $200 |
| Duct sealing | $400 | $300 |
| Insulation upgrade | $200 | $100 |
| Home energy assessment | $150 | $150 |
| Total | $1,250 | $950 |

Product purchase rebates include smart thermostat up to $75 and ceiling/attic insulation up to $200, among other smaller appliance rebates.

Sales-tool rule:
- If utility provider is Georgia Power, show eligible HEIP items based on selected path.
- For air-source heat pump conversion, include up to $1,000 only if conversion path qualifies and installation requirements are met.
- Do not stack Georgia Power and GEFA on the exact same single upgrade unless verified. GEFA FAQ says local utility rebates can be used with Georgia Home Energy Rebates, but funds cannot be applied to the same single upgrade.

### Sawnee EMC rebates

Source: https://sawnee.coop/rebates-and-incentives

Verified 2026 facts:
- Rebate program is for work completed in 2026 and is not retroactive or prospective.
- Funds are subject to availability and all rebates are issued as a credit on the Sawnee EMC electric bill.
- Deadline to submit request is December 31.
- Selected residential HVAC-related rebates:
  - Existing Home Heat Pump Rebate: $100 per ton for air source heat pump with yellow Energy Guide rating of 16.2 SEER2 or higher, replacement/addition to home, Sawnee load management switch required.
  - Existing Home Air Conditioner Rebate: $100 per ton with 16.2 SEER2 or higher, load management switch required.
  - HVAC Tune-up: half the cost up to $20 for each HVAC system annually, outside condensing unit, not gas furnace tune-ups.
  - Electric hybrid / heat pump water heater: one-time $200 rebate.
  - Attic insulation upgrade: half the total cost up to $200, increase entire attic insulation to R-49, excludes homes built after 2021.
  - Smart thermostat: $25 when enrolled in Smart Savers or Load Management.

Sales-tool rule:
- If utility provider is Sawnee EMC, show the $100/ton HVAC rebate only after rep enters tonnage and confirms load-management eligibility.

### GreyStone Power rebates

Source: https://www.greystonepower.com/rebates

Verified facts:
- GreyStone has gas-to-electric conversion rebates.
- HVAC rebate is for gas heat converted to electric.
- Rebate amounts:
  - $600 for units with 16 SEER Energy Star efficiency rating.
  - $300 for units less than 16 SEER Energy Star efficiency rating.
- Requirements include licensed HVAC contractor, sales contract/product info, AHRI certificate, request submitted within 90 days, ductwork in unconditioned areas insulated, and excludes leased / lease-to-own systems.
- Heat pump with gas backup / dual fuel and regular heat pumps are included.
- Water heater conversion rebates also exist, including $400-$500 for Marathon or heat pump water heaters depending on gas/propane conversion details.

Sales-tool rule:
- If utility provider is GreyStone, only show HVAC rebate when current heat is gas and recommendation converts to electric/heat pump or dual fuel as allowed.

### Habersham EMC rebates

Source: https://www.habershamemc.com/energy-efficiency/energy-management/rebates/

Verified facts:
- Heat Pump Replacement: $200 per unit when replacing older electric heat pump or switching from gas to electric.
- Water Heater Replacement: $200 for replacing gas water heater with electric water heater.
- New manufactured/site-built homes may receive up to $250 when meeting energy efficiency standards including electric water heater and electric heat pump.

Sales-tool rule:
- If utility provider is Habersham EMC, show $200 heat pump replacement if system qualifies.

## Rebates that should NOT be included until verified per client

- Manufacturer rebates: highly brand/model/dealer specific. Good to include as an editable field, not as a default verified value.
- Financing promos: lender/dealer specific. Include APR/term/monthly payment, but do not call it a rebate.
- Federal 25C HVAC tax credit for 2026 installs: not active based on IRS / ENERGY STAR pages reviewed.
- Utility rebates for providers not yet in the source registry: require official-source verification before showing in homeowner-facing totals.

## Calculator input model

Rep-facing inputs:
- ZIP code / county.
- Utility provider.
- Homeowner occupancy: owner, renter with landlord authorization, other.
- Household size.
- Income band relative to AMI: <80%, 80%-150%, >150%, unknown.
- Categorical eligibility: LIHEAP, Medicaid, SNAP, Head Start, WIC, SSI, WAP, ALICE, none/unknown.
- Current system: electric heat pump, central AC + gas furnace, gas furnace, propane, oil, resistance electric, other.
- Current system age.
- Home age.
- Monthly electric bill and gas bill.
- Current repair quote / expected repair cost.
- Selected recommendation path: selected by rep, not shown as a big option menu.
- Installed project price.
- Financing term / APR / down payment.
- Expected energy savings percent or dollar estimate.
- Approved contractor status for Georgia Home Energy Rebates.
- For HEAR fuel switching: submission date gate before/after 2026-08-10 10:00 AM ET.
- For utility-specific rebates: fields like tonnage, SEER2/ENERGY STAR status, load-management switch, AHRI certificate, gas-to-electric conversion.

Homeowner-facing outputs:
- Recommended path headline.
- Gross installed price.
- Active verified rebates / incentives.
- Net project cost after active rebates.
- Estimated monthly payment.
- Estimated monthly energy savings.
- Net monthly impact: payment minus estimated savings.
- Repair-vs-replace comparison.
- Deadline/eligibility warnings when relevant.
- Source badges: Georgia state, utility, contractor/application required.

## Graph recommendations

Keep the final presentation simple. Use one primary chart plus two compact support cards.

Primary chart: "Your monthly impact"
- Bar 1: current repair/wait cost or old-system operating cost.
- Bar 2: new monthly financed payment.
- Bar 3: estimated monthly savings / avoided repair offset.
- Output headline: "Estimated net monthly impact: $X".

Support card 1: "Verified savings available today"
- Georgia state rebate estimate.
- Utility rebate estimate.
- Manufacturer/dealer promo only if rep manually enters it and labels source.
- Do not show expired federal HVAC tax credit.

Support card 2: "Why replacing now can beat waiting"
- Current repair quote.
- Expected old-system energy waste.
- Selected rebate deadline if relevant.
- Comfort/reliability note, not over-quantified unless data provided.

Hidden/secondary details:
- Rebate eligibility table.
- Source links.
- Contractor/application requirements.
- Utility-specific rule details.

## Initial product framing

Name idea: Georgia HVAC Savings Close Tool

One-line promise:
"Show a homeowner the real monthly cost of replacing now, using only active rebates they can actually pursue."

Positioning for MindVault prospects:
"A tablet close tool that turns rebate complexity into a clean, verified homeowner decision screen. Reps enter the home details, MindVault calculates the active Georgia/utility incentives, and the homeowner sees one simple recommendation."

## Implementation notes for future sales tool

- Build as a standalone tablet web app first, not inside Route Blitzer.
- Use trustmvs.com hosting for demo/public URL.
- Make all price/financing/savings defaults editable by the sales team.
- Incentive data should live in a source-backed JSON registry with `active_from`, `active_until`, `source_url`, `eligibility_notes`, `stacking_notes`, and `homeowner_copy`.
- Add a date gate for Georgia HEAR fuel-switching changes.
- Add a utility provider module pattern so more Georgia utilities can be added after official-source verification.
- Homeowner screen must avoid too many visible options. Rep chooses the scenario; homeowner sees the selected path.
