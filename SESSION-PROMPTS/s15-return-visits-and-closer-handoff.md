# New Session Prompt — Slice 7: Return Visits, Assignment Handoff, and Closer Capture

Copy everything inside the block below into a new Hermes session.

```text
/goal

OBJECTIVE

Implement the next narrow Route Erica / Route Blitzer vertical slice in:

/root/projects/route-blitzer

Build the rep workflow for a second appointment, return visit, or closing visit. A customer/home must have one shared timeline across multiple visits, while each appointment and each interaction remains a separate auditable record. Any team member assigned to the appointment must be able to take over the customer visit with the full prior context instead of starting blind.

The experience should support:

1. A first door visit that creates a callback or booked appointment.
2. A return-visit brief for the assigned rep/closer.
3. A new visit record linked to the same home and appointment.
4. Explicit conversation capture with consent and a reliable post-visit recap fallback.
5. Closing, lost, rescheduled, no-show, and follow-up outcomes.
6. Assignment/transfer visibility so a manager or assigned teammate can continue the work.
7. A shared home/deal timeline that preserves every visit, appointment, recording, transcript, coaching report, task, and next action.

This is an operational follow-up slice, not a new CRM or a broad redesign.

CURRENT PRODUCT CONTEXT

Live product:

- https://route-erica.trustmvs.com
- Local repo: /root/projects/route-blitzer
- Current branch at handoff: feat/blitz-campaign-builder-foundation
- The working tree contains intentional uncommitted campaign-builder, auth, visit, appointment, media, and Route Erica changes. Preserve them.

Existing relevant behavior to understand and preserve:

- The home detail surface already shows current status, appointment timing, contact details, door-confirmed details, tasks, and visit history.
- `home_visits` is the interaction/door-log record and supports multiple visits for a home.
- `appointments` is a separate scheduled commitment linked to a home visit and supports multiple appointment rows, rescheduling, closer assignment, status, outcome notes, and deal value.
- The calendar has appointment detail and closer handoff behavior.
- `VisitLogForm` creates a visit and can create an appointment for a booked outcome.
- `ConversationRecorder` buffers audio before the visit exists; after the visit is created, the frontend uploads the recording to `/api/visits/:visitId/media/upload`.
- Audio media is stored independently with `transcriptionStatus`: `none`, `processing`, `done`, or `error`.
- Speko transcription and structured coaching run asynchronously. The visit and recording must remain saved if Speko fails.
- The current Speko integration uses the server-only `SPEKO_ROUTER_API_KEY` and `https://api.speko.ai/v1`. Do not print or expose credentials.
- The older defaults at this handoff were `openai:gpt-4o-transcribe` and `openai:gpt-5.6-luna`; do not copy those defaults into new Erica knowledge-capture work.
- For Erica knowledge capture, read `/root/projects/route-blitzer/docs/decisions/2026-08-20-speko-router-erica-knowledge-capture.md` first. The approved target is automatic balanced-cost STT routing plus routable `openai:gpt-5-mini` for structured knowledge drafts, with route metadata and human approval.
- The data-URL decoder fix in `artifacts/api-server/src/routes/media.ts` is important: browser recordings may use `data:audio/webm;codecs=opus;base64,...` and must decode the entire prefix correctly.

Read these before editing:

- `artifacts/sales-outreach/src/components/visit-form.tsx`
- `artifacts/sales-outreach/src/pages/rep-board.tsx`
- `artifacts/sales-outreach/src/pages/calendar.tsx`
- `artifacts/sales-outreach/src/lib/api.ts`
- `artifacts/api-server/src/routes/home-visits.ts`
- `artifacts/api-server/src/routes/media.ts`
- `artifacts/api-server/src/routes/appointments.ts`
- `artifacts/api-server/src/lib/speko-transcription.ts`
- `artifacts/api-server/src/lib/coaching-runner.ts`
- `lib/db/src/schema/home-visits.ts`
- `lib/db/src/schema/appointments.ts`
- `lib/db/src/schema/media.ts`
- `lib/db/src/schema/homes.ts`
- `docs/plans/2026-08-09-blitz-campaign-visit-attribution.md`
- `SESSION-PROMPTS/s14-campaign-visit-attribution-and-summary.md`

