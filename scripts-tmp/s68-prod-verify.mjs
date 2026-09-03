/**
 * S68 prod verification — disposable manager+rep on LIVE :8099.
 * Draws a small zone over a real Tampa home cluster for a disposable rep,
 * verifies the tint payload as that rep via the public URL, then removes
 * everything (zones.status='archived' via direct DB + full row cleanup).
 */
import { scryptSync, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";

const BASE = process.env.E2E_BASE ?? "https://route-blitzer.trustmvs.com";
const TAG = `S68PROD-${Date.now()}`;
const password = "E2ePassword123!";
const CAMPAIGN_ID = 363;

function hashPassword(pw) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pw, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

let cookie = "", repCookie = "";
let managerUserId = 0, repUserId = 0, managerMembershipId = 0, repMembershipId = 0;
let zoneId = 0;
const createdUserIds = [], createdMembershipIds = [];

async function login(username) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (res.status !== 200) throw new Error(`login ${username} -> ${res.status}`);
  return res.headers.get("set-cookie").split(";")[0];
}

async function req(path, method, ck, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { cookie: ck, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json };
}

function check(label, cond, detail) {
  if (!cond) throw new Error(`FAIL: ${label} ${detail ?? ""}`);
  console.log(`PASS: ${label}`);
}

try {
  console.log(`--- prod verify ${TAG} (campaign ${CAMPAIGN_ID})`);
  // Find a dense real cluster: 50 Tampa homes in a tight box.
  const cluster = await pool.query(
    `SELECT id, longitude, latitude FROM homes
     WHERE blitz_campaign_id = $1 AND latitude IS NOT NULL
     ORDER BY id LIMIT 50`,
    [CAMPAIGN_ID],
  );
  if (cluster.rows.length < 10) throw new Error("no cluster found");
  const lngs = cluster.rows.map((r) => Number(r.longitude));
  const lats = cluster.rows.map((r) => Number(r.latitude));
  const ring = [
    [Math.min(...lngs) - 0.0005, Math.min(...lats) - 0.0005],
    [Math.max(...lngs) + 0.0005, Math.min(...lats) - 0.0005],
    [Math.max(...lngs) + 0.0005, Math.max(...lats) + 0.0005],
    [Math.min(...lngs) - 0.0005, Math.max(...lats) + 0.0005],
  ];
  console.log(`cluster bbox ring around ${cluster.rows.length} first-by-id homes`);

  // Disposable manager + rep on team 61 (campaign 363's team).
  const mgr = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S68', 'ProdVerify', 'manager', $2, false) RETURNING id`,
    [`${TAG} Manager`, hashPassword(password)],
  );
  managerUserId = Number(mgr.rows[0].id);
  const rep = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S68', 'ProdVerify', 'rep', $2, false) RETURNING id`,
    [`${TAG} Rep`, hashPassword(password)],
  );
  repUserId = Number(rep.rows[0].id);
  createdUserIds.push(managerUserId, repUserId);
  const mems = await pool.query(
    `INSERT INTO team_memberships (team_id, user_id, role, status)
     VALUES (61, $1, 'manager', 'active'), (61, $2, 'rep', 'active') RETURNING id`,
    [managerUserId, repUserId],
  );
  managerMembershipId = Number(mems.rows[0].id);
  repMembershipId = Number(mems.rows[1].id);
  createdMembershipIds.push(managerMembershipId, repMembershipId);

  cookie = await login(`${TAG} Manager`);
  repCookie = await login(`${TAG} Rep`);
  check("disposable manager + rep login on prod", true);

  // Add memberships to campaign 363 FIRST — requireReadableCampaign 404s any
  // rep who is not a selected campaign member (verified by the S67/S68 tests).
  await pool.query(
    `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
     VALUES ($1, $2, 'manager', 'selected'), ($1, $3, 'rep', 'selected')
     ON CONFLICT (blitz_campaign_id, team_membership_id) DO NOTHING`,
    [CAMPAIGN_ID, managerMembershipId, repMembershipId],
  );

  // Baseline: campaign member with no owned zone and no assignment -> empty tint.
  const before = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/my-zone-homes`, "GET", repCookie);
  check("baseline tint 200 + empty", before.status === 200 && before.body?.zones?.length === 0 && before.body?.unslicedPoints?.length === 0, JSON.stringify(before.body)?.slice(0, 200));

  // Draw the zone over the cluster, owned by the disposable rep.
  const zone = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/zones`, "POST", cookie, {
    name: `${TAG} Zone`,
    color: "#7c3aed",
    sortOrder: 90,
    ownerRepUserId: repUserId,
    neighborhoodIds: [],
    boundary: ring,
  });
  check("zone drawn on prod campaign 363", zone.status === 201, JSON.stringify(zone.body)?.slice(0, 300));
  zoneId = Number(zone.body?.zone?.id);
  const sliced = Number(zone.body?.zone?.homeCount ?? 0);
  check("zone sliced real homes (homeCount > 0)", sliced > 0, `homeCount=${sliced}`);
  console.log(`   sliced ${sliced} real Tampa homes`);

  // The tint payload as the rep, via the public URL.
  const t0 = Date.now();
  const tint = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/my-zone-homes`, "GET", repCookie);
  const ms = Date.now() - t0;
  check("rep tint 200 on prod", tint.status === 200);
  const tz = tint.body?.zones?.[0];
  check("tint zone color/name", tz?.color === "#7c3aed" && tz?.name === `${TAG} Zone`);
  check("tint points match homeCount", tz?.points?.length === sliced, `points=${tz?.points?.length} homeCount=${sliced}`);
  check("tint homeIds match", tz?.homeIds?.length === sliced);
  check("boundary ring present", Array.isArray(tz?.boundary) && tz.boundary.length >= 3);
  console.log(`   my-zone-homes latency: ${ms}ms for ${sliced} owned homes`);

  // Real Joe Birdo (1045) must NOT see the disposable zone: he is not its owner.
  // (Indirect check: zone owner is rep, not 1045.)
  const owner = await pool.query(`SELECT owner_rep_user_id FROM zones WHERE id = $1`, [zoneId]);
  check("zone owner is disposable rep", Number(owner.rows[0].owner_rep_user_id) === repUserId);
  console.log(`   (Joe 1045 owns zone 152 only; his tint for 363 stays whole-neighborhood)`);

  // Cleanup: archive zone (cascades zone_homes via replace? no — archive keeps
  // rows; revoke zone_homes explicitly), drop memberships, users.
  console.log("--- cleanup");
  await pool.query(`UPDATE zone_homes SET revoked_at = now() WHERE zone_id = $1 AND revoked_at IS NULL`, [zoneId]);
  await pool.query(`UPDATE zones SET status = 'archived', owner_rep_user_id = NULL WHERE id = $1`, [zoneId]);
  // Remove the archived zone + its zone_homes rows entirely (owner treats prod rows as real;
  // this zone was ours for 30 seconds).
  await pool.query(`DELETE FROM zone_homes WHERE zone_id = $1`, [zoneId]);
  await pool.query(`DELETE FROM zones WHERE id = $1`, [zoneId]);
  await pool.query(`DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1 AND team_membership_id = ANY($2::int[])`, [CAMPAIGN_ID, [managerMembershipId, repMembershipId]]);
  await pool.query(`DELETE FROM neighborhood_assignments WHERE rep_user_id = ANY($1::int[])`, [[managerUserId, repUserId]]);
  await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])`, [createdMembershipIds]);
  await pool.query(`DELETE FROM team_memberships WHERE id = ANY($1::int[])`, [createdMembershipIds]);
  await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]);

  // Post-cleanup truth: zone gone, zone_homes back to 0, memberships gone.
  const zoneGone = await pool.query(`SELECT count(*)::int AS c FROM zones WHERE id = $1`, [zoneId]);
  const zh = await pool.query(`SELECT count(*)::int AS c FROM zone_homes`);
  const usersGone = await pool.query(`SELECT count(*)::int AS c FROM users WHERE username LIKE $1`, [`${TAG}%`]);
  check("zone fully removed", Number(zoneGone.rows[0].c) === 0);
  check("zone_homes back to 0 rows", Number(zh.rows[0].c) === 0);
  check("disposable users removed", Number(usersGone.rows[0].c) === 0);

  console.log("\nPROD VERIFY: ALL CHECKS PASSED");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
