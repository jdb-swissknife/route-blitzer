import { eq, sql } from "drizzle-orm";
import { db, usersTable, invitesTable, workspacesTable, teamsTable, teamMembershipsTable, productsTable, teamMemberStatusEventsTable } from "@workspace/db";
import { onboardExplicitTeam } from "./team-onboarding";
import { generateToken, generateShortCode } from "./password";

export const GEORGIA_ROSTER = [
  { firstName: "John", lastName: "Bird", role: "manager" },
  { firstName: "Erica", lastName: "Torres", role: "manager" },
  { firstName: "Julian", lastName: "Rodriguez", role: "rep" },
  { firstName: "Ilia", lastName: "Kvasha", role: "rep" },
] as const;
export const GEORGIA_WORKSPACE = "hrn-georgia-pilot-20260921";
export const GEORGIA_TEAM = "georgia-field-pilot";

/** Offline, explicitly approved initial-owner bootstrap. Never called at startup
 * or by HTTP. It does not set/learn a password, redeem an invite, or issue a
 * session. The first transaction requires ALL application tables to be empty.
 * Repeats verify provenance/identities and never repair conflicting state. */
export async function bootstrapGeorgiaOwner(approvalSha256: string) {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const fixture = process.env.NODE_ENV === "test" && url.pathname === "/pulsia_ga_disposable" && /^\/tmp\/pulsia-ga-/.test(url.searchParams.get("host") ?? "");
  const live = url.pathname === "/pulsia_ga_pilot" && url.searchParams.get("host") === "/var/lib/pulsia-georgia/socket" && url.searchParams.get("port") === "25439";
  if (process.env.PULSIA_GEORGIA_PILOT !== "true" || process.env.PULSIA_CONNECTED_CONFIG || !(fixture || live) || !/^[a-f0-9]{64}$/.test(approvalSha256)) throw new Error("Approved isolated Georgia database required");
  const provenance = `Georgia initial owner v1; approval ${approvalSha256}`;
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('georgia-initial-owner-v1'))`);
    await tx.execute(sql`LOCK TABLE users, invites, workspaces, teams, team_memberships, products IN SHARE ROW EXCLUSIVE MODE`);
    const workspaces = await tx.select().from(workspacesTable);
    if (workspaces.length === 0) {
      const tables = await tx.execute(sql`SELECT tablename FROM pg_tables WHERE schemaname='public'`);
      for (const row of tables.rows) {
        const name = String(row.tablename);
        if (!/^[a-z_]+$/.test(name)) throw new Error("Unexpected schema table");
        const count = await tx.execute(sql.raw(`SELECT count(*)::int AS n FROM "${name}"`));
        if (Number(count.rows[0].n) !== 0) throw new Error("Initial bootstrap requires an empty application database; no changes made");
      }
      const [owner] = await tx.insert(usersTable).values({ username: "John Bird", firstName: "John", lastName: "Bird", role: "manager", passwordHash: null, mustReset: true }).returning();
      const team = await onboardExplicitTeam({ workspace: { name: "HRN Georgia Pilot", slug: GEORGIA_WORKSPACE, stateCode: "GA", timezone: "America/New_York" }, team: { name: "Georgia Field Pilot", slug: GEORGIA_TEAM }, members: [{ userId: owner.id, role: "leader", status: "active" }] }, tx);
      await tx.update(workspacesTable).set({ verticalLabel: provenance }).where(eq(workspacesTable.id, team.workspaceId));
      const [membership] = await tx.select().from(teamMembershipsTable).where(eq(teamMembershipsTable.userId, owner.id));
      await tx.update(teamMemberStatusEventsTable).set({ reason: provenance }).where(eq(teamMemberStatusEventsTable.teamMembershipId, membership.id));
      await tx.insert(productsTable).values([{ code: "solar", name: "Solar" }, { code: "hvac", name: "HVAC" }, { code: "roof", name: "Roof" }, { code: "water_filtration", name: "Water Filtration" }].map(product => ({ ...product, category: "home_services", status: "active", metadata: { source: "owner-approved editable offering; not inferred qualification" } })));
      await tx.insert(invitesTable).values({ firstName: "John", lastName: "Bird", email: null, role: "manager", teamId: team.teamId, createdBy: null, token: generateToken(), shortCode: generateShortCode(), expiresAt: new Date(Date.now() + 7 * 86400000) });
    }
    // Provenance is stored atomically with all initial writes, not just a local receipt.
    const allWorkspaces = await tx.select().from(workspacesTable);
    const allTeams = await tx.select().from(teamsTable);
    const allUsers = await tx.select().from(usersTable);
    const allMemberships = await tx.select().from(teamMembershipsTable);
    const catalog = await tx.select().from(productsTable);
    const workspace = allWorkspaces[0], team = allTeams[0];
    const owner = allUsers.find(u => u.username === "John Bird");
    if (allWorkspaces.length !== 1 || workspace.slug !== GEORGIA_WORKSPACE || workspace.name !== "HRN Georgia Pilot" || workspace.stateCode !== "GA" || workspace.timezone !== "America/New_York" || workspace.verticalLabel !== provenance || allTeams.length !== 1 || team.workspaceId !== workspace.id || team.slug !== GEORGIA_TEAM || team.name !== "Georgia Field Pilot" || team.status !== "active" || !owner || team.leaderUserId !== owner.id) throw new Error("Bootstrap provenance/team conflict; no changes made");
    const names: Record<string, string> = { solar: "Solar", hvac: "HVAC", roof: "Roof", water_filtration: "Water Filtration" };
    if (!catalog.some(p => p.code === "solar" && p.name === "Solar" && p.status === "active") || catalog.some(p => !names[p.code] || p.name !== names[p.code] || p.status !== "active")) throw new Error("Georgia product catalog conflict; no changes made");
    for (const user of allUsers) {
      const expected = GEORGIA_ROSTER.find(r => `${r.firstName} ${r.lastName}` === user.username);
      const memberships = allMemberships.filter(m => m.userId === user.id);
      if (!expected || user.firstName !== expected.firstName || user.lastName !== expected.lastName || user.role !== expected.role || user.deactivatedAt || memberships.length !== 1 || memberships[0].teamId !== team.id || memberships[0].status !== "active" || memberships[0].role !== (user.id === owner.id ? "leader" : expected.role)) throw new Error("Unexpected identity/role/membership; no changes made");
    }
    if (allMemberships.length !== allUsers.length) throw new Error("Unexpected memberships");
    const invites = await tx.select().from(invitesTable);
    if (invites.some(i => i.teamId !== team.id || !GEORGIA_ROSTER.some(r => r.firstName === i.firstName && r.lastName === i.lastName && r.role === i.role))) throw new Error("Unexpected invite; no changes made");
    const initial = invites.filter(i => i.firstName === "John" && i.lastName === "Bird" && i.createdBy === null);
    if (initial.length !== 1) throw new Error("Initial owner invite conflict");
    const invite = initial[0];
    if (invite.redeemedAt ? (!owner.passwordHash || owner.mustReset || invite.redeemedBy !== owner.id) : (owner.passwordHash || !owner.mustReset || invite.expiresAt <= new Date())) throw new Error("Owner redemption/expiry conflict; no automatic rotation or password reset");
    return { workspaceId: workspace.id, teamId: team.id, ownerUserId: owner.id, ownerRedeemed: !!invite.redeemedAt, ownerInvite: invite.redeemedAt ? null : { inviteId: invite.id, url: `${process.env.PULSIA_PILOT_ORIGIN}/invite/${invite.token}`, expiresAt: invite.expiresAt.toISOString() }, created: workspaces.length === 0 };
  });
}