CORE PRODUCT CONTRACT

A home/deal timeline is the shared source of truth:

Home/deal
  ├── first door visit
  ├── appointment 1
  │     └── return visit / conversation / outcome
  ├── appointment 2, if rescheduled
  │     └── another return visit / conversation / outcome
  ├── tasks and follow-up commitments
  └── eventual installer/customer-project handoff

Do not overwrite the first visit when a rep returns. Create a new visit row linked to the same home and the relevant appointment.

Assignment semantics:

- All authorized members of the team may see the shared customer/home timeline according to existing authorization rules.
- The rep assigned to an appointment may open the return-visit brief, start the appointment, capture the visit, upload conversation media, and update the appointment outcome.
- A manager may assign, reassign, or take over an appointment.
- The original door rep and the closer may be different users.
- The record must make clear who created each visit, who was assigned to the appointment, and who completed the interaction.
- Do not use a self-asserted rep name as the accountability source when an authenticated user ID is available.
- Preserve team/workspace isolation.

RETURN-VISIT REP EXPERIENCE

Before arrival, the assigned rep should see a compact Return Visit Brief:

- Address, map/navigation action, contact name and phone when available.
- Appointment date/time, status, duration, assigned rep/closer, and who created it.
- Why the customer agreed to the return visit.
- Previous visit timeline, including the first rep, outcome, notes, tasks, and prior conversation evidence.
- Prior objections, product interest, HVAC/roof facts, financing context, and customer commitments.
- Last coaching insight and the recommended objective for this appointment.
- Open tasks and promises that must be completed.
- Clear label when information was not captured; never invent facts.

Primary actions:

- Start appointment.
- Navigate.
- Call/text customer.
- View prior visit and transcript.
- Record conversation.

When the rep starts the appointment:

- Do not start recording automatically.
- Create or prepare the new visit interaction context without duplicating the home or first visit.
- Show a minimal checklist: decision-maker present, prior concern confirmed, new information captured, and next step agreed.
- Keep the rep out of long forms during the conversation.

CONVERSATION CAPTURE

Recording must be explicit and visible:

- Full conversation mode when the customer has given permission.
- Key-moment mode for an objection, product discussion, commitment, or close.
- Private post-visit voice recap when the customer does not want the conversation recorded.
- Notes-only fallback when audio is unavailable.

The UI must:

- Show recording state and elapsed time.
- Make stop/restart obvious.
- Preserve the audio locally/in the upload request until the server confirms storage.
- Save the visit even when upload, transcription, or analysis fails.
- Display `Uploading`, `Analyzing`, `Analyzed`, and `Analysis unavailable — recording saved` states.
- Allow a later retry of analysis without creating a duplicate visit or duplicate media row if the existing architecture supports it cleanly.
- Keep the transcript and coaching report attached to the specific visit/media record, not only to the home.
- Never expose the Speko key in browser code or persist it in browser storage.

Use the existing media and Speko pipeline unless a focused change is required. Do not replace the working audio format path without reproducing the browser codec/data-URL behavior in a test.

OUTCOME AND CLOSING CONTRACT

At the end of a return/closing visit, capture one explicit outcome:

- `closed_won`
- `closed_lost`
- `follow_up_required`
- `rescheduled`
- `no_show`
- `customer_not_ready`
- `not_interested`

Preserve existing outcome vocabulary where compatibility requires it; introduce normalized values only after tracing current API/frontend consumers.

For a win, capture:

- Deal value using the existing cents/value convention.
- Product/system selected when explicitly known.
- Financing status when known.
- Installation or next operational handoff timing.
- Customer promises and rep promises.
- Any required photos/documents.

For a loss, capture:

- Primary reason: price/financing, timing, competitor, product fit, decision-maker absent, customer withdrew, or other.
- Evidence from the rep, not an inferred reason.
- Whether future follow-up is allowed.

For a follow-up:

- Next action.
- Due date/time.
- Assigned owner.
- Customer commitment.
- What must be prepared before the next contact.

For a reschedule:

- Preserve the old appointment as historical/rescheduled.
- Create or link the next appointment using the existing appointment convention.
- Do not silently move the old appointment row.

