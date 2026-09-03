/**
 * Carve Joe Birdo's real Tampa tint-test zone via the PROD API.
 * Disposable manager (team 61) draws + assigns; zone STAYS (it's Joe's real
 * zone for the owner's live tint test); only the disposable users are removed.
 */
import { scryptSync, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";

const BASE = "https://route-blitzer.trustmvs.com";
const TAG = `S68ZONE-${Date.now()}`;
const password = "E2ePassword123!";
const CAMPAIGN_ID = 363;
const JOE_USER_ID = 1045;

function hashPassword(pw) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(pw, salt, 64).toString("hex")}`;
}

async function login(username) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (res.status !== 200) throw new Error(`login -> ${res.status}`);
  return res.headers.get("set-cookie").split(";")[0];
}

async function req(path, method, ck, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { cookie: ck, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const check = (label, cond, detail) => {
  if (!cond) throw new Error(`FAIL: ${label} ${detail ?? ""}`);
  console.log(`PASS: ${label}`);
};

let managerUserId = 0, managerMembershipId = 0;
try {
  const mgr = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S68', 'ZoneCarve', 'manager', $2, false) RETURNING id`,
    [`${TAG} Manager`, hashPassword(password)],
  );
  managerUserId = Number(mgr.rows[0].id);
  const mem = await pool.query(
    `INSERT INTO team_memberships (team_id, user_id, role, status)
     VALUES (61, $1, 'manager', 'active') RETURNING id`,
    [managerUserId],
  );
  managerMembershipId = Number(mem.rows[0].id);
  await pool.query(
    `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
     VALUES (363, $1, 'manager', 'selected')
     ON CONFLICT (blitz_campaign_id, team_membership_id) DO NOTHING`,
    [managerMembershipId],
  );

  const cookie = await login(`${TAG} Manager`);

  // Densest 33647 cluster: 620 homes in the bbox, padded ring.
  const ring = [
    [-82.3435, 28.1455],
    [-82.3329, 28.1455],
    [-82.3329, 28.1547],
    [-82.3435, 28.1547],
  ];

  const preview = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/zones/boundary-preview`, "POST", cookie, { boundary: ring });
  check("preview ok", preview.status === 200, JSON.stringify(preview.body));
  console.log(`   preview: ${preview.body?.preview?.homesInRing} homes in ring, overlap ${preview.body?.preview?.overlap?.homeCount}`);

  const zone = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/zones`, "POST", cookie, {
    name: "Tampa 33647 — Joe Test Zone",
    color: "#7c3aed",
    sortOrder: 20,
    ownerRepUserId: JOE_USER_ID,
    neighborhoodIds: [],
    boundary: ring,
  });
  check("zone created", zone.status === 201, JSON.stringify(zone.body)?.slice(0, 400));
  const zoneId = Number(zone.body?.zone?.id);
  console.log(`   zone ${zoneId}: ${zone.body?.zone?.homeCount} homes sliced, owner Joe (1045)`);

  // Structural truth from DB.
  const owner = await pool.query(`SELECT owner_rep_user_id, status, boundary IS NOT NULL AS drawn FROM zones WHERE id=$1`, [zoneId]);
  check("owner is Joe", Number(owner.rows[0].owner_rep_user_id) === JOE_USER_ID);
  check("zone active + drawn", owner.rows[0].status === "active" && owner.rows[0].drawn === true);
  const sliced = await pool.query(`SELECT count(*)::int AS c FROM zone_homes WHERE zone_id=$1 AND revoked_at IS NULL`, [zoneId]);
  check("zone_homes persisted", Number(sliced.rows[0].c) === Number(zone.body?.zone?.homeCount));
  const assignment = await pool.query(
    `SELECT count(*)::int AS c FROM neighborhood_assignments WHERE rep_user_id=$1 AND revoked_at IS NULL`,
    [JOE_USER_ID],
  );
  console.log(`   Joe active assignments: ${assignment.rows[0].c} (355 existed; ensureSlicedZoneAssignments keeps it)`);

  // Remove ONLY the disposable manager (zone stays, created_by SET NULL).
  await pool.query(`DELETE FROM blitz_campaign_members WHERE blitz_campaign_id=363 AND team_membership_id=$1`, [managerMembershipId]);
  await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id=$1`, [managerMembershipId]);
  await pool.query(`DELETE FROM team_memberships WHERE id=$1`, [managerMembershipId]);
  await pool.query(`DELETE FROM users WHERE id=$1`, [managerUserId]);
  const gone = await pool.query(`SELECT count(*)::int AS c FROM users WHERE username LIKE $1`, [`${TAG}%`]);
  check("disposable manager removed", Number(gone.rows[0].c) === 0);
  const still = await pool.query(`SELECT count(*)::int AS c FROM zones WHERE id=$1 AND status='active'`, [zoneId]);
  check("zone survived cleanup", Number(still.rows[0].c) === 1);

  console.log(`\nZONE CARVED: zone ${zoneId} "Tampa 33647 — Joe Test Zone" (#7c3aed), ${zone.body?.zone?.homeCount} homes, owner Joe Birdo`);
  console.log("Joe's next login → My Territory + field map show the violet tint at street zoom.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
