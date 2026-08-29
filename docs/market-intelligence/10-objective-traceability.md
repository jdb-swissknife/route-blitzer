# Approved-objective and deliverable traceability

Date: 2026-08-20
Baseline: `../plans/2026-08-20-field-sales-os-market-intelligence-objective.md`

## 1. Approved objective coverage

| Objective section | Coverage |
|---|---|
| 1. Executive objective; prospective/retrospective; decision-intelligence flow | `01-research-report.md` §§1,12; `05-expert-scenario-model-v0.md`; `07-market-intelligence-ux-ia.md` §§2,12 |
| 2. Product boundary | `01-research-report.md` §3; `06-data-architecture-and-handoff.md` §§1,6–7; `08-phased-development-plan.md` |
| 3. V1 pilots and acceptance | `03-geography-and-utility-brief.md`; `08-phased-development-plan.md` Slices A/E and V1 definition |
| 4. Geographic funnel and staged precision | `03-geography-and-utility-brief.md` §1; `06-data-architecture-and-handoff.md` §2.2; `07-market-intelligence-ux-ia.md` map/detail |
| 5. Solar primary and product pathways | `05-expert-scenario-model-v0.md` §§3–4; `06-data-architecture-and-handoff.md` §2.7; `07-market-intelligence-ux-ia.md` scenario builder |
| 6. Adoption and remaining inventory | `01-research-report.md` §5; `04-rooftop-solar-source-benchmark-plan.md`; `05-expert-scenario-model-v0.md` §5 |
| 7. ICP configuration and proxy guardrails | `01-research-report.md` §6; `05-expert-scenario-model-v0.md` §§3,6; `06-data-architecture-and-handoff.md` §2.8; `07-market-intelligence-ux-ia.md` §8 |
| 8. Homeowner and team economics | `01-research-report.md` §§2,7; `03-geography-and-utility-brief.md` §6; `05-expert-scenario-model-v0.md` §9; `07-market-intelligence-ux-ia.md` §§6–9 |
| 9. Energy-community treatment | `01-research-report.md` §2; `02-source-registry.md` S01–S05; `03-geography-and-utility-brief.md`; `06-data-architecture-and-handoff.md` §2.4 |
| 10. Installer and partnership pathway | `01-research-report.md` §9; `02-source-registry.md` S39, S43, S48, S50–S55; `06-data-architecture-and-handoff.md` §2.6; `07-market-intelligence-ux-ia.md` §7 |
| 11. Utility realizability | `01-research-report.md` §7.3; `03-geography-and-utility-brief.md` §5.3; `05-expert-scenario-model-v0.md`; `06-data-architecture-and-handoff.md` §2.5 |
| 12. Campaign capacity and home inventory | `05-expert-scenario-model-v0.md` §§5,7–8; `07-market-intelligence-ux-ia.md` §§8–9; `08-phased-development-plan.md` Slice F |
| 13. Prospective output | `05-expert-scenario-model-v0.md`; `07-market-intelligence-ux-ia.md` §§2–9 |
| 14. Retrospective and return | `05-expert-scenario-model-v0.md` §15; `06-data-architecture-and-handoff.md` §2.11; `07-market-intelligence-ux-ia.md` §12; `08-phased-development-plan.md` Slice I |
| 15. Readiness, overrides, permissions, autonomy | `05-expert-scenario-model-v0.md` §§10–11; `06-data-architecture-and-handoff.md` §5; `07-market-intelligence-ux-ia.md` §§10,13; `09-risk-register.md` |
| 16. Command-center and monitoring | `07-market-intelligence-ux-ia.md` §§2,11; `06-data-architecture-and-handoff.md` §2.3; `08-phased-development-plan.md` Slice G |
| 17. Data posture and research order | `01-research-report.md` §§5–11; `02-source-registry.md`; `04-rooftop-solar-source-benchmark-plan.md`; `08-phased-development-plan.md` |
| 18. Existing Route Blitzer foundation | `01-research-report.md` §3.1; `06-data-architecture-and-handoff.md` §§1,6–7; `08-phased-development-plan.md` boundary/safety |
| 19. Pending operational inputs | `01-research-report.md` §12; represented as blockers/unknowns across model, UX, plan and risks |
| 20. Approval/next phase | This package performs research/model/architecture/planning only and explicitly does not implement |

