/**
 * S68 curl-level e2e — full owner acceptance flow against a local server
 * with DISPOSABLE users (prod DB discipline: every row cleaned up).
 *
 * Flow: disposable manager + rep → tiny campaign around a fresh
 * neighborhood → draw zone (3 homes) assigned to rep → rep fetches
 * my-zone-homes (tint payload correct) → /api/homes scoping intact →
 * manager clears boundary → tint empties → cleanup.
 */
import { scryptSync, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:8098";
const TAG = `S68E2E-${Date.now()}`;
const password = "E2ePassword123!";

function hashPassword(pw) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pw, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

let cookie = "";
let repCookie = "";
let managerUserId = 0, repUserId = 0, managerMembershipId = 0, repMembershipId = 0;
let campaignId = 0, neighborhoodId = 0, zoneId = 0;
let createdUserIds = [], createdMembershipIds = [], homeIds = [];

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

async function cleanup() {
  console.log("--- cleanup");
  if (campaignId) {
    await pool.query(`DELETE FROM home_visits WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM zone_homes WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM zones WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaign_targets WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaign_regions WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaign_products WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaign_members WHERE blitz_campaign_id = $1`, [campaignId]).catch(() => {});
    await pool.query(`DELETE FROM blitz_campaigns WHERE id = $1`, [campaignId]).catch(() => {});
  }
  if (neighborhoodId) {
    await pool.query(`DELETE FROM neighborhood_assignments WHERE neighborhood_id = $1`, [neighborhoodId]).catch(() => {});
    await pool.query(`DELETE FROM neighborhoods WHERE id = $1`, [neighborhoodId]).catch(() => {});
  }
  if (createdMembershipIds.length) {
    await pool.query(`DELETE FROM team_member_status_events WHERE team_membership_id = ANY($1::int[])`, [createdMembershipIds]).catch(() => {});
    await pool.query(`DELETE FROM team_memberships WHERE id = ANY($1::int[])`, [createdMembershipIds]).catch(() => {});
  }
  if (createdUserIds.length) {
    await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]).catch(() => {});
  }
  console.log("cleanup done");
}

