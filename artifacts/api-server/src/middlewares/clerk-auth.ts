/**
 * Local per-user auth. Implementation in ./local-auth.
 *
 * This file is kept as a thin re-export shim so existing route imports of
 * `../middlewares/clerk-auth` keep working after the Clerk removal. New code
 * should import directly from `./local-auth`.
 *
 * NOTE: verifyPassword and VerifyResult are NOT re-exported here because they
 * no longer exist in local-auth.ts (password verification is now a DB lookup in
 * the /auth/login route). If old code needs to verify a password, use the
 * shared verifyPassword from ../lib/password instead.
 */
export {
  sessionContext as clerkContext,
  requireAuth,
  requireManager,
  issueSession,
  clearSession,
  canSeeAllReps,
} from "./local-auth";
export type { SessionPayload, UserRole } from "./local-auth";
