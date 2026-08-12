-- Slice: preserve appointment setter/closer attribution and assignment history.
BEGIN;

CREATE TABLE IF NOT EXISTS appointment_assignment_events (
    id                  serial PRIMARY KEY,
    appointment_id      integer NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    from_closer_user_id integer REFERENCES users(id) ON DELETE SET NULL,
    to_closer_user_id   integer REFERENCES users(id) ON DELETE SET NULL,
    changed_by_user_id  integer REFERENCES users(id) ON DELETE SET NULL,
    reason              text,
    created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointment_assignment_events_appointment_idx
  ON appointment_assignment_events (appointment_id, created_at);
CREATE INDEX IF NOT EXISTS appointment_assignment_events_actor_idx
  ON appointment_assignment_events (changed_by_user_id);

CREATE TABLE IF NOT EXISTS deals (
    id                         serial PRIMARY KEY,
    home_id                    integer REFERENCES homes(id) ON DELETE SET NULL,
    originating_visit_id       integer,
    originating_appointment_id integer NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
    status                     text NOT NULL DEFAULT 'closed_won',
    gross_value_cents          bigint NOT NULL DEFAULT 0,
    currency                   text NOT NULL DEFAULT 'USD',
    closed_at                  timestamptz NOT NULL DEFAULT now(),
    created_at                 timestamptz NOT NULL DEFAULT now(),
    updated_at                 timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deals_home_idx ON deals (home_id);
CREATE INDEX IF NOT EXISTS deals_status_idx ON deals (status);

CREATE TABLE IF NOT EXISTS deal_participants (
    id          serial PRIMARY KEY,
    deal_id     integer NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    user_id     integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role        text NOT NULL,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    ended_at    timestamptz,
    source      text NOT NULL DEFAULT 'system',
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (deal_id, user_id, role)
);
CREATE INDEX IF NOT EXISTS deal_participants_deal_idx ON deal_participants (deal_id, role);
CREATE INDEX IF NOT EXISTS deal_participants_user_idx ON deal_participants (user_id, role);

COMMIT;