# New Session Prompt — MindVault Client Onboarding, Workspace Routing, and Field Sales OS

Read and follow this prompt first.

Then read the authoritative project handoff:

- `/root/projects/route-blitzer/SESSION_HANDOFF.md`
- `/root/business/mindvault-platform/README.md`
- `/root/business/mindvault-platform/server/internal/handler/clerk.go`
- `/root/business/mindvault-platform/ui/lib/auth-context.tsx`
- `/root/business/mindvault-platform/ui/lib/auth-guard.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/layout.tsx`
- `/root/business/mindvault-platform/ui/app/onboarding/assistant/page.tsx`
- `/root/business/mindvault-platform/ui/app/onboarding/page.tsx`
- `/root/business/mindvault-platform/ui/app/chat/page.tsx`
- `/root/business/mindvault-platform/ui/app/dashboard/sales/page.tsx`
- `/root/business/mindvault-platform/server/migrations/039_sales_os_mvp1.sql`

## Mission

Continue the new-client onboarding investigation in MindVault. Explain and verify why Jay Snover was taken to Concierge Chat after clicking “Enter workspace,” why the chat produced no response, and how Erica Torres’s intended client workspace should be configured as a workforce Field Sales OS workspace.

Keep the Route Blitzer build paused at its current stage. Do not deploy Route Blitzer, alter its production database, create the Toledo campaign, or invite Erica to Route Blitzer during this session unless a later explicit instruction authorizes that work.

Do not ask Erica to retry blindly. Do not ask anyone to send passwords, Clerk verification codes, cookies, bearer tokens, or session data.

## Important product distinction

MindVault currently has two different product paths:

1. Assistant tier:
   - Intended for a private personal workspace.
   - Assistant onboarding is at `/onboarding/assistant`.
   - Completing assistant onboarding intentionally routes to `/chat`.
   - The main experience is Concierge Chat plus the assistant Brief/dashboard shell.
   - It does not expose workforce-only Pipeline, Team, Calendar, Integrations, Settings, or Sales OS navigation.

2. Workforce tier:
   - Intended for a business/client operating workspace.
   - Workforce onboarding is at `/onboarding`.
   - Completing workforce onboarding should route to `/dashboard`.
   - Workforce navigation includes Pipeline, Team, Calendar, Tasks, Reports, Integrations, and Sales OS when the `sales_os` feature is enabled.
   - Field Sales OS is the dashboard module at `/dashboard/sales`, with Playbook, Training, Practice Lab, Activity, Coaching, and Performance surfaces.

Therefore, “Enter workspace” leading to Concierge Chat is expected for an assistant-tier account. It is not the intended final destination for Erica’s workforce Field Sales OS workspace.

## Verified current state from the canonical MindVault database

Read-only checks already established:

- Jay Snover exists as `jbird2@protonmail.com`.
- Jay is Clerk-linked and email-verified.
- Jay is a manager/owner-level user in the application database.
- Jay’s company is `Jay Snover's Workspace` with slug `jay-snovers-workspace`.
- Jay’s company tier is `assistant`.
- Jay’s `onboarding_complete` value is false.
- Jay’s workspace currently has no Sales OS motion, playbook, training path, or practice scenarios.
- Erica’s canonical MindVault user does not yet exist in the database.
- Erica’s `Next Phase` workspace does not yet exist.
- Existing workforce Sales OS seed data was found only for existing workforce companies such as MindVault Studio and Tonka Window Company.

Do not treat Jay’s account as evidence that Erica’s workforce provisioning is complete.

## What to investigate first

### A. Jay’s observed routing

Confirm from source and live behavior that Jay’s route is:

Clerk sign-in/exchange → assistant-tier company → assistant onboarding → `/chat`.

Confirm whether Jay had actually completed all assistant onboarding steps. The assistant onboarding code stores local browser state such as:

- `mindvault_assistant_onboarding_state`
- `mindvault_concierge_done`
- `mindvault_workspace_seed`

Do not clear or alter Jay’s browser state without explicit approval. If browser testing is needed, use a fresh private window or a separate controlled test profile and record only visible outcomes.

### B. Jay’s no-output Concierge problem

Treat this as a separate connectivity/agent-runtime issue, not as proof that the routing is wrong.

Verify, using the normal authenticated path and redacted diagnostics only:

1. Whether `/chat` opens a WebSocket connection.
2. Whether the WebSocket reaches the MindVault server.
3. Whether the server sends `chat.history`, `chat.status`, `chat.assistant`, or `chat.error` messages.
4. Whether the Concierge agent/runtime is configured for Jay’s company.
5. Whether the chat backend has a healthy provider/runtime configuration.
6. Whether the server logs show a concrete error, timeout, disconnected socket, missing agent, or provider failure.
7. Whether a short bounded test prompt produces a response after the connection is confirmed.

Do not repeatedly resend the same question. If the chat fails, capture the exact visible error or a redacted server-side error and diagnose the root cause.

