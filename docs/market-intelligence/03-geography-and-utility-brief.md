# Western Pennsylvania, Buffalo, and Rochester geography and utility brief

Date: 2026-08-20
Citations: source IDs in `02-source-registry.md`

## 1. Geographic operating contract

Each saved target market has three distinct boundaries:

1. **portfolio boundary** — broad area the leader wants monitored;
2. **analysis boundary** — versioned geometry used in a specific model run;
3. **campaign boundary** — approved, narrower geography that Route Blitzer may eventually execute.

A utility territory, ZIP, county, Census tract, neighborhood, parcel, address radius, and hand-drawn polygon are separate canonical geographies joined by explicit intersections/crosswalks. ZIP is never the analytical authority when a more precise boundary exists.

## 2. Western Pennsylvania v0

### 2.1 Recommended definition

Use the Southwestern Pennsylvania Commission region as the default portfolio boundary:

- Allegheny — FIPS 42003
- Armstrong — 42005
- Beaver — 42007
- Butler — 42019
- Fayette — 42051
- Greene — 42059
- Indiana — 42063
- Lawrence — 42073
- Washington — 42125
- Westmoreland — 42129

SPC explicitly lists these ten counties as its region. [S07]

This definition is:

- broad enough to scan urban, suburban, and rural energy-community areas;
- narrower and more operational than an undefined “western half of Pennsylvania”;
- compatible with county/Census/utility joins;
- leader-adjustable by adding/removing counties or drawing a later polygon.

It is not a statutory definition. The version record should be `western_pa_spc_v0`, effective for this product decision until the leader approves a replacement.

OMB’s 2023 Pittsburgh MSA is a useful nested comparison region and includes eight of the ten counties: Allegheny, Armstrong, Beaver, Butler, Fayette, Lawrence, Washington, and Westmoreland. Greene and Indiana remain in the broader SPC portfolio. [S06]

### 2.2 Current energy-community result

Source calculation:

- Statistical Area: Treasury `EC_MSA_FFE_U2025_AllCounties.xlsx`, current period beginning 2026-06-10.
- Coal Closure: Treasury `EC_AllTracts_V5.xlsx`, 2020 Census tract universe and cumulative eligibility through the May 4, 2026 closure-data update.
- Keys: state/county/tract FIPS, never display names.

| County | Total 2020 tracts | Coal Closure eligible | Current Statistical Area eligible under one/both accepted vintages |
|---|---:|---:|---|
| Allegheny | 394 | 65 | No |
| Armstrong | 19 | 17 | No |
| Beaver | 53 | 16 | No |
| Butler | 47 | 16 | No |
| Fayette | 36 | 33 | No |
| Greene | 10 | 10 | Yes |
| Indiana | 24 | 24 | Yes |
| Lawrence | 28 | 10 | Yes (Vintage 1; not Vintage 2) |
| Washington | 62 | 29 | No |
| Westmoreland | 113 | 63 | No |
| **Western PA v0** | **786** | **283** | **3 counties have at least one accepted-vintage Statistical Area qualification** |

Interpretation:

- Every county contains at least one Coal Closure eligible tract.
- A county total does not make all homes in that county eligible; use exact tract intersection.
- Greene and Indiana qualify through both current accepted vintages in the retrieved workbook.
- Lawrence’s “one or both vintages” value is true because Vintage 1 is eligible while Vintage 2 is not; both delineation vintages remain relevant under Notice 2026-39’s rules. [S01][S03]
- Brownfield status is not included in these counts.

### 2.3 Western PA utility candidates

Utility must be resolved by premise/address. Candidate research adapters:

| Utility/rate district | Why included | Evidence needed before analysis | Current source anchor |
|---|---|---|---|
| Duquesne Light | tariff states service in portions of Allegheny and Beaver | authoritative address/service match; rate class; full tariff components; Rider 21; current interconnection rule | Supplement 101 issued 2026-03-20, effective 2026-04-01 [S10] |
| West Penn Power | FirstEnergy PA district across portions of western/southwestern PA | address/rate-district match; tariff and interconnection stage evidence | FirstEnergy PA tariff/PTC effective 2026-06-01 [S11] |
| Penn Power | FirstEnergy PA district in parts of western PA | same | [S11] |
| Penelec | possible in Indiana/Armstrong and expansion areas | same | [S11] |
| Met-Ed | not presumed in the ten-county core; relevant only if boundaries expand/evidence matches | same | [S11] |
| Rural cooperatives/municipal utilities | possible local exceptions | service lookup, tariff, net-metering/interconnection rules | unknown until geography overlay |

