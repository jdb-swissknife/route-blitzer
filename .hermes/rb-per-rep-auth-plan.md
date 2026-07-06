# Route Blitzer — Per-Rep Auth Upgrade

Replaces shared-password auth with real per-user accounts. Same login form for
everyone; role drives post-login UI, not the sign-in page. Every knock gets
attributed to a real user.

## Decisions locked

- Login identifier: first name + last name ("Bob Smith"). On collision, append
  a numeric suffix ("Bob Smith 2", "Bob Smith 3", ...). The resolved identifier
  is shown to the manager at invite time so they can confirm before sending.
- Invite: manager enters first name, last name, role. Backend generates a
  6-character short code (e.g. "K7M3PX") AND a long random URL token. Either
  works. Code/token expires after 7 days OR on first use, whichever first.
- Everyone seeded with `must_reset_password=true` — including the first
  manager (you). No special-case owner.
- Two managers max, enforced at invite time. If two already exist, the
  invite endpoint returns 409 with a clear message.

## Database

New table `users`:

```
id              serial primary key
username        text unique not null     -- "Bob Smith", "Bob Smith 2"
first_name      text not null
last_name       text not null
role            text not null            -- 'manager' | 'rep'
password_hash   text                     -- scrypt:..., null until invite redeemed
must_reset      boolean not null default true
created_at      timestamptz default now()
last_login_at   timestamptz
deactivated_at  timestamptz              -- soft delete, keeps visit history intact
```

New table `invites`:

```
id              serial primary key
token           text unique not null     -- 32-byte random, used in URL
short_code      text unique not null     -- 6 chars, used verbally
first_name      text not null
last_name       text not null
role            text not null
created_by      integer references users(id)
expires_at      timestamptz not null
redeemed_at     timestamptz              -- null until used
redeemed_by     integer references users(id)
```

New columns on `home_visits`, `home_tasks`, `homes` (denormalized for display,
kept in sync with the auth source of truth):

- `rep_user_id` integer references users(id)  -- the new attribution column
- Existing `rep_name` text column stays as-is, populated from
  `users.username` on insert. Existing rows backfilled from current state.

`rep_user_id` is nullable so existing visits without a known user still work.
Reps see only visits where `rep_user_id = req.userId`. Managers see all.

## API surface

Replace current auth-local.ts and the local-auth middleware internals. Keep
the same cookie name (`rb_session`) so existing client code keeps working
throughout the transition. New shape:

POST /api/auth/login
  body: { username, password }
  - looks up user by username, verifies password_hash
  - rejects if user.deactivated_at is set
  - sets session cookie, payload { userId, role, mustReset }
  - returns { userId, username, role, mustReset }

POST /api/auth/logout                -- unchanged shape
GET  /api/auth/me                    -- unchanged shape, adds mustReset

POST /api/auth/change-password       -- NEW
  body: { currentPassword, newPassword }
  - requires auth
  - if mustReset, currentPassword can be omitted (user is redeeming invite)
  - updates users.password_hash, clears must_reset, re-signs session

GET  /api/auth/invite/:tokenOrCode   -- NEW (public)
  - returns { firstName, lastName, role } if valid and not expired
  - 404 if invalid/expired/redeemed
  - used by /invite/:tokenOrCode frontend page to show "Welcome, Bob Smith"

POST /api/auth/redeem                -- NEW (public)
  body: { tokenOrCode, password }
  - validates invite, hashes password, creates user with must_reset=false
  - marks invite.redeemed_at + redeemed_by
  - issues session, returns same shape as /login

POST /api/manager/invites            -- NEW (manager only)
  body: { firstName, lastName, role }
  - enforces 2-manager cap for role='manager'
  - computes username with collision suffix
  - creates invite row
  - returns { inviteId, username, shortCode, token, expiresAt }

GET  /api/manager/users              -- NEW (manager only)
  - returns list of users (id, username, firstName, lastName, role,
    mustReset, lastLoginAt, deactivatedAt)

