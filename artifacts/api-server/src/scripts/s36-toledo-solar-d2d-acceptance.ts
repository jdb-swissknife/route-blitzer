import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { hashPassword } from "../lib/password";

const BASE_URL = "http://127.0.0.1:8099";
const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const USERNAME = "s33-erica-visible-manager";
const CAMPAIGN_ID = 191;
const NEIGHBORHOOD_ID = 264;

function assertDisposableDatabase(): void {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  const localSocket = url.hostname === "" && url.searchParams.get("host") === "/var/run/postgresql";
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if ((!localSocket && !localHost) || url.pathname !== `/${EXPECTED_DATABASE}`) {
    throw new Error(`S36 acceptance is restricted to local ${EXPECTED_DATABASE}`);
  }
}

async function request(path: string, init: RequestInit = {}, cookie = "") {
  const headers = new Headers(init.headers);
  if (cookie) headers.set("cookie", cookie);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  return fetch(`${BASE_URL}${path}`, { ...init, headers });
}

async function main(): Promise<void> {
  assertDisposableDatabase();
  const [user] = await db.select().from(usersTable).where(eq(usersTable.username, USERNAME)).limit(1);
  if (!user) throw new Error(`Missing synthetic user ${USERNAME}`);

  const original = { passwordHash: user.passwordHash, mustReset: user.mustReset };
  const temporaryPassword = `s36-${randomUUID()}`;
  const clientRequestId = randomUUID();

  try {
    await db.update(usersTable).set({ passwordHash: hashPassword(temporaryPassword), mustReset: false }).where(eq(usersTable.id, user.id));

    const login = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: USERNAME, password: temporaryPassword }),
    });
    if (!login.ok) throw new Error(`Synthetic login failed with ${login.status}`);
    const setCookie = login.headers.get("set-cookie");
    const cookie = setCookie?.split(";")[0] ?? "";
    if (!cookie) throw new Error("Synthetic login did not return a session cookie");

    const territory = await request(`/api/blitz-campaigns/${CAMPAIGN_ID}/territory`, {}, cookie);
    const territoryBody = (await territory.json()) as { territory?: { territorySourceState?: string; neighborhoods?: Array<{ id: number; zip: string }> } };
    const territoryData = territoryBody.territory;
    if (!territory.ok) throw new Error(`Campaign territory returned ${territory.status}: ${JSON.stringify(territoryBody)}`);
    if (territoryData?.territorySourceState !== "synthetic") throw new Error(`Expected synthetic territory state: ${JSON.stringify(territoryBody)}`);
    if (!territoryData.neighborhoods?.some((item) => item.id === NEIGHBORHOOD_ID && item.zip === "43551")) {
      throw new Error(`Synthetic Toledo neighborhood was not returned: ${JSON.stringify(territoryBody)}`);
    }

    const visit = await request("/api/visits", {
      method: "POST",
      body: JSON.stringify({
        campaignId: CAMPAIGN_ID,
        neighborhoodId: NEIGHBORHOOD_ID,
        clientRequestId,
        outcome: "not_home",
        streetAddress: "1 S36 Synthetic Way",
        latitude: 41.6528,
        longitude: -83.5379,
        productContext: "solar",
        solarDisposition: "ignored_by_occupants",
        propertyType: "detached_residential",
        notes: "S36 disposable visit-log acceptance",
      }),
    }, cookie);
    const visitBody = await visit.json() as { id?: number; homeId?: number; blitzCampaignId?: number; error?: string };
    if (!visit.ok) throw new Error(`Campaign visit creation returned ${visit.status}: ${JSON.stringify(visitBody)}`);
    if (!visitBody.id || visitBody.blitzCampaignId !== CAMPAIGN_ID) throw new Error(`Visit was not explicitly attributed: ${JSON.stringify(visitBody)}`);
    const history = await request(`/api/visits?campaignId=${CAMPAIGN_ID}`, {}, cookie);
    const historyBody = await history.json() as Array<{ id: number; blitzCampaignId: number }>;
    if (!history.ok || !historyBody.some((item) => item.id === visitBody.id && item.blitzCampaignId === CAMPAIGN_ID)) {
      throw new Error(`Campaign visit history did not return the created visit: ${JSON.stringify(historyBody)}`);
    }

    const duplicateRows = await db.execute(sql`select count(*)::int as count from home_visits where client_request_id = ${clientRequestId}`);
    if (Number((duplicateRows.rows[0] as { count: number }).count) !== 1) throw new Error("Visit idempotency row count was not exactly one");

    process.stdout.write(JSON.stringify({
      result: "PASS",
      campaignId: CAMPAIGN_ID,
      neighborhoodId: NEIGHBORHOOD_ID,
      zip: "43551",
      territorySourceState: territoryData?.territorySourceState,
      visitId: visitBody.id,
      campaignScopedHistory: true,
      retryRowCount: 1,
      synthetic: true,
    }) + "\n");
  } finally {
    await db.execute(sql`delete from home_tasks where home_id in (select home_id from home_visits where client_request_id = ${clientRequestId})`);
    await db.execute(sql`delete from home_visits where client_request_id = ${clientRequestId}`);
    await db.execute(sql`delete from homes where neighborhood_id = ${NEIGHBORHOOD_ID} and display_address = '1 S36 Synthetic Way' and not exists (select 1 from home_visits where home_visits.home_id = homes.id)`);
    await db.update(usersTable).set({ passwordHash: original.passwordHash, mustReset: original.mustReset }).where(and(eq(usersTable.id, user.id), eq(usersTable.username, USERNAME)));
  }
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : "S36 acceptance failed");
  process.exit(1);
});
