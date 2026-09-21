import { and, eq, ilike, or, sql } from "drizzle-orm";
import { db, invitesTable, usersTable, teamMembershipsTable, teamMemberStatusEventsTable } from "@workspace/db";
import { hashPassword } from "./password";

// One transaction consumes an invite exactly once. Name collisions must never
// reset an existing user's password or transfer their role across teams.
export async function redeemPilotInvite(token: string, password: string) {
  const passwordHash = hashPassword(password);
  return db.transaction(async tx => {
    const [invite] = await tx.select().from(invitesTable).where(or(eq(invitesTable.token,token),eq(invitesTable.shortCode,token))).for("update").limit(1);
    if (!invite || invite.redeemedAt || invite.expiresAt <= new Date() || !invite.teamId) return null;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('pilot-invite-usernames'))`);
    const base = `${invite.firstName} ${invite.lastName}`;
    let username = base, suffix = 2;
    let user: { id:number; username:string; role:string } | undefined;
    while (true) {
      const [existing] = await tx.select().from(usersTable).where(ilike(usersTable.username,username)).limit(1);
      if (!existing) break;
      const [membership] = await tx.select().from(teamMembershipsTable).where(and(eq(teamMembershipsTable.userId,existing.id),eq(teamMembershipsTable.teamId,invite.teamId))).limit(1);
      if (!existing.passwordHash && !existing.deactivatedAt && existing.mustReset && existing.role===invite.role && membership?.status==='active') {
        [user] = await tx.update(usersTable).set({passwordHash,mustReset:false,lastLoginAt:new Date()}).where(eq(usersTable.id,existing.id)).returning({id:usersTable.id,username:usersTable.username,role:usersTable.role});
        break;
      }
      username = `${base} ${suffix++}`;
    }
    if (!user) [user] = await tx.insert(usersTable).values({username,firstName:invite.firstName,lastName:invite.lastName,role:invite.role,passwordHash,mustReset:false}).returning({id:usersTable.id,username:usersTable.username,role:usersTable.role});
    const [membership] = await tx.select().from(teamMembershipsTable).where(and(eq(teamMembershipsTable.userId,user.id),eq(teamMembershipsTable.teamId,invite.teamId))).limit(1);
    if (!membership) {
      const [created] = await tx.insert(teamMembershipsTable).values({teamId:invite.teamId,userId:user.id,role:invite.role==='manager'?'manager':'rep',status:'active',statusReason:'Invite redeemed'}).returning();
      await tx.insert(teamMemberStatusEventsTable).values({teamMembershipId:created.id,fromStatus:null,toStatus:'active',reason:'Invite redeemed',changedByUserId:user.id});
    }
    await tx.update(invitesTable).set({redeemedAt:new Date(),redeemedBy:user.id}).where(eq(invitesTable.id,invite.id));
    return user;
  });
}
