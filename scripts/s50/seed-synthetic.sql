\set ON_ERROR_STOP on

DO $$
BEGIN
  IF current_database() !~ '^s50_route_blitzer_e2e_[0-9]{8}_[0-9]{6}_[0-9]+$' THEN
    RAISE EXCEPTION 'S50 seed is restricted to a uniquely named disposable database';
  END IF;
END $$;

BEGIN;

INSERT INTO workspaces (name, slug, vertical_label, country_code, state_code, timezone, created_at, updated_at)
VALUES ('S50 Synthetic Workspace', 's50-synthetic-workspace', 'Synthetic field acceptance', 'US', 'ZZ', 'UTC', '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z')
RETURNING id AS workspace_id \gset

INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset, created_at)
VALUES
  ('s50-manager', 'Synthetic', 'Manager', 'manager', NULL, true, '2026-08-01T00:00:00Z'),
  ('s50-setter', 'Synthetic', 'Setter', 'rep', NULL, true, '2026-08-01T00:00:00Z'),
  ('s50-closer', 'Synthetic', 'Closer', 'rep', NULL, true, '2026-08-01T00:00:00Z'),
  ('s50-paused', 'Synthetic', 'Paused', 'rep', NULL, true, '2026-08-01T00:00:00Z');

SELECT id AS manager_user_id FROM users WHERE username = 's50-manager' \gset
SELECT id AS setter_user_id FROM users WHERE username = 's50-setter' \gset
SELECT id AS closer_user_id FROM users WHERE username = 's50-closer' \gset
SELECT id AS paused_user_id FROM users WHERE username = 's50-paused' \gset

INSERT INTO teams (workspace_id, name, slug, leader_user_id, status, created_at, updated_at)
VALUES (:workspace_id, 'S50 Synthetic Team', 's50-synthetic-team', :manager_user_id, 'active', '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z')
RETURNING id AS team_id \gset

INSERT INTO team_memberships (team_id, user_id, role, status, hired_at, status_changed_at, paused_at, created_at, updated_at)
VALUES
  (:team_id, :manager_user_id, 'manager', 'active', '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z', NULL, '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z'),
  (:team_id, :setter_user_id, 'rep', 'active', '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z', NULL, '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z'),
  (:team_id, :closer_user_id, 'rep', 'active', '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z', NULL, '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z'),
  (:team_id, :paused_user_id, 'rep', 'paused', '2026-08-01T00:00:00Z', '2026-08-09T00:00:00Z', '2026-08-09T00:00:00Z', '2026-08-01T00:00:00Z', '2026-08-09T00:00:00Z');

SELECT id AS manager_membership_id FROM team_memberships WHERE team_id = :team_id AND user_id = :manager_user_id \gset
SELECT id AS setter_membership_id FROM team_memberships WHERE team_id = :team_id AND user_id = :setter_user_id \gset
SELECT id AS closer_membership_id FROM team_memberships WHERE team_id = :team_id AND user_id = :closer_user_id \gset
SELECT id AS paused_membership_id FROM team_memberships WHERE team_id = :team_id AND user_id = :paused_user_id \gset

INSERT INTO neighborhoods (name, city, zip, county, knock_score, score_tier, notes, created_at, updated_at)
VALUES ('S50 Synthetic Region', 'Synthetic City', '00000', 'Synthetic County', 0, 'skip', NULL, '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z')
RETURNING id AS neighborhood_id \gset

INSERT INTO products (code, name, category, status, metadata, created_at, updated_at)
VALUES ('s50-synthetic-service', 'S50 Synthetic Service', 'home_services', 'active', '{"synthetic":true}', '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z')
RETURNING id AS product_id \gset

