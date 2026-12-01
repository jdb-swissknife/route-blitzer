-- Separate Field-owned projection; no RepCard intake schema or backfill changes.
CREATE TABLE IF NOT EXISTS field_calendar_imports (
 repcard_id integer PRIMARY KEY,
 appointment_id integer REFERENCES appointments(id) ON DELETE SET NULL,
 team_id integer REFERENCES teams(id) ON DELETE SET NULL,
 setter_user_id integer REFERENCES users(id) ON DELETE SET NULL,
 closer_user_id integer REFERENCES users(id) ON DELETE SET NULL,
 calendar_id integer NOT NULL, kind text NOT NULL,
 payload jsonb NOT NULL, fingerprint text NOT NULL, timezone text NOT NULL,
 flags jsonb NOT NULL DEFAULT '[]'::jsonb,
 locally_booked boolean NOT NULL DEFAULT false,
 missing_polls integer NOT NULL DEFAULT 0, needs_review boolean NOT NULL DEFAULT false,
 provider_updated_at timestamptz, last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS field_calendar_poll_state (id text PRIMARY KEY, state jsonb NOT NULL);
