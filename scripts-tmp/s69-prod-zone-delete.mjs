/**
 * S69 prod verify — zone DELETE on LIVE prod (campaign 363).
 * Disposable manager draws a scratch zone via the real API, deletes it via
 * DELETE /zones/:zoneId, verifies cascade + zone-list response, cleans up.
 * Joe's zone 255 must be untouched throughout.
 */
import { scryptSync, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";

const BASE = "https://route-blitzer.trustmvs.com";
const TAG = `S69DEL-${Date.now()}`;
const password = "E2ePassword123!";
const CAMPAIGN_ID = 363;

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

let managerUserId = 0, managerMembershipId = 0, zoneId = 0;

try {
  console.log(`--- prod zone-delete verify ${TAG}`);
  const mgr = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S69', 'ZoneDel', 'manager', $2, false) RETURNING id`,
    [`${TAG} Manager`, hashPassword(password)],
  );
  managerUserId = Number(mgr.rows[0].id);
  const mem = await pool.query(
    `INSERT INTO team_memberships (team_id, user_id, role, status) VALUES (61, $1, 'manager', 'active') RETURNING id`,
    [managerUserId],
  );
  managerMembershipId = Number(mem.rows[0].id);
  await pool.query(
    `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
     VALUES ($1, $2, 'manager', 'selected') ON CONFLICT DO NOTHING`,
    [CAMPAIGN_ID, managerMembershipId],
  );
  const cookie = await login(`${TAG} Manager`);

  // Scratch zone over a small real cluster (south-west corner, away from Joe's).
  const cluster = await pool.query(
    `SELECT min(longitude) mn_x, max(longitude) mx_x, min(latitude) mn_y, max(latitude) mx_y
     FROM (SELECT longitude, latitude FROM homes WHERE blitz_campaign_id=$1 AND latitude IS NOT NULL ORDER BY id LIMIT 30) t`,
    [CAMPAIGN_ID],
  );
  const r = cluster.rows[0];
  const ring = [
    [Number(r.mn_x) - 0.0005, Number(r.mn_y) - 0.0005],
    [Number(r.mx_x) + 0.0005, Number(r.mn_y) - 0.0005],
    [Number(r.mx_x) + 0.0005, Number(r.mx_y) + 0.0005],
    [Number(r.mn_x) - 0.0005, Number(r.mx_y) + 0.0005],
  ];
  const created = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/zones`, "POST", cookie, {
    name: `${TAG} Scratch`,
    color: "#f97316",
    sortOrder: 99,
    neighborhoodIds: [],
    boundary: ring,
  });
  check("scratch zone created", created.status === 201, JSON.stringify(created.body)?.slice(0, 200));
  zoneId = Number(created.body?.zone?.id);
  const sliced = Number(created.body?.zone?.homeCount ?? 0);
  check("sliced homes > 0", sliced > 0, `homeCount=${sliced}`);
  console.log(`   scratch zone ${zoneId}: ${sliced} homes`);

  // Joe's zone 255 co-exists (overlap guard: different homes).
  const before255 = await pool.query(`SELECT count(*)::int AS c FROM zone_homes WHERE zone_id=255 AND revoked_at IS NULL`);

  // DELETE it.
  const deleted = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/zones/${zoneId}`, "DELETE", cookie);
  check("delete 200", deleted.status === 200, JSON.stringify(deleted.body)?.slice(0, 200));
  const remaining = (deleted.body?.zones ?? []).map((z) => Number(z.id));
  check("scratch gone from list", !remaining.includes(zoneId));
  check("zone 152 + 255 remain", remaining.includes(152) && remaining.includes(255), `saw ${remaining.join(",")}`);

  const gone = await pool.query(`SELECT count(*)::int AS c FROM zones WHERE id=$1`, [zoneId]);
  check("zone row hard-deleted", Number(gone.rows[0].c) === 0);
  const zh = await pool.query(`SELECT count(*)::int AS c FROM zone_homes WHERE zone_id=$1`, [zoneId]);
  check("zone_homes cascaded", Number(zh.rows[0].c) === 0);
  const after255 = await pool.query(`SELECT count(*)::int AS c FROM zone_homes WHERE zone_id=255 AND revoked_at IS NULL`);
  check("Joe's zone 255 untouched", Number(after255.rows[0].c) === Number(before255.rows[0].c), `${before255.rows[0].c} -> ${after255.rows[0].c}`);

  // Idempotent-ish: deleting again 404s cleanly.
  const again = await req(`/api/blitz-campaigns/${CAMPAIGN_ID}/zones/${zoneId}`, "DELETE", cookie);
  check("re-delete 404", again.status === 404);

  console.log("\nPROD ZONE-DELETE VERIFY: ALL PASSED");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  console.log("--- cleanup");
  await pool.query(`DELETE FROM zone_homes WHERE zone_id = $1`, [zoneId]).catch(() => {});
  await pool.query(`DELETE FROM zones WHERE id = $1`, [zoneId]).catch(() => {});
  await pool.query(`DELETE FROM blitz_campaign_members WHERE team_membership_id = $1`, [managerMembershipId]).catch(() => {});
  await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id = $1`, [managerMembershipId]).catch(() => {});
  await pool.query(`DELETE FROM team_memberships WHERE id = $1`, [managerMembershipId]).catch(() => {});
  await pool.query(`DELETE FROM users WHERE id = $1`, [managerUserId]).catch(() => {});
  const residue = await pool.query(`SELECT count(*)::int AS c FROM users WHERE username LIKE $1`, [`${TAG}%`]);
  console.log(`residue users=${residue.rows[0].c} (expect 0)`);
  await pool.end().catch(() => {});
}