try {
  // --- fixtures: team 61 membership for two disposable users
  console.log(`--- e2e ${TAG}`);
  const mgr = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S68', 'E2E', 'manager', $2, false) RETURNING id`,
    [`${TAG} Manager`, hashPassword(password)],
  );
  managerUserId = Number(mgr.rows[0].id);
  const rep = await pool.query(
    `INSERT INTO users (username, first_name, last_name, role, password_hash, must_reset)
     VALUES ($1, 'S68', 'E2E', 'rep', $2, false) RETURNING id`,
    [`${TAG} Rep`, hashPassword(password)],
  );
  repUserId = Number(rep.rows[0].id);
  createdUserIds = [managerUserId, repUserId];

  const mems = await pool.query(
    `INSERT INTO team_memberships (team_id, user_id, role, status)
     VALUES (61, $1, 'manager', 'active'), (61, $2, 'rep', 'active') RETURNING id`,
    [managerUserId, repUserId],
  );
  managerMembershipId = Number(mems.rows[0].id);
  repMembershipId = Number(mems.rows[1].id);
  createdMembershipIds = [managerMembershipId, repMembershipId];

  // neighborhood + verified target + campaign via API (real product paths)
  const scoreBreakdown = JSON.stringify({
    model: "parcel-tract-8factor",
    rows: [
      { key: "ownerOcc", value: 20, max: 20, source: "parcel" },
      { key: "homeValue", value: 15, max: 15, source: "parcel" },
      { key: "doorVolume", value: 10, max: 10, source: "parcel", detail: "4 parcels" },
      { key: "hvacAge", value: 20, max: 20, source: "tract" },
      { key: "gas", value: 10, max: 10, source: "tract" },
      { key: "hear", value: 8, max: 10, source: "tract" },
      { key: "tenure", value: 5, max: 10, source: "tract" },
      { key: "condition", value: 0, max: 5, source: "door" },
    ],
  });
  const nb = await pool.query(
    `INSERT INTO neighborhoods (name, city, zip, county, latitude, longitude, knock_score, score_tier, score_breakdown)
     VALUES ($1, 'Augusta', '30903', 'Richmond', 33.45, -82.05, 80, 'strong', $2) RETURNING id`,
    [`${TAG} Neighborhood`, scoreBreakdown],
  );
  neighborhoodId = Number(nb.rows[0].id);

  cookie = await login(`${TAG} Manager`);
  repCookie = await login(`${TAG} Rep`);
  check("disposable manager + rep login", true);

  const created = await req("/api/blitz-campaigns", "POST", cookie, {
    name: `${TAG} Campaign`,
    objective: "S68 e2e",
    startDate: "2026-09-01",
    endDate: "2026-12-31",
    regions: [{ type: "zip", value: "30903", stateCode: "GA" }],
    products: [{ code: "hvac", role: "targeting", weight: 100 }],
    teamMembershipIds: [managerMembershipId, repMembershipId],
  });
  check("campaign created", created.status === 201, JSON.stringify(created.body));
  campaignId = Number(created.body?.campaign?.campaign?.id ?? created.body?.campaign?.id);

  await req(`/api/blitz-campaigns/${campaignId}/build-targets`, "POST", cookie);
  const act = await req(`/api/blitz-campaigns/${campaignId}/activate`, "POST", cookie, { acknowledgedWarningKeys: [] });
  check("campaign active", act.status === 200);

  // homes: A-column (in zone), B-column (outside zone)
  const homes = await pool.query(
    `INSERT INTO homes (neighborhood_id, blitz_campaign_id, display_address, normalized_address, latitude, longitude, current_status)
     VALUES ($1, $2, '1 A St', '1 a st', 33.449, -82.051, 'to_knock'),
            ($1, $2, '2 A St', '2 a st', 33.450, -82.051, 'to_knock'),
            ($1, $2, '3 A St', '3 a st', 33.451, -82.051, 'to_knock'),
            ($1, $2, '9 B St', '9 b st', 33.450, -82.047, 'to_knock')
     RETURNING id`,
    [neighborhoodId, campaignId],
  );
  homeIds = homes.rows.map((r) => Number(r.id));

  const ring = [
    [-82.052, 33.448],
    [-82.050, 33.448],
    [-82.050, 33.452],
    [-82.052, 33.452],
  ];

  // --- 1. manager draws a zone over the A cluster, assigns the rep
  const zone = await req(`/api/blitz-campaigns/${campaignId}/zones`, "POST", cookie, {
    name: `${TAG} Zone`,
    color: "#7c3aed",
    sortOrder: 10,
    ownerRepUserId: repUserId,
    neighborhoodIds: [],
    boundary: ring,
  });
  check("zone drawn + assigned", zone.status === 201, JSON.stringify(zone.body));
  zoneId = Number(zone.body?.zone?.id);
  check("zone sliced 3 homes", zone.body?.zone?.homeCount === 3, `homeCount=${zone.body?.zone?.homeCount}`);

  // --- 2. rep fetches tint payload
  const tint = await req(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", repCookie);
  check("rep my-zone-homes 200", tint.status === 200, JSON.stringify(tint.body));
  const tz = tint.body?.zones?.[0];
  check("tint zone color", tz?.color === "#7c3aed");
  check("tint zone name", tz?.name === `${TAG} Zone`);
  check("tint has boundary ring", Array.isArray(tz?.boundary) && tz.boundary.length >= 3);
  check("tint 3 owned points", tz?.points?.length === 3, `points=${tz?.points?.length}`);
  check("tint 3 homeIds", tz?.homeIds?.length === 3);
  check("slicedZoneIds matches", JSON.stringify(tint.body?.slicedZoneIds) === JSON.stringify([zoneId]));
  check("1 unsliced point (B home)", tint.body?.unslicedPoints?.length === 1, `unsliced=${tint.body?.unslicedPoints?.length}`);

  // points/homeIds index alignment against DB
  const coords = await pool.query(`SELECT id, latitude, longitude FROM homes WHERE id = ANY($1::int[])`, [tz.homeIds]);
  const byId = new Map(coords.rows.map((r) => [Number(r.id), r]));
  const aligned = tz.homeIds.every((hid, i) => {
    const row = byId.get(hid);
    return row && Math.abs(tz.points[i][0] - Number(row.longitude)) < 1e-6 && Math.abs(tz.points[i][1] - Number(row.latitude)) < 1e-6;
  });
  check("points aligned with homeIds", aligned);

  // --- 3. rep /api/homes scoping (S67) intact: 3 owned + 1 unsliced = 4
  const repHomes = await req(`/api/homes?neighborhoodId=${neighborhoodId}&campaignId=${campaignId}`, "GET", repCookie);
  const repHomeIds = (repHomes.body ?? []).map((h) => h.id).sort();
  check("rep /api/homes sees 4 (3 owned + 1 unsliced)", repHomeIds.length === 4, `saw ${repHomeIds.length}`);

  // --- 4. tint ONLY covers owned homes: B home not in payload
  const bHomeId = homeIds[3];
  check("B home not in tint homeIds", !tz.homeIds.includes(bHomeId));

  // --- 5. manager clears boundary -> tint empties after refresh
  const cleared = await req(`/api/blitz-campaigns/${campaignId}/zones/${zoneId}/boundary`, "POST", cookie, { boundary: null });
  check("boundary cleared", cleared.status === 200 && cleared.body?.zone?.homeCount === 0, JSON.stringify(cleared.body));
  const tint2 = await req(`/api/blitz-campaigns/${campaignId}/my-zone-homes`, "GET", repCookie);
  const tz2 = tint2.body?.zones?.find((z) => z.zoneId === zoneId);
  check("tint emptied after clear", tz2?.points?.length === 0 && tint2.body?.slicedZoneIds?.length === 0);
  check("all 4 homes unsliced after clear", tint2.body?.unslicedPoints?.length === 4, `unsliced=${tint2.body?.unslicedPoints?.length}`);

  console.log("\nE2E: ALL CHECKS PASSED");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await cleanup();
  await pool.end().catch(() => {});
}
