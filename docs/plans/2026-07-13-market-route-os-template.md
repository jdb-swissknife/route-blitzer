# Market Route OS Template Foundation Implementation Plan

> **For Hermes:** Implement this as a small foundation PR from `main`. Do not deploy automatically. The goal is a reusable template seam, not a full city clone.

**Goal:** Turn Route Blitzer into the seed of a reusable Market Route OS template by centralizing market/team/product metadata and documenting the repeatable clone workflow.

**Architecture:** Add a shared `@workspace/market-config` package that exports typed market metadata, source-veracity labels, and the default Route Erica/Atlanta config. Wire the first high-visibility API/frontend seams to this config, and add template docs plus a scaffold command for future markets.

**Tech Stack:** pnpm workspace, TypeScript, React/Vite frontend, Express/esbuild API server, GitHub PR workflow.

---

## Current context

- Repo is clean on `main`.
- Production now runs from `main` after PR #13.
- Route Blitzer still has Atlanta/Erica/HVAC constants in frontend, API prompts, geocoding user-agent strings, and scripts.
- This first PR should avoid risky schema/data changes.

## Scope for this PR

1. Create `lib/market-config` workspace package.
2. Define a typed `MarketConfig` with:
   - app identity
   - team/customer identity
   - public URLs
   - geography
   - vertical/scoring labels
   - source-veracity vocabulary
   - feature flags
   - clone/deployment defaults
3. Wire frontend branding and ZIP filters to config.
4. Wire API LLM/geocode strings to config.
5. Add a market-template implementation guide.
6. Add a scaffold script that creates docs/data folders for a new market slug without inventing data.
7. Verify API and frontend builds.
8. Open PR to `main`.

## Explicit non-goals for this PR

- No new production deployment.
- No data migration.
- No replacement of Atlanta/DeKalb/Gwinnett data pipeline yet.
- No attempt to make every hardcoded phrase configurable in one pass.
- No fake placeholder market data.

## Files likely to change

Create:

- `lib/market-config/package.json`
- `lib/market-config/src/index.ts`
- `docs/templates/market-route-os-template.md`
- `scripts/src/create-market-scaffold.ts`

Modify:

- `artifacts/api-server/package.json`
- `artifacts/sales-outreach/package.json`
- `scripts/package.json`
- `artifacts/api-server/src/lib/llm-coaching.ts`
- `artifacts/api-server/src/lib/llm-handoff.ts`
- `artifacts/api-server/src/lib/geocode.ts`
- `artifacts/api-server/src/routes/geocode.ts`
- `artifacts/sales-outreach/src/components/layout.tsx`
- `artifacts/sales-outreach/src/components/auth-page.tsx`
- `artifacts/sales-outreach/src/pages/login.tsx`
- `artifacts/sales-outreach/src/pages/invite.tsx`
- `artifacts/sales-outreach/src/pages/change-password.tsx`
- `artifacts/sales-outreach/src/pages/territory.tsx`

## Verification

Run:

```bash
pnpm --filter api-server run build
pnpm --filter sales-outreach run build
pnpm --filter @workspace/scripts run market:scaffold -- --slug test-market --name "Test Market" --city "Test City" --state TS --vertical hvac --dry-run
```

Expected:

- API build passes.
- Frontend build passes.
- Scaffold dry-run prints planned folder/doc paths and creates nothing.

## Risk notes

- Workspace package imports must bundle cleanly in both Node/esbuild and Vite.
- Keep all generated scaffold data as documentation/folders only. Do not seed fake neighborhoods.
- If install rewrites lockfile, inspect and keep only intentional workspace dependency changes.