PPL is not a default adapter for the ten-county SPC slice. Add it only if the leader expands the boundary or an address/service lookup requires it.

## 3. Buffalo market

### 3.1 Portfolio and campaign boundary

OMB 2023 Buffalo-Cheektowaga MSA:

- Erie County — FIPS 36029
- Niagara County — 36063

Use `buffalo_cheektowaga_msa_2023_v0` as the portfolio boundary. Use Erie County as the default campaign-core filter until travel, installer, compliance, and utility constraints are entered. This does not discard Niagara; it avoids pretending that an MSA is a practical daily territory. [S06]

### 3.2 Current energy-community result

| County | Total 2020 tracts | Coal Closure eligible | Current Statistical Area eligible |
|---|---:|---:|---|
| Erie | 261 | 10 | No |
| Niagara | 66 | 5 | No |
| **Buffalo MSA** | **327** | **15** | **No counties** |

The 15 eligible tracts are valid designation candidates, not evidence of solar suitability or installer economics. [S01][S03]

### 3.3 Buffalo utility candidates

- National Grid Upstate New York is the primary adapter candidate for Buffalo core, but exact service must be address-resolved. [S14][S15]
- Outer Erie/Niagara areas and edge cases must be checked for other utilities; do not assign an entire county from a market label.
- Ingest the current filed tariff leaves/rate statements, NY DPS Standardized Interconnection Requirements version, utility-specific supplements, net-metering/Value Stack treatment, and NY-Sun block state. [S18][S19]

Buffalo’s official permit/open-data dataset is a strong public benchmark for City of Buffalo installations/permits but excludes suburban municipalities and does not prove completed/PTO status. [S29]

## 4. Rochester market

### 4.1 Portfolio and campaign boundary

OMB 2023 Rochester MSA:

- Livingston — FIPS 36051
- Monroe — 36055
- Ontario — 36069
- Orleans — 36073
- Wayne — 36117

Use `rochester_msa_2023_v0` as the portfolio boundary. Use Monroe County as the default campaign core until installer, travel, compliance, and utility constraints are entered. [S06]

### 4.2 Current energy-community result

| County | Total 2020 tracts | Coal Closure eligible | Current Statistical Area eligible |
|---|---:|---:|---|
| Livingston | 18 | 0 | No |
| Monroe | 211 | 0 | No |
| Ontario | 40 | 0 | No |
| Orleans | 14 | 3 | No |
| Wayne | 26 | 0 | No |
| **Rochester MSA** | **309** | **3** | **No counties** |

Current official designation evidence therefore provides only a small Coal Closure subset in Orleans County. The Rochester recommendation must stand on adoption, remaining inventory, customer economics, pathway quality, and execution feasibility rather than designation. [S01][S03]

### 4.3 Rochester utility candidates

- RG&E is the primary adapter candidate for Rochester core and reports a nine-county service region, but exact electric service is address-specific. [S16]
- NYSEG and other edge utilities may apply in the broader MSA; build address/service matching rather than county defaults.
- Ingest PSC 19 leaves/statements, rate class, NY DPS SIR and utility supplement, export treatment, and NY-Sun block state. [S16][S17][S18][S19]
- DataROC is the official city portal, but a usable solar/building permit dataset, schema, dates, and license still require validation. [S30]

## 5. Utility data contract

### 5.1 Service territory

Minimum fields:

- `utility_id`
- `territory_version_id`
- `geometry` or authoritative address-lookup evidence
- `effective_from`, `effective_to`
- `source_version_id`
- `match_method`: exact address, parcel intersection, geometry intersection, utility confirmation, leader override
- `match_confidence`
- `observed_at`

Rules:

