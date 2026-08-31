# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## AI and media build decisions

The canonical decision for Erica's Speko-backed knowledge capture is:

`docs/decisions/2026-08-20-speko-router-erica-knowledge-capture.md`

Summary:

- Use the server-side Speko Router gateway, not the `$0.09/minute` Speko infrastructure plan, for prerecorded knowledge-capture uploads unless later measurements prove otherwise.
- Prefer `model=auto` with balanced routing, an English language hint, and a transcription price ceiling.
- Use routable `openai:gpt-5-mini` for structured knowledge-document drafts instead of `openai:gpt-5.6-luna`.
- Preserve original audio/transcripts and Speko route metadata.
- Do not add generated content to approved knowledge without Erica/human review.
- Keep Erica knowledge-capture analysis separate from Route Blitzer field-visit coaching analysis.

Read that decision before modifying `artifacts/api-server/src/lib/speko-transcription.ts`, media upload processing, or Erica knowledge ingestion.

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
