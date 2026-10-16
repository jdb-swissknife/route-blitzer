import { and, eq, ilike, sql } from "drizzle-orm";
import { db, invitesTable, teamsTable, usersTable } from "@workspace/db";
import { GEORGIA_ROSTER, GEORGIA_TEAM } from "./georgia-bootstrap";
import { generateToken, generateShortCode } from "./password";

// Called only after the ordinary manager authorization middleware. No delivery.
export async function createApprovedGeorgiaInvite(input: {teamId: number; createdBy: number; firstName: string; lastName: string; role: string; email: string | null}) {
  const [team] = await db.select().from(teamsTable).where(eq(teamsTable.id, input.teamId));
  if (team?.slug !== GEORGIA_TEAM) return null; // Other isolated test teams retain ordinary behavior.
  if (!GEORGIA_ROSTER.some(r => r.firstName === input.firstName && r.lastName === input.lastName && r.role === input.role)) return { error: "This pilot is restricted to the approved four-person roster and roles", status: 403 };
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('georgia-roster-invites'))`);
    const username = `${input.firstName} ${input.lastName}`;
    const [user] = await tx.select().from(usersTable).where(ilike(usersTable.username, username));
    if (user) return { error: "This person already has an account; do not issue another invite", status: 409 };
    const existing = await tx.select().from(invitesTable).where(and(eq(invitesTable.teamId, input.teamId), eq(invitesTable.firstName, input.firstName), eq(invitesTable.lastName, input.lastName)));
    if (existing.length) {
      if (existing.length !== 1 || existing[0].role !== input.role || existing[0].email !== input.email || existing[0].redeemedAt || existing[0].expiresAt <= new Date()) return { error: "Existing invite conflicts or has expired; reconcile it explicitly", status: 409 };
      const i = existing[0];
      return { inviteId: i.id, username, email: i.email, token: i.token, shortCode: i.shortCode, expiresAt: i.expiresAt.toISOString() };
    }
    const [i] = await tx.insert(invitesTable).values({ ...input, token: generateToken(), shortCode: generateShortCode(), expiresAt: new Date(Date.now() + 7 * 86400000) }).returning();
    return { inviteId: i.id, username, email: i.email, token: i.token, shortCode: i.shortCode, expiresAt: i.expiresAt.toISOString() };
  });
}
