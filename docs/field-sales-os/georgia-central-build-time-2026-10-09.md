# Central-Time version stamp

The Georgia Field map version stamp now displays the immutable build instant in America/Chicago using a readable month/day/year, 12-hour time including seconds, and the actual CST/CDT abbreviation. It is independent of the phone's timezone and correctly handles daylight saving transitions. October currently uses CDT; winter uses CST.

Display only: original UTC timestamp, build ID, title, data-field-build and remote diagnostic fields are unchanged. data-field-build-time retains the raw UTC source for exact verification. No API/visit/draft/presence/calendar changes and no schema changes.

Verification: formatter fixtures for winter/summer and both sides of the fall clock transition; device-timezone independence; frontend typecheck; the existing two-account disposable mobile workflow now checks the exact Central-Time label on an Eastern-Time browser. Release rollout requires all deployed backend hashes unchanged, all live database rows unchanged, and authenticated read-only public verification of the exact visible Central-Time stamp.
