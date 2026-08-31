BEGIN;

ALTER TABLE media ADD COLUMN IF NOT EXISTS transcription_metadata JSONB;

CREATE TABLE IF NOT EXISTS knowledge_captures (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  origin_type TEXT NOT NULL DEFAULT 'standalone_recording',
  source_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  source_visit_id INTEGER REFERENCES home_visits(id) ON DELETE SET NULL,
  recording_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  source_kind TEXT NOT NULL DEFAULT 'unknown',
  privacy_state TEXT NOT NULL DEFAULT 'not_reviewed',
  privacy_findings JSONB,
  consent_state TEXT,
  target_corpus TEXT,
  original_url TEXT,
  original_storage_key TEXT,
  original_filename TEXT,
  original_mime_type TEXT,
  original_size_bytes INTEGER,
  raw_transcript TEXT,
  raw_transcript_hash TEXT,
  sanitized_transcript TEXT,
  structured_draft JSONB,
  edited_draft JSONB,
  approved_document JSONB,
  transcription_status TEXT NOT NULL DEFAULT 'recorded',
  analysis_status TEXT NOT NULL DEFAULT 'pending',
  approval_state TEXT NOT NULL DEFAULT 'draft',
  reviewer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewer_notes TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  supersedes_capture_id INTEGER,
  speko_metadata JSONB,
  analysis_model TEXT,
  media_hash TEXT,
  transfer_status TEXT NOT NULL DEFAULT 'none',
  mindvault_reference TEXT,
  last_error TEXT,
  source_state TEXT NOT NULL DEFAULT 'available',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT knowledge_capture_origin_check CHECK (origin_type IN ('standalone_recording', 'existing_route_blitzer_media')),
  CONSTRAINT knowledge_capture_state_check CHECK (transcription_status IN ('recorded','transcribing','transcribed','screening','blocked','drafting','draft_ready','in_review','approved','rejected','superseded','transcription_error','analysis_error','transfer_failed')),
  CONSTRAINT knowledge_capture_kind_check CHECK (source_kind IN ('training_explanation','field_coaching','company_policy','customer_conversation','customer_observation','unknown')),
  CONSTRAINT knowledge_capture_approval_check CHECK (approval_state IN ('draft','in_review','approved','rejected','superseded')),
  CONSTRAINT knowledge_capture_transfer_check CHECK (transfer_status IN ('none','queued','transferring','received','in_review','failed','dead_letter')),
  CONSTRAINT knowledge_capture_source_state_check CHECK (source_state IN ('available','deleted','withdrawn','unavailable','privacy_review_required','superseded')),
  CONSTRAINT knowledge_capture_origin_ref_check CHECK (
    (origin_type = 'standalone_recording' AND source_media_id IS NULL) OR
    (origin_type = 'existing_route_blitzer_media' AND source_media_id IS NOT NULL)
  )
);
ALTER TABLE knowledge_captures ADD COLUMN IF NOT EXISTS cleaned_transcript TEXT;
CREATE INDEX IF NOT EXISTS knowledge_captures_scope_idx ON knowledge_captures(workspace_id, team_id, created_at);
CREATE INDEX IF NOT EXISTS knowledge_captures_state_idx ON knowledge_captures(team_id, transcription_status, approval_state);
CREATE UNIQUE INDEX IF NOT EXISTS knowledge_captures_source_media_uq ON knowledge_captures(source_media_id) WHERE source_media_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS knowledge_capture_events (
  id SERIAL PRIMARY KEY,
  capture_id INTEGER NOT NULL REFERENCES knowledge_captures(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS knowledge_capture_events_capture_idx ON knowledge_capture_events(capture_id, created_at);

CREATE TABLE IF NOT EXISTS knowledge_transfer_outbox (
  id SERIAL PRIMARY KEY,
  capture_id INTEGER NOT NULL REFERENCES knowledge_captures(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'queued',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ,
  correlation_id TEXT NOT NULL,
  payload_hash TEXT,
  last_error TEXT,
  received_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT knowledge_transfer_status_check CHECK (status IN ('queued','transferring','received','in_review','failed','dead_letter')),
  CONSTRAINT knowledge_transfer_capture_uq UNIQUE(capture_id)
);
CREATE INDEX IF NOT EXISTS knowledge_transfer_outbox_status_idx ON knowledge_transfer_outbox(status, next_attempt_at);

COMMIT;
