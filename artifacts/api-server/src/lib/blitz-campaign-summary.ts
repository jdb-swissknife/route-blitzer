import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { standingCampaign } from "./connected-staging";
import {
  appointmentsTable,
  blitzCampaignMembersTable,
  blitzCampaignProductsTable,
  blitzCampaignRegionsTable,
  blitzCampaignTargetsTable,
  db,
  homeVisitProductsTable,
  homeVisitsTable,
  homesTable,
  neighborhoodsTable,
  productsTable,
  teamMembershipsTable,
  usersTable,
} from "@workspace/db";
import { estimatedDoorsFromBreakdown, requireCampaignInContext, type CampaignContext } from "./blitz-campaigns";

function dateDiff(from: string, to: string): number {
  const start = new Date(`${from}T00:00:00.000Z`).getTime();
  const end = new Date(`${to}T00:00:00.000Z`).getTime();
  return Math.round((end - start) / 86_400_000);
}

function calendarDateInTimezone(timezone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

function campaignDay(campaign: { id: number; startDate: string; endDate: string; timezone: string; status: string }) {
  const today = calendarDateInTimezone(campaign.timezone);
  const totalDays = dateDiff(campaign.startDate, campaign.endDate) + 1;
  const dayNumber = today < campaign.startDate || today > campaign.endDate
    ? null
    : dateDiff(campaign.startDate, today) + 1;
  const state = today < campaign.startDate
    ? "upcoming"
    : today > campaign.endDate
      ? "expired"
      : campaign.status === "completed" || campaign.status === "archived"
        ? "completed"
        : "active";
  return {
    today,
    dayNumber,
    totalDays,
    daysRemaining: today < campaign.startDate ? totalDays : today > campaign.endDate ? 0 : dateDiff(today, campaign.endDate),
    state: standingCampaign(campaign.id) && campaign.status === "active" ? "active" : state,
    standingPrivateStaging: standingCampaign(campaign.id),
  } as const;
}

function displayName(user: { firstName: string | null; lastName: string | null; username: string }): string {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username;
}

function emptyOutcomeCounts() {
  return { visits: 0, doorsVisited: 0, conversations: 0, callbacks: 0, appointmentsBooked: 0, bookRate: 0, closedWonCount: 0, soldValueCents: 0 };
}

function addVisitOutcome(target: ReturnType<typeof emptyOutcomeCounts>, visit: { id: number; homeId: number | null; outcome: string }, seenHomes: Set<number>) {
  target.visits += 1;
  const homeKey = visit.homeId ?? visit.id;
  if (!seenHomes.has(homeKey)) {
    seenHomes.add(homeKey);
    target.doorsVisited += 1;
  }
  if (["book", "callback", "not_interested"].includes(visit.outcome)) target.conversations += 1;
  if (visit.outcome === "callback") target.callbacks += 1;
}

function finishOutcomeCounts(target: ReturnType<typeof emptyOutcomeCounts>) {
  target.bookRate = target.visits > 0 ? Math.round((target.appointmentsBooked / target.visits) * 1000) / 10 : 0;
  return target;
}

export async function getCampaignSummary(context: CampaignContext, campaignId: number) {
  const campaign = await requireCampaignInContext(campaignId, context);
  const [regions, campaignProducts, campaignMembers, targetRows, visitRows] = await Promise.all([
    db
      .select()
      .from(blitzCampaignRegionsTable)
      .where(eq(blitzCampaignRegionsTable.blitzCampaignId, campaignId))
      .orderBy(asc(blitzCampaignRegionsTable.regionValue)),
    db
      .select({
        id: blitzCampaignProductsTable.id,
        productId: productsTable.id,
        code: productsTable.code,
        name: productsTable.name,
        role: blitzCampaignProductsTable.role,
        weight: blitzCampaignProductsTable.weight,
      })
      .from(blitzCampaignProductsTable)
      .innerJoin(productsTable, eq(blitzCampaignProductsTable.productId, productsTable.id))
      .where(eq(blitzCampaignProductsTable.blitzCampaignId, campaignId))
      .orderBy(asc(productsTable.code)),
    db
      .select({
        id: blitzCampaignMembersTable.id,
        teamMembershipId: blitzCampaignMembersTable.teamMembershipId,
        campaignRole: blitzCampaignMembersTable.campaignRole,
        participationStatus: blitzCampaignMembersTable.participationStatus,
        userId: teamMembershipsTable.userId,
        membershipRole: teamMembershipsTable.role,
        membershipStatus: teamMembershipsTable.status,
        username: usersTable.username,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
      })
      .from(blitzCampaignMembersTable)
      .innerJoin(teamMembershipsTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
      .innerJoin(usersTable, eq(teamMembershipsTable.userId, usersTable.id))
      .where(eq(blitzCampaignMembersTable.blitzCampaignId, campaignId))
      .orderBy(asc(usersTable.username)),
    db
      .select({
        id: blitzCampaignTargetsTable.id,
        status: blitzCampaignTargetsTable.status,
        neighborhoodId: blitzCampaignTargetsTable.neighborhoodId,
        zip: neighborhoodsTable.zip,
        scoreBreakdown: neighborhoodsTable.scoreBreakdown,
      })
      .from(blitzCampaignTargetsTable)
      .innerJoin(neighborhoodsTable, eq(blitzCampaignTargetsTable.neighborhoodId, neighborhoodsTable.id))
      .where(and(eq(blitzCampaignTargetsTable.blitzCampaignId, campaignId), inArray(blitzCampaignTargetsTable.status, ["eligible", "selected", "completed"]))),
    db
      .select({
        id: homeVisitsTable.id,
        neighborhoodId: homeVisitsTable.neighborhoodId,
        homeId: homeVisitsTable.homeId,
        repUserId: homeVisitsTable.repUserId,
        repName: homeVisitsTable.repName,
        outcome: homeVisitsTable.outcome,
        zip: neighborhoodsTable.zip,
      })
      .from(homeVisitsTable)
      .leftJoin(neighborhoodsTable, eq(homeVisitsTable.neighborhoodId, neighborhoodsTable.id))
      .where(eq(homeVisitsTable.blitzCampaignId, campaignId)),
  ]);

  const targetNeighborhoodIds = targetRows.map((row) => row.neighborhoodId);
  const homeCounts = targetNeighborhoodIds.length === 0
    ? []
    : await db
        .select({ neighborhoodId: homesTable.neighborhoodId, count: sql<number>`count(*)::int` })
        .from(homesTable)
        .where(inArray(homesTable.neighborhoodId, targetNeighborhoodIds))
        .groupBy(homesTable.neighborhoodId);
  const homeCountByNeighborhood = new Map(homeCounts.map((row) => [row.neighborhoodId, row.count]));
  const estimatedDoors = targetRows.reduce((sum, row) => sum + (estimatedDoorsFromBreakdown(row.scoreBreakdown) || homeCountByNeighborhood.get(row.neighborhoodId) || 0), 0);

  const visitIds = visitRows.map((visit) => visit.id);
  const appointmentRows = visitIds.length === 0
    ? []
    : await db
        .select({ homeVisitId: appointmentsTable.homeVisitId, status: appointmentsTable.status, dealValueCents: appointmentsTable.dealValueCents })
        .from(appointmentsTable)
        .where(and(inArray(appointmentsTable.homeVisitId, visitIds), ne(appointmentsTable.status, "cancelled")));

  const productInterestRows = visitIds.length === 0
    ? []
    : await db
        .select({
          homeVisitId: homeVisitProductsTable.homeVisitId,
          productId: homeVisitProductsTable.productId,
          productCode: productsTable.code,
          productName: productsTable.name,
          interestLevel: homeVisitProductsTable.interestLevel,
          result: homeVisitProductsTable.result,
        })
        .from(homeVisitProductsTable)
        .innerJoin(productsTable, eq(homeVisitProductsTable.productId, productsTable.id))
        .where(inArray(homeVisitProductsTable.homeVisitId, visitIds));

  const appointmentsByVisit = new Map<number, typeof appointmentRows>();
  for (const appointment of appointmentRows) {
    if (appointment.homeVisitId === null) continue;
    const rows = appointmentsByVisit.get(appointment.homeVisitId) ?? [];
    rows.push(appointment);
    appointmentsByVisit.set(appointment.homeVisitId, rows);
  }

  const byRep = new Map<number | string, ReturnType<typeof emptyOutcomeCounts> & { repUserId: number | null; repName: string }>();
  const byZip = new Map<string, ReturnType<typeof emptyOutcomeCounts> & { zip: string }>();
  const seenHomesByRep = new Map<number | string, Set<number>>();
  const seenHomesByZip = new Map<string, Set<number>>();
  const seenOverallHomes = new Set<number>();
  const overall = emptyOutcomeCounts();
  const visitIdsWithInterest = new Set(productInterestRows.map((row) => row.homeVisitId));

  for (const visit of visitRows) {
    addVisitOutcome(overall, visit, seenOverallHomes);
    const repKey = visit.repUserId ?? `legacy:${visit.repName ?? "unassigned"}`;
    const rep = byRep.get(repKey) ?? { ...emptyOutcomeCounts(), repUserId: visit.repUserId, repName: visit.repName ?? "Unassigned" };
    const repHomes = seenHomesByRep.get(repKey) ?? new Set<number>();
    addVisitOutcome(rep, visit, repHomes);
    seenHomesByRep.set(repKey, repHomes);
    byRep.set(repKey, rep);
    const zip = visit.zip ?? "Unknown";
    const zipRow = byZip.get(zip) ?? { ...emptyOutcomeCounts(), zip };
    const zipHomes = seenHomesByZip.get(zip) ?? new Set<number>();
    addVisitOutcome(zipRow, visit, zipHomes);
    seenHomesByZip.set(zip, zipHomes);
    byZip.set(zip, zipRow);

    for (const appointment of appointmentsByVisit.get(visit.id) ?? []) {
      rep.appointmentsBooked += 1;
      zipRow.appointmentsBooked += 1;
      overall.appointmentsBooked += 1;
      if (appointment.status === "closed_won") {
        const value = Number(appointment.dealValueCents ?? 0);
        rep.closedWonCount += 1;
        rep.soldValueCents += value;
        zipRow.closedWonCount += 1;
        zipRow.soldValueCents += value;
        overall.closedWonCount += 1;
        overall.soldValueCents += value;
      }
    }
  }

  const byProductMap = new Map<string, {
    productId: number;
    code: string;
    name: string;
    explicitInterestRows: number;
    visits: number;
    high: number;
    medium: number;
    low: number;
    unknown: number;
    results: Record<string, number>;
  }>();
  for (const product of campaignProducts) {
    byProductMap.set(product.code, { productId: product.productId, code: product.code, name: product.name, explicitInterestRows: 0, visits: 0, high: 0, medium: 0, low: 0, unknown: 0, results: {} });
  }
  for (const row of productInterestRows) {
    const product = byProductMap.get(row.productCode) ?? { productId: row.productId, code: row.productCode, name: row.productName, explicitInterestRows: 0, visits: 0, high: 0, medium: 0, low: 0, unknown: 0, results: {} };
    product.explicitInterestRows += 1;
    product.visits += 1;
    if (row.interestLevel === "high" || row.interestLevel === "medium" || row.interestLevel === "low" || row.interestLevel === "unknown") product[row.interestLevel] += 1;
    if (row.result) product.results[row.result] = (product.results[row.result] ?? 0) + 1;
    byProductMap.set(row.productCode, product);
  }

  for (const row of [overall, ...byRep.values(), ...byZip.values()]) finishOutcomeCounts(row);
  const selectedMemberCount = campaignMembers.filter((member) => member.participationStatus === "selected").length;
  const currentDay = campaignDay(campaign);

  return {
    campaign: {
      ...campaign,
      currentDay,
    },
    context: { workspaceId: context.workspaceId, teamId: context.teamId },
    regions,
    products: campaignProducts,
    members: campaignMembers.map((member) => ({ ...member, displayName: displayName(member) })),
    progress: {
      targetNeighborhoodCount: targetRows.length,
      builtTargetCount: targetRows.length,
      estimatedDoors,
      selectedMemberCount,
      attributedVisits: overall.visits,
      doorsVisited: overall.doorsVisited,
      conversations: overall.conversations,
      callbacks: overall.callbacks,
      appointmentsBooked: overall.appointmentsBooked,
      bookRate: overall.bookRate,
      bookRateDenominator: "attributed campaign visits",
      closedWonCount: overall.closedWonCount,
      soldValueCents: overall.soldValueCents,
    },
    byRep: [...byRep.values()],
    byZip: [...byZip.values()].sort((a, b) => a.zip.localeCompare(b.zip)),
    byProduct: [...byProductMap.values()].sort((a, b) => a.code.localeCompare(b.code)),
    productInterest: {
      capturedVisitCount: visitIdsWithInterest.size,
      notCapturedVisitCount: Math.max(overall.visits - visitIdsWithInterest.size, 0),
      missingDataLabel: "unknown / not captured",
      rows: productInterestRows.length,
    },
    limitations: [
      "Campaign attribution includes only visits explicitly attributed by the backend from active campaign targets and authenticated membership context.",
      "Product results include only explicit visit-product rows; campaign product selection is availability, not homeowner interest.",
      "Closed-won and sold value include only appointments linked directly to an attributed visit; no address or campaign-date heuristic is used.",
    ],
  };
}
