import { and, eq } from "drizzle-orm";
import {
  blitzCampaignMembersTable,
  blitzCampaignProductsTable,
  blitzCampaignRegionsTable,
  blitzCampaignTargetsTable,
  blitzCampaignsTable,
  db,
  neighborhoodsTable,
} from "@workspace/db";

const EXPECTED_DATABASE = "route_blitzer_blitz_test";
const SOURCE_CAMPAIGN_SLUG = "toledo-solar-blitz";
const FIXTURE_SLUG = "s36-toledo-solar-d2d-workflow";

function assertDisposableDatabase(): void {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is required");
  const url = new URL(raw);
  const localSocket = url.hostname === "" && url.searchParams.get("host") === "/var/run/postgresql";
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if ((!localSocket && !localHost) || url.pathname !== `/${EXPECTED_DATABASE}`) {
    throw new Error(`S36 fixture is restricted to local ${EXPECTED_DATABASE}`);
  }
}

async function main(): Promise<void> {
  assertDisposableDatabase();

  const [source] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(eq(blitzCampaignsTable.slug, SOURCE_CAMPAIGN_SLUG))
    .limit(1);
  if (!source) throw new Error(`Missing source campaign ${SOURCE_CAMPAIGN_SLUG}`);

  const [existing] = await db
    .select()
    .from(blitzCampaignsTable)
    .where(and(eq(blitzCampaignsTable.workspaceId, source.workspaceId), eq(blitzCampaignsTable.slug, FIXTURE_SLUG)))
    .limit(1);
  const [campaign] = existing
    ? await db
        .update(blitzCampaignsTable)
        .set({ settings: { ...(existing.settings ?? {}), pilotMode: false } })
        .where(eq(blitzCampaignsTable.id, existing.id))
        .returning()
    : await db
        .insert(blitzCampaignsTable)
        .values({
          workspaceId: source.workspaceId,
          teamId: source.teamId,
          marketSlug: "toledo-ohio-solar-synthetic",
          name: "Toledo Solar D2D Workflow Test (synthetic)",
          slug: FIXTURE_SLUG,
          objective: "Disposable end-to-end D2D workflow acceptance fixture; contains no real territory or homeowner data.",
          status: "active",
          timezone: source.timezone,
          startDate: source.startDate,
          endDate: source.endDate,
          targetDoorsPerRepDay: source.targetDoorsPerRepDay,
          settings: {
            ...(source.settings ?? {}),
            pilotMode: false,
            targetingMode: "unscored_neutral",
            hideScores: true,
            routeOrdering: "neutral",
            syntheticFixture: true,
          },
          createdByUserId: source.createdByUserId,
          activatedAt: new Date(),
        })
        .returning();
  if (!campaign) throw new Error("Could not create synthetic campaign");

  const sourceRegions = await db
    .select()
    .from(blitzCampaignRegionsTable)
    .where(eq(blitzCampaignRegionsTable.blitzCampaignId, source.id));
  for (const region of sourceRegions) {
    await db
      .insert(blitzCampaignRegionsTable)
      .values({
        blitzCampaignId: campaign.id,
        regionType: region.regionType,
        regionValue: region.regionValue,
        stateCode: "OH",
        countryCode: "US",
      })
      .onConflictDoNothing();
  }

  const sourceProducts = await db
    .select()
    .from(blitzCampaignProductsTable)
    .where(eq(blitzCampaignProductsTable.blitzCampaignId, source.id));
  for (const product of sourceProducts) {
    await db
      .insert(blitzCampaignProductsTable)
      .values({
        blitzCampaignId: campaign.id,
        productId: product.productId,
        role: product.role,
        weight: product.weight,
        scoreProfileKey: null,
      })
      .onConflictDoNothing();
  }

  const sourceMembers = await db
    .select()
    .from(blitzCampaignMembersTable)
    .where(eq(blitzCampaignMembersTable.blitzCampaignId, source.id));
  for (const member of sourceMembers) {
    await db
      .insert(blitzCampaignMembersTable)
      .values({
        blitzCampaignId: campaign.id,
        teamMembershipId: member.teamMembershipId,
        campaignRole: member.campaignRole,
        participationStatus: "selected",
      })
      .onConflictDoNothing();
  }

  const [existingNeighborhood] = await db
    .select()
    .from(neighborhoodsTable)
    .where(eq(neighborhoodsTable.name, "S36 Synthetic Toledo Neighborhood"))
    .limit(1);
  const [neighborhood] = existingNeighborhood
    ? [existingNeighborhood]
    : await db
        .insert(neighborhoodsTable)
        .values({
          name: "S36 Synthetic Toledo Neighborhood",
          city: "Toledo",
          zip: "43551",
          county: "Synthetic County",
          startAddress: "1 S36 Synthetic Way",
          latitude: 41.6528,
          longitude: -83.5379,
          knockScore: 0,
          scoreTier: "skip",
          scoreBreakdown: JSON.stringify({ synthetic: true, targeting: "unscored_neutral" }),
          notes: "S36 synthetic fixture only; no real neighborhood, homeowner, or public-record data.",
        })
        .returning();
  if (!neighborhood) throw new Error("Could not create synthetic neighborhood");

  await db
    .insert(blitzCampaignTargetsTable)
    .values({
      blitzCampaignId: campaign.id,
      neighborhoodId: neighborhood.id,
      status: "eligible",
      combinedScore: null,
      scoreTier: null,
      scoreModelVersion: null,
      scoreBreakdown: null,
      sourceReadiness: {
        territorySourceState: "synthetic",
        sourceLabel: "S36 disposable D2D workflow fixture",
        verified: false,
        synthetic: true,
      },
    })
    .onConflictDoUpdate({
      target: [blitzCampaignTargetsTable.blitzCampaignId, blitzCampaignTargetsTable.neighborhoodId],
      set: {
        status: "eligible",
        combinedScore: null,
        scoreTier: null,
        scoreModelVersion: null,
        scoreBreakdown: null,
        sourceReadiness: {
          territorySourceState: "synthetic",
          sourceLabel: "S36 disposable D2D workflow fixture",
          verified: false,
          synthetic: true,
        },
      },
    });

  process.stdout.write(JSON.stringify({
    database: EXPECTED_DATABASE,
    campaignId: campaign.id,
    campaignSlug: campaign.slug,
    campaignStatus: campaign.status,
    neighborhoodId: neighborhood.id,
    neighborhood: neighborhood.name,
    city: neighborhood.city,
    zip: neighborhood.zip,
    synthetic: true,
    sourceCampaignId: source.id,
    sourceCampaignStatus: source.status,
  }) + "\n");
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : "S36 fixture failed");
  process.exit(1);
});
