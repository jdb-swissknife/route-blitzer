# Datazapp validation — sanitized evidence package

Date generated: 2026-09-07
Status: PREFLIGHT ONLY — Datazapp append was not executed in the available local evidence.

This package is safe for GitHub delivery. It contains no parcel rows, owner names,
addresses, phone values, internal join keys, raw return file, or customer records.
Raw artifacts remain on the primary VPS only.

## Aggregate input probe

The local preflight master contains:

- 4,309 records
- 4,309 unique parcel IDs
- 4,305 records with a public owner name available for later QA comparison
- 2,227 records marked publicly owner-occupied
- 4,309 address-only upload rows
- Upload columns: Address, City, State, Zip
- ZIP aggregates: 30021 = 211; 30039 = 290; 30084 = 1,496; 30087 = 2,312

These are input/master aggregates, not Datazapp return results.

## Validation-result status

No local Datazapp result file was found. No local validation report was found. Therefore
these result fields remain unknown and must not be represented as passed:

- phone fill rate: not measured
- owner-name agreement: not measured
- solar propensity coverage: not measured
- DNC/litigator flag coverage: not measured
- final source/serving decision: not run

Planned acceptance thresholds from the validation plan:

- V1: at least 55% overall phone fill
- V1: at least 70% owner-occupied phone fill
- hard stop / re-source below 45% overall
- V2: at least 85% owner-name agreement on matched records
- V3: measure solar-propensity tier distribution
- V4: cross-tab against 169 recent HVAC installs and appraised-value bands
- V5: DNC/litigator flags must be present before rep-facing use

## Sanitized checksums of local-only artifacts

The following checksums identify local evidence without publishing the files themselves:

- `data/datazapp-validation/dekalb-4309.master.json`
  - role: parcel/owner master input
  - bytes: 1,961,537
  - SHA-256: `86a5d3cdb4f46d15965a40df0c9d7a1fda1d096365062971c70fce3454277c7f`

- `data/datazapp-validation/dekalb-4309.datazapp-upload.csv`
  - role: address-only vendor upload input
  - bytes: 290,829
  - SHA-256: `837aa4d3c84a159d5e16039bf98397ba6d0df3416eeebd331f3256993fb05e85`

- `data/datazapp-validation/terms-datazapp-2026-09-05.json`
  - role: rights-evidence terms snapshot
  - bytes: 16,946
  - SHA-256: `68b37e81bf510ed4ef41befe9218cd514db52ac43ecb2b257c979404ca37c287`

## Rights evidence

Vendor: Datazapp
Terms URL: https://www.datazapp.com/termsandcondition/
Retrieved: 2026-09-05
Terms snapshot SHA-256: `68b37e81bf510ed4ef41befe9218cd514db52ac43ecb2b257c979404ca37c287`

The reviewed terms place federal/state DNC, TCPA, Telemarketing Sales Rule, and
CAN-SPAM compliance responsibility on the licensee. The terms use purchased-or-rented
list language and do not clearly grant multi-customer display, white-label use, derived
score serving, or a defined retention period. The documented posture is therefore:

- Interim: single-customer managed campaign use, such as Erica's campaign, with our
  own DNC/TCPA controls.
- Blocked: serving Datazapp-appended contacts across multiple Route Blitzer customer
  organizations until written licensing confirmation is received.

This is a rights assessment from the dated terms snapshot, not a claim that Datazapp
has granted multi-customer rights.

## Not included by design

- `dekalb-4309.master.json`
- `dekalb-4309.datazapp-upload.csv`
- any Datazapp return CSV
- any owner/address/phone value
- any internal parcel key or join map
- raw vendor terms JSON

The machine-readable version is adjacent:
`2026-09-07-datazapp-sanitized-manifest.json`.
