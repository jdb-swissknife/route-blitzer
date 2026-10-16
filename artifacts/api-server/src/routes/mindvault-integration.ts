import { Router, type IRouter } from "express";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import {
  appointmentAssignmentEventsTable,
  appointmentsTable,
  blitzCampaignMembersTable,
  blitzCampaignProductsTable,
  blitzCampaignRegionsTable,
  blitzCampaignTargetsTable,
  blitzCampaignsTable,
  db,
  dealParticipantsTable,
  dealsTable,
  homeVisitsTable,
  jobStagesTable,
  productsTable,
  routePlanNeighborhoodsTable,
  routePlansTable,
  teamsTable,
  teamMembershipsTable,
  usersTable,
  visitRevisionsTable,
} from "@workspace/db";
import { requireMindVaultIntegration } from "../middlewares/mindvault-integration-auth";
import {
  CONNECTOR_CONTRACT_VERSION,
  type IntegrationRequestContext,
  sourceReference,
} from "../lib/mindvault-connector";
import {
  CONNECTOR_EXCLUDED_FIELDS,
  ConnectorSnapshotV1Schema,
  canonicalFactRef,
  sourceCorrection,
  type ConnectorSnapshotV1,
} from "../lib/mindvault-connector-contract";

const router: IRouter = Router();
export const MAX_PAGE_SIZE = 500;
export const MAX_WINDOW_DAYS = 31;

