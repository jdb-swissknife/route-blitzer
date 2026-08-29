#!/usr/bin/env bash
set -euo pipefail

ROUTE_REPO="${ROUTE_REPO:-/root/projects/route-blitzer}"
MINDVAULT_SERVER="${MINDVAULT_SERVER:-/root/business/mindvault-platform/server}"
PORT="${S50_PORT:-18099}"
DB_NAME="s50_route_blitzer_e2e_$(date -u +%Y%m%d_%H%M%S)_$$"
TMP_DIR="$(mktemp -d /tmp/s50-route-blitzer-e2e.XXXXXX)"
API_PID=""
CLEANED=false

cleanup() {
  local status=$?
  if [[ -n "$API_PID" ]] && kill -0 "$API_PID" 2>/dev/null; then
    kill "$API_PID" 2>/dev/null || true
    wait "$API_PID" 2>/dev/null || true
  fi
  if psql -X -d postgres -Atqc "select 1 from pg_database where datname='$DB_NAME'" | read -r _; then
    psql -X -d postgres -Atqc "select pg_terminate_backend(pid) from pg_stat_activity where datname='$DB_NAME' and pid <> pg_backend_pid()" >/dev/null || true
    dropdb --if-exists "$DB_NAME" || true
  fi
  rm -rf "$TMP_DIR"
  CLEANED=true
  exit "$status"
}
trap cleanup EXIT INT TERM
trap 'printf "S50 harness failed at line %s\n" "$LINENO" >&2' ERR

if [[ ! "$DB_NAME" =~ ^s50_route_blitzer_e2e_[0-9]{8}_[0-9]{6}_[0-9]+$ ]]; then
  printf 'unsafe disposable database name\n' >&2
  exit 1
fi

createdb --owner=root "$DB_NAME"
DB_META="$(psql -X -d postgres -Atqc "select d.datname,pg_get_userbyid(d.datdba),current_user,(select system_identifier from pg_control_system()) from pg_database d where d.datname='$DB_NAME'")"
[[ "$DB_META" == "$DB_NAME|root|root|"* ]]
[[ "$(psql -X -d postgres -Atqc "select count(*) from pg_stat_activity where datname='$DB_NAME'")" == "0" ]]

export DATABASE_URL="postgresql:///$DB_NAME?host=/var/run/postgresql"
(
  cd "$ROUTE_REPO"
  pnpm --filter @workspace/db run push-force >/dev/null
  psql -X -d "$DB_NAME" -v ON_ERROR_STOP=1 -f scripts/migrations/2026-08-24-appointment-handoff-states.sql >/dev/null
  psql -X -d "$DB_NAME" -v ON_ERROR_STOP=1 -f scripts/migrations/2026-08-24-mindvault-connector-access-audit.sql >/dev/null
  psql -X -d "$DB_NAME" -v ON_ERROR_STOP=1 -f scripts/s50/seed-synthetic.sql >"$TMP_DIR/seed.log"
  pnpm --filter @workspace/api-server run typecheck >/dev/null
  pnpm --filter @workspace/api-server run build >/dev/null
)

read -r WORKSPACE_ID TEAM_ID MANAGER_MEMBER SETTER_MEMBER CLOSER_MEMBER PAUSED_MEMBER <<<"$(psql -X -d "$DB_NAME" -AtF' ' -c "select w.id,t.id,max(tm.id) filter(where u.username='s50-manager'),max(tm.id) filter(where u.username='s50-setter'),max(tm.id) filter(where u.username='s50-closer'),max(tm.id) filter(where u.username='s50-paused') from workspaces w join teams t on t.workspace_id=w.id join team_memberships tm on tm.team_id=t.id join users u on u.id=tm.user_id where w.slug='s50-synthetic-workspace' group by w.id,t.id")"
for value in "$WORKSPACE_ID" "$TEAM_ID" "$MANAGER_MEMBER" "$SETTER_MEMBER" "$CLOSER_MEMBER" "$PAUSED_MEMBER"; do [[ "$value" =~ ^[0-9]+$ ]]; done

