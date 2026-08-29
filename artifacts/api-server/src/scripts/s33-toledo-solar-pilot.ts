import { and, eq, isNull } from "drizzle-orm";
import {
  db,
  teamMembershipsTable,
  teamsTable,
  usersTable,
  workspacesTable,
} from "@workspace/db";
import { createCampaign, ensureCampaignProductCatalog, previewCampaign, updateCampaign } from "../lib/blitz-campaigns";

const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const WORKSPACE_SLUG = "s33-toledo-solar-pilot";
const TEAM_SLUG = "s33-toledo-solar-managers";
const JOHN_USERNAME = "jb@trustmvs";
const ERICA_VISIBLE_MANAGER_USERNAME = "s33-erica-visible-manager";

function assertDisposableDatabase(): void {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const localSocket = url.hostname === "" && url.searchParams.get("host") === "/var/run/postgresql";
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if ((!localSocket && !localHost) || url.pathname !== `/${EXPECTED_DATABASE}`) {
    throw new Error(`S33 fixture is restricted to local ${EXPECTED_DATABASE}`);
  }
}

async function ensureUser(username: string, firstName: string, lastName: string) {
  let [user] = await db
    .select()
    .from(usersTable)
    .where(and(eq(usersTable.username, username), isNull(usersTable.deactivatedAt)))
    .limit(1);
  if (!user) {
    [user] = await db
      .insert(usersTable)
      .values({ username, firstName, lastName, role: "manager", passwordHash: null, mustReset: true })
      .returning();
  }
  return user;
}

async function main() {
  assertDisposableDatabase();
  await ensureCampaignProductCatalog();
  const john = await ensureUser(JOHN_USERNAME, "John", "Bird");
  const ericaVisibleManager = await ensureUser(ERICA_VISIBLE_MANAGER_USERNAME, "Erica-visible", "Manager (synthetic)");

  const [workspace] = await db
    .insert(workspacesTable)
    .values({
      name: "S33 Toledo Solar Pilot (disposable)",
      slug: WORKSPACE_SLUG,
      verticalLabel: "solar pilot",
      countryCode: "US",
      stateCode: "OH",
      timezone: "America/New_York",
    })
    .onConflictDoUpdate({
      target: workspacesTable.slug,
      set: { name: "S33 Toledo Solar Pilot (disposable)", stateCode: "OH", timezone: "America/New_York" },
    })
    .returning();

  const [team] = await db
    .insert(teamsTable)
    .values({ workspaceId: workspace.id, name: "S33 Toledo Solar Managers", slug: TEAM_SLUG, leaderUserId: john.id })
    .onConflictDoUpdate({
      target: [teamsTable.workspaceId, teamsTable.slug],
      set: { name: "S33 Toledo Solar Managers", leaderUserId: john.id, status: "active" },
    })
    .returning();

  const memberships = [];
  for (const user of [ericaVisibleManager, john]) {
    const [membership] = await db
      .insert(teamMembershipsTable)
      .values({ teamId: team.id, userId: user.id, role: "manager", status: "active" })
      .onConflictDoUpdate({
        target: [teamMembershipsTable.teamId, teamMembershipsTable.userId],
        set: { role: "manager", status: "active", deactivatedAt: null, pausedAt: null },
      })
      .returning();
    memberships.push(membership);
  }

  const context = {
    workspaceId: workspace.id,
    teamId: team.id,
    userId: john.id,
    teamMembershipId: memberships.find((membership) => membership.userId === john.id)!.id,
    teamMembershipRole: "manager" as const,
  };
  const campaign = await createCampaign(context, {
    name: "Toledo Solar Blitz",
    objective: "Validate a short-duration solar-first field-sales workflow without claiming unverified territory or score readiness.",
    startDate: "2026-08-17",
    endDate: "2026-08-24",
    timezone: "America/New_York",
    regions: [{ type: "zip", value: "43551", stateCode: "OH", countryCode: "US" }],
    products: [
      { code: "solar", role: "targeting", weight: 100 },
      { code: "hvac", role: "offer_only", weight: 0 },
    ],
    teamMembershipIds: memberships.map((membership) => membership.id),
    targetDoorsPerRepDay: null,
    qualificationProfile: "detached_residential",
    marketCity: "Toledo",
    marketStateCode: "OH",
    pilotMode: true,
    targetingMode: "unscored_neutral",
  });
  if (campaign.idempotent) {
    await updateCampaign(context, campaign.campaign.id, {
      teamMembershipIds: memberships.map((membership) => membership.id),
      marketCity: "Toledo",
      marketStateCode: "OH",
      pilotMode: true,
      targetingMode: "unscored_neutral",
    });
  }
  const preview = await previewCampaign(context, campaign.campaign.id);

  process.stdout.write(JSON.stringify({
    database: EXPECTED_DATABASE,
    workspaceId: workspace.id,
    teamId: team.id,
    campaignId: campaign.campaign.id,
    campaignStatus: campaign.campaign.status,
    selectedManagerCount: memberships.length,
    johnManager: memberships.some((membership) => membership.userId === john.id),
    representativeCount: 0,
    idempotent: campaign.idempotent,
    territorySourceState: preview.territorySourceState,
    scoresHidden: preview.scoresHidden,
    matchedNeighborhoodCount: preview.matchedNeighborhoodCount,
    activationBlockers: preview.blockers,
  }) + "\n");
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : "S33 fixture failed");
  process.exit(1);
});
