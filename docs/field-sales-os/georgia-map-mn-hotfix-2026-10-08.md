# Georgia map blank / Minnesota test hotfix

Root causes: GPS samples outside the Georgia bounding box were silently dropped by camera navigation (not just visit logging). A GPS-denied/timeout browser with no saved position or mapped zone had no rendered map, despite existing authorized mapped campaign homes. Repeated recenter before the first fix restarted the GPS watch and deadline. The campaign Territory Locate button also retained the legacy nearest-neighborhood gate.

Changes:
- Valid non-Georgia GPS can orient the map and is diagnosed with its actual accuracy. An explicit outside-Georgia notice explains that Georgia roof lookup remains required. Non-Georgia fixes do not overwrite a saved Georgia orientation.
- Fallback priority: rep/campaign saved position, mapped campaign zone, last visited mapped home from the existing authenticated campaign-scoped homes API. No new data, fabricated center or selected door.
- Show Georgia campaign area explicitly jumps from Minnesota back to the mapped campaign area and pauses follow. GPS updates do not immediately snap it back.
- Repeated recenter during an in-flight locate keeps the existing watch/deadline; retry after timeout or denial remains possible.
- Georgia Territory Locate opens the field route directly; field navigator owns GPS and fallback.
- Georgia roof-tap validation, signed parcel save rule, consent, owner restrictions and pilot gates unchanged.

Verification must include Minnesota GPS, a Georgia-area jump with logging disabled, refusal of Minnesota roof lookups, actual no-GPS fallback using a saved campaign home, territory Locate route, one watch under repeated recenter, and all existing parcel/save regression checks. Synthetic test GPS/parcels are disposable-only; never live homeowner visits.