umask 077
for name in main health invalid revoked expired unmapped cross; do openssl rand -hex 32 >"$TMP_DIR/$name.token"; done
node - "$TMP_DIR" "$WORKSPACE_ID" "$TEAM_ID" "$MANAGER_MEMBER" "$SETTER_MEMBER" "$CLOSER_MEMBER" "$PAUSED_MEMBER" "$PORT" <<'NODE'
const fs = require('fs');
const crypto = require('crypto');
const [dir, workspace, team, manager, setter, closer, paused, port] = process.argv.slice(2);
const token = (name) => fs.readFileSync(`${dir}/${name}.token`, 'utf8').trim();
const hash = (name) => crypto.createHash('sha256').update(token(name), 'utf8').digest('hex');
const base = {status:'active',workspace_id:Number(workspace),team_id:Number(team),source_environment:'isolated-synthetic-s50',source_version:'synthetic-route-blitzer.s50.v1',source_base_url:`http://127.0.0.1:${port}`,created_at:'2026-08-24T00:00:00Z',owner_ref:'owner:synthetic-s50',audit_ref:'audit:synthetic-s50',rate_limit_per_minute:60,concurrency_limit:4};
const all = [Number(manager),Number(setter),Number(closer),Number(paused)];
const rows = [
  {...base,id:'s50-main',credential_hash:hash('main'),member_ids:all,scopes:['field_sales.snapshot:read','field_sales.health:read']},
  {...base,id:'s50-health-only',credential_hash:hash('health'),member_ids:all,scopes:['field_sales.health:read']},
  {...base,id:'s50-revoked',credential_hash:hash('revoked'),status:'revoked',member_ids:all,scopes:['field_sales.health:read']},
  {...base,id:'s50-expired',credential_hash:hash('expired'),expires_at:'2020-01-01T00:00:00Z',member_ids:all,scopes:['field_sales.health:read']},
  {...base,id:'s50-unmapped',credential_hash:hash('unmapped'),member_ids:[Number(manager),Number(setter),Number(paused)],scopes:['field_sales.snapshot:read']},
  {...base,id:'s50-cross-team',credential_hash:hash('cross'),team_id:999,member_ids:all,scopes:['field_sales.snapshot:read']},
];
fs.writeFileSync(`${dir}/config.json`, JSON.stringify(rows), {mode:0o600});
fs.writeFileSync(`${dir}/session.secret`, crypto.randomBytes(32).toString('hex'), {mode:0o600});
NODE

export PORT
export SESSION_SECRET="$(<"$TMP_DIR/session.secret")"
export ROUTE_BLITZER_MINDVAULT_INTEGRATIONS_JSON="$(<"$TMP_DIR/config.json")"
(
  cd "$ROUTE_REPO/artifacts/api-server"
  exec node dist/index.mjs >"$TMP_DIR/api.log" 2>&1
) &
API_PID=$!
for _ in $(seq 1 100); do
  if curl -fsS "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$API_PID" 2>/dev/null; then printf 'temporary API exited before readiness\n' >&2; exit 1; fi
  sleep 0.1
done
kill -0 "$API_PID"

BASE="http://127.0.0.1:$PORT/api/integrations/mindvault/v1"
request_code() {
  local token_file=$1 path=$2 output=$3 method=${4:-GET}
  local token=""
  [[ -n "$token_file" ]] && token="$(<"$token_file")"
  if [[ -n "$token" ]]; then
    curl -sS -X "$method" -o "$output" -w '%{http_code}' -H "Authorization: Bearer $token" "$BASE/$path"
  else
    curl -sS -X "$method" -o "$output" -w '%{http_code}' "$BASE/$path"
  fi
}

WINDOW='field-sales/snapshot?from=2026-08-02T00%3A00%3A01Z&to=2026-08-17T23%3A59%3A59Z&limit=500'
[[ "$(request_code '' health "$TMP_DIR/missing.json")" == 401 ]]
[[ "$(request_code "$TMP_DIR/invalid.token" health "$TMP_DIR/invalid.json")" == 401 ]]
[[ "$(request_code "$TMP_DIR/revoked.token" health "$TMP_DIR/revoked.json")" == 401 ]]
[[ "$(request_code "$TMP_DIR/expired.token" health "$TMP_DIR/expired.json")" == 401 ]]
[[ "$(request_code "$TMP_DIR/health.token" "$WINDOW" "$TMP_DIR/wrong-scope.json")" == 403 ]]
[[ "$(request_code "$TMP_DIR/main.token" 'health?teamId=999' "$TMP_DIR/selector.json")" == 403 ]]
[[ "$(request_code "$TMP_DIR/unmapped.token" "$WINDOW" "$TMP_DIR/unmapped.json")" == 403 ]]
[[ "$(request_code "$TMP_DIR/cross.token" "$WINDOW" "$TMP_DIR/cross.json")" == 403 ]]
[[ "$(request_code "$TMP_DIR/main.token" capabilities "$TMP_DIR/capabilities.json")" == 200 ]]
[[ "$(request_code "$TMP_DIR/main.token" health "$TMP_DIR/health.json")" == 200 ]]
[[ "$(request_code "$TMP_DIR/main.token" "$WINDOW" "$TMP_DIR/snapshot.json")" == 200 ]]
[[ "$(request_code "$TMP_DIR/main.token" 'field-sales/snapshot?from=2026-08-02T00%3A00%3A01Z&to=2026-08-17T23%3A59%3A59Z&limit=1' "$TMP_DIR/partial.json")" == 200 ]]
post_code="$(request_code "$TMP_DIR/main.token" field-sales/snapshot "$TMP_DIR/post.json" POST)"
[[ "$post_code" -lt 200 || "$post_code" -ge 300 ]]

