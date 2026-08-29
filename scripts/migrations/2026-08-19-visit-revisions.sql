BEGIN;

CREATE TABLE IF NOT EXISTS visit_revisions (
  id serial PRIMARY KEY,
  home_visit_id integer NOT NULL REFERENCES home_visits(id) ON DELETE CASCADE,
  revised_by_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  revised_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  previous_values jsonb NOT NULL,
  changed_fields jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS visit_revisions_home_visit_idx
  ON visit_revisions(home_visit_id, revised_at DESC);

COMMIT;
