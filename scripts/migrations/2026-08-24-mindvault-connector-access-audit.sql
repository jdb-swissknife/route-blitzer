-- S50 remediation: minimized durable audit trail for approved connector reads.
BEGIN;

CREATE TABLE IF NOT EXISTS mindvault_connector_access_events (
  id serial PRIMARY KEY,
  integration_id text NOT NULL,
  workspace_id integer NOT NULL,
  team_id integer NOT NULL,
  member_refs jsonb NOT NULL,
  endpoint text NOT NULL,
  scope text NOT NULL,
  request_id text NOT NULL,
  result_class text NOT NULL CHECK (result_class IN ('success', 'client_error', 'server_error')),
  status_code integer NOT NULL CHECK (status_code >= 100 AND status_code <= 599),
  response_bytes integer,
  duration_ms integer NOT NULL CHECK (duration_ms >= 0),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mindvault_connector_access_events_integration_idx
  ON mindvault_connector_access_events (integration_id, occurred_at);
CREATE INDEX IF NOT EXISTS mindvault_connector_access_events_request_idx
  ON mindvault_connector_access_events (request_id);

COMMIT;