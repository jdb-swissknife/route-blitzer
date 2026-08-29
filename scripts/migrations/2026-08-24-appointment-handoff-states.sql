ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS handoff_acceptance_state text,
  ADD COLUMN IF NOT EXISTS handoff_preparation_state text;

ALTER TABLE route_plans
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$ BEGIN
  ALTER TABLE appointments ADD CONSTRAINT appointments_handoff_acceptance_ck
    CHECK (handoff_acceptance_state IS NULL OR handoff_acceptance_state IN ('unassigned', 'assigned_unconfirmed', 'pending', 'accepted', 'declined'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE appointments ADD CONSTRAINT appointments_handoff_preparation_ck
    CHECK (handoff_preparation_state IS NULL OR handoff_preparation_state IN ('unavailable', 'pending', 'incomplete', 'complete'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
