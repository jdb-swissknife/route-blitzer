# DOE/NETL Energy Communities Map — Market Research Source

**Captured:** 2026-08-17  
**Source:** Erica T.  
**Use case:** Territory and commission-market research for home-service field sales

## Map

[DOE/NETL Energy Communities Map](https://arcgis.netl.doe.gov/portal/apps/experiencebuilder/experience/?id=a2ce47d4721a477a8701bd0e08495e1d)

## Initial observation to validate

Erica identified areas highlighted in **pink**—especially in **Ohio, Pennsylvania, and Virginia**—as energy communities where commission pay is *usually* higher.

Treat this as a **market-research hypothesis**, not a confirmed compensation rule. The map designation may affect program availability, incentives, territory attractiveness, installer economics, or lead quality, but commission rates must be verified against each installer/workspace’s approved compensation plan.

## Potential uses in the Field Sales OS

- Market and territory prioritization
- State/county energy-community filtering
- Installer-specific opportunity research
- Rebate/program availability overlays
- Rep territory planning
- Comparing lead quality and close rates by designation
- Future campaign notes and manager research links

## Validation questions

1. What official definition and data source does the map use for “energy community”?
2. Which map layer and color/category correspond to the pink areas?
3. Is the designation based on census tract, county, ZIP, utility territory, or another geography?
4. Which installer programs, federal incentives, or state incentives are connected to the designation?
5. Do installers actually pay higher commissions in these areas, or are commissions higher only for particular products/programs?
6. What are the effective dates and refresh cadence of the map data?
7. Can the designation be joined reliably to the platform’s address/parcel/ZIP/territory records?
8. What compliance language should reps use so the map is not presented as a guaranteed rebate or commission result?
9. Should the platform store the designation as a source-backed data point, a manager research tag, or both?
10. What sample OH, PA, and VA territories should be compared against installer compensation plans and actual close/installation outcomes?

## Product guardrails

- Do not calculate or display a commission amount from the map alone.
- Do not tell a homeowner that pink-map status guarantees rebate eligibility.
- Do not expose unverified “higher commission” claims in rep-facing scripts.
- Preserve the source URL, capture date, map-layer interpretation, and rule/version when the data is incorporated into the platform.
- Tie any future commission display to the installer’s approved compensation plan and effective date.

## Related project context

This source is relevant to the Toledo Solar Blitz and future OH/PA/VA territory research. The current Toledo implementation intentionally keeps neighborhood scoring hidden until targeting inputs are verified.