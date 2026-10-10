# Georgia address-start: automatic provisional pin and optional ZIP

After explicit Find on map submission, a successful single Georgia Census match moves the map to roof-level detail and drops one device-local provisional address pin. Street number/street and city remain required; ZIP may be omitted or blank. A supplied ZIP must be exactly five digits. Census requests omit an empty ZIP. Authentication, campaign membership, rate limits, private/no-store responses, exact Georgia endpoint/egress allowlisting, state/house-number/point checks and ambiguous-result rejection remain intact.

The pin is an address match, NOT proof of GPS presence, a roof, property identity or a visit. No parcel query, activity lease, home, visit, note, calendar entry or recording is created by searching. Address disclosure remains explicit: Census receives the address only upon pressing Find on map, never per keystroke.

Single-slot behavior
- One address-search preview, replaced by a later successful search. Repeated/rapid submissions never accumulate markers. Lookup failures leave the previous preview intact.
- The flag starts collapsed and toggles when the pin is tapped. It says Address match only / Roof not confirmed / Visit not saved. No active-door pulse.
- Choose actual roof removes ONLY the local preview, leaving the real map hit target available for the next actual roof tap. Clear address pin also removes only the preview. Neither releases activity, discards a draft, edits notes or touches audio.
- The existing signed roof-tap/parcel confirmation workflow then creates/reuses the canonical provisional door. It removes the address preview, so same-parcel retaps do not add another pin or operation. Existing dirty-draft/switch/discard and recording/save locks remain.
- An already-marked identical displayed address suppresses an additional search preview. This display comparison does not change literal parcel identifiers. Neighboring roofs or distinct units are not merged by proximity.
- Address preview is temporary and device-local, not team-shared or persisted as a visit draft. Refresh clears it. Existing private draft recovery stays unchanged.

Verification acceptance
- Typecheck and focused address, egress, navigation, field-pin/identity/presence tests.
- Real built mobile/desktop MapLibre with explicitly fictional API/basemap/parcel/lease fixtures: empty ZIP, one immediate marker, repeated and rapid submissions, replacement/no-match, collapsed/toggled flags, dirty-draft preservation, safe clear/choose actions, canonical handoff and same-parcel retap deduplication, no address-triggered business writes, 44px controls, no horizontal overflow.
- Existing address-orientation browser regression adapted only for the ZIP (optional) label.
- Final committed builds sealed before Georgia-only protected deployment. All DB row/schema/environment/gates/services preservation and rollback checks use the existing immutable-release procedure.
- Real public mobile-sized browser verification must use an actual public government address, empty ZIP, actual Census response and denied GPS permission, with no mocked API/basemap or business writes. Mobile browser emulation is NOT physical-phone/GPS-walking acceptance.

Main and unrelated environments are not merged/deployed. Broader catch-up changes are excluded; start from the exact live ga-address-start baseline.
