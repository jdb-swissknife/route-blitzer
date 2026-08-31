# Market Route OS Template

Market Route OS is the reusable version of Route Blitzer: a field-sales operating system for territory planning, daily routes, visit logging, appointment handoff, job tracking, and coaching.

## Clone rule

Start from `main`. Do not branch from old Route Erica feature branches.

## What must be configured per market

- Customer/team name
- City/state/counties/ZIPs
- Vertical and sales motion
- Public hostname/API URL
- Database name, port, supervisor name, log path
- Verified data sources
- Scoring model and source labels

## Data veracity rule

Do not invent production territory data. Every scoring factor must be labeled as one of:

- Parcel verified
- Public record verified
- Tract estimate
- Proxy
- Door-confirmed
- Unavailable
- Development-only

Unavailable fields stay null. Development-only placeholders must not affect production score.

## New market setup checklist

1. Create a market scaffold:

```bash
pnpm --filter @workspace/scripts run market:scaffold -- \
  --slug <market-slug> \
  --name "<Customer or Team Name>" \
  --city "<City>" \
  --state <ST> \
  --vertical <hvac|roofing|solar|pest|security|home_services|field_sales|other>
```

2. Fill out the generated data audit before writing scoring code.
3. Add/parameterize parcel, ACS, permit, and vertical-specific data adapters.
4. Seed a separate database for the new market.
5. Verify manager/rep auth, zone assignment, route generation, visit logging, calendar/jobs, coaching, and public bundle.

## Current default market

The default config remains Route Erica / Atlanta HVAC. It lives in `@workspace/market-config` and is intentionally treated as the first tenant/template instance, not as hardcoded product logic.