- county/ZIP overlap is discovery only;
- uncertain utility is a campaign blocker for final home inventory;
- a manager may not override an explicit unsupported installer/utility combination;
- every service match retains source and version.

### 5.2 Tariff and export model

Normalize:

- utility and rate class;
- tariff number and leaf/statement;
- effective interval;
- fixed customer charge;
- distribution energy/demand/time components;
- default supply or competitive-supply treatment;
- transmission and riders;
- tax treatment where applicable;
- net-metering/export credit method;
- annual reconciliation/credit-expiration rule;
- system-size/technology limits;
- storage treatment;
- source link and retrieval date.

Do not store only a blended cents-per-kWh value. A derived blended rate is a scenario output with its own inputs and date.

### 5.3 Interconnection and realization

Separate evidence fields:

| Stage | Primary owner of evidence | Required measures |
|---|---|---|
| Contract signed | installer/pathway | timestamp, offer/version |
| Financing decision | finance/pathway | submitted, approved, rejected, withdrawn; reason category |
| Design/site survey | installer | completed/rework |
| Permit | AHJ/installer | submit, completeness, approval, corrections |
| Interconnection | utility/installer | submit, completeness, study, approval, agreement |
| Install scheduling | installer | ready, scheduled, rescheduled |
| Physical installation | installer/Route Blitzer downstream source | completion date |
| Inspection | AHJ/utility | pass/fail/reinspection |
| PTO/meter authorization | utility | authorization date |
| Commissionable | governed commercial pathway | milestone and payment status |

A “22-day utility install time” cannot populate this contract because it does not identify a stage, cohort, period, source, or installer contribution.

## 6. Homeowner economics contract

### 6.1 Pre-contact estimate

Required explicit assumptions:

- annual consumption and load shape source;
- current rate class/tariff version;
- escalation assumption (show zero-escalation sensitivity);
- roof usable area and production source/date;
- system size, degradation, losses, orientation and shading;
- self-consumption/export split;
- financing cash price, APR, term, fees/dealer fee, payment timing;
- available state/utility incentive and block/retrieval date;
- ownership model;
- federal/state tax treatment, with user/tax-professional eligibility not assumed;
- roof work and battery assumptions;
- maintenance/replacement assumptions.

Output:

- current estimated bill range;
- project payment range;
- first-year and lifetime bill-impact range;
- payback/NPV range only if assumptions support it;
- missing homeowner facts;
- source coverage and confidence;
- prominent “estimate, not proposal or guarantee” language.

### 6.2 Current federal guardrail

For 2026:

- do not apply section 25D to homeowner-owned systems placed in service after 2025-12-31; [S05]
- do not apply an energy-community adder directly to a homeowner;
- for TPO, require a verified pathway/tax interpretation and show the benefit only if the contract documents how value reaches customer terms;
- tax credit values remain restricted and approval-gated.

### 6.3 Proposal-grade transition

Homeowner-provided 12-month bills/interval data should replace default consumption and tariff assumptions. The exact address should replace geographic service inference. Installer design should replace roof-potential estimates. Approved finance documents should replace generic APR/payment assumptions.

## 7. Geography acceptance tests

1. Every canonical geography has type, authority, vintage, GEOID/provider ID, geometry checksum, and effective interval.
2. Western PA v0 resolves to exactly the ten named counties.
3. Buffalo resolves to Erie and Niagara under OMB Bulletin 23-01.
4. Rochester resolves to Livingston, Monroe, Ontario, Orleans, and Wayne.
5. Current Treasury workbook fixture reproduces 786/283, 327/15, and 309/3 tract totals/Coal Closure counts.
6. Current Statistical Area fixture identifies Greene, Indiana, and Lawrence as eligible under at least one accepted vintage and no Buffalo/Rochester MSA county as eligible.
7. Tract counts use 11-digit zero-padded GEOIDs, not numeric/display-name joins.
8. A point near a county, utility, ZIP, or tract edge records every intersection result and does not silently choose ZIP.
9. A new annual Treasury release creates a new source/geography/designation version; it never rewrites a prior scenario snapshot.
10. A market card cannot claim utility support from county membership alone.
