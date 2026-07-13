-- Route Blitzer: Appointment Calendar & Availability tables
-- Phases 1-3 of the team calendar scheduling plan.
-- Run manually (avoids drizzle-kit interactive prompts on schema drift).

BEGIN;

-- appointments ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS appointments (
    id                  serial PRIMARY KEY,
    home_visit_id       integer REFERENCES home_visits(id) ON DELETE SET NULL,
    home_id             integer REFERENCES homes(id) ON DELETE SET NULL,
    closer_user_id      integer REFERENCES users(id) ON DELETE SET NULL,
    scheduled_at        timestamptz NOT NULL,
    duration_minutes    integer NOT NULL DEFAULT 90,
    status              text NOT NULL DEFAULT 'scheduled',
    location_address    text,
    notes               text,
    created_by_user_id  integer NOT NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointments_closer_user_id_idx ON appointments (closer_user_id);
CREATE INDEX IF NOT EXISTS appointments_scheduled_at_idx   ON appointments (scheduled_at);
CREATE INDEX IF NOT EXISTS appointments_status_idx         ON appointments (status);
CREATE INDEX IF NOT EXISTS appointments_home_visit_id_idx  ON appointments (home_visit_id);

-- rep_availability (weekly defaults) -----------------------------------------
CREATE TABLE IF NOT EXISTS rep_availability (
    id           serial PRIMARY KEY,
    user_id      integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_of_week  integer NOT NULL,
    "window"    text NOT NULL,
    UNIQUE (user_id, day_of_week, "window")
);
CREATE INDEX IF NOT EXISTS rep_availability_user_id_idx ON rep_availability (user_id);

-- rep_unavailability (specific date/time blocks) -----------------------------
CREATE TABLE IF NOT EXISTS rep_unavailability (
    id        serial PRIMARY KEY,
    user_id   integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_at  timestamptz NOT NULL,
    end_at    timestamptz NOT NULL,
    reason    text
);
CREATE INDEX IF NOT EXISTS rep_unavailability_user_id_idx   ON rep_unavailability (user_id);
CREATE INDEX IF NOT EXISTS rep_unavailability_start_at_idx  ON rep_unavailability (start_at);

COMMIT;
