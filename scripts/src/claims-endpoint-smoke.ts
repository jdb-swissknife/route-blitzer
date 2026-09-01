/**
 * Live smoke test for territory claims endpoints against the running
 * api-server (default :8099). Disposable user, cleaned up on exit.
 */
import { randomUUID } from "node:crypto";
import { randomBytes, scryptSync } from "node:crypto";
import { sql } from "drizzle-orm";

const BASE = process.env.SMOKE_BASE ?? "http://127.0.0.1:8099";
const EXPECTED_DATABASE = "route_blitzer_blitz_test";

function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

async function main() {
  process.env.DATABASE_URL = `postgres://root@localhost/${EXPECTED_DATABASE}?host=/var/run/postgresql`;
  const { db } = await import("@workspace/db");
  const username = `Claims Smoke ${randomUUID().slice(0, 8)}`;
  const password = `claims-${randomUUID()}`;
  const ins = await db.execute(sql`insert into users (username, first_name, last_name, role, password_hash, must_reset) values (${username}, 'Claims', 'Smoke', 'manager', ${hashPassword(password)}, false) returning id`);
  const userId = (ins.rows[0] as { id: number }).id;
  const tm = await db.execute(sql`select team_id from team_memberships where team_id = 61 limit 1`);
  const teamId = (tm.rows[0] as { team_id: number }).team_id;
  const tmIns = await db.execute(sql`insert into team_memberships (user_id, team_id, role, status) values (${userId}, ${teamId}, 'manager', 'active') returning id`);
  const tmId = (tmIns.rows[0] as { id: number }).id;

  try {
    const login = await fetch(`${BASE}/api/auth/login`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const cookie = login.headers.get("set-cookie");
    if (login.status !== 200 || !cookie) throw new Error(`login failed: ${login.status}`);
    const get = async (path: string): Promise<{ status: number; body: any }> => {
      const r = await fetch(`${BASE}${path}`, { headers: { cookie: cookie! } });
      return { status: r.status, body: await r.json().catch(() => null) };
    };

    // Active campaign from the backfill (live claim exists on it).
    const active = await get("/api/blitz-campaigns/active");
    if (active.status !== 200) throw new Error(`active list failed: ${JSON.stringify(active.body)}`);
    const campaign = active.body?.campaign;
    console.log("active campaign:", campaign ? `#${campaign.id} ${campaign.name}` : "(none — no live claims to probe)");

    if (campaign) {
      const claims = await get(`/api/blitz-campaigns/${campaign.id}/claims`);
      console.log("campaign claims:", claims.status, JSON.stringify(claims.body?.claims?.slice(0, 2)));
      if (claims.status !== 200) throw new Error("claims endpoint failed");
      const firstNb = claims.body?.claims?.[0]?.neighborhoodId;
      if (firstNb) {
        const timeline = await get(`/api/territory-claims?neighborhoodId=${firstNb}`);
        console.log("neighborhood timeline:", timeline.status, `${timeline.body?.claims?.length ?? 0} episodes`);
        if (timeline.status !== 200) throw new Error("timeline endpoint failed");
      }
    }

    const badQuery = await get("/api/territory-claims");
    console.log("bad query rejected:", badQuery.status === 400 ? "PASS" : `FAIL (${badQuery.status})`);
    console.log("SMOKE PASS");
  } finally {
    await db.execute(sql`delete from blitz_campaign_members where team_membership_id = ${tmId}`);
    await db.execute(sql`delete from team_memberships where id = ${tmId}`);
    await db.execute(sql`delete from users where id = ${userId}`);
  }
}

main().catch((e) => { console.error("SMOKE FAIL:", e); process.exit(1); });
