# S29 Integrated Field Sales OS Acceptance Summary

Date: 2026-08-18
Status: accepted by JB; isolated preview complete; S30 production-readiness gate completed with blockers

## Scope completed

S29 integrates the verified S23–S28 Field Sales OS direction on the existing static preview surface. It does not activate the Route Blitzer source client, call the S28 endpoint from fixture mode, write a disposition, mutate Route Blitzer, deploy production, or begin S30.

MindVault UI additions:

- `/root/business/mindvault-platform/ui/app/field-sales-preview/chief-of-staff-view.tsx`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/decision-models.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/decision-fixtures.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/decision-model.ts`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/decision-model.test.ts`
- targeted updates to `/root/business/mindvault-platform/ui/app/field-sales-preview/page.tsx` and `preview.css`

The owner/manager shell now has a Chief of Staff destination that presents:

1. leakage-first revenue decisions;
2. campaign pace/capacity;
3. setter-attributed callback/handoff risk;
4. product × geography conditional growth opportunity;
5. evidence, assumptions, missing data, confidence, risks, source identity, and bounded owner options;
6. preview-local approve/reject/defer/needs-more-data behavior with reset and later-outcome lineage language.

Growth detail visibly includes product attribution basis, geographic basis, optional campaign/team dimensions, two historical periods, exposure, wins, win rate, gross revenue, maturity, measured resource constraint, comparable units, owner threshold, conditional probability, expected impact, predictive range, confidence reason, formula version `field_sales_decision_intelligence.s28.v1`, `causal claim: no`, and downstream/selection/seasonality/saturation/competition risks.

## Truth and privacy boundary

- Every fixture is marked `PREVIEW DATA` and `representative_preview`.
- Selected Route Blitzer source identity is preserved in each brief and claim: ID, label, version, base URL, record, and deep link.
- Fixture mode is static and does not call `/api/sales/chief-of-staff/decision-briefs`.
- Authenticated normalized source mode explicitly demonstrates `unavailable_source`, no recommendation, no options, and no fixture fallback because the reviewed S27 source client remains inactive.
- Pending/insufficient, stale, correction-replayed, conflicted, deferred, and empty states are local, resettable, and visibly distinct.
- Representative mode has no Chief of Staff, governance, private manager state, or cross-representative navigation.
- No API, migration, database write, staffing action, campaign action, territory action, assignment action, or Route Blitzer mutation was added.

## Verification evidence

### Model and build verification

- S23–S29 focused TypeScript model suite: **30 passed, 0 failed**.
- `cd /root/business/mindvault-platform/ui && npx tsc --noEmit`: **PASS**.
- `cd /root/business/mindvault-platform/ui && pnpm run build`: **PASS**; `/field-sales-preview` exported at 55.2 kB / 161 kB first load.
- Next build emitted only pre-existing warnings in `app/dashboard/voices/page.tsx`, `lib/auth-context.tsx`, and the existing static-export rewrite warning.
- S28/S27 backend suite: **PASS**.
- `go vet ./internal/fieldsalesdecision ./internal/routeblitzeradapter ./internal/handler ./internal/middleware ./cmd/server`: **PASS**.
- `go build ./cmd/server`: **PASS**.
- Full `go test ./...`: **BLOCKED by pre-existing duplicate root `main` declarations** in `server/reset_pass.go` and `server/clear_tasks.go`; all relevant internal packages passed. This is not reported as a passing full-repository test.

### Browser acceptance

Machine-readable output: `/tmp/s29-browser-qa.json`

Final full-page screenshots:

- `/tmp/s29-owner-chief-of-staff-desktop.png` — 1425 × 2052 RGB
- `/tmp/s29-owner-chief-of-staff-mobile.png` — 390 × 4469 RGB
- `/tmp/s29-representative-privacy-mobile.png` — 390 × 5096 RGB

The automated Chrome pass verified:

- manager Command → Chief of Staff navigation;
- four decision queue cards in stable family order;
- growth narrative, product/geography detail, historical periods, probability/range, non-causal disclosure, source identity, and owner approval language;
- local approve interaction, local feedback, reset, and no-mutation language;
- authenticated-unavailable mode with no options and no fixture fallback;
- conflicted, pending/insufficient, stale, correction-replayed, deferred, and empty truth states;
- correction replay lineage without rewriting the original fixture;
- representative privacy boundary and inability to navigate to Chief of Staff/governance;
- mobile drawer closure, bottom navigation, mobile Chief of Staff rendering, representative shell, and no horizontal overflow;
- zero browser console errors and zero page exceptions.

Desktop body width was 1,425px inside a 1,440px viewport. Mobile body width was exactly 390px inside a 390px viewport.

## Owner acceptance review

### JB should approve

- The dedicated Chief of Staff destination and leakage-first / growth-second narrative.
- The four-family S28 presentation and stable decision queue.
- The growth opportunity detail contract and explicit non-causal/gross-revenue language.
- Full source identity, evidence, assumption, confidence, conflict, maturity, and risk disclosure.
- Local-only disposition/reset and preserved original-evidence lineage.
- Authenticated-unavailable separation from representative fixture mode.
- Manager/representative privacy boundary and desktop/mobile interaction quality.

### JB should reject as production facts or production capability

- All representative values, people, dates, probabilities, impact ranges, and cohort claims.
- Any interpretation that a high growth probability proves causation or that gross revenue is margin, cash collected, or installed revenue.
- Any assumption that preview approval changed Route Blitzer staffing, campaigns, territories, assignments, appointments, or production records.
- Any assumption that the authenticated source is connected; it remains explicitly unavailable.

### JB should revise before S30 authorization if desired

- Decision wording, owner option labels, risk ordering, and the bounded outcome-window language.
- Whether the preview fixture should include additional representative growth cohorts or a different owner-defined threshold.
- Screenshot composition or information density after reviewing the three captured states.
- Whether a later S30 gate should require a separate authenticated-source acceptance run before any production-readiness decision.

## Safety and hosting

- Preview served only from the isolated local static export at `http://127.0.0.1:3013/field-sales-preview/`.
- No public hostname, named tunnel, DNS record, shared ingress, `app.trustmvs.com`, `/opt/mindvault/ui`, or `field-sales-erica-demo.trustmvs.com` was changed.
- No server was started against the canonical/shared database.
- No credentials, cookies, JWTs, bearer tokens, passwords, or secrets were requested, read, printed, or stored.
- No commit, push, pull, reset, rebase, stash, or migration occurred.

S29 stops here. The next bounded phase is the separately gated S30 production-readiness review; this summary does not authorize it.
