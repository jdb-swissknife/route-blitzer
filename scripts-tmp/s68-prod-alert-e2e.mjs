/**
 * S68 prod e2e — manager alert for unassigned closers, on LIVE prod.
 * Disposable manager (team 61) + rep: rep books "manager assigns" ->
 * alert must reach the TEAM MANAGER (not fixtures/foreign) -> count=1 ->
 * manager assigns closer -> alert resolves, count=0 -> full cleanup.
 */
import { scryptSync, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";

const BASE = "https://route-blitzer.trustmvs.com";
const TAG = `S68ALERT-${Date.now()}`;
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
  if (res.status !== 200) throw new Error(`login ${username} -> ${res.status}`);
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

let managerUserId = 0, repUserId = 0, managerMembershipId = 0, repMembershipId = 0;
let visitId = 0, appointmentId = 0, alertRunId = 0;
const createdUserIds = [], createdMembershipIds = [];

try {
  console.log(`--- prod alert e2e ${TAG}`);
  const mgr = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S68', 'AlertE2E', 'manager', $2, false) RETURNING id`,
    [`${TAG} Manager`, hashPassword(password)],
  );
  managerUserId = Number(mgr.rows[0].id);
  const rep = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S68', 'AlertE2E', 'rep', $2, false) RETURNING id`,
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
  await pool.query(
    `INSERT INTO blitz_campaign_members (blitz_campaign_id, team_membership_id, campaign_role, participation_status)
     VALUES ($1, $2, 'manager', 'selected'), ($1, $3, 'rep', 'selected')
     ON CONFLICT DO NOTHING`,
    [CAMPAIGN_ID, managerMembershipId, repMembershipId],
  );

  // Real Tampa home in Joe's zone (zone 255) — the rep needs neighborhood access:
  // give the disposable rep a shared assignment on neighborhood 477.
  await pool.query(
    `INSERT INTO neighborhood_assignments (neighborhood_id, rep_user_id, assignment_type, assigned_by_user_id)
     VALUES (477, $1, 'shared', $2)`,
    [repUserId, managerUserId],
  );

  const managerCookie = await login(`${TAG} Manager`);
  const repCookie = await login(`${TAG} Rep`);
  check("disposable manager + rep login", true);

  // 1. Baseline: manager count endpoint works.
  const before = await req("/api/appointments/unassigned-count", "GET", managerCookie);
  check("baseline count 200", before.status === 200, JSON.stringify(before.body));
  const baseCount = Number(before.body?.count ?? 0);
  console.log(`   baseline unassigned count: ${baseCount}`);

  // 2. Rep books a visit with no closer chosen ("manager assigns").
  const home = await pool.query(
    `SELECT id, display_address FROM homes WHERE blitz_campaign_id = $1 AND latitude IS NOT NULL ORDER BY id LIMIT 1`,
    [CAMPAIGN_ID],
  );
  const homeId = Number(home.rows[0].id);
  const scheduledAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const visit = await req("/api/visits", "POST", repCookie, {
    neighborhoodId: 477,
    campaignId: CAMPAIGN_ID,
    homeId,
    streetAddress: `${home.rows[0].display_address}, Tampa, FL 33647`,
    outcome: "book",
    nextActionDate: scheduledAt,
  });
  check("rep booked visit", [200, 201].includes(visit.status), JSON.stringify(visit.body)?.slice(0, 200));
  visitId = Number(visit.body?.id);

  const appt = await req("/api/appointments", "POST", repCookie, { homeVisitId: visitId, scheduledAt });
  check("appointment created unassigned", [200, 201].includes(appt.status), JSON.stringify(appt.body)?.slice(0, 200));
  appointmentId = Number(appt.body?.appointment?.id);
  check("closer is null", appt.body?.appointment?.closerUserId == null);

  // 3. Alert reached OUR team manager (and not fixture accounts).
  const alerts = await pool.query(
    `SELECT s.id, s.rep_name, s.status FROM agent_suggestions s
     WHERE s.type = 'calendar_alert' AND s.data ->> 'appointmentId' = $1`,
    [String(appointmentId)],
  );
  check("alerts exist", alerts.rows.length > 0, "no alert rows");
  const names = alerts.rows.map((r) => r.rep_name);
  check("team manager alerted", names.includes(`${TAG} Manager`), `got: ${names.join(", ")}`);
  const fixtureNames = names.filter((n) => /^(Slice 4|Manager [AB] S66)/.test(n));
  check("no fixture managers alerted", fixtureNames.length === 0, `fixtures: ${fixtureNames.join(",")}`);
  for (const r of alerts.rows) check(`alert unread (${r.rep_name})`, r.status === "unread");
  alertRunId = Number(alerts.rows[0].id);

  // jb (493) is also a team-61 manager — he must have gotten one too.
  const jb = await pool.query(
    `SELECT count(*)::int AS c FROM agent_suggestions s
     JOIN users u ON u.username = s.rep_name
     WHERE s.type='calendar_alert' AND s.data ->> 'appointmentId' = $1 AND u.id = 493`,
    [String(appointmentId)],
  );
  check("jb (real manager) alerted too", Number(jb.rows[0].c) === 1);

  // 4. Manager count now includes our booking.
  const during = await req("/api/appointments/unassigned-count", "GET", managerCookie);
  check("count includes booking", Number(during.body?.count) === baseCount + 1, `saw ${during.body?.count}, expected ${baseCount + 1}`);

  // 5. Manager assigns the closer -> alert resolves, count drops.
  const assigned = await req(`/api/appointments/${appointmentId}`, "PATCH", managerCookie, {
    closerUserId: repUserId,
    assignmentReason: "prod e2e test",
  });
  check("closer assigned", assigned.status === 200, JSON.stringify(assigned.body)?.slice(0, 200));

  const after = await pool.query(
    `SELECT status FROM agent_suggestions WHERE type='calendar_alert' AND data ->> 'appointmentId' = $1`,
    [String(appointmentId)],
  );
  for (const r of after.rows) check(`alert resolved (${r.rep_name})`, r.status === "acted");

  const end = await req("/api/appointments/unassigned-count", "GET", managerCookie);
  check("count back to baseline", Number(end.body?.count) === baseCount, `saw ${end.body?.count}`);

  console.log("\nPROD ALERT E2E: ALL CHECKS PASSED");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  console.log("--- cleanup");
  try {
    if (appointmentId) await pool.query(`DELETE FROM appointments WHERE id = $1`, [appointmentId]);
    if (visitId) await pool.query(`DELETE FROM home_visits WHERE id = $1`, [visitId]);
    await pool.query(`DELETE FROM agent_suggestions WHERE dedupe_key LIKE $1`, [`calendar-unassigned:${appointmentId}:%`]).catch(() => {});
    await pool.query(`DELETE FROM neighborhood_assignments WHERE rep_user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {});
    await pool.query(
      `DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1 AND team_membership_id = ANY($2::int[])`,
      [CAMPAIGN_ID, createdMembershipIds],
    ).catch(() => {});
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])`, [createdMembershipIds]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE id = ANY($1::int[])`, [createdMembershipIds]).catch(() => {});
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]).catch(() => {});
    const left = await pool.query(
      `SELECT (SELECT count(*) FROM users WHERE username LIKE $1) AS users,
              (SELECT count(*) FROM appointments) AS appts`,
      [`${TAG}%`],
    );
    console.log(`residue: users=${left.rows[0].users} appointments=${left.rows[0].appts} (expect 0/0)`);
  } catch (e) {
    console.error("cleanup error:", e.message);
  }
  await pool.end().catch(() => {});
}
