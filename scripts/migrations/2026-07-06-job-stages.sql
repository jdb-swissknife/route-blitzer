-- Part 2: Job Stages
-- A "job" is the lifecycle of a closed-won appointment through site survey
-- and installation. Each stage is a scheduled event the owning closer attends.
-- closed_won auto-creates site_survey; site_survey completion auto-creates
-- installation. Same rep owns every stage.

BEGIN;

CREATE TABLE IF NOT EXISTS job_stages (
  id              SERIAL PRIMARY KEY,
  appointment_id  INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  home_id         INTEGER REFERENCES homes(id) ON DELETE SET NULL,
  stage_type      TEXT NOT NULL,                       -- 'site_survey' | 'installation'
  status          TEXT NOT NULL DEFAULT 'scheduled',   -- 'scheduled' | 'completed' | 'cancelled'
  scheduled_at    TIMESTAMPTZ NOT NULL,
  completed_at    TIMESTAMPTZ,
  owner_user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE SET NULL,
  notes           TEXT,
  outcome         TEXT,                                -- installation: 'installed' | 'failed' | 'delayed'
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS job_stages_appointment_id_idx ON job_stages(appointment_id);
CREATE INDEX IF NOT EXISTS job_stages_owner_user_id_idx  ON job_stages(owner_user_id);
CREATE INDEX IF NOT EXISTS job_stages_status_idx         ON job_stages(status);
CREATE INDEX IF NOT EXISTS job_stages_stage_type_idx     ON job_stages(stage_type);

COMMIT;
