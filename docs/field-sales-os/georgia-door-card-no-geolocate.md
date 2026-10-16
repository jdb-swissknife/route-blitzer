# Georgia selected-door card: no competing geolocate

Erica's reported field issue: after a roof is selected and its address/Open visit flag opens, the floating GPS map control can be mistaken for the next card action and recenter across the street.

Narrow fix
- In the Georgia field-navigation map, hide the floating GPS/recenter control whenever a visible pin flag has the Open visit primary action.
- Guard the locate handler in that same state. The selected canonical parcel, pin coordinates, draft, operation, lease and existing Open visit handler are unchanged.
- Closing the flag restores normal map GPS/recenter. Reopening hides it again. GPS is not globally removed.
- Normal non-field maps, saved Add note flags and the optional initial address-search pin retain their existing location tools.
- No GPS/parser/parcel/visit/presence/backend/database/config/schema changes. Optional ZIP, address preview and same-roof dedup remain intact.

Verification
- Focused pure flag policy tests and prior address/egress/navigation/identity tests.
- Final built mobile/desktop browser: select fictional signed roof, show Open visit with no GPS control, feed an explicitly fictional across-street GPS update and verify camera/parcel unchanged, close flag and see GPS restored, reopen flag and see GPS hidden again. Existing address, dirty-draft, canonical retap and layout regression remains.
- Browser API/GPS/basemap/parcel/lease fixtures are explicitly fictional and never deployed. No live business writes are needed to test this UI policy.
- Georgia-only frontend artifact deployment from exact live ga-address-pin baseline, retaining immutable rollback. Backend runtime files must remain byte-identical; row/schema/environment/gate/service preservation verified.
- Public exact compiled asset hash/health and real initial-address aid checks are separate from the fixture-only Open visit-card scenario. Do not claim a live roof was selected or a physical phone was certified.

Erica must refresh to receive the new UI, after any recording/unsaved audio is safely completed. No active field database restore or reset.