INSTALLER / DOWNSTREAM HANDOFF

Keep this slice focused, but make the resulting data usable by later installer/customer-project workflows:

- A closed-won appointment should be visibly ready for downstream handoff.
- Do not invent installer state or mark an installation complete from a sales visit.
- Preserve the distinction between sold, scheduled, installed, QA, and collected states if those fields already exist elsewhere.
- Create a task or explicit handoff marker only through existing patterns.

DO NOT IMPLEMENT IN THIS SESSION

- Route generation or route optimization.
- A new scoring model.
- Automatic recording without consent.
- Legal claims about recording consent; use neutral product language and configurable policy text.
- A full CRM opportunity rewrite.
- Installer integrations or customer-project state machines.
- Natural-language agent commands, approvals, or autonomous consequential actions.
- Broad redesign of manager analytics.
- Destructive historical backfills.
- Production database schema pushes or production deployment unless explicitly requested in a later message.

DATA / API DESIGN GUIDANCE

First trace whether the existing schema already has enough fields. Prefer the smallest compatible additions:

- Link a return visit to `home_visits`, the home, and when appropriate `appointments`.
- Use authenticated `rep_user_id` / assignment fields for accountability.
- Add an explicit visit/appointment relationship only if the existing API cannot represent it safely.
- Keep appointment status/history separate from visit outcome/history.
- Avoid duplicating customer name/address snapshots except where existing denormalization requires them.
- If a migration is required, add an idempotent migration file and test it against the isolated development database. Do not run it against production in this session.

AUTHORIZATION AND TAKEOVER TESTS

At minimum test:

1. First rep creates a callback/booked first visit.
2. Manager assigns the appointment to a different rep/closer.
3. Assigned closer sees the full return brief and can create the second visit.
4. Original rep cannot silently overwrite the closer’s visit or appointment outcome.
5. Manager can reassign or take over according to existing role rules.
6. A user from another team/workspace cannot read or mutate the customer timeline.
7. Every new visit records the authenticated actor.
8. Multiple appointments and multiple visits remain ordered and distinct.

AUDIO / SPEKO TESTS

Use synthetic audio or a controlled fixture, never a customer recording, for automated tests.

Verify:

- `audio/webm;codecs=opus` data URLs decode to the full payload, not the MIME prefix.
- Upload returns a stored media row promptly.
- Background transcription can transition `processing -> done`.
- Speko failure transitions `processing -> error` while preserving the stored audio and visit.
- Analysis does not block the visit save.
- No duplicate visit is created when the analysis request fails or is retried.

WORKTREE AND DATABASE SAFETY

- First run `git status --short --branch` and inspect recent history.
- Do not reset, checkout, clean, stash, discard, stage, commit, push, open a PR, or deploy unless explicitly instructed.
- Preserve all existing uncommitted campaign-builder/auth/visit/media changes and unrelated research files.
- Do not print, read aloud, commit, or expose `.env` credentials.
- For development database work, use only the isolated local `route_blitzer_blitz_test` database.
- Before database commands, validate that `DATABASE_URL` is local and derive the isolated test database without printing credentials.
- Never run `drizzle-kit push`, migrations, destructive SQL, or schema changes against production during this session.

VERIFICATION

Run the narrowest relevant checks plus the project checks:

- API typecheck.
- Frontend typecheck/build/test as available.
- Focused visit/appointment/auth/media tests.
- A synthetic end-to-end fixture for first visit -> assignment -> second visit -> recording -> outcome.
- Verify the live app is not changed unless a separate explicit deployment request is made.

DEFINITION OF DONE

The slice is complete when:

- A rep can open an assigned return appointment and understand the customer in under 30 seconds.
- A second visit is a new, linked, auditable interaction rather than an overwrite.
- A different assigned closer can take over without losing context.
- The rep can capture full audio, a key moment, a private recap, or notes only.
- The visit remains saved if audio/Speko fails.
- A closing outcome updates the appointment correctly and preserves history.
- Reschedules create a clear appointment chain.
- Manager and cross-team authorization tests pass.
- Audio data-URL regression coverage passes.
- Typecheck/build/focused tests pass with real command output.
- No production deploy or production database mutation occurs in this session.
```
