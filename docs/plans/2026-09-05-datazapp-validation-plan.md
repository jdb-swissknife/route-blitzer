# Datazapp validation plan — DeKalb 4,309-parcel full-census append (first router case study)

Date: 2026-09-05
Status: READY TO EXECUTE — awaiting Datazapp account + ~$130-175 budget approval
Artifacts (in data/datazapp-validation/):
- dekalb-4309.master.json — full keyed master (parcelId, public owner name for QA, values, coords)
- dekalb-4309.datazapp-upload.csv — vendor upload file (Address,City,State,Zip ONLY)
  sha256 837aa4d3c84a159d5e16039bf98397ba6d0df3416eeebd331f3256993fb05e85, 4,309 rows
- terms-*.json — archived vendor terms (PermitStack, Regrid, Datazapp, ATTOM) retrieved 2026-09-05

## Why a full census, not a 5k sample

The 4 target zips contain exactly 4,309 detached-residential parcels (2,227 owner-occupied)
— the entire Erica Atlanta target area from the Lane 1 eval. Appending ALL of them:
- costs ~$129 (phone) to ~$172 (phone+email) — barely above a 5k sample;
- doubles as production data for Erica's actual campaign (not throwaway validation);
- gives exact, not estimated, phone-fill and solar-score-coverage rates.

## What we are validating (acceptance criteria)

V1. Phone fill rate: % of 4,309 addresses returning at least one phone.
    Target: >=55% overall, >=70% for owner-occupied subset. Below 45% → re-source Layer 2.
V2. Owner-name agreement: for the 4,305 parcels with a public owner name, compare
    Datazapp-returned owner vs DeKalb public record (normalized last-name + first-initial).
    Target: >=85% agreement on matched records. Systematic mismatch → wrong-house matching,
    hard stop.
V3. Solar propensity coverage: % receiving a 1x-4x score; distribution across tiers
    (expect roughly 4x < 3x < 2x < 1x per Datazapp's national proportions).
V4. Sanity of scores: cross-tab solar tier vs our HVAC permit suppressors (169 recent
    installs) — recent-BAUGHT homes should NOT cluster in 4x if the model is real signal
    rather than generic affluence. Also cross-tab vs appraised value bands.
V5. DNC/litigator flags present on returned phones (needed before any rep-facing use).
V6. Deliverable format: keyed return file matching our upload rows so we can join on
    address without sending them our internal keys (we retain the join map ourselves).

## Execution steps (ops runbook)

1. Create Datazapp account (datazapp.com), fund ~$200.
2. Upload dekalb-4309.datazapp-upload.csv via Data Append → Phone Append (+ Email optional;
   add Solar Propensity append if orderable in same pass).
3. Download result, save as data/datazapp-validation/dekalb-4309.datazapp-result.csv.
4. Run QA script (to be written when result arrives): computes V1-V5, joins to master on
   row order + address, writes data/datazapp-validation/validation-report-2026-09-XX.md.
5. Decide per license memo gates: single-customer (Erica) serving allowed now;
   multi-customer router serving still blocked pending Datazapp written answer.
6. If V1-V3 pass: wire contactPhone + solar score into homes for campaign 218/219 via the
   existing import path (schema fields already exist: contactPhone, solarDisposition).

## Cost guardrails

- Phone append 4,309 × $0.03 = $129.27; phone+email × $0.04 = $172.36. Budget cap $200.
- No subscription; one-time append. If Datazapp forces a minimum order, cap at $250 and
  re-confirm with John before checkout.

## Compliance notes

- Upload contains addresses only (public record) — no internal keys, no owner names sent.
- Returned phones are DNC-flagged per Datazapp; DNC scrub is still OUR responsibility at
  serving time (their terms put TCPA/DNC compliance on the licensee).
- Georgia is one-party consent for calls; two-party if recording — rep call scripts must
  not record without consent.
