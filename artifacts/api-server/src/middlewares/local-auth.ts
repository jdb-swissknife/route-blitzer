/**
 * Per-user session auth (replaces role-keyed env-var auth).
 *
 * Sessions are stored in signed HTTP-only cookies named `rb_session`.
 * Payload: { userId: number, role: "manager"|"rep", username: string,
 *             mustReset: boolean, exp: number }
 * Signed with HMAC-SHA256 using SESSION_SECRET.
 *
 * Three middleware:
 *   - sessionContext  (global): parse cookie, look up user, populate req fields
 *   - requireAuth      (per-route): reject 401 if no valid session
 *   - requireManager   (per-route): reject 403 if not manager
 *
 * Designed to be a drop-in replacement for clerk-auth.ts. The Express Request
 * extension shape is the same.
 */
import type { Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { db, usersTable, type TeamMembershipRole, type TeamMembershipStatus } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";
import { getCurrentTeamMembership } from "../lib/team-memberships";

// ---------------------------------------------------------------------------
// Types -- extend Express Request
// ---------------------------------------------------------------------------

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: number;
      userRole?: UserRole;
      repName?: string;   // req.userRole === "manager" ? req.userRole : req.userId
      mustReset?: boolean;
      workspaceId?: number;
      teamId?: number;
      teamMembershipId?: number;
      teamMembershipRole?: TeamMembershipRole;
      teamMembershipStatus?: TeamMembershipStatus;
    }
  }
}

export type UserRole = "manager" | "rep";

export function canSeeAllReps(role: UserRole | undefined): boolean {
  return role === "manager";
}

// ---------------------------------------------------------------------------
// Env validation (fail fast at boot)
// ---------------------------------------------------------------------------

const SESSION_SECRET = process.env.SESSION_SECRET ?? "";
const SESSION_TTL_SECONDS = Number(process.env.SESSION_TTL_SECONDS ?? 60 * 60 * 24 * 30); // 30d

if (!SESSION_SECRET) {
  throw new Error("SESSION_SECRET is required for local auth");
}

// ---------------------------------------------------------------------------
// Cookie signing / verification (unchanged mechanics)
// ---------------------------------------------------------------------------

const COOKIE_NAME = "rb_session";

