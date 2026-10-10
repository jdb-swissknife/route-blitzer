# Georgia address-start control

## Behavior

Georgia Field now offers a collapsed "Start from address" control. The rep enters a numbered street address, city and five-digit ZIP (Georgia is fixed), then presses "Find on map". A single matching U.S. Census result moves the map to roof-level orientation. The returned address is displayed for review. The rep must still tap the actual roof and use the existing signed-parcel/visit workflow.

The search itself creates no home, visit, parcel token, presence claim or shared status pin. It never claims the searched location is the rep's GPS position. Existing dirty drafts, visit retry identities, note/recording state and presence are preserved. Search is disabled while the visit/note sheet or a blocking operation is active; requests are locked and aborted on unmount. Recenter remains the real GPS control.

## Boundary and provider access

The endpoint is POST /api/field-capture/address-location, authenticated and active-membership guarded by the existing router, with the existing Georgia campaign authorization before any provider call. Addresses stay out of request URLs, and responses are private/no-store. Strict fields, street/city/ZIP limits and ten lookups per authenticated user per minute are enforced. A lookup is read-only and remains usable while field writes are paused; visit/presence/note writes retain their existing pause gate.

A deliberately narrow egress addition allows only the exact Census HTTPS structured-address endpoint, fixed GA state, current benchmark, JSON format and six validated parameters, in the existing flagged Georgia parcel pilot. Rehearsal/general geocoders, alternate hosts, extra/duplicate parameters, bulk queries and redirects remain denied. Only street/city/state/ZIP/benchmark/format are sent; campaign/user/team identifiers are not sent. The UI discloses Census access before submission. Returned state, ZIP, house number and finite Georgia-envelope coordinates are checked; ambiguous/no-match/provider failures produce explicit errors with no invented fallback.

No paid provider, new environment flag, database migration or customer-data write was added.

## Verification

- Workspace typecheck passed.
- Address/provider/egress/HTTP tests passed, including invalid fields, anonymous/foreign campaign requests, rate limiting, wrong-state/ZIP/house-number rejection, ambiguity and provider errors.
- Existing roof/navigation/assigned-zone regression tests passed; added tests prove address orientation works without GPS, fabricates no GPS dot, leaves a held door untouched and recenters to actual GPS.
- Frontend production build and normal/pilot API builds passed. Existing source-map/chunk-size warnings remain.
- Actual built app + real Chromium/MapLibre browser checks passed at 390x844 and 1280x900: GPS-denied map opening, success/failure preserving the exact stored dirty draft, no capture writes from search, 44px address controls, no horizontal overflow, collapsible panel and retained GPS control. Browser API and raster tiles were explicitly fictional fixtures, not live field data or physical-phone certification.
- A separate real Census request through the exact egress guard resolved a public Atlanta government address (55 Trinity Ave SW, Atlanta, GA 30303). No customer address was used, and no record was created.

Browser evidence is local under /root/business/planning/georgia-address-start-qa/RESULT.json (screenshots alongside it). This is a review candidate based on catchup/pulsia-field-georgia-20261010 (PR #45), not a merge or deployment. The running Georgia service, GitHub main, older worktrees, databases and other PRs are unchanged.
