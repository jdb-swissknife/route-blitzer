# Georgia owner-name choices for complete separate county lines

User approved paired API/frontend deployment after the Lakepointe missing-name
choice was isolated. Base deployed revision: cdc4790c0fde74e5a7a4c06a8ee0572702ec3769.

The old owner parser treated any nonempty Owner2 as uncertain continuation text.
The correction permits exactly two independently parseable complete person lines,
without joining fragments, borrowing surnames, or inferring a relationship.
Entities, initials-only given names, duplicate lines, connector text, ambiguous
compound names, fragments and records with more than two candidate people remain
blocked. Existing single/joint-line person choices retain their behavior.

County surname-first name interpretation remains a proposal requiring explicit
person-at-door confirmation. First and last names remain editable. Home confirmation
alone never copies an owner into a resident name. Original county source strings
and no-advertising-mail restrictions are retained, including after name edits.
Copied names remain restricted provenance, not ordinary contact columns.

Candidate ranking reinterprets source lines under the current parser on fresh,
legacy cached, exact-point memo and provider-outage fallback paths. This avoids
requiring a cache purge or rewriting saved visits. Existing HMAC, source-match,
door/session, county tester, access and explicit-confirmation gates are unchanged.
A previously signed ambiguous selection requires a fresh lookup; it is not bypassed.

UI says Multiple recorded owner names rather than asserting a joint/spousal
relationship. No pin-rendering code or stored roof coordinates are changed.

Local verification before release seal:
- Frontend/API typechecks and production/pilot builds passed.
- 75 unit tests across separate-owner-line, owner-contact, parcel and Liberty suites.
- 34 targeted mobile UI/compiled API checks, one fresh disposable DB per owner choice.
- 87 existing field-cleanup mobile checks.
- 192 independent MapLibre/browser pin-position measurements within one screen pixel.
- Three disposable PostgreSQL regression suites.
- No production business writes, account changes, migrations or cache purges.

The exact source strings for the reported address were read from its existing live
cache record and reproduced only in explicitly isolated fixtures. Browser lookup
responses, parcel identifiers and geometry in those tests are mocked/fictional.
Physical-phone GPS/microphone acceptance remains a field test.

Deployment must seal and retest the commit, back up the current live pilot using the
existing encrypted owner-only backup workflow, and use the protected code selector
with write pause, exact database-row digests, unchanged config/permissions and
rollback. API and frontend must be deployed together. Public asset hashes, read-only
browser behavior, existing-pin geometry and county tester access must be verified.
The exact-property live lookup may update only its normal bounded source cache;
any such update requires exact readback and unchanged business rows.

Operational evidence and deployment status live in:
/root/business/operations/pulsia-georgia/name-prefill-lakepointe-20261009/NEXT-SESSION.txt
