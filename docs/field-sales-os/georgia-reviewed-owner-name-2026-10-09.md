# Explicit review of a single multi-part recorded owner name

Approved scope: the user approved revising and deploying the Greyfield recorded-name review fallback. No migrations, permissions, county provider expansion, live business-record edits, or pin implementation changes.

Reported property: `169 greyfield cir, port wentowrth, GA`; read-only source diagnostic is `/root/business/operations/pulsia-georgia/name-prefill-greyfield-20261009/SOURCE-DIAGNOSIS.json`. The exact county source label is `POVEDA ANGEL ULLOA`, with no second owner line. Do not rewrite the user's reported spelling into a new source identifier, or claim a verified identity/name split from the county string.

## Behavior

- Existing complete person shortcuts, including Lakepointe's independent owner lines, are unchanged.
- A single ambiguous multi-part personal-looking source label (3–6 full words) has an explicit `Review recorded name` fallback after property confirmation. Entities, initials-only/incomplete labels, joint/multiple owners, and second-line continuation remain excluded.
- Display the raw county label verbatim; review first and last fields start blank, with no name order assumed. Both fields and explicit at-door identity/split verification are required. Changing the review fields clears verification; cancel never fills contact fields; existing typed contact fields cannot be overwritten.
- The choice carries the explicit human-reviewed split; the API validates source eligibility and the existing signed source/door/user/team/campaign proof. It preserves original county source, ambiguous flag, raw owner text and property provenance. Persisted contact marks `nameInterpretation: rep_reviewed` and keeps no-advertising-mail restrictions, including after edits. Contact remains exclusively inside restricted provenance, not the ordinary contact column or shared bulk outputs.
- Draft restore accepts only a valid, unexpired source and review split; closes/reopens and page refresh retain it and edited name fields. Existing property re-confirmation after a page refresh is deliberately unchanged.
- Review/test example `Angel` / `Poveda Ulloa` is explicitly a test fixture, not a claim that this is the correct real-world name order. The representative must ask the person.

## Verification

`tests/parcel-owner-review.test.ts` joins existing separate-owner, owner-contact, prefill and Liberty suites: 101 tests passed in pre-seal checks. Includes unsafe source/malformed fields, signed scope, person/home confirmation, restriction/export rules, and Unicode/expired draft validation.

`scripts/pilot/test-reviewed-owner-name-browser.py` exercises the built mobile UI and compiled API on disposable PostgreSQL using the exact cached Greyfield source strings, but fictional actors, IDs, geometry and mocked county lookup: 30 checks passed pre-seal. Covers blank review/no guessing, cancel, verification reset, X/reopen/refresh, actual save/private readback, raw source and ambiguity preservation, edited restriction, no ordinary contact/bulk-name leakage, and blocked entity/fragment/multiple-owner fallback. No live writes.

Frontend/API typechecks and builds passed; real disposable parcel API/DB regression passed; 192 roof-pin measurements passed. Immutable release builds and paired deployment/public readback are required separately. Operational release evidence is stored under `/root/business/operations/pulsia-georgia/name-prefill-greyfield-20261009/`.