### C. Erica’s intended workforce path

Erica should be provisioned as a new workforce client, not as an assistant user.

The intended sequence is:

1. Erica uses the MindVault workforce signup path:
   `https://app.trustmvs.com/login/?tier=workforce`
2. She enters her own name and email and completes Clerk verification herself.
3. The Clerk exchange provisions a new workforce company/workspace.
4. She completes workforce onboarding at `/onboarding`.
5. The workspace should be given the intended business name, currently planned as `Next Phase`, through the supported authenticated company settings/onboarding flow.
6. The workforce dashboard should open at `/dashboard`.
7. The Sales OS feature should be verified as enabled.
8. `/dashboard/sales` should load the Field Sales OS overview and its seeded playbook/training/practice surfaces.

Do not assume that simply being authenticated in MindVault grants Route Blitzer access. Route Blitzer remains a separate system and its invite/deployment work is paused.

## Preferred next-session test plan: use Jay to test Erica’s workforce path

The preferred next-session objective is to test the Erica-style onboarding flow to Field Sales OS using Jay Snover as the controlled test identity.

The test must prove the workforce path, not merely rename or relabel Jay’s assistant experience:

`Clerk identity → workforce company/workspace → workforce onboarding → /dashboard → Sales OS feature → /dashboard/sales`

Use Jay only as a test identity. Do not create an account for Erica, impersonate Erica, or expose any of Erica’s credentials.

### Required safety boundary

Jay currently owns an assistant-tier workspace. Do not silently convert or overwrite `Jay Snover's Workspace`.

Before any mutation, inspect the supported product paths for one of these options:

1. A supported tier-upgrade action that converts Jay’s existing workspace.
2. A supported way to create or join a separate workforce workspace while retaining Jay’s existing assistant workspace.
3. A supported controlled test-company or invite/company-slug flow that lets Jay enter a workforce workspace without changing the assistant workspace.

Do not use direct SQL tier edits, manual token fabrication, browser localStorage spoofing, or undocumented API mutations as a substitute for a supported onboarding path.

### Test decision tree

1. If a supported separate workforce workspace path exists:
   - Use it for Jay.
   - Keep `Jay Snover's Workspace` unchanged.
   - Give the test company an unmistakable test name such as `Jay Field Sales OS Test`.
   - Complete the workforce onboarding flow using the normal Clerk exchange and authenticated UI.
   - Verify `/dashboard`, workforce navigation, `sales_os=true`, and `/dashboard/sales`.

2. If only a supported upgrade path exists:
   - Document exactly what will change first.
   - Ask for explicit approval before changing Jay’s existing workspace.
   - If approved, make the smallest reversible supported change and verify both onboarding and Sales OS.

3. If neither path exists:
   - Do not mutate Jay’s current workspace.
   - Report that Jay cannot faithfully test Erica’s workforce flow with the current product path.
   - Recommend a separate explicitly designated workforce test account/workspace instead.

### Workforce test acceptance criteria

The Jay test is successful only if real authenticated browser/API evidence confirms:

- The test session is associated with a company whose tier is `workforce`.
- Workforce onboarding completes server-side.
- The user reaches `/dashboard`, not only `/chat`.
- Workforce navigation exposes Pipeline, Team, Calendar, Tasks, Reports, Integrations, and Sales OS as permitted.
- The `sales_os` feature is enabled for the test company.
- `/dashboard/sales` loads without an API error.
- The Sales OS overview returns real seeded playbook, training, practice, activity, coaching, and performance data or clearly reports the exact missing seed/configuration.
- Jay’s existing assistant workspace remains unchanged unless an explicitly approved supported upgrade is used.

After the workforce test, separately diagnose Jay’s assistant Concierge no-output behavior. Do not confuse successful Field Sales OS routing with a successful Concierge connection.

## Acceptance criteria

This onboarding investigation is complete only when all applicable items are verified with real tool output:

- Jay’s assistant-versus-workforce routing is explained from source and confirmed live.
- Jay’s Concierge connection has either been verified to work or has a concrete diagnosed blocker.
- The next action for Jay is clear and does not require blind retries.
- Erica’s workforce onboarding path is documented precisely.
- The intended `Next Phase` workforce workspace behavior is distinguished from Jay’s assistant workspace.
- A supported method for enabling/verifying Field Sales OS is identified.
- No duplicate Erica account is created.
- No credentials or authentication secrets are exposed.
- Route Blitzer remains paused and production state remains untouched.

## Required final report

Report:

1. Jay’s actual tier, workspace, onboarding state, and route.
2. The concrete cause of the Concierge no-output behavior, or the exact remaining diagnostic blocker.
3. Whether Jay can safely be upgraded through a supported path.
4. Whether a separate controlled workforce test is recommended.
5. The exact bounded instructions, if any, to give Jay or Erica.
6. The verification gate before returning to Route Blitzer build work.

Do not report a simulated chat response or an unverified dashboard as successful.
