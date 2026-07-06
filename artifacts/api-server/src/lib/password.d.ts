/** Hash a plaintext password. Returns the encoded string. */
export declare function hashPassword(plain: string): string;
/**
 * Verify a plaintext password against an encoded hash.
 * Returns false on any error (malformed input, wrong format, etc.)
 */
export declare function verifyPassword(plain: string, encoded: string): boolean;
/** Generate a 6-character short code from an unambiguous alphabet. */
export declare function generateShortCode(): string;
/** Generate a 32-byte url-safe base64 token (~43 chars). */
export declare function generateToken(): string;
