/**
 * Backfill: link existing home_visits / homes rows to users table
 * via rep_name -> username match, creating stub users where needed.
 *
 * Run with: cd /root/projects/route-blitzer/lib/db && pnpm tsx ./src/migrate-rb-auth.ts
 */

import { db } from "./index.js";
import { usersTable, homeVisitsTable, homesTable } from "./index.js";
import { sql } from "drizzle-orm";

async function main() {
  console.log("=== Route Blitzer auth backfill ===\n");

  // ---- home_visits backfill -----------------------------------------------
  const visitsNeedingLink = await db
    .select({ repName: homeVisitsTable.repName })
    .from(homeVisitsTable)
    .where(sql`${homeVisitsTable.repName} IS NOT NULL AND ${homeVisitsTable.repUserId} IS NULL`)
    .groupBy(homeVisitsTable.repName);

  console.log(`home_visits: ${visitsNeedingLink.length} distinct rep_name(s) need linking`);

  let stubUsersCreated = 0;
  let visitsLinked = 0;

  for (const { repName } of visitsNeedingLink) {
    if (!repName) continue;

    // Ensure a stub user exists for this rep_name
    const existing = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(sql`username = ${repName}`)
      .limit(1);

    let userId: number;

    if (existing.length > 0) {
      userId = existing[0].id;
      console.log(`  user '${repName}' already exists (id=${userId}), linking visits...`);
    } else {
      const inserted = await db
        .insert(usersTable)
        .values({
          username: repName,
          firstName: repName,
          lastName: "",
          role: "rep",
          passwordHash: null,
          mustReset: true,
          deactivatedAt: null,
        })
        .returning({ id: usersTable.id });
      userId = inserted[0].id;
      stubUsersCreated++;
      console.log(`  created stub user '${repName}' (id=${userId})`);
    }

    // Link all unlinked visits for this rep_name
    const result = await db
      .update(homeVisitsTable)
      .set({ repUserId: userId })
      .where(sql`${homeVisitsTable.repName} = ${repName} AND ${homeVisitsTable.repUserId} IS NULL`);

    visitsLinked += Number(result.rowCount ?? 0);
  }

  console.log(`\n  stub users created : ${stubUsersCreated}`);
  console.log(`  visits linked      : ${visitsLinked}`);

  // ---- homes backfill ----------------------------------------------------
  const homesNeedingLink = await db
    .select({ lastRepName: homesTable.lastRepName })
    .from(homesTable)
    .where(sql`${homesTable.lastRepName} IS NOT NULL AND ${homesTable.lastRepUserId} IS NULL`)
    .groupBy(homesTable.lastRepName);

  console.log(`\nhomes: ${homesNeedingLink.length} distinct last_rep_name(s) need linking`);

  let homesStubCreated = 0;
  let homesLinked = 0;

  for (const { lastRepName } of homesNeedingLink) {
    if (!lastRepName) continue;

    const existing = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(sql`username = ${lastRepName}`)
      .limit(1);

    let userId: number;

    if (existing.length > 0) {
      userId = existing[0].id;
    } else {
      const inserted = await db
        .insert(usersTable)
        .values({
          username: lastRepName,
          firstName: lastRepName,
          lastName: "",
          role: "rep",
          passwordHash: null,
          mustReset: true,
          deactivatedAt: null,
        })
        .returning({ id: usersTable.id });
      userId = inserted[0].id;
      homesStubCreated++;
      console.log(`  created stub user '${lastRepName}' (id=${userId})`);
    }

    const result = await db
      .update(homesTable)
      .set({ lastRepUserId: userId })
      .where(sql`${homesTable.lastRepName} = ${lastRepName} AND ${homesTable.lastRepUserId} IS NULL`);

    homesLinked += Number(result.rowCount ?? 0);
  }

  console.log(`\n  stub users created : ${homesStubCreated}`);
  console.log(`  homes linked       : ${homesLinked}`);

  // ---- summary ------------------------------------------------------------
  const totalVisitsLinked = await db
    .select({ count: sql<number>`count(*)` })
    .from(homeVisitsTable)
    .where(sql`${homeVisitsTable.repUserId} IS NOT NULL`);

  const totalHomesLinked = await db
    .select({ count: sql<number>`count(*)` })
    .from(homesTable)
    .where(sql`${homesTable.lastRepUserId} IS NOT NULL`);

  console.log("\n=== Summary ===");
  console.log(`home_visits rows with rep_user_id : ${totalVisitsLinked[0].count}`);
  console.log(`homes rows with last_rep_user_id : ${totalHomesLinked[0].count}`);
  console.log("Done.");
}

main().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
