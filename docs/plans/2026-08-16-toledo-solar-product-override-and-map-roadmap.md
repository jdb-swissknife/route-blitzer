# Toledo Solar Product Override and Map Roadmap

Date: 2026-08-16
Status: design contract for next build slices

## Objective

The Toledo blitz is Solar-first with HVAC as a secondary product. Solar targeting scores remain hidden until a verified solar model exists. The app must still support door-level status, product context, qualification tags, ownership, and map visibility.

The key design rule is to separate product priority from door state.

## Three separate concepts

### 1. Campaign product priority

The campaign configuration establishes the default motion:

- Primary: Solar
- Secondary: HVAC
- Optional later products: Battery, Roofing

This controls the default form labels, product-interest order, coaching context, and reporting. It does not create a neighborhood score.

### 2. Shared door state

Each home has one canonical current door state visible to every authorized member of the team:

- To Knock
- Retry / Not Home
- Callback Due
- Booked
- Not Interested

The state drives the map pin color. It is updated by a saved visit, not by a device-only local action. This prevents two reps from seeing conflicting local statuses.

Detailed visits remain attributed to the rep who created them. The shared home state is the latest operational state for the team.

### 3. Product-specific qualification and disposition

A home may have Solar and HVAC information at the same time. A Solar-first campaign must not erase HVAC information discovered at the door.

A visit should be able to record:

- Product discussed: Solar, HVAC, both, or other.
- Product interest level.
- Product-specific disposition.
- Qualification indicators.
- Notes and evidence.

Examples:

- Door state: Callback Due
- Primary product: Solar
- Solar disposition: Pitched — roof appears good
- HVAC disposition: Not discussed
- HOA: Unknown
- Roof: Good

## Override process

The word override should mean a deliberate correction to the derived state, not a second competing visit system.

### Normal rep flow

1. Rep selects a door outcome on the home card.
2. The visit form opens with the home and outcome prefilled.
3. Rep records contact, product, qualification, notes, and evidence.
4. Saving the visit updates the home’s shared state.
5. All authorized team members see the updated pin after refresh/polling.

### Manager/admin override flow

A manager or authorized admin can correct the current shared state when the derived latest-visit state is wrong or operationally needs correction.

An override must record:

- Home ID.
- Previous effective state.
- New override state.
- Actor user ID and display name.
- Timestamp.
- Reason.
- Whether the override is active or cleared.

The original visits must remain immutable history. Clearing an override returns the home to the state derived from the latest valid visit.

Recommended effective-state rule:

```text
if active manual override exists:
    effective door state = manual override
else:
    effective door state = state derived from latest visit
```

A rep should not be able to silently overwrite another rep’s or manager’s override. The API must enforce the authorization, not just hide the button.

## Solar-first form behavior

For the Toledo campaign:

- Solar fields appear first.
- HVAC fields appear in a collapsed secondary section.
- Scores and score tiers remain hidden.
- Solar qualification indicators are displayed as positive/unknown/concern badges, not numerical points.

Recommended Solar fields:

- Homeowner / authorized decision-maker: yes, no, unknown.
- Roof condition: good, aging, needs repair, unknown.
- Credit/financing readiness: positive, concern, unknown, not discussed.
- HOA approval may be required: yes, no, unknown.
- Shade/tree concern: yes, no, unknown.
- Solar interest level: high, medium, low, unknown.
- Solar disposition: not discussed, pitched, pitched — roof appears good, did not qualify, callback, booked, not interested.

Do not collect an actual credit score. Store only the conversation-level readiness result.

HVAC remains available as a secondary section:

- HVAC age.
- HVAC condition.
- Gas/electric.
- HVAC product interest.
- HVAC notes.

## Legacy outcome compatibility

The previous app screenshot includes labels such as:

- Not Home.
- Ignored by Occupants.
- Not Interested.
- Did Not Qualify.
- Pitched.
- Pitched — Not Bad Roof.

These should not all become top-level shared home states. Use a two-layer mapping:

- Shared map state remains the small operational set: To Knock, Retry/Not Home, Callback, Booked, Not Interested.
- Solar-specific labels become a product disposition attached to the visit or product state.

This preserves clean map behavior while keeping the richer solar sales language in reporting and coaching.

## Map-quality roadmap

Comparable map quality is achievable, but it is a data-and-licensing project rather than only a frontend feature.

### Already present in the codebase

- MapLibre map rendering.
- OpenStreetMap raster streets.
- Home pins colored by shared current status.
- GPS/reverse-geocoded homes.
- Parcel matching when parcel data is available.
- Neighborhood hulls.
- Manager zone hulls and zone colors.
- Home and neighborhood popups.

### Quality required for a screenshot-quality field map

1. Licensed aerial/satellite basemap.
2. Verified county parcel polygons and parcel IDs.
3. Accurate home/parcel point placement rather than street-interpolated points where possible.
4. Stable address-to-parcel matching.
5. Zone boundary overlays based on actual assigned parcels or neighborhoods.
6. Layer controls for streets, aerial imagery, parcels, zones, homes, and door status.
7. Pin clustering at low zoom and individual home pins at street level.
8. Status legend and status filters.
9. Team visibility with polling initially, then realtime events if needed.
10. Evidence popups showing status, last rep, last visit, product disposition, and appointment state.

### Data quality tiers

Every map feature should carry a source-quality label:

- Parcel verified.
- Public-record verified.
- GPS captured at visit.
- Geocoded street estimate.
- Development/test only.

The UI should not visually imply parcel-level precision when the point is only a street interpolation.

### Recommended rollout

#### Slice A — Toledo field MVP

- Solar-first/HVAC-secondary form ordering.
- Shared door state and colored pins.
- Product disposition separate from door state.
- Manager override with reason and audit history.
- Manual zone/neighborhood assignment.
- OSM street basemap.
- GPS and parcel-match points where available.
- Status legend and filters.

#### Slice B — High-quality territory map

- Import verified Toledo parcel polygons.
- Add licensed aerial/satellite tiles.
- Render parcel/roof-level overlays.
- Improve point matching and address correction.
- Add map layer controls and clustering.
- Add team polling or realtime status refresh.

#### Slice C — Solar intelligence

- Add verified solar data sources.
- Add roof/shade/electrical evidence workflows.
- Add solar targeting model behind a feature flag.
- Show scores only for campaigns that explicitly enable the verified model.
- Keep manual override and source-veracity labels visible.

## Decisions recorded for Slice A

- Solar is the campaign primary; HVAC is secondary.
- Solar dispositions are separate from the shared map door state.
- “Ignored by Occupants” is a Solar disposition that maps operationally to Retry / Not Home.
- Manager overrides require a reason and are recorded in immutable audit history.
- Clearing a manager override returns the home to the latest visit-derived state.
- Reps cannot silently replace manager overrides.
- The Toledo campaign hides score, tier, score breakdown, and score-driven prioritization.
- Aerial imagery, parcel polygons, roof-level precision, clustering, and realtime team updates remain later map-quality slices.