## 2. Session deliverable coverage

| Required deliverable | File(s) |
|---|---|
| 1. Research report with citations/effective dates | `01-research-report.md`, with source IDs in `02-source-registry.md` |
| 2. Source registry/data-source matrix | `02-source-registry.md` |
| 3. Western PA/Buffalo/Rochester geography and utility brief | `03-geography-and-utility-brief.md` |
| 4. Rooftop-solar detection/source benchmark plan | `04-rooftop-solar-source-benchmark-plan.md` |
| 5. Expert scenario model V0 | `05-expert-scenario-model-v0.md` |
| 6. Normalized architecture and Route Blitzer handoff | `06-data-architecture-and-handoff.md` |
| 7. Market Intelligence UX/IA | `07-market-intelligence-ux-ia.md` |
| 8. Phased development plan | `08-phased-development-plan.md` |
| 9. Risk register | `09-risk-register.md` |
| 10. Recommended first implementation slice | `08-phased-development-plan.md` §3 (Slice A) |

## 3. Required research streams

| Stream | Result location |
|---|---|
| Energy communities | `01` §2; `02` S01–S05; `03` §§2–4 |
| Solar adoption/remaining inventory/Google | `01` §5; `02` S20–S33; `04` |
| Utility/homeowner economics | `01` §7; `02` S10–S19; `03` §§5–6 |
| Roof/property/ICP/proxies | `01` §6; `02` S22–S24/S31; `04`; `05` |
| Door-to-door rules | `01` §8; `02` S40–S49; `08` Slice F; `09` R28–R30 |
| Installer/pathway | `01` §9; `02` S39/S43/S48/S50–S55; `06` §2.6; `07` §7 |
| Competitor fatigue/weather/turnover/outage | `01` §10; `02` S34–S38; `09` R31–R33 |

## 4. Settled decisions preserved

- Market Intelligence is separate in Field Sales OS.
- Route Blitzer remains execution.
- All three pilots are analyzed; no winner-take-all selection.
- Western PA boundary is explicit and leader-adjustable.
- ZIP is not authoritative analytical geography.
- Solar adoption is positive evidence and separate from remaining inventory.
- No arbitrary 25% saturation penalty.
- No individual credit inference.
- Customer and team economics are separate.
- Installer/pathway priority order is preserved.
- Unique homes and attempts remain separate.
- Version 0 is not a calibrated probability model.
- Leader approval is required; no autonomous activation.
- Monitoring alerts only on material business impact.
- Real sourced data precedes paid-source expansion.

## 5. Material contradiction/implementation issue surfaced

The research found one material current-policy issue requiring explicit product behavior:

- the energy-community bonus is tied to sections 45/45Y/48/48E, not homeowner section 25D;
- current IRS guidance says section 25D is unavailable for property placed in service after 2025-12-31;
- therefore Market Intelligence must not present energy-community status as a direct 2026 homeowner federal credit;
- any TPO/installer benefit and customer/team pass-through requires verified pathway-specific evidence.

This does not reopen the approved product boundary. It changes the evidence and claims gate for customer/pathway economics.

## 6. Not yet complete by design

These are implementation/onboarding work, not omissions from the plan:

- real installer/pathway roster and private terms;
- source acquisition agreements;
- home-level benchmark and inventory;
- exact municipality compliance approvals;
- tariff calculators and proposal validation;
- Erica funnel assumptions/history;
- dates/team schedules;
- production migrations/deployment;
- Route Blitzer draft connector;
- field validation/calibration.