python3 - "$TMP_DIR" <<'PY'
import json,sys
p=sys.argv[1]
cap=json.load(open(f'{p}/capabilities.json')); health=json.load(open(f'{p}/health.json')); snap=json.load(open(f'{p}/snapshot.json')); partial=json.load(open(f'{p}/partial.json'))
assert cap['limitations']['writes'] is False
assert health['state']=='healthy' and health['data_as_of']=='2026-08-17T22:00:00.000Z'
assert snap['contract_version']=='route_blitzer_field_sales.v1' and snap['completeness']=='complete' and snap['next_cursor'] is None
assert (len(snap['members']),len(snap['campaign_facts']),len(snap['visit_facts']),len(snap['appointment_facts']),len(snap['deal_facts'])) == (4,1,17,9,3)
assert any(a['originating_visit_ref'] and a['state']=='closed_won' and a['handoff_acceptance_state']=='assigned_unconfirmed' for a in snap['appointment_facts'])
assert snap['campaign_facts'][0]['selected_member_count'] == 2 and snap['campaign_facts'][0]['capacity_per_day'] == 20
assert snap['campaign_facts'][0]['excluded_capacity_member_refs']
assert partial['completeness']=='partial' and partial['continuation']['truncated_collections']
def keys(v):
    if isinstance(v,dict):
        for k,x in v.items(): yield k; yield from keys(x)
    elif isinstance(v,list):
        for x in v: yield from keys(x)
present=set(keys(snap))
assert not present.intersection({'contact_name','contact_phone','location_address','notes','outcome_notes','password_hash','credential_hash','transcript','recording','geometry'})
PY

audit_count=0
for _ in $(seq 1 50); do
  audit_count="$(psql -X -d "$DB_NAME" -Atqc "select count(*) from mindvault_connector_access_events where integration_id='s50-main'")"
  if [[ "$audit_count" -ge 4 ]]; then break; fi
  sleep 0.1
done
[[ "$audit_count" -ge 4 ]]
[[ "$(psql -X -d "$DB_NAME" -Atqc "select count(*) from mindvault_connector_access_events where integration_id='s50-main' and workspace_id=$WORKSPACE_ID and team_id=$TEAM_ID and member_refs::text like '%membership:%' and request_id <> '' and endpoint like 'GET %' and result_class='success'")" -ge 4 ]]
[[ "$(psql -X -d "$DB_NAME" -Atqc "select count(*) from information_schema.columns where table_name='mindvault_connector_access_events' and column_name in ('bearer','token','credential_hash','payload','response_body')")" == "0" ]]

export S50_REAL_ROUTE_BLITZER_HTTP=1
export MINDVAULT_ROUTE_BLITZER_CONNECTOR_ENABLED=true
export MINDVAULT_ROUTE_BLITZER_CONNECTOR_URL="http://127.0.0.1:$PORT"
export MINDVAULT_ROUTE_BLITZER_CONNECTOR_TOKEN="$(<"$TMP_DIR/main.token")"
export MINDVAULT_ROUTE_BLITZER_EXPECTED_WORKSPACE_ID="$WORKSPACE_ID"
export MINDVAULT_ROUTE_BLITZER_EXPECTED_TEAM_ID="$TEAM_ID"
export MINDVAULT_ROUTE_BLITZER_EXPECTED_MEMBER_IDS="membership:$MANAGER_MEMBER,membership:$SETTER_MEMBER,membership:$CLOSER_MEMBER,membership:$PAUSED_MEMBER"
(
  cd "$MINDVAULT_SERVER"
  go test -count=1 -run TestS50RealRouteBlitzerHTTPAcceptance ./internal/routeblitzeradapter
  go test -count=1 -run TestS50AuthenticatedHandlersUseRealSyntheticConnectorAndEnforceRole ./internal/handler
)

if grep -Fq "$(<"$TMP_DIR/main.token")" "$TMP_DIR/api.log"; then printf 'credential appeared in API log\n' >&2; exit 1; fi

kill "$API_PID"
wait "$API_PID" 2>/dev/null || true
API_PID=""
psql -X -d postgres -Atqc "select pg_terminate_backend(pid) from pg_stat_activity where datname='$DB_NAME' and pid <> pg_backend_pid()" >/dev/null
dropdb "$DB_NAME"
[[ "$(psql -X -d postgres -Atqc "select count(*) from pg_database where datname='$DB_NAME'")" == "0" ]]
CLEANED=true
trap - EXIT INT TERM
trap - ERR
rm -rf "$TMP_DIR"
printf '{"status":"PASS","database":"%s","owner":"root","cleanup":"verified_dropped","remote_process":"stopped","connector_state":"disabled_outside_test"}\n' "$DB_NAME" | tee /tmp/s50-route-blitzer-e2e-result.json
