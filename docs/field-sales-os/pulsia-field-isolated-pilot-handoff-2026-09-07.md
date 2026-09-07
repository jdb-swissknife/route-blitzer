# Pulsia Field isolated pilot handoff

Date: 2026-09-07
Base: `origin/main` at `865443dd71a37127555dfcfa359ac789252c7493`
Tracking issue: `#34` (capability correction is tracked separately in `#33`)
Status: public-data planning ready for review; no deployment or import

## Owner-readable outcome

The pilot is not yet ready for public-data ingestion or environment activation.

What is ready:

- official Augusta, SAGIS/Chatham, Liberty, Bryan, and Effingham source/access research;
- a conservative source-rights matrix;
- exact bounded-geography options for owner selection;
- disabled, zero-record Augusta and Savannah source manifests;
- an isolated environment and rollback plan;
- a separate capability correction allowing three same-team managers without the old global two-manager cap;
- disposable-database tests covering John Bird, Erica Torres, and Julian Rodriguez as manager/setter/closer users plus Ilia Kaz as a rep with setter/closer access and manager denial, along with logout cookie clearing, paused and deactivated behavior, and cross-team user/media/object isolation.

What is pending:

- owner selection of one exact boundary in each market;
- written Augusta consent and a SAGIS data-sharing agreement, or selection of different rights-cleared sources;
- capability PR review/merge;
- separate environment approval and provisioning;
- creation of the four real pilot accounts;
- any nonzero source query/import;
- browser/device acceptance and activation approval.

What is blocked:

- Augusta address/parcel reuse: official metadata forbids reproduction without written Commission consent;
- Savannah Master Address Database reuse: official layer says do not distribute and requires a data-sharing agreement;
- Savannah current parcels: official layer says internal government use only and do not distribute;
- Liberty fallback: official acquisition requires `$200`, a signed internal-use-only license, and organizational authorization/delivery steps; hosted four-user use needs review;
- Bryan/Effingham fallback: reuse and hosted-display rights remain incomplete.

## Recommended next owner decisions

1. Augusta boundary: approve `A1 Augusta Commission District 1`, or choose `A2 Augusta ZIP 30901`, or supply an exact alternative.
2. Savannah boundary: approve `S1 Windsor Forest` only after its exact official layer identity is verified, or choose `S2 Savannah ZIP 31419`, or select a Savannah aldermanic district.
3. Confirm the proposed first-batch safety cap of 250 address records per market after rights clearance.
4. Choose whether to pursue written Augusta/SAGIS permission now or move to a different rights-cleared acquisition source.
5. Approve or revise the proposed isolated hostname/database/service naming before any provisioning.

An earlier Speko phone call attempted to collect the first two boundary decisions, but the number returned an unavailable recording; no boundary decision was inferred or recorded. The later participant-scope call succeeded: in Speko session `736768d1-c884-410f-9d02-41ecf7e98c29`, John approved adding Ilia Kaz as the fourth test user (`rep`, setter + closer) and approved isolated tests, documentation, verification, and PR preparation only. That call did not authorize deployment, real accounts, data import, campaign activation, or customer recording.

## Exact artifacts

- `docs/field-sales-os/pulsia-field-public-data-source-rights-matrix-2026-09-07.md`
- `docs/field-sales-os/pulsia-field-bounded-geography-options-2026-09-07.md`
- `docs/field-sales-os/pulsia-field-pilot-source-manifest.augusta.template.json`
- `docs/field-sales-os/pulsia-field-pilot-source-manifest.savannah.template.json`
- `docs/field-sales-os/pulsia-field-isolated-pilot-environment-plan-2026-09-07.md`
- `docs/field-sales-os/pulsia-field-isolated-pilot-handoff-2026-09-07.md`

Capability work is intentionally isolated on branch `feat/pulsia-field-three-user-capability`; this public-data planning work is on `docs/pulsia-field-public-data-plan`.

## Non-events

This work did not:

- deploy or restart an application;
- create a DNS/Cloudflare route or public URL;
- create or change a production database;
- inspect, copy, or mutate production/customer records;
- create John Bird’s, Erica Torres’s, Julian Rodriguez’s, or Ilia Kaz’s real accounts or credentials;
- fetch or commit any parcel/address records;
- pay a data fee or sign a license;
- modify the existing Route Blitzer deployment;
- modify unrelated shared worktrees.

## Next safe execution sequence

1. Review and merge the capability PR after all disposable-DB and type checks pass.
2. Record the owner boundary choices.
3. Obtain and review written source permission.
4. Convert each selected manifest from zero-record/disabled to an approved, signed release artifact without embedding secrets.
5. Provision the isolated environment from an immutable release commit.
6. Create the four named accounts with separate credentials; verify John Bird, Erica Torres, and Julian Rodriguez as manager/setter/closer users and Ilia Kaz as a rep with setter/closer access and manager denial, using synthetic data.
7. Obtain activation approval.
8. Execute only the approved bounded manifest and verify record count, boundary containment, provenance, tenant isolation, and rollback.
