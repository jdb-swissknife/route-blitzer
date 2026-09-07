# License verification memo — Datazapp, PermitStack, Regrid (+ ATTOM, Shovels)

Date: 2026-09-05
Owner: John / MindVault
Status: Executed action 1 of the approved campaign-data-router next actions
Registry entries: S57 (PermitStack), S58 (Datazapp), S59 (Regrid), S60 (ATTOM), S61 (Shovels) in docs/market-intelligence/02-source-registry.md
Question each vendor must answer: "May we store your records, derive scores, and serve those derived scores (not raw records) inside our customers' paid campaign product?"

---

## 1. PermitStack — VERIFIED GREEN (from published terms, no email needed)

Source: https://permit-stack.com/terms.html (ToS retrieved and archived 2026-09-05; last updated 2026-08-13)

Section 4.1 "What you may do with results" is explicit and directly on point:

- "You may store, cache and retain API results indefinitely."
- "You may transform the data, combine it with your own or third-party data, and derive analytics, scores, models and reports from it."
- "You may display permit records and publish findings and aggregate statistics drawn from them, including in a paid product."

Prohibitions are narrow: do not resell the dataset, do not stand up a competing permit API, do not bulk-download the ENTIRE database. "Querying the jurisdictions your product serves is normal use, however many calls that takes."

Also relevant: per-city data exports "contain public permit fields only and never contain property-owner names or mailing addresses" — so PermitStack cannot supply the contact layer at all; it is a permit/age source only.

Registry action: APPROVED for production use as the permit Layer A source in covered jurisdictions. No written follow-up required (terms are explicit), though a courtesy confirmation of the AI-training question below is worthwhile since they invite questions at support@permit-stack.com.

## 2. Datazapp — AMBER, standard list-broker terms; written confirmation required

Source: https://www.datazapp.com/termsandcondition/ (retrieved 2026-09-05)

What the terms say:
- "Licensee agrees to use the leads in a manner that strictly complies with... the federal and state Do Not Call List... the Telemeting Sales Rule, 16 CFR Part 310... [TCPA] 47 CFR Section 64.1200." Full DNC/TCPA/Can-Spam compliance burden is on us.
- "DataZapp.com takes no responsibility for any misuse of such information once it has been purchased or rented" — purchased-or-rented framing implies a list-use license, not open data rights.
- No clause addresses: derived scores, serving to multiple end customers, storage duration, or white-label use. Silence is the problem, not a prohibition.
- All sales final; no refunds.

