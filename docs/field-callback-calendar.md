# Field callback calendar and inbound appointment polling

## Implemented behavior

- `/api/callbacks` is setter-owned even for managers. It merges dated callback visits with existing callback appointment rows. Legacy `calendar_kind IS NULL` is projected using the source visit outcome; existing rows are not backfilled.
- The calendar has a separate **My callbacks** calendar/list panel. Contact, address, time with timezone and visit notes are visible. Book conversion preserves the original visit/setter and uses an explicit real closer. Team appointments have closer lanes and exclude callbacks from their list, attention and unassigned counts.
- Callback reminders target the setter only. Appointment reminders require a real assigned Field closer. Persistent recipient/role/instant keys prevent identical checks/re-polls from publishing twice. Calendar, role, status and time changes invalidate old reminders. Reminder lead defaults to **30 minutes**.
- Same setter/closer is a distinct `self_gen` participant with **100% credit, no split**. Ordinary setter/closer percentages remain unspecified, not invented.
- GET-only polling normalizes UTC wall-clock timestamps independently of the supplied display timezone, retains raw appointment status/outcome, and uses calendar IDs only: `38593` callback, `37398` appointment. Unknown calendar/user/status mappings are retained and flagged, never guessed. Unknown calendar rows appear in neither calendar view.
- The Field-owned poll store atomically checkpoints imports/cursor, upserts by RepCard appointment ID, preserves the native booking dedupe path, and retains missing rows for review after complete successful covering rescans only. `/api/calendar-imports/review` lists safe IDs/flags for the manager's own mapped team.
- Local conversion of an imported callback is explicit and is not silently reverted by the next inbound poll. No RepCard contact status writes, outbound provider operations, webhook changes, home creation or visit synthesis exist.

## Activation is blocked, not live

`createRepCardAppointmentPolling()` in `artifacts/api-server/src/lib/repcard-calendar-job.ts` is the activation seam. It is **not auto-started**. This authorized baseline contains no RepCard intake credential loader, user resolver, API decoder or RepCard-specific appointment grid. The separate intake checkout is explicitly excluded and was not inspected. Therefore the existing credential/user mechanisms cannot safely be wired here without additional authorized source context.

The caller must supply the authorized existing `readApiKey`, `resolveUser`, `mapStatus`, and an empirically verified `PollProtocol`. The protocol refuses network when `verified` is false. No production pagination/filter names or response envelopes have been invented; test adapters are explicitly simulated. A provider HTTP 200 is not treated as proof that a parameter works or a response covers the complete dataset.

No live RepCard GET was performed, including IDs `907246` and `907257`. Fixtures in `tests/fixtures/repcard-appointments.synthetic.ts` are **synthetic constructions from the user's examples**, NOT recorded API payloads. Actual capture/replay acceptance remains unverified. Real Hrn Temp `214749` to Field identity mapping is unresolved. Unknown/null status values remain `unknown`; reminders for such imports are suppressed until an authorized status adapter confirms the lifecycle.

## Nonsecret configuration

- `FIELD_REMINDER_LEAD_MINUTES`: default 30; valid 0–1440.
- `FIELD_REPCARD_POLL_CADENCE_MS`: default/minimum 60000.
- `FIELD_REPCARD_MAX_REQUESTS_PER_CYCLE`: default 10; maximum 50.
- `FIELD_REPCARD_FULL_RESCAN_EVERY`: default 24 successful cycles.
- `FIELD_REPCARD_MISSING_AFTER`: default 3 complete covering rescans.

No API-key environment name is invented. The key must remain in the existing intake secret mechanism, supplied to `x-api-key` in memory. The poller follows Retry-After/exponential backoff for errors, stops after three repeated authentication errors, denies redirects and uses bounded request timeouts. The platform scheduler must invoke `cycle()`; the persistent lease/cadence prevents overlapping/too-frequent cycles.

## Schema and existing-row migration proposal

Two additive SQL files add nullable classification/credit columns, one index and two new **Field-owned** polling tables. They do not modify any intake table/migration. No existing-row classification/backfill is executed.

There is no authorized existing database snapshot in this checkout. Existing real callback appointment rows cannot be enumerated without violating the production/excluded-checkout boundary. A source audit is not a row inventory. The new isolated tests seed explicitly fictional legacy callback rows; they are not existing customer rows.

**Proposed, unexecuted, approval-required classification:** first inventory `appointments` joined to `home_visits` where `calendar_kind IS NULL AND outcome='callback'`, reviewing appointment ID, visit ID, original setter, closer and scheduled UTC instant. After approval, classify only those reviewed IDs as `calendar_kind='callback'`, preserving their stored setter, closer, timestamps, notes and attribution. Do not infer from title, contact status or closer assignment. A converted row explicitly tagged `appointment` must not be changed. Keep this one-time data operation out of the additive schema migrations. Read-time projection works without it.

## Verification limitations

The approved synthetic-only follow-up applied both additive migrations twice to the task-owned `field_phase2_synthetic` and `phase2_template` databases. Current final-source database/HTTP regressions, selected unit regressions, typecheck and API/UI builds pass; see `evidence/PHASE2-REVIEW-RESOLUTION.txt` for exact counts and RED/GREEN evidence. All seven independent review findings have implementation/regression fixes, but independent **re-review is still required before commit**. Existing Git deploy credentials reject push as read-only. No credential broadening, commit, push, merge or deployment was performed.

### Review-resolution lifecycle rules

- Native appointment detail dates use the same local timezone fallback as time labels when the handler returns `timezone: null`. Callback badges and contents use the same active-row predicate and each row's timezone, including near UTC midnight.
- A reschedule creates an explicit real appointment and retains the original creator/source visit. Imported descendants inherit team, setter, contact and timezone through the existing predecessor chain; the unique provider-ID link stays on the original projection. Provider edits remain on that historical projection and never reactivate a locally superseded row or overwrite its local successor.
- Unassigned/no-show manager alerts route only to an active manager of the appointment's owning team (import lineage, native campaign, or explicit legacy owner). Unresolved ownership/no eligible manager fails closed. Suggested closers are team-scoped. Suggestions list, mutation and SSE additionally authorize the underlying appointment, protecting historical misrouted cards, not merely recipient membership.
- Capped polls persist pending page, scan mode, covering flag and accumulated normalized rows in the existing durable state JSON. Later cycles resume that scan; imports, high-water cursor and absence counters commit only after complete success. Request caps remain bounded per cycle; pending scan storage grows with the scan, not just the page cap.
- Closed-won attribution reconciles active participants under a deal lock. Superseded split/self-gen rows are ended, not deleted. Reprocessing self-gen leaves exactly one active `self_gen` 100% participant while retaining historical rows.
- Schedule-invalidated reminders carry an explicit invalidation marker. Returning to a prior time/recipient can atomically reactivate that key once. Identical checks do not republish an unchanged key, and a user-dismissed/acted reminder is not reactivated simply by repolling.

Always unresolved until captured/proven: raw callback webhook payload (no webhook work is authorized), status/outcome later population and allowed values, API pagination/updatedAt/createdAt filter semantics, actual recorded copies of the two approved dev rows, and Hrn Temp `214749` Field mapping.
