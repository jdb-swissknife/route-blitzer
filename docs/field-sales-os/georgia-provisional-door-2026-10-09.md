# Georgia provisional-door workflow

Presentation and workflow
- A signed roof-tap lookup resolves to a provisional pin/address flag, not an automatically opened logger. Ambiguous parcels require selection before activity is shared; incomplete county addresses do not claim activity or guess a house number.
- The address flag and Log This Door open the existing logger. Dirty drafts show Resume Visit.
- X, the former Cancel (renamed Pause), backdrop click and Escape all pause the same mounted card. They do not save/discard a visit, change an outcome or release at-door activity.
- Explicit Leave door releases activity while retaining the local draft. Explicit Resume at door reclaims only after authenticated acknowledgement and exact list readback. Sharing failures never get a red pulse.
- An unedited provisional selection can be replaced directly. An edited draft requires Keep draft or Discard and switch. Discard and Not this house require an explicit discard decision; old text is never attached to the new parcel.
- Fully completed saves remove draft recovery metadata and the provisional marker, leaving the normal saved outcome. Partial audio/calendar handoff preserves the retry-safe card, but activity clears as soon as the visit itself saves.

Activity model
- Red animated outer ring, separate from saved status colors. Teammates tap a marker for address and At door / rep name. DOM text is escaped; marker taps cannot become roof lookups.
- Campaign/team membership and county/tester gates checked on every request. Claims require an unexpired session/point-bound signed tap proof and complete address; raw GPS, forged tokens, other teams and private draft fields are rejected.
- One activity lease per rep per team, with atomic conflict protection per campaign/parcel. An old lease ID cannot renew/delete a newer door.
- Soft lease: 120000 ms. Visible, recently interacted pages renew every 25000 ms. No GPS events extend activity. Client idle cutoff: 15 minutes; absolute server cutoff: 60 minutes. Polling every 5000 ms removes vanished leases. Background/disconnected pages stop renewal; abandoned indicators expire conservatively.
- API response contains only activity ID, rep ID/name, campaign, parcel identity, tapped coordinates, address and expiry. No draft notes, customer contact details, owner source data, audio or signing material.
- Transient single-process store is appropriate to the existing one-worker pilot. Server restart clears activity; private drafts remain recoverable and explicit resume can reclaim. Horizontal/multi-worker deployment requires a shared lease store first. No schema or existing database changes.

Draft and media safeguards
- Text drafts remain device-local and rep/campaign/door scoped; provisional metadata is rep/campaign scoped. Parent is keyed by authenticated rep/campaign. Recovery expires after seven days and revalidates the exact parcel before opening a recovered card. Property confirmation is required again after revalidation; no GPS/manual save bypass.
- Paused mounted cards retain stopped audio and recording consent. X/Pause/Escape/backdrop, switching and discarding are blocked during recording or saving. Before-unload warning protects unsaved audio. Audio is not recoverable across refresh/navigation; the UI explicitly says so. Consent/upload/private playback and idempotent calendar handoff remain unchanged.
- Storage errors warn instead of breaking in-memory pause. Closer assignment is included in text draft recovery. Completed saves do not return as unsaved provisional cards after refresh.

Verification
- Frontend/API typechecks; pure lease expiry/conflict/privacy tests; existing roof/GPS/location-cache tests.
- Disposable authenticated API regression: claims, ownership, invalid payloads, Minnesota rejection, team-private draft separation, write pause and save-side lease removal, plus original parcel/owner/privacy/bootstrap guards.
- Built mobile two-account browser exercises pin-first, shared pulse and popup, occupied-home conflict, X/Pause/backdrop/Escape, refresh, Leave/resume, active recording close blocking, stopped audio preservation and actual upload, exact real disposable DB save/readback, sharing outage, token refresh, explicit discard-and-switch, Chatham clean card, ambiguity and all previous map/GPS diagnostics.
- Final build must be sealed by hashes and exercised again after the commit. Live rollout uses the existing code-only pause/snapshot/rollback mechanism with fresh encrypted off-host backup. Public verification remains authenticated read-only: no synthetic roof proofs or fictional business data on the live pilot.
