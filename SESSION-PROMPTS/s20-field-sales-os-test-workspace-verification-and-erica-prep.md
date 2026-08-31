# New Session Prompt — Verify June Bug Field Sales OS and Prepare Erica Onboarding

Read and follow this prompt first. Keep responses short and concise unless detail is requested.

## Authoritative files

Read these before changing anything:

- `/root/projects/route-blitzer/SESSION_HANDOFF.md`
- `/root/projects/route-blitzer/SESSION-PROMPTS/s19-mindvault-client-onboarding-and-field-sales-os.md`
- `/root/business/mindvault-platform/README.md`
- `/root/business/mindvault-platform/ui/app/onboarding/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/page.tsx`
- `/root/business/mindvault-platform/server/internal/handler/sales_os.go`
- `/root/business/mindvault-platform/server/internal/handler/onboarding.go`
- `/root/business/mindvault-platform/server/migrations/039_sales_os_mvp1.sql`
- `/root/business/mindvault-platform/server/migrations/041_test_field_sales_os.sql`

## Mission

Continue the controlled test of MindVault’s workforce Field Sales OS using the separate test identity:

- User: June Bug
- Email: `jbird2@pm.me`
- Workspace: `Twin Cities Solaris`
- Company ID: `c3a03d15-f9f7-4bd0-b7e0-afe6cf083f85`
- Tier: `workforce`
- Industry: `solar`

The purpose is to mimic Erica Torres’s intended solar field-sales workspace without creating Erica’s account, impersonating Erica, or modifying Jay Snover’s assistant workspace.

Keep Route Blitzer deployment, campaign creation, invitations, and production database changes paused unless explicitly authorized later.

## Completed and verified

### Workforce onboarding

The June Bug signup completed through the real Clerk flow and workforce onboarding:

- Clerk verification succeeded.
- Solar industry selected.
- Suggested initial services accepted.
- Server-side onboarding completed.
- Company tier is `workforce`.
- Company industry is `solar`.
- `onboarding_complete=true`.
- The workspace has the normal onboarding-created agents, skills, and schedules.

### Onboarding routing fix

Root cause of the flashing post-onboarding screen:

- `/root/business/mindvault-platform/ui/app/onboarding/page.tsx` completed the API call but called `setStep(4)` instead of routing to the dashboard.

The source now routes successful workforce completion to `/dashboard`.

The deployed static UI uses a cache-busted onboarding bundle:

- `/_next/static/chunks/app/onboarding/page-workforce-redirect-v1.js`

Live verification completed:

- `https://app.trustmvs.com/onboarding/` returned HTTP 200.
- The public HTML references the new bundle and no longer references the old onboarding bundle.
- The live bundle contains the dashboard redirect.
- `https://app.trustmvs.com/health` returned HTTP 200.

A live UI backup exists at:

- `/opt/mindvault/ui.bak-20260817T185429Z`

Do not overwrite or delete that backup without explicit approval.

### Field Sales OS seed

The test workspace was provisioned with the idempotent SQL seed:

- `/root/business/mindvault-platform/server/migrations/041_test_field_sales_os.sql`

It was applied successfully to the canonical database in a transaction.

Verified workspace configuration:

- `settings.features.sales_os=true`
- Motion: `Solar Field Sales`
- Playbook: `Solar Field Sales Playbook`
- Playbook items: 8
- Training path: `Solar Field Rep Ramp`
- Training modules: 6
- Practice scenarios: 5

The seed includes solar field-sales content for:

- Door openers and trust
- Homeowner/property qualification
- Solar discovery
- Financing and HOA objections
- Booking the next step
- Field logging and evidence standards
- Recording consent and privacy
- Practice scenarios for skeptical, busy, analytical, cautious, and practical homeowners

The seed is deliberately limited to the test workspace slug `twin-cities-solaris`. It is not yet a generalized automatic seed for every future solar workforce company.

## Immediate next steps

1. Use a normal authenticated browser session as June Bug.
2. Confirm `/dashboard` loads without requiring manual URL workarounds.
3. Open `/dashboard/sales/`.
4. Verify all available Sales OS surfaces:
   - Overview
   - Playbook
   - Training
   - Practice Lab
   - Activity
   - Coaching
   - Performance
5. Capture any real visible error and the exact failing request/status before changing code.
6. Confirm that the overview displays the seeded Solar Field Sales motion/playbook/training/practice data.
7. Verify that the standard workforce navigation is present and that the user is not routed to Assistant Concierge Chat.
8. Decide whether the current seeded content sufficiently represents Erica’s intended build or whether it needs a second controlled content pass.

Do not repeat onboarding. The account is already complete.

## Important distinctions

- This is a controlled test workspace, not Erica’s real account.
- “Sales OS loads” is not enough; verify real playbook, training, practice, activity, coaching, and performance behavior.
- The current seed is a solar Field Sales OS approximation of Erica’s intended experience, not a claim that Erica’s final business requirements have been validated.
- Do not infer field-sales readiness from database counts alone; exercise the authenticated UI and API responses.
- Do not use browser localStorage spoofing, manual token fabrication, or direct tier mutation.
- Do not send or request passwords, Clerk verification codes, cookies, bearer tokens, or session data.

## Known build/deployment note

The full Next.js static build currently fails on unrelated existing React static-export/prerender errors in protected dashboard pages. Do not blindly broaden the fix or deploy a failed build.

The verified production fix was a narrowly scoped static bundle deployment. If further source changes are needed:

1. Inspect current git diff first.
2. Make the smallest source change.
3. Run the relevant checks.
4. Preserve the existing live UI backup.
5. Verify the deployed public HTML, bundle, health endpoint, and authenticated browser behavior.

## Acceptance criteria for this session

The next session is complete only when:

- June Bug’s workforce session reaches `/dashboard` through normal routing.
- `/dashboard/sales/` loads in the authenticated session.
- The Solar Field Sales playbook, training path/modules, and practice scenarios are visible and usable.
- Any missing or broken Sales OS surface is identified with a concrete error, not guessed.
- The test workspace remains separate from Jay and Erica.
- Route Blitzer remains paused.

## Final report format

Report briefly:

1. Whether normal post-onboarding routing works.
2. Which Sales OS surfaces were verified.
3. Any exact remaining errors/blockers.
4. Whether the test workspace is ready for an Erica discovery/demo review.
5. The recommended next bounded step.
