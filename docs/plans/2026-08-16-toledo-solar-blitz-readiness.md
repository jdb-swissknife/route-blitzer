# Toledo Solar Blitz Readiness

Date: 2026-08-16
Status: pre-ZIP implementation contract

## Confirmed objective

Create a Toledo, Ohio field-sales blitz for solar. The first release is for rep onboarding, manual territory assignment, and reliable visit logging. Neighborhood scoring is intentionally hidden and out of scope until a verified solar targeting model is ready.

The campaign should be named **Toledo Solar Blitz**.

Initial manager roster:

- Erica Torres
- John Bird

Both are managers for the initial operating model. Rep accounts are created by manager-generated invites and redeemed by each rep.

## Current implementation status

- Manager invite flow already supports first name, last name, and role.
- Invite result includes a username, one-time short code, and redeem URL.
- Invite links expire after seven days.
- Rep sets an eight-character minimum password during redemption.
- Manager UI action is labeled **Invite member** so it supports reps and additional managers.
- Visit logging already supports the four tested outcomes: Not Home, Callback, Book, and Not Interested.
- Visit logging already supports text notes, roof condition, product interest, photos, and recorded conversations.
- Production currently contains Atlanta-focused territory data; Toledo territory must be loaded separately before the blitz is activated.
- The first Toledo ZIP is still required. No ZIP or neighborhood data should be invented.

## Toledo campaign rules

### Territory

- Use at least one verified Toledo-area suburb ZIP to start.
- Load only the neighborhoods/addresses needed for the first field test.
- Do not reuse Atlanta territory records.
- Manual assignment is acceptable for the first test.
- A manager may assign several neighborhoods to one rep or split neighborhoods across several reps.
- Keep primary ownership and approved helper access distinct.
- Server-side access controls must continue to prevent a rep from logging visits in an unassigned neighborhood.

### Scores

- Hide knock score, tier, score breakdown, and score-colored prioritization in the Toledo campaign UI.
- Do not display Atlanta HVAC scores as Toledo recommendations.
- Do not create placeholder solar scores.
- Preserve score data in the data model for future solar development, but do not expose it in the Toledo field workflow.
- Route ordering for the first test should be manager-defined or neutral, not score-driven.

The score-visibility behavior should be campaign-scoped rather than a global switch so the existing Atlanta workflow remains intact.

## Market research source

The DOE/NETL Energy Communities Map is saved in `docs/research/2026-08-17-doe-netl-energy-communities-market-map.md`. It may support future OH/PA/VA territory research. Pink-area/high-commission observations remain hypotheses until matched to installer-specific compensation plans and verified program data.

## Solar visit fields

Use neutral, door-confirmed fields. These are qualification indicators, not an automatic score.

### Prequalification indicators

Each should support Yes, No, Unknown, and Not discussed where appropriate:

- Homeowner: Is the person a homeowner or authorized decision-maker?
- Roof condition: Good, Aging, Needs repair, Unknown.
- Credit/financing readiness: Positive, Concern, Unknown, Not discussed.
- HOA: Yes, No, Unknown. Label this as “HOA approval may be required,” not as an automatic disqualifier.

Do not collect a credit score or other unnecessary financial details. Store only the rep’s conversation-level qualification result.

When a prequalification answer is Yes, visually highlight it as a positive indicator. This must not calculate or imply a solar neighborhood score.

### Existing fields to reuse

- Outcome.
- Contact name and phone, when voluntarily provided.
- Next action date.
- Roof condition.
- Product interest for Solar, Battery, HVAC, or other active catalog products.
- Text notes.
- Conversation recording, only with explicit consent.
- Photo attachments.

### Photo categories

Photos should be attachable to the visit with an optional category/caption:

- Roof.
- Tree/shade obstruction.
- Electrical panel or meter.
- Property/deal context.
- Other.

Photos should avoid people, license plates, and unrelated personal information.

### Notes and recordings

Notes should work exactly as they do for HVAC. Reps may use text or a recorded conversation. Recording is optional, requires explicit consent, and should not be enabled by default without an agreed field script.

## Rep onboarding flow

1. Erica or John opens Manager.
2. Selects Invite member.
3. Enters the rep’s first and last name.
4. Selects Rep.
5. Copies the secure redeem URL or short code.
6. Sends it directly to the rep.
7. Rep opens the URL on the phone or tablet.
8. Rep sets a password of at least eight characters.
9. Rep saves the app URL to the home screen.
10. Manager confirms the rep is active and assigns territory.

Recommended device instruction:

- iPhone/iPad Safari: Share -> Add to Home Screen.
- Android Chrome: browser menu -> Add to Home screen or Install app, when offered.
- Keep browser notifications and location permission decisions explicit.

## First field-test acceptance criteria

- Erica can invite a rep by name without database access.
- A rep can redeem the invite and sign in from a phone.
- Erica and John can manage the Toledo campaign as managers.
- At least one Toledo ZIP is visible in the campaign territory.
- Scores are not visible anywhere in the Toledo rep workflow.
- A manager can assign multiple neighborhoods to one rep.
- A manager can split neighborhoods among multiple reps.
- A rep can log all four visit outcomes.
- GPS address capture and manual address fallback both work.
- Solar prequalification fields save with the visit.
- A photo and a text note can be attached to a visit.
- A recorded note can be attached only after consent.
- Visit History shows the correct rep, address, timestamp, outcome, and notes.
- SalesRabbit fallback and later manual reconciliation are documented before launch.

## Still needed from Erica

- First Toledo suburb ZIP.
- Test dates.
- Initial rep names.
- Whether reps will be assigned by neighborhood or by larger zones.
- Required solar qualification language.
- Recording consent language.
- SalesRabbit fallback and reconciliation owner.
