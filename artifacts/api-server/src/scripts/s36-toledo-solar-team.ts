import { and, eq, isNull } from "drizzle-orm";
import {
  blitzCampaignMembersTable,
  blitzCampaignsTable,
  db,
  teamMembershipsTable,
  teamsTable,
  usersTable,
} from "@workspace/db";
import { hashPassword } from "../lib/password";

const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const SOURCE_CAMPAIGN_SLUG = "toledo-solar-blitz";
const FIXTURE_CAMPAIGN_SLUG = "s36-toledo-solar-d2d-workflow";
const TEST_PASSWORD = "TestPassword123!";

const REP_FIXTURES = [
  { username: "s36-erica-rep-1", firstName: "Erica", lastName: "Synthetic Rep One" },
  { username: "s36-erica-rep-2", firstName: "Erica", lastName: "Synthetic Rep Two" },
] as const;

function assertDisposableDatabase(): void {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  const localSocket = url.hostname === "" && url.searchParams.get("host") === "/var/run/postgresql";
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if ((!localSocket && !localHost) || url.pathname !== `/${EXPECTED_DATABASE}`) {
    throw new Error(`S36 team fixture is restricted to local ${EXPECTED_DATABASE}`);
  }
}

async function ensureRep(userFixture: (typeof REP_FIXTURES)[number]) {
  let [user] = await db
    .select()
    .from(usersTable)
    .where(and(eq(usersTable.username, userFixture.username), isNull(usersTable.deactivatedAt)))
    .limit(1);

  if (!user) {
    [user] = await db
      .insert(usersTable)
      .values({
        ...userFixture,
        role: "rep",
        passwordHash: hashPassword(TEST_PASSWORD),
        mustReset: false,
      })
      .returning();
  } else {
    [user] = await db
      .update(usersTable)
      .set({
        firstName: userFixture.firstName,
        lastName: userFixture.lastName,
        role: "rep",
        passwordHash: user.passwordHash ?? hashPassword(TEST_PASSWORD),
        mustReset: false,
        deactivatedAt: null,
      })
      .where(eq(usersTable.id, user.id))
      .returning();
  }
  if (!user) throw new Error(`Could not ensure synthetic rep ${userFixture.username}`);
  return user;
}

async function main(): Promise<void> {
  assertDisposableDatabase();

  const [sourceCampaign] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(eq(blitzCampaignsTable.slug, SOURCE_CAMPAIGN_SLUG))
    .limit(1);
  const [fixtureCampaign] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(eq(blitzCampaignsTable.slug, FIXTURE_CAMPAIGN_SLUG))
    .limit(1);
  if (!sourceCampaign || !fixtureCampaign) throw new Error("S36 Toledo campaigns must be created before team fixture");

  const [team] = await db.select().from(teamsTable).where(eq(teamsTable.id, sourceCampaign.teamId)).limit(1);
  if (!team) throw new Error("S36 Toledo team was not found");

  const reps = [];
  for (const fixture of REP_FIXTURES) {
    const user = await ensureRep(fixture);
    const [membership] = await db
      .insert(teamMembershipsTable)
      .values({ teamId: team.id, userId: user.id, role: "rep", status: "active" })
      .onConflictDoUpdate({
        target: [teamMembershipsTable.teamId, teamMembershipsTable.userId],
        set: { role: "rep", status: "active", deactivatedAt: null, pausedAt: null },
      })
      .returning();
    if (!membership) throw new Error(`Could not ensure team membership for ${fixture.username}`);

    for (const campaign of [sourceCampaign, fixtureCampaign]) {
      await db
        .insert(blitzCampaignMembersTable)
        .values({
          blitzCampaignId: campaign.id,
          teamMembershipId: membership.id,
          campaignRole: "rep",
          participationStatus: "selected",
          removedAt: null,
        })
        .onConflictDoUpdate({
          target: [blitzCampaignMembersTable.blitzCampaignId, blitzCampaignMembersTable.teamMembershipId],
          set: { campaignRole: "rep", participationStatus: "selected", removedAt: null },
        });
    }
    reps.push({ userId: user.id, username: user.username, membershipId: membership.id });
  }

  process.stdout.write(JSON.stringify({
    database: EXPECTED_DATABASE,
    teamId: team.id,
    sourceCampaignId: sourceCampaign.id,
    fixtureCampaignId: fixtureCampaign.id,
    reps,
    credentials: "[REDACTED]",
    synthetic: true,
  }) + "\n");
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : "S36 team fixture failed");
  process.exit(1);
});
