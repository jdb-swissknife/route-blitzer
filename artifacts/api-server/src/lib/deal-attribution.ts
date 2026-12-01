import { eq, inArray, sql } from "drizzle-orm";
import { creditFor } from "./callback-policy";
import { knownSetterUserId } from "./calendar-queries";
import {
  db,
  appointmentAssignmentEventsTable,
  appointmentsTable,
  dealParticipantsTable,
  dealsTable,
  homeVisitsTable,
  usersTable,
} from "@workspace/db";

export async function recordAppointmentAssignment(params: {
  appointmentId: number;
  fromCloserUserId: number | null;
  toCloserUserId: number | null;
  changedByUserId: number | null;
  reason?: string | null;
}): Promise<void> {
  await db.insert(appointmentAssignmentEventsTable).values({
    appointmentId: params.appointmentId,
    fromCloserUserId: params.fromCloserUserId,
    toCloserUserId: params.toCloserUserId,
    changedByUserId: params.changedByUserId,
    reason: params.reason?.trim() || null,
  });
}

export async function ensureDealForClosedWon(params: {
  appointmentId: number;
  actualCloserUserId?: number | null;
}): Promise<{ id: number } | null> {
  const [source] = await db
    .select({
      appointmentId: appointmentsTable.id,
      homeId: appointmentsTable.homeId,
      homeVisitId: appointmentsTable.homeVisitId,
      closerUserId: appointmentsTable.closerUserId,
      status: appointmentsTable.status,
      dealValueCents: appointmentsTable.dealValueCents,
      setterUserId: knownSetterUserId,
    })
    .from(appointmentsTable)
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .where(eq(appointmentsTable.id, params.appointmentId))
    .limit(1);

  if (!source || source.status !== "closed_won") return null;

  const [deal] = await db
    .insert(dealsTable)
    .values({
      homeId: source.homeId,
      originatingVisitId: source.homeVisitId,
      originatingAppointmentId: source.appointmentId,
      status: "closed_won",
      grossValueCents: source.dealValueCents,
      currency: "USD",
      closedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: dealsTable.originatingAppointmentId,
      set: {
        homeId: source.homeId,
        originatingVisitId: source.homeVisitId,
        status: "closed_won",
        grossValueCents: source.dealValueCents,
        updatedAt: new Date(),
      },
    })
    .returning({ id: dealsTable.id });

  if (!deal) return null;

  const closerUserId = params.actualCloserUserId ?? source.closerUserId;
  const participants = creditFor(source.setterUserId, closerUserId).map(
    (p) => ({ ...p, dealId: deal.id }),
  );

  // Reconcile active credit, never delete financial/audit history. Serialize
  // reprocessing for this deal so a historical split cannot remain active.
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from deals where id=${deal.id} for update`);
    const existing = await tx
      .select()
      .from(dealParticipantsTable)
      .where(eq(dealParticipantsTable.dealId, deal.id));
    for (const old of existing) {
      if (
        !old.endedAt &&
        !participants.some(
          (p) => p.userId === old.userId && p.role === old.role,
        )
      )
        await tx
          .update(dealParticipantsTable)
          .set({ endedAt: new Date() })
          .where(eq(dealParticipantsTable.id, old.id));
    }
    for (const participant of participants)
      await tx
        .insert(dealParticipantsTable)
        .values(participant)
        .onConflictDoUpdate({
          target: [
            dealParticipantsTable.dealId,
            dealParticipantsTable.userId,
            dealParticipantsTable.role,
          ],
          set: { endedAt: null, creditPercent: participant.creditPercent },
        });
  });

  return deal;
}

export async function getAppointmentAttribution(appointmentId: number) {
  const [appointment] = await db
    .select({
      createdByUserId: appointmentsTable.createdByUserId,
      homeVisitId: appointmentsTable.homeVisitId,
      setterUserId: knownSetterUserId,
    })
    .from(appointmentsTable)
    .leftJoin(
      homeVisitsTable,
      eq(appointmentsTable.homeVisitId, homeVisitsTable.id),
    )
    .where(eq(appointmentsTable.id, appointmentId))
    .limit(1);
  const [deal] = await db
    .select()
    .from(dealsTable)
    .where(eq(dealsTable.originatingAppointmentId, appointmentId))
    .limit(1);
  const assignmentEvents = await db
    .select()
    .from(appointmentAssignmentEventsTable)
    .where(eq(appointmentAssignmentEventsTable.appointmentId, appointmentId))
    .orderBy(appointmentAssignmentEventsTable.createdAt);

  const participantUserIds = deal
    ? (
        await db
          .select({ userId: dealParticipantsTable.userId })
          .from(dealParticipantsTable)
          .where(eq(dealParticipantsTable.dealId, deal.id))
      ).map((participant) => participant.userId)
    : [];
  const eventUserIds = assignmentEvents.flatMap((event) => [
    event.fromCloserUserId,
    event.toCloserUserId,
    event.changedByUserId,
  ]);
  const userIds = [
    ...new Set(
      [
        ...participantUserIds,
        ...eventUserIds,
        appointment?.setterUserId ?? null,
        appointment?.createdByUserId ?? null,
      ].filter((id): id is number => id !== null),
    ),
  ];
  const users =
    userIds.length > 0
      ? await db
          .select({
            id: usersTable.id,
            username: usersTable.username,
            firstName: usersTable.firstName,
            lastName: usersTable.lastName,
          })
          .from(usersTable)
          .where(inArray(usersTable.id, userIds))
      : [];
  const userById = new Map(users.map((user) => [user.id, user]));

  const participants = deal
    ? await db
        .select({
          userId: dealParticipantsTable.userId,
          role: dealParticipantsTable.role,
          creditPercent: dealParticipantsTable.creditPercent,
          assignedAt: dealParticipantsTable.assignedAt,
          endedAt: dealParticipantsTable.endedAt,
          source: dealParticipantsTable.source,
        })
        .from(dealParticipantsTable)
        .where(eq(dealParticipantsTable.dealId, deal.id))
        .orderBy(dealParticipantsTable.assignedAt)
    : [];

  return {
    deal: deal ?? null,
    setter: appointment?.setterUserId
      ? (userById.get(appointment.setterUserId) ?? null)
      : null,
    appointmentCreator: appointment?.createdByUserId
      ? (userById.get(appointment.createdByUserId) ?? null)
      : null,
    participants: participants.map((participant) => ({
      ...participant,
      user: userById.get(participant.userId) ?? null,
    })),
    assignmentEvents: assignmentEvents.map((event) => ({
      ...event,
      fromCloser: event.fromCloserUserId
        ? (userById.get(event.fromCloserUserId) ?? null)
        : null,
      toCloser: event.toCloserUserId
        ? (userById.get(event.toCloserUserId) ?? null)
        : null,
      changedBy: event.changedByUserId
        ? (userById.get(event.changedByUserId) ?? null)
        : null,
    })),
  };
}

export async function getDealById(dealId: number) {
  const [deal] = await db
    .select()
    .from(dealsTable)
    .where(eq(dealsTable.id, dealId))
    .limit(1);
  if (!deal) return null;
  const [attribution] = await Promise.all([
    getAppointmentAttribution(deal.originatingAppointmentId),
  ]);
  return attribution.deal?.id === deal.id
    ? attribution
    : { ...attribution, deal };
}
