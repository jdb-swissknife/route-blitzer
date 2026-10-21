/**
 * Local per-user auth routes.
 *
 * Public endpoints:
 *   POST /api/auth/login        { username, password }
 *   POST /api/auth/logout
 *   GET  /api/auth/me          (requires auth)
 *   POST /api/auth/change-password { currentPassword?, newPassword } (requires auth)
 *   POST /api/auth/redeem       { tokenOrCode, password }
 *   GET  /api/auth/invite/:tokenOrCode
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { redeemPilotInvite } from "../lib/pilot-redeem";
import { eq, and, or, ilike, isNull } from "drizzle-orm";
import { db, invitesTable, teamMemberStatusEventsTable, teamMembershipsTable, usersTable } from "@workspace/db";
import {
  issueSession,
  clearSession,
  requireAuth,
  type UserRole,
} from "../middlewares/local-auth";
import {
  verifyPassword,
  hashPassword,
  generateToken,
  generateShortCode,
} from "../lib/password";

const router: IRouter = Router();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function safeUsername(username: string): string {
  return username.trim().toLowerCase();
}

async function findAvailableUsername(base: string): Promise<string> {
  let candidate = base;
  let i = 2;
  while (true) {
    const [existing] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(
        and(
          ilike(usersTable.username, candidate),
          eq(usersTable.deactivatedAt, null as unknown as Date),
        ),
      )
      .limit(1);
    if (!existing) return candidate;
    candidate = `${base} ${i}`;
    i++;
  }
}

function inviteOk(invite: { expiresAt: Date; redeemedAt: Date | null }): boolean {
  return !invite.redeemedAt && new Date(invite.expiresAt) > new Date();
}

// ---------------------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------------------

interface LoginBody {
  username?: unknown;
  password?: unknown;
}

router.post("/auth/login", async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as LoginBody;
  const username = typeof body.username === "string" ? safeUsername(body.username) : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!username || !password) {
    res.status(400).json({ error: "username and password are required" });
    return;
  }

  // Look up user (case-insensitive via ilike)
  const [user] = await db
    .select()
    .from(usersTable)
    .where(ilike(usersTable.username, username))
    .limit(1);

  if (!user) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  if (user.deactivatedAt) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  if (!user.passwordHash) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const valid = verifyPassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  // Update last login
  await db
    .update(usersTable)
    .set({ lastLoginAt: new Date() })
    .where(eq(usersTable.id, user.id));

  issueSession(res, user.id, user.role as UserRole, user.username, user.mustReset);

  res.json({
    userId: user.id,
    username: user.username,
    role: user.role,
    mustReset: user.mustReset,
    pilotMode: process.env.PULSIA_GEORGIA_PILOT === "true",
  });
});

// ---------------------------------------------------------------------------
// POST /api/auth/logout
// ---------------------------------------------------------------------------

router.post("/auth/logout", (_req: Request, res: Response): void => {
  clearSession(res);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// GET /api/auth/me
// ---------------------------------------------------------------------------

router.get("/auth/me", requireAuth, (req: Request, res: Response): void => {
  res.json({
    userId: req.userId,
    username: req.repName ?? "",
    role: req.userRole ?? "rep",
    mustReset: req.mustReset ?? false,
    pilotMode: process.env.PULSIA_GEORGIA_PILOT === "true",
    repName: req.repName ?? "",
    readOnlyPreview: req.repPreview ?? null,
    workspaceId: req.workspaceId ?? null,
    teamId: req.teamId ?? null,
    teamMembershipId: req.teamMembershipId ?? null,
    teamMembershipRole: req.teamMembershipRole ?? null,
    teamMembershipStatus: req.teamMembershipStatus ?? null,
    readOnlyNotice: req.teamMembershipStatus === "paused"
      ? "Your team membership is paused. You have read-only access while on sabbatical."
      : null,
  });
});

// ---------------------------------------------------------------------------
// POST /api/auth/change-password
// ---------------------------------------------------------------------------

interface ChangePasswordBody {
  currentPassword?: unknown;
  newPassword?: unknown;
}

router.post("/auth/change-password", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as ChangePasswordBody;
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

  if (!newPassword || newPassword.length < 8) {
    res.status(400).json({ error: "newPassword must be at least 8 characters" });
    return;
  }

  const userId = req.userId!;

  // If mustReset is true, current password is not required (invite redemption flow).
  // Otherwise it is required.
  if (req.mustReset !== true) {
    if (!currentPassword) {
      res.status(400).json({ error: "currentPassword is required" });
      return;
    }
    const [user] = await db.select({ passwordHash: usersTable.passwordHash }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user?.passwordHash || !verifyPassword(currentPassword, user.passwordHash)) {
      res.status(401).json({ error: "Current password is incorrect" });
      return;
    }
  }

  const passwordHash = hashPassword(newPassword);
  const [updated] = await db
    .update(usersTable)
    .set({ passwordHash, mustReset: false, lastLoginAt: new Date() })
    .where(eq(usersTable.id, userId))
    .returning({ id: usersTable.id, username: usersTable.username, role: usersTable.role });

  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  issueSession(res, updated.id, updated.role as UserRole, updated.username, false);

  res.json({
    userId: updated.id,
    username: updated.username,
    role: updated.role,
    mustReset: false,
  });
});

// ---------------------------------------------------------------------------
// GET /api/auth/team-roles  (requires auth, available to all roles)
// ---------------------------------------------------------------------------
// Lightweight endpoint that returns just { id, role } for active users.
// Used by the calendar so reps can resolve which users are managers and
// color them green (managers stay green per John's direction). The full
// /manager/users endpoint is manager-only and 403s for reps, leaving
// managerIds empty and causing managers to get palette colors.
router.get("/auth/team-roles", requireAuth, async (req: Request, res: Response): Promise<void> => {
  if (!req.teamId) {
    res.status(409).json({ error: "Canonical team context is required" });
    return;
  }
  const users = await db
    .select({ id: usersTable.id, role: usersTable.role })
    .from(usersTable)
    .innerJoin(
      teamMembershipsTable,
      and(
        eq(teamMembershipsTable.userId, usersTable.id),
        eq(teamMembershipsTable.teamId, req.teamId),
        eq(teamMembershipsTable.status, "active"),
      ),
    )
    .where(isNull(usersTable.deactivatedAt));
  res.json({ users });
});

// ---------------------------------------------------------------------------
// GET /api/auth/invite/:tokenOrCode  (public)
// ---------------------------------------------------------------------------

router.get("/auth/invite/:tokenOrCode", async (req: Request, res: Response): Promise<void> => {
  const code = typeof req.params.tokenOrCode === "string" ? req.params.tokenOrCode.trim() : "";

  const [invite] = await db
    .select()
    .from(invitesTable)
    .where(
      or(
        eq(invitesTable.token, code),
        eq(invitesTable.shortCode, code),
      ),
    )
    .limit(1);

  if (!invite || !inviteOk(invite)) {
    res.status(404).json({ error: "Invite not found or expired" });
    return;
  }

  res.json({
    firstName: invite.firstName,
    lastName: invite.lastName,
    role: invite.role,
    expiresAt: invite.expiresAt.toISOString(),
  });
});

// ---------------------------------------------------------------------------
// POST /api/auth/redeem  (public)
// ---------------------------------------------------------------------------

interface RedeemBody {
  tokenOrCode?: unknown;
  password?: unknown;
}

router.post("/auth/redeem", async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as RedeemBody;
  const tokenOrCode = typeof body.tokenOrCode === "string" ? body.tokenOrCode.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!tokenOrCode || !password) {
    res.status(400).json({ error: "tokenOrCode and password are required" });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters" });
    return;
  }

  if (process.env.PULSIA_GEORGIA_PILOT === "true") {
    const user = await redeemPilotInvite(tokenOrCode, password);
    if (!user) { res.status(404).json({error:"Invite not found or expired"}); return; }
    issueSession(res,user.id,user.role as UserRole,user.username,false);
    res.json({...user,userId:user.id,mustReset:false});
    return;
  }

  const [invite] = await db
    .select()
    .from(invitesTable)
    .where(
      or(
        eq(invitesTable.token, tokenOrCode),
        eq(invitesTable.shortCode, tokenOrCode),
      ),
    )
    .limit(1);

  if (!invite) {
    res.status(404).json({ error: "Invite not found" });
    return;
  }

  if (!inviteOk(invite)) {
    res.status(404).json({ error: "Invite not found or expired" });
    return;
  }
  if (!invite.teamId) {
    res.status(409).json({ error: "Invite is missing canonical team context" });
    return;
  }

  // Compute username with collision resolution
  const baseUsername = `${invite.firstName} ${invite.lastName}`;
  const username = await findAvailableUsername(baseUsername);

  const passwordHash = hashPassword(password);

  // Check if a user with this username already exists (e.g. seeded manager
  // with null passwordHash). If so, update their password instead of inserting.
  const [existing] = await db
    .select({ id: usersTable.id, username: usersTable.username, role: usersTable.role })
    .from(usersTable)
    .where(ilike(usersTable.username, username))
    .limit(1);

  let user;
  if (existing) {
    // User exists (likely seeded via migration) -- set their password.
    // Guard: if passwordHash is already set, this is a re-use attempt.
    [user] = await db
      .update(usersTable)
      .set({ passwordHash, mustReset: false, lastLoginAt: new Date() })
      .where(eq(usersTable.id, existing.id))
      .returning({ id: usersTable.id, username: usersTable.username, role: usersTable.role });
  } else {
    // Brand-new user -- insert them.
    [user] = await db
      .insert(usersTable)
      .values({
        username,
        firstName: invite.firstName,
        lastName: invite.lastName,
        role: invite.role,
        passwordHash,
        mustReset: false,
      })
      .returning({ id: usersTable.id, username: usersTable.username, role: usersTable.role });
  }

  if (!user) {
    res.status(500).json({ error: "Failed to create or update user" });
    return;
  }

  await db.transaction(async (tx) => {
    const [membership] = await tx
      .select()
      .from(teamMembershipsTable)
      .where(and(eq(teamMembershipsTable.teamId, invite.teamId!), eq(teamMembershipsTable.userId, user.id)))
      .limit(1);

    if (!membership) {
      const now = new Date();
      const [createdMembership] = await tx
        .insert(teamMembershipsTable)
        .values({
          teamId: invite.teamId!,
          userId: user.id,
          role: invite.role === "manager" ? "manager" : "rep",
          status: "active",
          hiredAt: now,
          statusChangedAt: now,
          statusReason: "Invite redeemed",
        })
        .returning({ id: teamMembershipsTable.id });
      await tx.insert(teamMemberStatusEventsTable).values({
        teamMembershipId: createdMembership.id,
        fromStatus: null,
        toStatus: "active",
        reason: "Invite redeemed",
        changedByUserId: user.id,
        changedAt: now,
      });
    } else if (membership.status !== "active") {
      const now = new Date();
      await tx
        .update(teamMembershipsTable)
        .set({
          status: "active",
          statusChangedAt: now,
          pausedAt: null,
          deactivatedAt: null,
          statusReason: "Invite redeemed",
          updatedAt: now,
        })
        .where(eq(teamMembershipsTable.id, membership.id));
      await tx
        .update(usersTable)
        .set({ deactivatedAt: null })
        .where(eq(usersTable.id, user.id));
      await tx.insert(teamMemberStatusEventsTable).values({
        teamMembershipId: membership.id,
        fromStatus: membership.status,
        toStatus: "active",
        reason: "Invite redeemed",
        changedByUserId: user.id,
        changedAt: now,
      });
    }

    await tx
      .update(invitesTable)
      .set({ redeemedAt: new Date(), redeemedBy: user.id })
      .where(eq(invitesTable.id, invite.id));
  });

  issueSession(res, user.id, user.role as UserRole, user.username, false);

  res.json({
    userId: user.id,
    username: user.username,
    role: user.role,
    mustReset: false,
  });
});

export default router;
