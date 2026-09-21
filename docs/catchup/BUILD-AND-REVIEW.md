# Pulsia Field catch-up — preservation, not pilot activation

Source origin: local Georgia revision `fbeebabef912b816642f024c4bfff94c0609f53a`, reconciled onto canonical GitHub main `51342f9b8d2dec5a90fa672b2886737e36250f27`. The original local branch/history is retained; its unscreened historical commits are not imported into this publication branch. The source delta is preserved with file-level provenance.

## Scope

- Connected-staging boundaries and handoff source.
- GPS-first mobile capture, confirmed door pins, consented audio and saved field work.
- Guarded Georgia setup/invitations and preserved manager/rep boundaries.
- Satellite default, Street toggle and fresh locate without logging a door.
- Solar-first campaigns with full existing HVAC logging; honest unscored defaults.
- Pilot operational source and tests, not live configuration, invitations, recovery keys, database records, media or deployment artifacts.

## Build modes

The snapshot had changed the default build to connected-index while package start still expected index.mjs. Reconciliation preserves the standard default and makes alternative modes explicit:

    pnpm --filter @workspace/api-server run build
    # produces dist/index.mjs for the existing start command

    PULSIA_BUILD_CONNECTED=true pnpm --filter @workspace/api-server run build
    # produces dist/connected-index.mjs

    PULSIA_BUILD_PILOT=true pnpm --filter @workspace/api-server run build
    # produces dist/pilot-index.mjs and dist/georgia-bootstrap-cli.mjs

Each build replaces its own dist directory. These commands build code only; do not launch a runtime or bootstrap an environment without its separate authorization.

## Verification

    pnpm run typecheck
    pnpm --filter @workspace/sales-outreach run build
    python3 scripts/pilot/verify.py --evidence /your/private/evidence

The last command requires root/runuser, PostgreSQL 16 and installed dependencies, and creates a fresh local Unix-socket cluster. It runs bootstrap/capture/policy/GPS/zone/isolation checks and removes its own cluster. No existing pilot database is used. Named roster values are synthetic fixtures, not account-acceptance evidence.

## Review boundaries

No deployment, account reset, invite send, setup-window extension, WRITE-PAUSED removal, provider activation, customer messaging, backup mutation or physical-phone acceptance was performed in this catch-up. Historical operational docs describe prior actions, not new instructions to replay. Existing backup timeout reliability and physical-device/enrollment/recovery custody follow-ups remain open.

See the consolidated platform status report:
https://github.com/jdb-swissknife/field-sales-os/blob/catchup/pulsia-platform-20260921/docs/catchup/2026-09-21-status.md