function ref(context: IntegrationRequestContext, path: string, factRef: string) {
  return sourceReference(context, path, factRef);
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function numericSetting(settings: Record<string, unknown> | null, key: string): number | null {
  const value = settings?.[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function workableDates(settings: Record<string, unknown> | null): string[] {
  const value = settings?.workableDates;
  if (!Array.isArray(value)) return [];
  const dates = value.filter((item): item is string => typeof item === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item));
  return [...new Set(dates)].sort();
}

export function parseWindow(query: Record<string, unknown>): { from: Date; to: Date; limit: number } | { error: string } {
  const now = new Date();
  const from = typeof query.from === "string" ? new Date(query.from) : new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const to = typeof query.to === "string" ? new Date(query.to) : now;
  const limit = typeof query.limit === "string" ? Number(query.limit) : 100;
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return { error: "from and to must be valid, ordered timestamps" };
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) return { error: `limit must be a whole number from 1 to ${MAX_PAGE_SIZE}` };
  if (to.getTime() - from.getTime() > MAX_WINDOW_DAYS * 24 * 60 * 60 * 1000) return { error: `reporting window cannot exceed ${MAX_WINDOW_DAYS} days` };
  return { from, to, limit };
}

async function scopedMembers(context: IntegrationRequestContext) {
  const rows = await db
    .select({
      membershipId: teamMembershipsTable.id,
      userId: teamMembershipsTable.userId,
      role: teamMembershipsTable.role,
      status: teamMembershipsTable.status,
      hiredAt: teamMembershipsTable.hiredAt,
      statusChangedAt: teamMembershipsTable.statusChangedAt,
      deactivatedAt: teamMembershipsTable.deactivatedAt,
      createdAt: teamMembershipsTable.createdAt,
      updatedAt: teamMembershipsTable.updatedAt,
    })
    .from(teamMembershipsTable)
    .innerJoin(usersTable, eq(teamMembershipsTable.userId, usersTable.id))
    .where(and(eq(teamMembershipsTable.teamId, context.teamId), inArray(teamMembershipsTable.id, context.memberIds)))
    .orderBy(asc(teamMembershipsTable.id));
  if (rows.length !== context.memberIds.length) throw new Error("configured member mapping is missing or cross-team");
  return rows;
}

function bounded<T>(rows: T[], limit: number, collection: string, truncated: string[]): T[] {
  if (rows.length > limit) truncated.push(collection);
  return rows.slice(0, limit);
}

function latestDate(...values: Array<Date | null | undefined>): Date | null {
  const actual = values.filter((value): value is Date => value instanceof Date && !Number.isNaN(value.getTime()));
  return actual.length ? new Date(Math.max(...actual.map((value) => value.getTime()))) : null;
}

function entityCorrection(kind: string, factRef: string, createdAt: Date, updatedAt: Date, lineage = 0) {
  const revision = Math.max(1, updatedAt.getTime()) * 1000 + Math.min(Math.max(0, lineage), 999);
  const status = updatedAt.getTime() > createdAt.getTime() || lineage > 0 ? "corrected" as const : "original" as const;
  return sourceCorrection(kind, factRef, updatedAt, revision, status);
}

export async function analyticalWatermark(context: IntegrationRequestContext): Promise<Date | null> {
  const result = await db.execute(sql`
    SELECT max(watermark) AS data_as_of FROM (
      SELECT max(c.updated_at) AS watermark FROM blitz_campaigns c
        WHERE c.workspace_id = ${context.workspaceId} AND c.team_id = ${context.teamId}
      UNION ALL
      SELECT max(v.visited_at) FROM home_visits v
        JOIN blitz_campaigns c ON c.id = v.blitz_campaign_id
        WHERE c.workspace_id = ${context.workspaceId} AND c.team_id = ${context.teamId}
      UNION ALL
      SELECT max(a.updated_at) FROM appointments a
        JOIN home_visits v ON v.id = a.home_visit_id
        JOIN blitz_campaigns c ON c.id = v.blitz_campaign_id
        WHERE c.workspace_id = ${context.workspaceId} AND c.team_id = ${context.teamId}
      UNION ALL
      SELECT max(d.updated_at) FROM deals d
        JOIN appointments a ON a.id = d.originating_appointment_id
        JOIN home_visits v ON v.id = a.home_visit_id
        JOIN blitz_campaigns c ON c.id = v.blitz_campaign_id
        WHERE c.workspace_id = ${context.workspaceId} AND c.team_id = ${context.teamId}
      UNION ALL
      SELECT max(j.updated_at) FROM job_stages j
        JOIN appointments a ON a.id = j.appointment_id
        JOIN home_visits v ON v.id = a.home_visit_id
        JOIN blitz_campaigns c ON c.id = v.blitz_campaign_id
        WHERE c.workspace_id = ${context.workspaceId} AND c.team_id = ${context.teamId}
    ) scoped_watermarks
  `);
  const raw = result.rows[0]?.data_as_of;
  if (raw instanceof Date) return raw;
  if (typeof raw === "string") {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

export async function buildSnapshot(context: IntegrationRequestContext, from: Date, to: Date, limit: number): Promise<ConnectorSnapshotV1> {
  const [team] = await db
    .select({ id: teamsTable.id, workspaceId: teamsTable.workspaceId, status: teamsTable.status })
    .from(teamsTable)
    .where(and(eq(teamsTable.id, context.teamId), eq(teamsTable.workspaceId, context.workspaceId)))
    .limit(1);
  if (!team || team.status !== "active") throw new Error("configured team mapping is missing or cross-workspace");

  const members = await scopedMembers(context);
  const membershipByUserId = new Map(members.map((member) => [member.userId, member]));
  const userIds = members.map((member) => member.userId);
  const memberFacts = members.map((member) => {
    const factRef = canonicalFactRef("membership", member.membershipId);
    const observedAt = latestDate(member.updatedAt, member.statusChangedAt, member.hiredAt)!;
    return {
      route_blitzer_member_ref: factRef,
      route_blitzer_user_ref: canonicalFactRef("user", member.userId),
      mapped_mindvault_member_ref: null,
      role: member.role as "leader" | "manager" | "rep",
      status: member.status as "active" | "paused" | "deactivated",
      effective_from: member.hiredAt.toISOString(),
      effective_to: iso(member.deactivatedAt),
      source_state: "source_observed" as const,
      correction: entityCorrection("member", factRef, member.createdAt, observedAt),
      authoritative_source: ref(context, `/teams/${context.teamId}/members/${member.membershipId}`, factRef),
    };
  });

  const truncated: string[] = [];
  const campaignRows = await db
    .select({
      id: blitzCampaignsTable.id, name: blitzCampaignsTable.name, status: blitzCampaignsTable.status,
      startDate: blitzCampaignsTable.startDate, endDate: blitzCampaignsTable.endDate, timezone: blitzCampaignsTable.timezone,
      targetDoorsPerRepDay: blitzCampaignsTable.targetDoorsPerRepDay, settings: blitzCampaignsTable.settings,
      createdAt: blitzCampaignsTable.createdAt,
      updatedAt: blitzCampaignsTable.updatedAt,
    })
    .from(blitzCampaignsTable)
    .where(and(eq(blitzCampaignsTable.workspaceId, context.workspaceId), eq(blitzCampaignsTable.teamId, context.teamId), lte(blitzCampaignsTable.startDate, dateOnly(to)), gte(blitzCampaignsTable.endDate, dateOnly(from))))
    .orderBy(asc(blitzCampaignsTable.id))
    .limit(limit + 1);
  const campaigns = bounded(campaignRows, limit, "campaign_facts", truncated);
  const rawCampaignIds = campaigns.map((campaign) => campaign.id);

  type CampaignMemberRow = { campaignId: number; membershipId: number; status: string; memberStatus: string };
  type CampaignProductRow = { campaignId: number; code: string; role: string; weight: number };
  type CampaignRegionRow = { campaignId: number; regionType: string; regionValue: string; stateCode: string | null };
  type CampaignTargetRow = { campaignId: number; sourceReadiness: Record<string, unknown> | null };
  let campaignMembers: CampaignMemberRow[] = [];
  let campaignProducts: CampaignProductRow[] = [];
  let campaignRegions: CampaignRegionRow[] = [];
  let campaignTargets: CampaignTargetRow[] = [];
  if (rawCampaignIds.length) {
    [campaignMembers, campaignProducts, campaignRegions, campaignTargets] = await Promise.all([
      db.select({ campaignId: blitzCampaignMembersTable.blitzCampaignId, membershipId: blitzCampaignMembersTable.teamMembershipId, status: blitzCampaignMembersTable.participationStatus, memberStatus: teamMembershipsTable.status })
        .from(blitzCampaignMembersTable)
        .innerJoin(teamMembershipsTable, eq(blitzCampaignMembersTable.teamMembershipId, teamMembershipsTable.id))
        .where(and(inArray(blitzCampaignMembersTable.blitzCampaignId, rawCampaignIds), eq(teamMembershipsTable.teamId, context.teamId))),
      db.select({ campaignId: blitzCampaignProductsTable.blitzCampaignId, code: productsTable.code, role: blitzCampaignProductsTable.role, weight: blitzCampaignProductsTable.weight }).from(blitzCampaignProductsTable).innerJoin(productsTable, eq(blitzCampaignProductsTable.productId, productsTable.id)).where(inArray(blitzCampaignProductsTable.blitzCampaignId, rawCampaignIds)),
      db.select({ campaignId: blitzCampaignRegionsTable.blitzCampaignId, regionType: blitzCampaignRegionsTable.regionType, regionValue: blitzCampaignRegionsTable.regionValue, stateCode: blitzCampaignRegionsTable.stateCode }).from(blitzCampaignRegionsTable).where(inArray(blitzCampaignRegionsTable.blitzCampaignId, rawCampaignIds)),
      db.select({ campaignId: blitzCampaignTargetsTable.blitzCampaignId, sourceReadiness: blitzCampaignTargetsTable.sourceReadiness }).from(blitzCampaignTargetsTable).where(inArray(blitzCampaignTargetsTable.blitzCampaignId, rawCampaignIds)),
    ]);
  }
  const configuredMembershipIds = new Set(context.memberIds);
  if (campaignMembers.some((member) => member.status === "selected" && !configuredMembershipIds.has(member.membershipId))) {
    throw new Error("configured member mapping omits a selected campaign member");
  }
  const activeMembershipIds = new Set(members.filter((member) => member.status === "active").map((member) => member.membershipId));
  const authorizedCampaignIds = new Set(campaignMembers.filter((member) => member.status === "selected" && member.memberStatus === "active" && activeMembershipIds.has(member.membershipId)).map((member) => member.campaignId));
  const authorizedCampaigns = campaigns.filter((campaign) => authorizedCampaignIds.has(campaign.id));
  const campaignIds = authorizedCampaigns.map((campaign) => campaign.id);

  const visitRowsRaw = campaignIds.length
    ? await db.select({
      id: homeVisitsTable.id, campaignId: homeVisitsTable.blitzCampaignId, userId: homeVisitsTable.repUserId,
      neighborhoodId: homeVisitsTable.neighborhoodId, visitedAt: homeVisitsTable.visitedAt, outcome: homeVisitsTable.outcome,
      nextActionDate: homeVisitsTable.nextActionDate, appointmentId: homeVisitsTable.appointmentId,
      productContext: homeVisitsTable.productContext, solarDisposition: homeVisitsTable.solarDisposition,
      noAdvertisingMail: homeVisitsTable.noAdvertisingMail,
    }).from(homeVisitsTable)
      .where(and(inArray(homeVisitsTable.blitzCampaignId, campaignIds), inArray(homeVisitsTable.repUserId, userIds), gte(homeVisitsTable.visitedAt, from), lte(homeVisitsTable.visitedAt, to)))
      .orderBy(asc(homeVisitsTable.visitedAt), asc(homeVisitsTable.id)).limit(limit + 1)
    : [];
  const visitRows = bounded(visitRowsRaw, limit, "visit_facts", truncated);
  const visitIds = visitRows.map((visit) => visit.id);

  const revisionRows = visitIds.length
    ? await db.select({ id: visitRevisionsTable.id, visitId: visitRevisionsTable.homeVisitId, revisedAt: visitRevisionsTable.revisedAt }).from(visitRevisionsTable).where(inArray(visitRevisionsTable.homeVisitId, visitIds)).orderBy(asc(visitRevisionsTable.id))
    : [];
  const visitRevision = new Map<number, { count: number; observedAt: Date }>();
  for (const row of revisionRows) {
    const current = visitRevision.get(row.visitId);
    visitRevision.set(row.visitId, { count: (current?.count ?? 0) + 1, observedAt: latestDate(current?.observedAt, row.revisedAt)! });
  }

  const appointmentRowsRaw = campaignIds.length
    ? await db.select({
      id: appointmentsTable.id, homeVisitId: appointmentsTable.homeVisitId, closerUserId: appointmentsTable.closerUserId,
      setterUserId: homeVisitsTable.repUserId,
      scheduledAt: appointmentsTable.scheduledAt, status: appointmentsTable.status, dealValueCents: appointmentsTable.dealValueCents,
      handoffAcceptanceState: appointmentsTable.handoffAcceptanceState, handoffPreparationState: appointmentsTable.handoffPreparationState,
      createdAt: appointmentsTable.createdAt, updatedAt: appointmentsTable.updatedAt,
    }).from(appointmentsTable)
      .innerJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .where(and(
        inArray(homeVisitsTable.blitzCampaignId, campaignIds),
        inArray(homeVisitsTable.repUserId, userIds),
        or(isNull(appointmentsTable.closerUserId), inArray(appointmentsTable.closerUserId, userIds)),
        gte(appointmentsTable.updatedAt, from),
        lte(appointmentsTable.updatedAt, to),
      ))
      .orderBy(asc(appointmentsTable.updatedAt), asc(appointmentsTable.id)).limit(limit + 1)
    : [];
  const appointmentRows = bounded(appointmentRowsRaw, limit, "appointment_facts", truncated);
  const appointmentIds = appointmentRows.map((appointment) => appointment.id);
  const assignmentRows = appointmentIds.length
    ? await db.select({ id: appointmentAssignmentEventsTable.id, appointmentId: appointmentAssignmentEventsTable.appointmentId, createdAt: appointmentAssignmentEventsTable.createdAt }).from(appointmentAssignmentEventsTable).where(inArray(appointmentAssignmentEventsTable.appointmentId, appointmentIds)).orderBy(asc(appointmentAssignmentEventsTable.id))
    : [];
  const assignmentCount = new Map<number, number>();
  for (const row of assignmentRows) assignmentCount.set(row.appointmentId, (assignmentCount.get(row.appointmentId) ?? 0) + 1);

  const dealRowsRaw = campaignIds.length
    ? await db.select({
      id: dealsTable.id, appointmentId: dealsTable.originatingAppointmentId, status: dealsTable.status,
      grossValueCents: dealsTable.grossValueCents, closedAt: dealsTable.closedAt,
      createdAt: dealsTable.createdAt, updatedAt: dealsTable.updatedAt,
    }).from(dealsTable)
      .innerJoin(appointmentsTable, eq(dealsTable.originatingAppointmentId, appointmentsTable.id))
      .innerJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .where(and(
        inArray(homeVisitsTable.blitzCampaignId, campaignIds),
        inArray(homeVisitsTable.repUserId, userIds),
        or(isNull(appointmentsTable.closerUserId), inArray(appointmentsTable.closerUserId, userIds)),
        gte(dealsTable.updatedAt, from),
        lte(dealsTable.updatedAt, to),
      ))
      .orderBy(asc(dealsTable.updatedAt), asc(dealsTable.id)).limit(limit + 1)
    : [];
  const dealRows = bounded(dealRowsRaw, limit, "deal_facts", truncated);
  const stageRowsRaw = campaignIds.length
    ? await db.select({
      id: jobStagesTable.id, appointmentId: jobStagesTable.appointmentId, ownerUserId: jobStagesTable.ownerUserId,
      stageType: jobStagesTable.stageType, status: jobStagesTable.status, scheduledAt: jobStagesTable.scheduledAt,
      completedAt: jobStagesTable.completedAt, outcome: jobStagesTable.outcome,
      createdAt: jobStagesTable.createdAt, updatedAt: jobStagesTable.updatedAt,
    }).from(jobStagesTable)
      .innerJoin(appointmentsTable, eq(jobStagesTable.appointmentId, appointmentsTable.id))
      .innerJoin(homeVisitsTable, eq(appointmentsTable.homeVisitId, homeVisitsTable.id))
      .where(and(
        inArray(homeVisitsTable.blitzCampaignId, campaignIds),
        inArray(homeVisitsTable.repUserId, userIds),
        inArray(jobStagesTable.ownerUserId, userIds),
        gte(jobStagesTable.updatedAt, from),
        lte(jobStagesTable.updatedAt, to),
      ))
      .orderBy(asc(jobStagesTable.updatedAt), asc(jobStagesTable.id)).limit(limit + 1)
    : [];
  const stageRows = bounded(stageRowsRaw, limit, "job_stage_facts", truncated);
  const participantRows = dealRows.length
    ? await db.select({ dealId: dealParticipantsTable.dealId, userId: dealParticipantsTable.userId, role: dealParticipantsTable.role }).from(dealParticipantsTable).where(inArray(dealParticipantsTable.dealId, dealRows.map((deal) => deal.id)))
    : [];

  const routeRowsRaw = campaignIds.length
    ? await db.select({ id: routePlansTable.id, campaignId: routePlansTable.blitzCampaignId, membershipId: routePlansTable.teamMembershipId, routeDate: routePlansTable.routeDate, status: routePlansTable.status, totalDoors: routePlansTable.totalDoors, createdAt: routePlansTable.createdAt, updatedAt: routePlansTable.updatedAt }).from(routePlansTable)
      .where(and(inArray(routePlansTable.blitzCampaignId, campaignIds), inArray(routePlansTable.teamMembershipId, [...activeMembershipIds]), gte(routePlansTable.routeDate, dateOnly(from)), lte(routePlansTable.routeDate, dateOnly(to))))
      .orderBy(asc(routePlansTable.routeDate), asc(routePlansTable.id)).limit(limit + 1)
    : [];
  const routes = bounded(routeRowsRaw, limit, "routes_summary", truncated);
  const routeIds = routes.map((route) => route.id);
  const routeStops = routeIds.length ? await db.select({ routeId: routePlanNeighborhoodsTable.routePlanId }).from(routePlanNeighborhoodsTable).where(inArray(routePlanNeighborhoodsTable.routePlanId, routeIds)) : [];

  const visitByID = new Map(visitRows.map((visit) => [visit.id, visit]));
  const appointmentByVisitID = new Map(appointmentRows.filter((appointment) => appointment.homeVisitId !== null).map((appointment) => [appointment.homeVisitId!, appointment]));
  const observedByCampaign = new Map<number, number>();
  for (const visit of visitRows) if (visit.campaignId) observedByCampaign.set(visit.campaignId, (observedByCampaign.get(visit.campaignId) ?? 0) + 1);

  const campaignFacts = authorizedCampaigns.map((campaign) => {
    const targets = campaignTargets.filter((target) => target.campaignId === campaign.id);
    const targetStates = targets.map((target) => target.sourceReadiness?.territorySourceState);
    const territorySourceState = targets.length === 0 || targetStates.some((state) => state === undefined) ? "territory_not_loaded" : targetStates.some((state) => state === "synthetic") ? "synthetic" : "verified";
    const selectedMembers = campaignMembers.filter((member) => member.campaignId === campaign.id && member.status === "selected" && activeMembershipIds.has(member.membershipId));
    const excludedCapacityMembers = campaignMembers.filter((member) => member.campaignId === campaign.id && member.status === "selected" && member.memberStatus !== "active");
    const dates = workableDates(campaign.settings);
    const explicitPlanned = numericSetting(campaign.settings, "plannedUnits");
    const capacity = campaign.targetDoorsPerRepDay === null ? null : campaign.targetDoorsPerRepDay * selectedMembers.length;
    const factRef = canonicalFactRef("campaign", campaign.id);
    return {
      campaign_ref: factRef, campaign_name: campaign.name, status: campaign.status,
      reporting: { start: campaign.startDate, end: campaign.endDate, timezone: campaign.timezone },
      approved_product_refs: campaignProducts.filter((product) => product.campaignId === campaign.id).map((product) => ({ code: product.code, role: product.role, weight: product.weight })),
      territory_refs: campaignRegions.filter((region) => region.campaignId === campaign.id).map((region) => ({ type: region.regionType, value: region.regionValue, state_code: region.stateCode })),
      market: { city: typeof campaign.settings?.marketCity === "string" ? campaign.settings.marketCity : null, state_code: typeof campaign.settings?.marketStateCode === "string" ? campaign.settings.marketStateCode : null },
      readiness: {
        pilot_mode: campaign.settings?.pilotMode === true, territory_source_state: territorySourceState as "territory_not_loaded" | "synthetic" | "verified",
        scores_hidden: campaign.settings?.hideScores === true, route_ordering: typeof campaign.settings?.routeOrdering === "string" ? campaign.settings.routeOrdering : "unspecified",
        targeting_mode: campaign.settings?.targetingMode === "unscored_neutral" || campaign.settings?.targetingMode === "scored" ? campaign.settings.targetingMode : null,
        built_target_count: targets.length,
      },
      target_doors_per_rep_day: campaign.targetDoorsPerRepDay, selected_member_count: selectedMembers.length,
      capacity_member_refs: selectedMembers.map((member) => canonicalFactRef("membership", member.membershipId)).sort(),
      excluded_capacity_member_refs: excludedCapacityMembers.map((member) => canonicalFactRef("membership", member.membershipId)).sort(),
      workable_dates: dates, planned_units: explicitPlanned, observed_units: observedByCampaign.get(campaign.id) ?? 0, capacity_per_day: capacity,
      source_freshness: campaign.updatedAt.toISOString(), source_state: "source_observed" as const,
      correction: entityCorrection("campaign", factRef, campaign.createdAt, campaign.updatedAt),
      authoritative_source: ref(context, `/blitz-campaigns/${campaign.id}`, factRef),
    };
  });

  const routeFacts = routes.map((route) => {
    const factRef = canonicalFactRef("route", route.id);
    return {
      route_ref: factRef, campaign_ref: route.campaignId ? canonicalFactRef("campaign", route.campaignId) : null, territory_ref: null,
      member_ref: route.membershipId ? canonicalFactRef("membership", route.membershipId) : null, route_date: route.routeDate, status: route.status,
      planned_stop_count: routeStops.filter((stop) => stop.routeId === route.id).length, completion_summary: { planned_doors: route.totalDoors },
      freshness: route.updatedAt.toISOString(), source_state: "source_observed" as const, correction: entityCorrection("route", factRef, route.createdAt, route.updatedAt),
      authoritative_source: ref(context, `/blitz-campaigns/${route.campaignId}/routes/${route.id}`, factRef),
    };
  });

  const visitFacts = visitRows.map((visit) => {
    const member = visit.userId ? membershipByUserId.get(visit.userId) : undefined;
    if (!member || !visit.campaignId) throw new Error("snapshot contained an unmapped member");
    const revision = visitRevision.get(visit.id);
    const factRef = canonicalFactRef("visit", visit.id);
    const appointment = appointmentByVisitID.get(visit.id);
    return {
      visit_ref: factRef, member_ref: canonicalFactRef("membership", member.membershipId), campaign_ref: canonicalFactRef("campaign", visit.campaignId),
      neighborhood_ref: canonicalFactRef("neighborhood", visit.neighborhoodId), observed_at: visit.visitedAt.toISOString(),
      normalized_outcome: visit.outcome as "not_home" | "callback" | "book" | "not_interested", callback_at: iso(visit.nextActionDate),
      ...(visit.noAdvertisingMail ? { restrictions: { noAdvertisingMail: true as const } } : {}),
      appointment_ref: appointment ? canonicalFactRef("appointment", appointment.id) : visit.appointmentId ? canonicalFactRef("appointment", visit.appointmentId) : null,
      approved_product_disposition: visit.productContext || visit.solarDisposition || null, source_state: "source_observed" as const,
      correction: sourceCorrection("visit", factRef, revision?.observedAt ?? visit.visitedAt, 1 + (revision?.count ?? 0)),
      authoritative_source: ref(context, `/visits/${visit.id}`, factRef),
    };
  });

  const appointmentFacts = appointmentRows.map((appointment) => {
    const setter = appointment.setterUserId ? membershipByUserId.get(appointment.setterUserId) : undefined;
    const closer = appointment.closerUserId ? membershipByUserId.get(appointment.closerUserId) : undefined;
    if (!setter || (appointment.closerUserId && !closer)) throw new Error("snapshot contained an unmapped member");
    const deal = dealRows.find((candidate) => candidate.appointmentId === appointment.id);
    const assignmentLineage = assignmentCount.get(appointment.id) ?? 0;
    const factRef = canonicalFactRef("appointment", appointment.id);
    const terminal = ["completed", "cancelled", "no_show", "rescheduled", "closed_won", "lost"].includes(appointment.status);
    return {
      appointment_ref: factRef, originating_visit_ref: appointment.homeVisitId ? canonicalFactRef("visit", appointment.homeVisitId) : null,
      setter_member_ref: canonicalFactRef("membership", setter.membershipId), closer_member_ref: closer ? canonicalFactRef("membership", closer.membershipId) : null,
      handoff_acceptance_state: (appointment.handoffAcceptanceState ?? (closer ? "assigned_unconfirmed" : "unassigned")) as "unassigned" | "assigned_unconfirmed" | "pending" | "accepted" | "declined",
      handoff_preparation_state: (appointment.handoffPreparationState ?? "unavailable") as "unavailable" | "pending" | "incomplete" | "complete",
      state: appointment.status as "scheduled" | "completed" | "cancelled" | "no_show" | "rescheduled" | "closed_won" | "lost",
      scheduled_at: iso(appointment.scheduledAt), completed_at: terminal ? iso(appointment.updatedAt) : null,
      closed_won_value_cents: appointment.status === "closed_won" ? appointment.dealValueCents : null,
      observed_at: appointment.updatedAt.toISOString(), deal_ref: deal ? canonicalFactRef("deal", deal.id) : null, source_state: "source_observed" as const,
      correction: entityCorrection("appointment", factRef, appointment.createdAt, appointment.updatedAt, assignmentLineage), authoritative_source: ref(context, `/appointments/${appointment.id}`, factRef),
    };
  });

  const attributionFacts = appointmentRows.map((appointment) => {
    const setter = appointment.setterUserId ? membershipByUserId.get(appointment.setterUserId) : undefined;
    const closer = appointment.closerUserId ? membershipByUserId.get(appointment.closerUserId) : undefined;
    if (!setter || (appointment.closerUserId && !closer)) throw new Error("snapshot contained an unmapped member");
    const deal = dealRows.find((candidate) => candidate.appointmentId === appointment.id);
    const participants = deal ? participantRows.filter((participant) => participant.dealId === deal.id) : [];
    const appointmentRef = canonicalFactRef("appointment", appointment.id);
    const assignmentLineage = assignmentCount.get(appointment.id) ?? 0;
    return {
      appointment_ref: appointmentRef, setter_member_ref: canonicalFactRef("membership", setter.membershipId), closer_member_ref: closer ? canonicalFactRef("membership", closer.membershipId) : null,
      deal_ref: deal ? canonicalFactRef("deal", deal.id) : null, setter_preserved_through_close: participants.some((participant) => participant.role === "setter" && participant.userId === appointment.setterUserId),
      closer_preserved_through_close: participants.some((participant) => participant.role === "closer" && participant.userId === appointment.closerUserId), source_state: "source_observed" as const,
      correction: entityCorrection("attribution", appointmentRef, appointment.createdAt, appointment.updatedAt, assignmentLineage), authoritative_source: ref(context, `/appointments/${appointment.id}`, appointmentRef),
    };
  });

  const dealFacts = dealRows.map((deal) => {
    const factRef = canonicalFactRef("deal", deal.id);
    return {
      deal_ref: factRef, appointment_ref: canonicalFactRef("appointment", deal.appointmentId), lifecycle_state: deal.status, gross_value_cents: deal.grossValueCents,
      closed_at: iso(deal.closedAt), source_state: "source_observed" as const, correction: entityCorrection("deal", factRef, deal.createdAt, deal.updatedAt),
      authoritative_source: ref(context, `/appointments/${deal.appointmentId}/attribution`, factRef),
    };
  });

  const jobStageFacts = stageRows.map((stage) => {
    const owner = membershipByUserId.get(stage.ownerUserId);
    if (!owner) throw new Error("snapshot contained an unmapped member");
    const factRef = canonicalFactRef("job-stage", stage.id);
    return {
      job_stage_ref: factRef, appointment_ref: canonicalFactRef("appointment", stage.appointmentId), owner_member_ref: canonicalFactRef("membership", owner.membershipId),
      stage: stage.stageType, state: stage.status, scheduled_at: iso(stage.scheduledAt), completed_at: iso(stage.completedAt), outcome: stage.outcome,
      source_state: "source_observed" as const, correction: entityCorrection("job-stage", factRef, stage.createdAt, stage.updatedAt),
      authoritative_source: ref(context, `/jobs/${stage.appointmentId}`, factRef),
    };
  });

  const dataAsOf = latestDate(
    ...authorizedCampaigns.map((campaign) => campaign.updatedAt), ...visitRows.map((visit) => visit.visitedAt),
    ...revisionRows.map((revision) => revision.revisedAt), ...appointmentRows.map((appointment) => appointment.updatedAt),
    ...dealRows.map((deal) => deal.updatedAt), ...stageRows.map((stage) => stage.updatedAt),
  );
  if (!dataAsOf) throw new Error("analytical source watermark unavailable");
  const reportRef = canonicalFactRef("report", `workspace:${context.workspaceId}:team:${context.teamId}`);
  const snapshot = {
    contract_version: CONNECTOR_CONTRACT_VERSION, source_system: "route_blitzer" as const, source_environment: context.sourceEnvironment, source_version: context.sourceVersion,
    workspace_ref: canonicalFactRef("workspace", context.workspaceId), team_ref: canonicalFactRef("team", context.teamId),
    generated_at: new Date().toISOString(), data_as_of: dataAsOf.toISOString(), requested_window: { from: from.toISOString(), to: to.toISOString() },
    completeness: truncated.length ? "partial" as const : "complete" as const, next_cursor: null,
    continuation: { supported: false as const, truncated_collections: [...new Set(truncated)].sort(), retry_with_limit_at_most: MAX_PAGE_SIZE },
    members: memberFacts, campaign_facts: campaignFacts, routes_summary: routeFacts, visit_facts: visitFacts, appointment_facts: appointmentFacts,
    attribution_facts: attributionFacts, deal_facts: dealFacts, job_stage_facts: jobStageFacts,
    authoritative_report: ref(context, "/manager", reportRef), excluded_fields: [...CONNECTOR_EXCLUDED_FIELDS],
  };
  return ConnectorSnapshotV1Schema.parse(snapshot);
}

router.get("/integrations/mindvault/v1/capabilities", requireMindVaultIntegration("field_sales.health:read"), (req, res) => {
  const context = req.mindVaultIntegration!;
  res.json({
    contract_version: CONNECTOR_CONTRACT_VERSION, source_system: "route_blitzer", source_environment: context.sourceEnvironment,
    workspace_ref: canonicalFactRef("workspace", context.workspaceId), team_ref: canonicalFactRef("team", context.teamId), enabled_read_scopes: context.scopes,
    supported_fact_types: ["members", "campaign_facts", "routes_summary", "visit_facts", "appointment_facts", "attribution_facts", "deal_facts", "job_stage_facts"],
    completeness_states: ["complete", "partial"], identity_type: "prefixed_source_fact_reference", member_identity: "team_membership",
    limitations: { writes: false, changes_endpoint: false, media_transfer: false, transcript_transfer: false, maps_transfer: false, home_records_transfer: false, appointment_notes_transfer: false },
  });
});

router.get("/integrations/mindvault/v1/health", requireMindVaultIntegration("field_sales.health:read"), async (req, res): Promise<void> => {
  const context = req.mindVaultIntegration!;
  const checkedAt = new Date();
  try {
    const watermark = await analyticalWatermark(context);
    if (!watermark) {
      res.status(503).json({ state: "degraded", checked_at: checkedAt.toISOString(), source_version: context.sourceVersion, data_as_of: null, detail: "analytical source watermark unavailable" });
      return;
    }
    res.json({ state: "healthy", checked_at: checkedAt.toISOString(), source_version: context.sourceVersion, data_as_of: watermark.toISOString(), detail: "read-only analytical source available" });
  } catch {
    res.status(503).json({ state: "degraded", checked_at: checkedAt.toISOString(), source_version: context.sourceVersion, data_as_of: null, detail: "analytical source read unavailable" });
  }
});

router.get("/integrations/mindvault/v1/field-sales/snapshot", requireMindVaultIntegration("field_sales.snapshot:read"), async (req, res): Promise<void> => {
  const parsed = parseWindow(req.query as Record<string, unknown>);
  if ("error" in parsed) {
    res.status(400).json({ error: parsed.error, code: "SNAPSHOT_WINDOW_INVALID" });
    return;
  }
  try {
    res.json(await buildSnapshot(req.mindVaultIntegration!, parsed.from, parsed.to, parsed.limit));
  } catch (error) {
    const message = error instanceof Error ? error.message : "snapshot unavailable";
    if (message.includes("mapping") || message.includes("unmapped") || message.includes("cross-team") || message.includes("cross-workspace")) {
      res.status(403).json({ error: "Snapshot authorization mapping is unsafe", code: "INTEGRATION_MAPPING_REJECTED" });
      return;
    }
    res.status(503).json({ error: "Field Sales snapshot unavailable", code: "SNAPSHOT_UNAVAILABLE" });
  }
});

export default router;
