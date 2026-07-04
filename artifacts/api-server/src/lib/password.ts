/**
 * Shared password utilities for the Route Blitzer auth system.
 *
 * Hash format: scrypt:<salt-hex>:<key-hex>
 *   salt  — 16 random bytes, hex-encoded
 *   key   — scrypt output (64 bytes), hex-encoded
 *
 * Exports:
 *   hashPassword(plain)     → "scrypt:<salt>:<key>"  (call on account creation / password change)
 *   verifyPassword(plain, encoded) → boolean
 *   generateShortCode()     → 6-char code, unambiguous alphabet
 *   generateToken()         → 32-byte url-safe base64
 */
import crypto from "node:crypto";

// Alphabet omits 0/O/1/I/l to avoid verbal confusion
const SHORT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Hash a plaintext password. Returns the encoded string. */
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt:${salt}:${key}`;
}

/**
 * Verify a plaintext password against an encoded hash.
 * Returns false on any error (malformed input, wrong format, etc.)
 */
export function verifyPassword(plain: string, encoded: string): boolean {
  const parts = encoded.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expectedKey = parts[2];
  if (!salt || !expectedKey) return false;
  let actualKey: Buffer;
  try {
    actualKey = crypto.scryptSync(plain, salt, 64);
  } catch {
    return false;
  }
  const expected = Buffer.from(expectedKey, "hex");
  if (actualKey.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(actualKey, expected);
  } catch {
    return false;
  }
}

/** Generate a 6-character short code from an unambiguous alphabet. */
export function generateShortCode(): string {
  const bytes = crypto.randomBytes(6);
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += SHORT_CODE_ALPHABET[bytes[i] % SHORT_CODE_ALPHABET.length];
  }
  return result;
}

/** Generate a 32-byte url-safe base64 token (~43 chars). */
export function generateToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}
