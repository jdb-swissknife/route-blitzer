# Georgia Field rep UI cleanup

Owner request: remove GPS/Georgia-roof instructional copy from the map and county/source details from the visit log.

Changes are presentation-only:
- Remove the routine GPS banner, map header subtitle, initial/success/return roof-tapping instructions and GPS/source label above the visit form.
- Use plain Log Visit title. Keep Finding address... on the tapped pin, lookup locking and actionable errors.
- Remove county/provider names, capabilities-testing pilot text, tax year, source-update/fetch timestamps and cache metadata from the property confirmation card. Use concise Choose the property / Address confirmed text.
- Retain stale-data warning when needed, property address confirmation, resident/owner identity protections, consent, reporting and no-advertising-mail safeguards.
- Keep build stamp and server diagnostics. No location behavior, save rules, parcel provenance, pilot flags, county coverage, database or API changes.

Verification: built mobile UI should contain no routine GPS/roof instructions or technical county metadata, including a disposable synthetic Chatham card. All existing follow, fallback, Minnesota orientation, loading lock, confirmation, actual disposable save/readback and diagnostics tests must remain passing. Public bundle hashes and live read-only phone-sized browser must match deployment; live database remains unchanged.
