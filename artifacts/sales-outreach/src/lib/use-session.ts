/**
 * useSession -- local auth session hook.
 *
 * Replaces Clerk's useUser / useAuth. Calls /api/auth/me on mount and after
 * login/logout to learn the current session. Returns:
 *   { session: { userId, username, role, mustReset, repName } | null, isLoading, refresh, logout }
 *
 * Components should treat `session === null` as "not signed in" and
 * redirect to /login.
 */
import { useEffect, useState, useCallback } from "react";
import { clearLocationCache } from './location-cache';
import {clearMapViews} from './map-view-cache';

export interface Session {
  pilotMode?: boolean;
  readOnlyPreview?: { actorUserId: number; actorUsername: string; targetUserId: number; targetName: string } | null;
  userId: number;
  username: string;
  role: "manager" | "rep";
  mustReset: boolean;
  repName: string;
}

export interface UseSessionResult {
  session: Session | null;
  error: string | null;
  isLoading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

let inMemorySession: Session | null = null;

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

export async function login(username: string, password: string): Promise<Session> {
  clearLocationCache();clearMapViews();
  const res = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error ?? `Login failed (${res.status})`);
  }
  const session = (await res.json()) as Session;
  inMemorySession = session;
  return session;
}

export async function redeemInvite(tokenOrCode: string, password: string): Promise<Session> {
  clearLocationCache();clearMapViews();
  const res = await fetch("/api/auth/redeem", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tokenOrCode, password }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error ?? `Redeem failed (${res.status})`);
  }
  const session = (await res.json()) as Session;
  inMemorySession = session;
  return session;
}

export async function changePassword(
  currentPassword: string | undefined,
  newPassword: string,
): Promise<Session> {
  const body: Record<string, string> = { newPassword };
  if (currentPassword !== undefined) {
    body.currentPassword = currentPassword;
  }
  const res = await fetch("/api/auth/change-password", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error ?? `Change password failed (${res.status})`);
  }
  const session = (await res.json()) as Session;
  inMemorySession = session;
  return session;
}

export async function getInvite(tokenOrCode: string): Promise<{
  firstName: string;
  lastName: string;
  role: "manager" | "rep";
  expiresAt: string;
}> {
  const res = await fetch(`/api/auth/invite/${encodeURIComponent(tokenOrCode)}`, {
    credentials: "include",
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error ?? `Invite not found (${res.status})`);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useSession(): UseSessionResult {
  const [session, setSession] = useState<Session | null>(inMemorySession);
  const [isLoading, setIsLoading] = useState<boolean>(inMemorySession === null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (res.ok) {
        const s = (await res.json()) as Session;
        inMemorySession = s;
        setSession(s);
      } else {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? `Session unavailable (${res.status})`);
        inMemorySession = null;
        setSession(null);
      }
    } catch {
      setError("The rep portal could not be loaded. Please retry.");
      inMemorySession = null;
      setSession(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    clearLocationCache();clearMapViews();
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } finally {
      inMemorySession = null;
      setSession(null);
    }
  }, []);

  useEffect(() => {
    if (inMemorySession === null) {
      void refresh();
    }
  }, [refresh]);

  return { session, isLoading, refresh, logout, error };
}