PATCH /api/manager/users/:id         -- NEW (manager only)
  body: { firstName?, lastName?, role?, deactivated? }
  - deactivation sets deactivated_at, blocks login
  - role change enforces 2-manager cap

DELETE /api/manager/users/:id        -- NEW (manager only)
  - soft delete (sets deactivated_at)

POST /api/manager/invites/:id/resend -- NEW (manager only)
  - extends expires_at by 7 days, generates new short_code

## Frontend

New page: /invite/:tokenOrCode
  - calls GET /api/auth/invite/:tokenOrCode
  - shows "Welcome, Bob Smith. Set your password to continue."
  - password field + confirm field
  - submits to POST /api/auth/redeem
  - on success, redirect to /

Login page changes:
  - "name" field → "username" field with placeholder "First Last"
  - remove the helper text about rep name requirement
  - error states updated (no more "Display name required")
  - if /me returns mustReset=true, redirect to /change-password

New page: /change-password
  - if mustReset=true (invite redemption or first-login flow), no current
    password required
  - else require current password
  - on success, refresh session and redirect to /

Manager dashboard additions:
  - "Team" tab/section listing all users with status (active/pending invite,
    must reset, last login, deactivated)
  - "Invite rep" button opens modal with firstName, lastName, role
  - Modal shows resolved username + short code + copyable URL after creation
  - "Resend invite" button on pending rows
  - "Deactivate" button on active rows (with confirm)
  - Deactivated users greyed out in rep filter dropdowns

## Migration

1. Run drizzle-kit push to create users + invites tables and add rep_user_id
   column. (Existing rows: rep_user_id stays NULL, rep_name unchanged.)
2. Seed: create a first manager user for John (must_reset=true), create a
   second placeholder manager slot invitation if you want, or leave empty.
   Migration script lives at lib/db/src/seed-users.ts.
3. Old env vars MANAGER_PASSWORD_HASH and REP_PASSWORD_HASH removed from .env
   after the seed runs. SESSION_SECRET stays (signing key).
4. Once seed runs and you (John) have redeemed the manager invite, the old
   shared-password verifyPassword() path is deleted.

## Files touched

API server (lib/db):
- lib/db/src/schema/users.ts                    NEW
- lib/db/src/schema/invites.ts                  NEW
- lib/db/src/schema/home-visits.ts              +repUserId column
- lib/db/src/schema/homes.ts                    +lastRepUserId column
- lib/db/src/schema/index.ts                    export new tables
- lib/db/src/seed-users.ts                      NEW (seed first manager)

API server (artifacts/api-server):
- src/middlewares/local-auth.ts                 REWRITE (user lookup, not role-keyed env)
- src/routes/auth-local.ts                      REWRITE
- src/routes/manager.ts                         +invites +users endpoints
- src/lib/home-state.ts                         update repName population to use username
- src/routes/home-visits.ts                     scope by rep_user_id
- src/routes/home-tasks.ts                      scope by rep_user_id
- src/routes/coach.ts                           scope by rep_user_id

Frontend (artifacts/sales-outreach):
- src/pages/login.tsx                           username field, mustReset redirect
- src/pages/invite.tsx                          NEW
- src/pages/change-password.tsx                 NEW
- src/pages/manager.tsx                         +Team section + invite modal
- src/lib/use-session.ts                        add mustReset, change-password helper
- src/lib/api.ts                                +invite +user endpoints
- src/App.tsx                                   add /invite/:tokenOrCode + /change-password routes

## Rollout

1. Land code, build frontend bundle, restart supervisor.
2. Run seed-users.ts to create John's manager account.
3. Frontend now exposes /login (username + password) and /invite/:tokenOrCode.
4. You (John) redeem the manager invite from the URL the seed prints,
   set your real password.
5. From the manager dashboard, invite your second manager and the reps.
6. Once everyone is in, the shared-password path is removed.

## Open follow-ups (after this lands)

- Rate-limit POST /api/auth/login (express-rate-limit, ~5/min/IP).
- Audit log table for sensitive actions (deactivate, role change).
- Per-user session list ("sign out other devices") — out of scope for now.
- Email invites via SMTP — out of scope, manager copies link/code.