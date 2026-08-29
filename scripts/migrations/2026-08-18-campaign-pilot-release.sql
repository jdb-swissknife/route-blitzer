-- S34: manager-only, auditable pilot-release transition.
BEGIN;

CREATE TABLE IF NOT EXISTS blitz_campaign_release_events (
  id serial PRIMARY KEY,
  blitz_campaign_id integer NOT NULL REFERENCES blitz_campaigns(id) ON DELETE CASCADE,
  actor_user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_team_membership_id integer NOT NULL,
  transition text NOT NULL,
  reason text NOT NULL,
  acknowledgement jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS blitz_campaign_release_events_campaign_idx
  ON blitz_campaign_release_events (blitz_campaign_id, created_at);
CREATE INDEX IF NOT EXISTS blitz_campaign_release_events_actor_idx
  ON blitz_campaign_release_events (actor_user_id, created_at);

COMMIT;