INSERT INTO blitz_campaigns (workspace_id, team_id, market_slug, name, slug, objective, status, timezone, start_date, end_date, target_doors_per_rep_day, settings, created_by_user_id, activated_at, created_at, updated_at)
VALUES (
  :workspace_id, :team_id, 's50-synthetic-market', 'S50 Synthetic Operational Analysis', 's50-synthetic-operational-analysis',
  'Disposable synthetic connector and operational-analysis acceptance only', 'active', 'UTC', '2026-08-02', '2026-08-21', 10,
  '{"pilotMode":true,"hideScores":true,"routeOrdering":"neutral","targetingMode":"unscored_neutral","marketCity":"Synthetic City","marketStateCode":"ZZ","plannedUnits":100,"workableDates":["2026-08-10","2026-08-11","2026-08-12","2026-08-13","2026-08-14","2026-08-17","2026-08-18","2026-08-19","2026-08-20","2026-08-21"]}',
  :manager_user_id, '2026-08-02T00:00:00Z', '2026-08-01T00:00:00Z', '2026-08-17T22:00:00Z'
)
RETURNING id AS campaign_id \gset

INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status, joined_at)
VALUES
  (:campaign_id, :setter_membership_id, 'rep', 'selected', '2026-08-02T00:00:00Z'),
  (:campaign_id, :closer_membership_id, 'rep', 'selected', '2026-08-02T00:00:00Z'),
  (:campaign_id, :paused_membership_id, 'rep', 'selected', '2026-08-02T00:00:00Z');

INSERT INTO blitz_campaign_products (blitz_campaign_id, product_id, role, weight, created_at, updated_at)
VALUES (:campaign_id, :product_id, 'targeting', 100, '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z');
INSERT INTO blitz_campaign_regions (blitz_campaign_id, region_type, region_value, state_code, country_code, created_at)
VALUES (:campaign_id, 'zip', '00000', 'ZZ', 'US', '2026-08-01T00:00:00Z');
INSERT INTO blitz_campaign_targets (blitz_campaign_id, neighborhood_id, status, combined_score, score_tier, source_readiness, included_at, updated_at)
VALUES (:campaign_id, :neighborhood_id, 'selected', NULL, NULL, '{"territorySourceState":"synthetic"}', '2026-08-01T00:00:00Z', '2026-08-17T21:00:00Z')
RETURNING id AS target_id \gset

INSERT INTO route_plans (rep_name, route_date, status, total_doors, estimated_time_min, blitz_campaign_id, team_membership_id, rep_user_id, created_at, updated_at)
VALUES ('Synthetic Setter', '2026-08-17', 'completed', 11, 120, :campaign_id, :setter_membership_id, :setter_user_id, '2026-08-17T08:00:00Z', '2026-08-17T08:00:00Z')
RETURNING id AS route_id \gset
INSERT INTO route_plan_neighborhoods (route_plan_id, neighborhood_id, blitz_campaign_target_id, stop_order, estimated_knocks)
VALUES (:route_id, :neighborhood_id, :target_id, 0, 11);

-- Equal-length comparison window: 5 doors, 4 conversations, 2 booked, 2 completed outcomes, 1 closed won, 100000 cents.
INSERT INTO home_visits (neighborhood_id, rep_name, rep_user_id, blitz_campaign_id, client_request_id, visited_at, outcome, notes)
VALUES
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-comp-1', '2026-08-04T10:00:00Z', 'not_home', NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-comp-2', '2026-08-05T10:00:00Z', 'callback', NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-comp-3', '2026-08-06T10:00:00Z', 'book', NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-comp-4', '2026-08-07T10:00:00Z', 'not_interested', NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-comp-5', '2026-08-08T10:00:00Z', 'book', NULL);

