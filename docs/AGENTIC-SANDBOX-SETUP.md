# Route Blitzer — Agentic Sandbox Setup

Private mirror of `jdb-swissknife/route-blitzer` used as an agent sandbox.
GitHub does not allow a user to fork their own repo, so this repo is a
push-mirror: all 19 branches are identical to the parent. Treat `main` here
as read-only-ish; do agent experiments on feature branches and open PRs
against this repo's own `main`.

## 1. Machine prerequisites

- git
- GitHub CLI (`gh`) authenticated with an account that has been granted
  access to this private repo (collaborator invite). SSH keys not required;
  HTTPS + `gh` credential helper works.
- Node.js 24.x (reference box runs v24.17.0)
- pnpm 9.x (reference box runs 9.15.4). The repo **enforces pnpm** — the
  preinstall script fails if you use npm or yarn.
- PostgreSQL 15+ running locally (or a reachable DATABASE_URL) for schema
  push + seed.

## 2. Clone and install

```bash
gh repo clone jdb-swissknife/route-blitzer-agentic route-blitzer
cd route-blitzer
pnpm install
```

## 3. Environment

Copy `.env.example` to `.env` and fill in what you need. Most integrations
are optional; the minimal set to boot the API server locally:

| Variable | Needed for | Minimal value |
|---|---|---|
| `DATABASE_URL` | API server, tests | local Postgres, e.g. `postgres://user:pass@localhost:5432/route_blitzer` |
| `SESSION_SECRET` | local auth session cookies | `openssl rand -hex 32` |
| `PORT` | API server | `8080` |
| `VITE_API_URL` | frontend dev server | `http://localhost:8080` |
| `HERMES_BASE_URL` | agent API base | `http://localhost:8080` |

Everything else (R2 object storage, Speko voice transcription, Clerk,
MindVault connector JSON) can be left at defaults / blank — the app degrades
gracefully (voice uploads stay playable, analysis marked unavailable).

DB init:

```bash
pnpm --filter @rb/db push       # drizzle-kit push
pnpm --filter @rb/db run seed   # first user + demo data
```

(#rb/db is the workspace alias; if the filter does not resolve, run from
`lib/db/`: `pnpm push` and `pnpm seed`.)

## 4. Run / verify

```bash
pnpm run typecheck                      # repo-wide TS check — the CI gate
pnpm --filter ./artifacts/api-server run dev    # API on :8080
pnpm --filter ./artifacts/sales-outreach run dev # Vite frontend
```

`pnpm --filter ./artifacts/api-server run test` runs the Node test suite
(`tsx --test tests/*.test.ts`, NODE_ENV=test). Repo convention from session
logs: the suite must be fully green before a PR is considered done.

## 5. Agent workflow conventions (from the parent repo)

- Work on `feat/<slug>` or `chore/<slug>` branches off `main`.
- Open PRs against this repo's own `main`. Do not push to the parent repo.
- `pnpm run typecheck` green + test suite green = PR-ready.
- Commit style: conventional commits (`feat:`, `fix:`, `chore:`, `docs:`),
  often with session tags like (S68).
- Daily Route surface is currently frozen-by-default on main (merged PR #1
  in parent history); closed Daily Route PRs #3–#6 preserve prior art if
  the agent needs context.
- `docs/research/` and `docs/training/` are intentionally untracked local
  directories in the parent — do not commit them here either.

## 6. Pushing from this sandbox

If `gh auth login` was done with HTTPS, plain `git push` works once the
credential helper is configured:

```bash
gh auth setup-git
```

Run once per machine. After that, normal `git push origin <branch>` works.