Risk read: serving Datazapp-appended contacts for OUR OWN campaign operations (Erica's team, MindVault-operated campaigns) is normal list use — low risk, and the validation pilot fits that. The AMBER gate is for the ROUTER model specifically: when Route Blitzer customers (other sales orgs) are the ones whose reps see the phone numbers, that starts to look like resale/sublicense, which their terms neither permit nor forbid.

Written questions to send (to sales/datazapp.com, from the ops mailbox):
1. We purchase appends (phone/email/solar propensity) against our own address lists and operate door-to-door sales campaigns for business customers. May the appended contact fields be displayed to (a) our own staff, (b) our business customer's reps inside our software?
2. Do you offer a reseller/agency agreement or per-campaign licensing that covers serving appended contacts to multiple business customers' reps?
3. What is the licensed storage/retention period for appended fields? Any refresh or re-rental requirement?
4. Are your DNC-scrubbed phones cleared for live-sales call use (not just text), and do you provide litigator scrub?
5. Does the solar propensity score (1x-4x) carry any display, attribution, or derivation restrictions distinct from contact fields?
6. Who is the underlying data compiler(s) for phone and solar-score fields (needed for our own compliance records)?

Status until answered: single-customer campaigns only (current Erica posture); router-model serving of Datazapp contacts BLOCKED.

## 3. Regrid — AMBER, AI-training prohibition; data-license clarification required

Source: https://regrid.com/terms (retrieved 2026-09-05)

What the terms say:
- AI Policy clause: "No Data may be inputted into an AI Model to customize, train, fine-tune, or improve, directly or indirectly, any artificial intelligence model..." — a broad training prohibition.
- Website/Web Page Content restrictions (no derivative works of site content) — standard, applies to the site, not clearly to purchased data files.
- Explicit prohibition on using USPS residential & vacancy data for direct-mail commercial marketing.
- The ToS reviewed is the website terms. Regrid's paid products (Data Store county files, API plans) are governed by additional data-license terms at purchase — not publicly posted in full.

Risk read: our current scoring model is a rules-based point system (year built, values, permit bands) — deterministic, not ML-trained on Regrid data — so the AI clause does not bite today. It becomes binding if we ever train a propensity model (like Datazapp's) using Regrid fields as features.

Written questions to send (sales@regrid.com):
1. Which terms govern a Data Store county file purchase — the site ToS, a separate data license at checkout, or both? Please point us to the data-license text before we buy.
2. Does the AI-training restriction apply to purchased parcel/owner data, or only to API-served "Data"? Is deterministic scoring (rules-based, no model training) within normal permitted use?
3. May derived scores computed from your parcel fields be displayed inside our customers' paid software (scores only, no raw-record export)?
4. Confirm owner-name fields are licensed for use in B2B campaign operations software (our reps view them while canvassing).

Status until answered: GATED for router use. County files remain attractive (~$100-200/county) for internal Layer 1 fills; do not expose Regrid-sourced raw records to customers, and never use Regrid data as ML training features.

## 4. ATTOM — RED for the router model (no email needed; terms are explicit)

Source: https://api.developer.attomdata.com/legal (retrieved 2026-09-05)

- Developer-tier Permitted Uses: "internal evaluation only... does not include or permit any other use... including... any form of commercial exploitation or revenue generation whatsoever."
- Specific Restrictions include: "using the ATTOM Products to create, enhance or structure any database in any form"; "creating any product or service for sale or distribution to any third party"; sublicensing; affiliates using it; caching limits.

Conclusion: developer-tier ATTOM is unusable for Route Blitzer's model in any form (we'd be building a database and serving a product). Property Navigator ($499/yr) remains fine as an internal research/verification tool for our own staff. Any production ATTOM use requires an enterprise/display-tier negotiation. No email sent — the published terms answer the question negatively.

## 5. Shovels — not yet reviewed; free-tier validation unaffected

Free tier (500 credits/mo) permits evaluation use; no production commitment exists. Full ToS review is a precondition for the Gwinnett paid pilot (next actions list). Not blocking anything this week.

## 6. Decision impact on the router rollout

| Source | Production use (our campaigns) | Router serving (customer-visible) | Action |
|---|---|---|---|
| Public county feeds (S56 etc.) | YES | YES (derived scores/badges) | none — public records |
| PermitStack S57 | YES | YES — explicit in ToS 4.1 | proceed |
| Datazapp S58 | YES (own ops) | NO until confirmed | send questions; pilot = Erica single-customer |
| Regrid S59 | YES (internal fills) | GATED pending data-license | send questions; no ML training on their data ever |
| ATTOM S60 | internal research only | NO (enterprise tier only) | excluded |
| Shovels S61 | free-tier eval only | TBD after ToS review | review before paid Gwinnett pilot |

## 7. Emails drafted (to be sent from the MindVault ops mailbox by John or delegated)

To: sales@datazapp.com (or contact form)
Subject: Data append licensing question — multi-customer campaign software use

We operate Route Blitizer (route-blitzer.com), a door-to-door campaign platform. We buy phone/email/solar-propensity appends against our own property address lists and want to confirm licensing before scaling. Six questions: (1) appended contact fields displayed to our staff vs. to a business customer's reps inside our software; (2) reseller/agency or per-campaign licensing for multi-customer serving; (3) storage/retention terms for appended fields; (4) DNC/litigator scrub and live-call clearance; (5) any display/attribution restrictions on the 1x-4x solar score; (6) underlying compilers for phone and solar-score fields. Happy to move to a paid agreement that covers this use. — John Bird, MindVault

To: sales@regrid.com
Subject: Data Store county-file license terms + derived-score serving question

We're evaluating Regrid county files (Standard/Premium) as the parcel layer for a field-sales campaign platform. Before purchasing: (1) which license governs a county-file purchase — site ToS, a checkout data license, or both, and can you share the data-license text; (2) does the AI-training restriction extend to purchased data, and is deterministic rules-based scoring within permitted use; (3) may derived scores from your fields be displayed in customers' paid software (scores only, no raw export); (4) owner-name fields licensed for B2B campaign-ops software use. — John Bird, MindVault

## 8. Archive

Raw terms text archived at /tmp/router-decision/t1.json (PermitStack), t3.json (Regrid), t4.json (Datazapp), d3.json (ATTOM). Copy into the repo before /tmp cleanup (see follow-up).