-- Current window: 11 doors, 7 conversations, 6 booked.
INSERT INTO home_visits (neighborhood_id, rep_name, rep_user_id, blitz_campaign_id, client_request_id, visited_at, outcome, next_action_date, notes)
VALUES
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-1', '2026-08-11T09:00:00Z', 'not_home', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-2', '2026-08-11T10:00:00Z', 'not_home', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-3', '2026-08-12T09:00:00Z', 'not_home', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-4', '2026-08-12T10:00:00Z', 'not_home', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-5', '2026-08-13T09:00:00Z', 'callback', '2026-08-14T09:00:00Z', NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-6', '2026-08-13T10:00:00Z', 'not_interested', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-7', '2026-08-14T09:00:00Z', 'book', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-8', '2026-08-14T10:00:00Z', 'book', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-9', '2026-08-15T09:00:00Z', 'book', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-10', '2026-08-16T09:00:00Z', 'book', NULL, NULL),
  (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-11', '2026-08-16T10:00:00Z', 'book', NULL, NULL);

-- A corrected current visit: current row is authoritative; revision history preserves replacement identity.
SELECT id AS revised_visit_id FROM home_visits WHERE client_request_id = 's50-current-5' \gset
INSERT INTO visit_revisions (home_visit_id, revised_by_user_id, revised_at, reason, previous_values, changed_fields)
VALUES (:revised_visit_id, :setter_user_id, '2026-08-17T09:00:00Z', 'Synthetic correction acceptance', '{"outcome":"not_home"}', '{"outcome":"callback"}');

SELECT id AS comp_book_1 FROM home_visits WHERE client_request_id = 's50-comp-3' \gset
SELECT id AS comp_book_2 FROM home_visits WHERE client_request_id = 's50-comp-5' \gset
SELECT id AS cur_book_1 FROM home_visits WHERE client_request_id = 's50-current-7' \gset
SELECT id AS cur_book_2 FROM home_visits WHERE client_request_id = 's50-current-8' \gset
SELECT id AS cur_book_3 FROM home_visits WHERE client_request_id = 's50-current-9' \gset
SELECT id AS cur_book_4 FROM home_visits WHERE client_request_id = 's50-current-10' \gset
SELECT id AS cur_book_5 FROM home_visits WHERE client_request_id = 's50-current-11' \gset
-- Sixth current booked visit is inserted separately to keep the current total explicit.
INSERT INTO home_visits (neighborhood_id, rep_name, rep_user_id, blitz_campaign_id, client_request_id, visited_at, outcome, notes)
VALUES (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-current-12', '2026-08-17T10:00:00Z', 'book', NULL)
RETURNING id AS cur_book_6 \gset

-- The originating visit predates the wire window by one second, while its close is current.
-- This proves appointment/deal selection is based on each fact's own lifecycle timestamp.
INSERT INTO home_visits (neighborhood_id, rep_name, rep_user_id, blitz_campaign_id, client_request_id, visited_at, outcome, notes)
VALUES (:neighborhood_id, 'Synthetic Setter', :setter_user_id, :campaign_id, 's50-prior-window-book', '2026-08-02T00:00:00Z', 'book', NULL)
RETURNING id AS prior_window_book \gset

INSERT INTO appointments (home_visit_id, closer_user_id, scheduled_at, status, handoff_acceptance_state, handoff_preparation_state, deal_value_cents, created_by_user_id, created_at, updated_at)
VALUES
  (:comp_book_1, :closer_user_id, '2026-08-06T15:00:00Z', 'closed_won', 'accepted', 'complete', 100000, :setter_user_id, '2026-08-06T10:00:00Z', '2026-08-06T17:00:00Z'),
  (:comp_book_2, :closer_user_id, '2026-08-08T15:00:00Z', 'lost', 'accepted', 'incomplete', 0, :setter_user_id, '2026-08-08T10:00:00Z', '2026-08-08T17:00:00Z'),
  (:cur_book_1, NULL, '2026-08-18T15:00:00Z', 'scheduled', 'unassigned', 'pending', 0, :setter_user_id, '2026-08-14T09:00:00Z', '2026-08-14T09:00:00Z'),
  (:cur_book_2, :closer_user_id, '2026-08-15T15:00:00Z', 'no_show', 'pending', 'incomplete', 0, :setter_user_id, '2026-08-14T10:00:00Z', '2026-08-15T17:00:00Z'),
  (:cur_book_3, :closer_user_id, '2026-08-15T16:00:00Z', 'closed_won', 'accepted', 'complete', 120000, :setter_user_id, '2026-08-15T09:00:00Z', '2026-08-15T18:00:00Z'),
  (:cur_book_4, :closer_user_id, '2026-08-16T15:00:00Z', 'completed', 'accepted', 'complete', 0, :setter_user_id, '2026-08-16T09:00:00Z', '2026-08-16T17:00:00Z'),
  (:cur_book_5, :closer_user_id, '2026-08-16T16:00:00Z', 'lost', 'accepted', 'incomplete', 0, :setter_user_id, '2026-08-16T10:00:00Z', '2026-08-16T18:00:00Z'),
  (:cur_book_6, :closer_user_id, '2026-08-17T15:00:00Z', 'rescheduled', 'accepted', 'complete', 0, :setter_user_id, '2026-08-17T10:00:00Z', '2026-08-17T18:00:00Z'),
  (:prior_window_book, :closer_user_id, '2026-08-17T18:00:00Z', 'closed_won', NULL, NULL, 50000, :setter_user_id, '2026-08-02T00:00:00Z', '2026-08-17T19:00:00Z');

SELECT id AS comp_won_appointment FROM appointments WHERE home_visit_id = :comp_book_1 \gset
SELECT id AS cur_won_appointment FROM appointments WHERE home_visit_id = :cur_book_3 \gset
SELECT id AS delayed_won_appointment FROM appointments WHERE home_visit_id = :prior_window_book \gset

INSERT INTO appointment_assignment_events (appointment_id, from_closer_user_id, to_closer_user_id, changed_by_user_id, reason, created_at)
SELECT id, NULL, closer_user_id, :manager_user_id, 'Synthetic assignment', created_at FROM appointments WHERE closer_user_id IS NOT NULL;

INSERT INTO deals (originating_visit_id, originating_appointment_id, status, gross_value_cents, currency, closed_at, created_at, updated_at)
VALUES
  (:comp_book_1, :comp_won_appointment, 'closed_won', 100000, 'USD', '2026-08-06T17:00:00Z', '2026-08-06T17:00:00Z', '2026-08-06T17:00:00Z'),
  (:cur_book_3, :cur_won_appointment, 'closed_won', 120000, 'USD', '2026-08-15T18:00:00Z', '2026-08-15T18:00:00Z', '2026-08-15T18:00:00Z'),
  (:prior_window_book, :delayed_won_appointment, 'closed_won', 50000, 'USD', '2026-08-17T19:00:00Z', '2026-08-17T19:00:00Z', '2026-08-17T19:00:00Z');

INSERT INTO deal_participants (deal_id, user_id, role, assigned_at, source, created_at)
SELECT d.id, :setter_user_id, 'setter', d.closed_at, 'synthetic_s50', d.closed_at FROM deals d
UNION ALL
SELECT d.id, :closer_user_id, 'closer', d.closed_at, 'synthetic_s50', d.closed_at FROM deals d;

INSERT INTO job_stages (appointment_id, stage_type, status, scheduled_at, completed_at, owner_user_id, outcome, deal_value_cents, created_at, updated_at)
VALUES (:cur_won_appointment, 'site_survey', 'scheduled', '2026-08-20T15:00:00Z', NULL, :closer_user_id, NULL, 120000, '2026-08-15T18:00:00Z', '2026-08-17T22:00:00Z');

COMMIT;

SELECT json_build_object(
  'workspace_id', :workspace_id::int,
  'team_id', :team_id::int,
  'manager_membership_id', :manager_membership_id::int,
  'setter_membership_id', :setter_membership_id::int,
  'closer_membership_id', :closer_membership_id::int,
  'paused_membership_id', :paused_membership_id::int,
  'campaign_id', :campaign_id::int,
  'visits', (SELECT count(*) FROM home_visits WHERE blitz_campaign_id = :campaign_id),
  'appointments', (SELECT count(*) FROM appointments),
  'deals', (SELECT count(*) FROM deals)
);
