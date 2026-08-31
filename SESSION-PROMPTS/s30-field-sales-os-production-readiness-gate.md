# Session 30 Prompt — Field Sales OS Production-Readiness Gate

Use this prompt only after JB reviews `/root/projects/route-blitzer/docs/field-sales-os/s29-acceptance-summary.md` and explicitly authorizes S30.

## Mission

Run a separate production-readiness gate for the Field Sales OS after the integrated isolated S29 preview. S30 is a review and verification phase. It is not an implicit production deployment authorization.

Start by reading:

- `/root/projects/route-blitzer/FIELD-SALES-OS-GOAL.md`
- `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md`
- `/root/projects/route-blitzer/docs/field-sales-os/s29-acceptance-summary.md`
- `/root/projects/route-blitzer/docs/product-boundary/route-blitzer-mindvault-os.md`
- `/root/projects/route-blitzer/docs/product-boundary/field-sales-os-route-blitzer-adapter-v1.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s29-field-sales-os-integrated-acceptance-preview.md`
- `/root/business/mindvault-platform/server/internal/fieldsalesdecision/`
- `/root/business/mindvault-platform/server/internal/routeblitzeradapter/`
- `/root/business/mindvault-platform/ui/app/field-sales-preview/`
- `/root/business/mindvault-platform/ui/lib/field-sales-preview/`

## Hard authorization gate

Before any production-facing action, stop and confirm that JB explicitly authorized S30 in the current session. If authorization is absent, perform discovery and isolated verification only, then stop.

Even with S30 authorization, do not deploy or replace production unless JB separately authorizes the exact production action after the gate passes.

## Required S30 review areas

1. Security and authorization regression:
   - missing, malformed, and expired JWT rejection;
   - owner/admin/manager access;
   - representative 403;
   - cross-tenant and rejected mapping fail-closed behavior;
   - browser query tenant/source/workspace/team values cannot authorize or select a source;
   - no secret-bearing logs or client artifacts.
2. Connector readiness:
   - source identity allowlist and server-owned selection;
   - reviewed service-to-service authentication design;
   - health, freshness, correction/replay, stale, rejected, pending, and conflict behavior;
   - explicit decision on whether the S27 source client remains unavailable.
3. Data and privacy boundary:
   - no Route Blitzer operational table/media/map/home/visit copy;
   - source links remain authoritative;
   - setter attribution and closer handoff privacy remain intact;
   - governed content and representative private data stay isolated.
4. Mutation and rollback review:
   - no production disposition write unless separately authorized and isolated tests exist;
   - no automatic campaign, territory, staffing, assignment, appointment, content, coaching, or advancement action;
   - rollback plan, artifact provenance, deployment source, and recovery owner documented.
5. Content and product acceptance:
   - approved governed content only;
   - no XP/streak/badge/competitive ranking reintroduction;
   - owner decision language remains transparent and non-causal;
   - fixture and authenticated-unavailable truth states remain distinct.

## Required verification

- Re-run S23–S29 focused model tests.
- Run `npx tsc --noEmit` and the production static build.
- Run S27/S28 backend tests, `go vet`, and `go build ./cmd/server`.
- Re-run the full `go test ./...` and report the pre-existing duplicate-root-`main` blocker if it remains; do not misreport it as passing.
- Exercise isolated authorization and mutation tests only against an isolated test database.
- Repeat desktop/mobile browser QA and screenshot review.
- Verify no page-level horizontal overflow or browser/page errors.
- Run tracked and new-file whitespace checks.
- Inspect both repository statuses before and after; preserve unrelated dirty work.

## Do not do

- Do not activate an unreviewed Route Blitzer source or request credentials.
- Do not use a representative browser cookie, JWT, bearer token, or password.
- Do not accept client-supplied tenant/source/workspace/team IDs or URLs as authorization.
- Do not copy operational data into MindVault.
- Do not add an unattended Chief of Staff worker, scheduler, notification service, or recurring job.
- Do not deploy to `app.trustmvs.com`, replace `/opt/mindvault/ui`, alter shared ingress, alter stable hostnames, or change production infrastructure without explicit separate authorization.
- Do not commit, push, pull, reset, rebase, stash, or migrate unless explicitly authorized.
- Do not begin a new product phase during S30.

## Deliverables

- production-readiness findings with severity and owner;
- security/authorization result;
- connector decision and remaining source-state boundary;
- isolated mutation-test result, if separately authorized;
- rollback and deployment decision record;
- updated `/root/projects/route-blitzer/FIELD-SALES-OS-HANDOFF.md` based on actual results;
- explicit recommendation: ready for a separately authorized production deployment, not ready, or needs owner revision.

Stop after the gate is complete. A passing S30 gate is not itself permission to deploy production.
