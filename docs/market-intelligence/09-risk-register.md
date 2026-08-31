# Market Intelligence risk register

Date: 2026-08-20
Scale: likelihood and impact are qualitative planning judgments, not measured probabilities.

## 1. Risks

| ID | Risk | Likelihood | Impact | Trigger/evidence | Mitigation and product behavior | Gate/owner |
|---|---|---|---|---|---|---|
| R01 | Source license does not permit commercial targeting, bulk use, storage or derivatives | High for some commercial/provider sources | Critical | terms unclear; contract excludes prospecting; cache/delete requirement conflicts with audit | public-first; written allowed-use/storage/derived/audit terms; license state in source registry; fail closed; deletion verification | Legal/product owner before ingestion |
| R02 | Google Maps/Solar data used outside terms | Medium if treated as convenient inventory | Critical | scraping, bulk prefetch, >30-day cache, missing attribution, non-opt-in marketing | no Google Maps scraping; Solar API purpose review; attribution; TTL deletion; separate Solar Insights contract for bulk; provider-specific tests | Legal/product before any Google test |
| R03 | Source becomes stale while UI appears current | High | High | tariff/program/designation/imagery/pathway version expires; refresh fails | effective/observed/retrieved dates; stale thresholds; last-known labeled stale; no current recommendation from critical stale source | Data owner + monitoring |
| R04 | Annual designation update rewrites historical analysis | Medium | High | importer upserts current rows without versioning | immutable source/designation versions; scenario manifest; effective intervals; regression tests | Architecture/data owner |
| R05 | Geography mismatch (ZIP vs tract/utility/parcel) assigns wrong eligibility | High without canonical crosswalk | Critical | boundary-edge address; ZIP label join; wrong vintage/GEOID | canonical geography versions; spatial intersections; FIPS strings; match confidence; edge tests; ZIP display-only policy | Data/geospatial review |
| R06 | Display-name or numeric FIPS handling corrupts joins | Medium | High | truncated workbook names; leading zero loss | zero-padded state/county/tract GEOIDs; schema tests; counts reproduced from official fixture; names display only | Ingestion gate |
| R07 | County/market label is mistaken for utility service | High | Critical | full county assigned to one utility | authoritative address/service match; unknown blocks home approval; utility overlap UI | Utility adapter gate |
| R08 | Tariff simplification produces false savings | High | Critical | one cents/kWh or PTC used as full bill; fixed/rider/export ignored | normalized tariff components; exact effective leaves; manual golden calculation; homeowner bill replacement | Finance/claims review |
| R09 | Energy-community status becomes homeowner rebate claim | High given original hypothesis | Critical | UI adds credit/discount or talking point from designation | separate designation/customer/pathway fields; 2026 25D guardrail; tax interpretation approval; automated copy tests | Tax/legal/UX gate |
| R10 | Energy-community status becomes unverified commission claim | High | High | “pink map = higher commission” | restricted governed compensation source required; designation alone shows unknown | Owner/pathway approval |
| R11 | Federal/state tax rules change | High over product life | Critical | new law/guidance/effective date | versioned interpretations; expiry/review date; monitored material changes; customer disclaimer; no timeless values | Tax/legal owner |
| R12 | Permit/interconnection record is treated as installed solar | High | High | application/issued status converted to existing system | milestone-specific observation states; PTO/completion separate; reconciliation tests | Data/model gate |
| R13 | Absence in source becomes “no solar” | High with partial sources | Critical | unmatched address automatically eligible | no-result/coverage states; conservative/expected/aggressive inventory; unresolved not negative | Model gate |
| R14 | Imagery age creates false remaining inventory | High | High | array installed after image; old image displayed as current | image acquisition date; temporal adjudication; staleness; recent permits/field correction | Benchmark gate |
| R15 | Rooftop detector error excludes/targets wrong homes | Medium-high | High | low precision/recall, tree/skylight confusion | blinded benchmark; stratified metrics; indeterminate state; human review; vendor threshold preregistration | Benchmark/product owner |
| R16 | Parcel/address mismatch assigns evidence to wrong home | Medium-high | Critical | one-to-many parcel, unit ambiguity, spatial offset | canonical identity links; match method/confidence; unresolved state; false-exclusion metric; edge fixtures | Data/privacy gate |
| R17 | Public parcel data is assumed commercially reusable | Medium-high | High | bulk download without county terms | county-by-county rights record; acquire minimum fields; contract/approval; source-specific deletion | Legal/data owner |
| R18 | Property/area proxies cause bias or become personal claims | Medium | Critical | tract income shown as homeowner income; protected-class correlation; mailing mismatch shown as tenant | proxy labels; no individual credit; exclude protected attributes; subgroup audits; rep serialization restrictions; counsel review | Fairness/privacy gate |
| R19 | Individual creditworthiness is inferred for targeting | Medium if financing fit pressure rises | Critical | score or field predicts credit | prohibited rule/schema; financing only through homeowner-approved process; audit exports/model factors | Compliance owner |
| R20 | Existing solar creates arbitrary saturation penalty | Medium | High | hard-coded 25% breakpoint or rank decrease | adoption and inventory separate; warning only on insufficient actionable inventory or calibrated marginal evidence | Model owner |
| R21 | Expert rank is mistaken for probability | High | High | UI says likelihood/close probability; decimal score | label rank-not-probability; raw factors; anti-copy tests; ranges use assumption language | Model/UX review |
| R22 | Missing factors are silently imputed neutral | Medium | High | average score despite absent pathway/utility | unavailable state; coverage; minimum coverage; critical gaps block | Model tests |
| R23 | High compensation overrides customer/quality guardrails | Medium | Critical | weighted average favors bad fallout/experience | lexicographic gates; approved priority order; rejected-option explanation | Owner/model gate |
| R24 | Installer public registration/QSI is treated as quality/capacity proof | High | High | pathway approved from registry alone | separate standing, quality, capacity, fallout, trust and economics evidence; unknown stays unknown | Onboarding gate |
| R25 | Installer/broker data is inaccurate, selectively reported or incomparable | Medium-high | Critical | denominator/period/stage definitions differ | data dictionary; cohort/period/source; reconciliation to downstream events; confidence/coverage; audit rights | Pathway owner |
| R26 | Sensitive redlines/commissions leak to managers/reps/exports | Medium | Critical | unrestricted JSON/API/log/package | restricted table/fields; least privilege; serialization tests; audit; no economics in Route Blitzer package | Security/owner gate |
| R27 | Commercial agreement changes without expiry | High | High | old terms used for current scenario | effective intervals, agreement version, expiry alerts, scenario manifest | Pathway owner |
| R28 | Municipal solicitation requirement is missed | High across many municipalities | Critical | municipality not reviewed; permit/hours/no-knock uncertain | exact-jurisdiction checklist; unknown is blocker; source/expiry/reviewer; legal info disclaimer | Legal/compliance approval |
| R29 | Pittsburgh vending/peddler rule is misapplied to appointment canvassing | Medium | High | label assumed applicable/nonapplicable without PLI/counsel | activity-specific confirmation; preserve written interpretation; warning/blocker by approved rule | Local compliance reviewer |
| R30 | Required cancellation/disclosure language is absent or outdated | Medium | Critical | offer/version mismatch | offer-specific disclosure package/version; FTC/state rules; activation gate; document review | Legal/installer owner |
| R31 | Weather/daylight is used as demand prediction | Medium | Medium-high | factor ranks homeowner likelihood | constrain to capacity/safety only; explanation tests | Model owner |
| R32 | Competitor/canvassing fatigue is fabricated from weak signals | High | High | ad/search/reviews become neighborhood fatigue score | experimental only; structured field observations; no hard targeting until validated | Product/model gate |
| R33 | Disaster/outage marketing exploits customer distress | Low-medium | Critical | immediate battery targeting after event | ethical outreach policy, safety/cooling period, approved scripts, no personal vulnerability inference | Compliance/brand owner |
| R34 | Unique homes and attempts are confused | High | High | doors/knocks equals inventory; retries double count homes | separate accounting and schema; reconciliation tests; UI labels | Model/Route Blitzer gate |
| R35 | Funnel assumptions are presented as tenant history | High before calibration | High | benchmark rates shown as forecasts/probabilities | assumption source class; leader approval; no probability language; wide sensitivity | Model/UX gate |
| R36 | Pending downstream outcomes counted as failures | High during pilot | Critical for pathway ranking | contract not yet mature labeled canceled/failed | maturity windows/time-to-event; two clocks; provisional labels | Retrospective gate |
| R37 | Utility delay and installer delay are conflated | High | High | one install-time field | stage events with owner/source; cohort metrics; missing stages visible | Data/pathway gate |
| R38 | Recommendation overfits three pilots/hard-coded geography | Medium | High | market names in business logic; no adapters | canonical geography/source adapters; fixture across future state; config-driven portfolios | Architecture review |
| R39 | Broad scaffolding delays value | Medium | High | many empty tables/no real UI | Slice A narrow end-to-end; schema only when source/workflow accepted | Product owner |
| R40 | LLM invents a fact, weight or source interpretation | Medium | Critical | generated copy not traceable | deterministic fact/model layer; claim-to-source contract; LLM explanation only; withhold unsupported claims | AI governance gate |
| R41 | Conversational ICP silently changes targeting | Medium | Critical | prompt directly updates weights/rules | structured draft diff; explicit leader approval/new version; audit | Model governance |
| R42 | Override becomes permanent workaround | Medium | High | no expiry/reason/review; critical blocker overridden | critical blockers non-overridable; reason/actor/expiry; periodic review; source fact unchanged | Owner/compliance gate |
| R43 | Monitoring generates alert noise | High if refresh-based | Medium | alert on every source poll | deterministic materiality and affected-business impact; dedupe; disposition feedback | Product/operations |
| R44 | Source refresh failure destroys current data | Low-medium | Critical | partial import commits/deletes | dry run; transaction; checksum/schema/count validation; current pointer changes only after pass | Ingestion gate |
| R45 | External ingestion permits SSRF/oversize/malware or secret leakage | Medium | Critical | browser URL input; unbounded downloads; logs token | server allowlist; size/type/timeouts; object scanning; no browser URL; secret redaction | Security gate |
| R46 | Tenant isolation failure | Low-medium | Critical | company ID accepted from browser; cross-tenant pathway/source | server auth context; RLS/query scope; cross-tenant tests; global-source allowlist | Security gate |
| R47 | Home/address data retention exceeds purpose | Medium | Critical | indefinite raw export/restricted source copy | minimization; purpose/role; retention/deletion; audit; no repo fixtures with real PII | Privacy gate |
| R48 | Route Blitzer receives wrong homes/team/product | Medium in future connector | Critical | fuzzy mapping or browser-supplied scope | server-owned canonical mappings; reject unresolved; isolated synthetic acceptance; read-back exact draft | Handoff gate |
| R49 | Market Intelligence activates or mutates campaign autonomously | Low by design | Critical | write scope includes activate; recommendation executes | draft-only contract; no activate endpoint/scope; owner and Route Blitzer approvals; tests | Connector/security gate |
| R50 | Package leaks commercial terms or restricted provider data | Medium | Critical | full scenario JSON sent | allowlisted package serializer; explicit exclusions; contract test; payload audit | Handoff/security |
| R51 | Return campaign mutates history or blurs attribution | Medium | High | old campaign reopened/extended | new linked campaign/package; immutable prior forecast/terms/dates | Retrospective/Route Blitzer |
| R52 | Historical model cannot be reproduced | Medium | High | source/model/ICP/assumption overwritten | immutable versions, checksums, source manifest, code artifact version | Model/data owner |
| R53 | PostGIS unavailable or geometry operations unsafe in deployment | Medium | High | migration fails; extension not backed up | prerequisite test; fallback to GEOID + object geometry; restore/performance validation | Infrastructure gate |
| R54 | Map exposes address-level targeting to unauthorized users | Medium | Critical | rep or cross-tenant endpoint returns points | role-specific aggregation; restricted endpoints; zoom/resolution controls; tests | Privacy/security |
| R55 | Unverified external Telegram utility averages re-enter model | Medium | High | old 7/22/etc. day values used | maintain external/unverified label; stage/source/period required; ingestion deny list without approval | Data governance |

## 2. Top stop-ship risks

Any of these blocks production regardless of schedule:

- R01/R02 licensing or storage rights unresolved;
- R05/R07 wrong geography/utility assignment;
- R08/R09/R10 unsupported customer or compensation claims;
- R18/R19 proxy/credit misuse;
- R26 sensitive economics leakage;
- R28/R30 critical solicitation/disclosure gap;
- R40 invented AI fact;
- R45/R46/R47 security, tenant or privacy failure;
- R48/R49/R50 unsafe Route Blitzer handoff.

## 3. Risk review cadence

- per source acquisition/change: licensing, schema, freshness and rights risks;
- per tariff/policy/designation release: customer claims/effective-date risks;
- per installer/pathway update: standing, terms, fallout, quality, capacity and access risks;
- before each campaign approval: utility, compliance, inventory, customer economics and team economics;
- after immediate campaign review: execution/inventory risks;
- after outcome maturity: calibration, pathway and return-market risks;
- before each production deployment: security, tenant, migration, backup, rollback and data-retention risks.

Every accepted residual risk records owner, rationale, expiry and affected scenario. Critical legal, license, tenant, privacy and activation risks are not manager-overridable.