function b64urlEncode(buf: Buffer): string {
  return buf.toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function b64urlDecode(s: string): Buffer {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function sign(payload: SessionPayload): string {
  const body = b64urlEncode(Buffer.from(JSON.stringify(payload), "utf8"));
  const sig = b64urlEncode(
    crypto.createHmac("sha256", SESSION_SECRET).update(body).digest(),
  );
  return `${body}.${sig}`;
}

function verify(token: string): SessionPayload | null {
  const dot = token.indexOf(".");
  if (dot < 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = b64urlEncode(
    crypto.createHmac("sha256", SESSION_SECRET).update(body).digest(),
  );
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload: SessionPayload;
  try {
    payload = JSON.parse(b64urlDecode(body).toString("utf8"));
  } catch {
    return null;
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof payload.exp !== "number" ||
    typeof payload.userId !== "number" ||
    (payload.role !== "manager" && payload.role !== "rep") ||
    typeof payload.username !== "string"
  ) {
    return null;
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

export interface SessionPayload {
  userId: number;
  role: UserRole;
  username: string;
  mustReset: boolean;
  exp: number; // unix seconds
}

/** Issue a session cookie with the given user data. */
export function issueSession(
  res: Response,
  userId: number,
  role: UserRole,
  username: string,
  mustReset: boolean,
): void {
  const payload: SessionPayload = {
    userId,
    role,
    username: username.trim().slice(0, 64),
    mustReset,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const token = sign(payload);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
}

/** Clear the session cookie. */
export function clearSession(res: Response): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

function readSessionFromRequest(req: Request): SessionPayload | null {
  const fromHeader = (() => {
    const h = req.headers.authorization;
    if (h && h.startsWith("Bearer ")) return h.slice("Bearer ".length).trim();
    return null;
  })();
  const token = fromHeader ?? parseCookieHeader(req.headers.cookie)[COOKIE_NAME];
  if (!token) return null;
  return verify(token);
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const pair of header.split(";")) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    const k = pair.slice(0, eq).trim();
    const v = pair.slice(eq + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/**
 * Loose global middleware: parse the session cookie, look up the user from
 * the DB, and populate req.userId / req.userRole / req.repName / req.mustReset.
 * Does NOT reject unauthenticated requests.
 */
export async function sessionContext(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  // Coach routes re-run auth. Never restore manager scope inside a preview.
  if (req.repPreview) { next(); return; }
  const session = readSessionFromRequest(req);
  if (session) {
    req.userId = session.userId;
    req.userRole = session.role;
    req.repName = session.username;          // backwards compat
    req.mustReset = session.mustReset;

    // Re-sync session with fresh DB state on every request (keeps mustReset accurate)
    try {
      const [user] = await db
        .select({ mustReset: usersTable.mustReset, deactivatedAt: usersTable.deactivatedAt, role: usersTable.role })
        .from(usersTable)
        .where(eq(usersTable.id, session.userId))
        .limit(1);

      if (user) {
        req.userRole = user.role as UserRole;
        req.mustReset = user.mustReset;
        if (user.deactivatedAt) {
          // Deactivated users get a cleared session — treat as unauthenticated
          clearSession(_res);
          req.userId = undefined;
          req.userRole = undefined;
          req.repName = undefined;
          req.mustReset = undefined;
          req.workspaceId = undefined;
          req.teamId = undefined;
          req.teamMembershipId = undefined;
          req.teamMembershipRole = undefined;
          req.teamMembershipStatus = undefined;
        } else {
          const membership = await getCurrentTeamMembership(session.userId);
          if (membership) {
            req.userRole = membership.role === "rep" ? "rep" : "manager";
            req.workspaceId = membership.workspaceId;
            req.teamId = membership.teamId;
            req.teamMembershipId = membership.id;
            req.teamMembershipRole = membership.role;
            req.teamMembershipStatus = membership.status;
            if (membership.status === "deactivated") {
              clearSession(_res);
              req.userId = undefined;
              req.userRole = undefined;
              req.repName = undefined;
              req.mustReset = undefined;
              req.workspaceId = undefined;
              req.teamId = undefined;
              req.teamMembershipId = undefined;
              req.teamMembershipRole = undefined;
              req.teamMembershipStatus = undefined;
            }
          }
        }
      } else {
        req.userId = undefined; req.userRole = undefined;
      }
    } catch (err) {
      req.userId = undefined; req.userRole = undefined;
      logger.error({ userId: session.userId }, "sessionContext: unable to verify account; access denied");
    }
  }
  next();
}

/**
 * Strict middleware: require a valid session.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.userId || !req.userRole) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

/**
 * Require manager role. Must run after requireAuth.
 */
export function requireManager(req: Request, res: Response, next: NextFunction): void {
  const hasTeamManagerRole = req.teamMembershipRole === "leader" || req.teamMembershipRole === "manager";
  if (req.teamMembershipId ? !hasTeamManagerRole : req.userRole !== "manager") {
    res.status(403).json({ error: "Manager access required" });
    return;
  }
  next();
}

/**
 * Central operational write guard. Legacy rows without a membership remain
 * temporarily compatible; the deterministic Slice 1 backfill gives all
 * production users a membership before this guard is relied on for strict
 * workspace enforcement.
 */
export function requireActiveOperationalMembership(req: Request, res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next();
    return;
  }
  if (req.teamMembershipStatus === "paused") {
    res.status(403).json({
      error: "Your team membership is paused. You have read-only access while on sabbatical.",
      code: "TEAM_MEMBERSHIP_PAUSED",
    });
    return;
  }
  if (req.teamMembershipStatus === "deactivated") {
    clearSession(res);
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

export function requireTeamMember(req: Request, res: Response, next: NextFunction): void {
  if (!req.teamMembershipId || !req.teamId || !req.workspaceId) {
    res.status(403).json({ error: "Canonical team membership is required" });
    return;
  }
  next();
}

export function requireTeamManager(req: Request, res: Response, next: NextFunction): void {
  if (!req.teamMembershipId || !req.teamId || !req.workspaceId) {
    res.status(403).json({ error: "Canonical team membership is required" });
    return;
  }
  if (req.teamMembershipRole !== "leader" && req.teamMembershipRole !== "manager") {
    res.status(403).json({ error: "Manager access required" });
    return;
  }
  next();
}

// Silence unused-import warning
void logger;
