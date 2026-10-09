import type { OwnerContactChoice } from './parcel-prefill';
import { ownerPersonOptions, reviewedOwnerPerson } from './parcel-owner';
// Client convenience only; every save independently verifies both HMAC proofs on
// the server. Never restore a copied name as an unrestricted ordinary contact.
export function restoreOwnerContactChoice(value: unknown, now = Date.now()): OwnerContactChoice | null {
  try {
    const x = value as OwnerContactChoice;
    if (!x || x.confirmedAtDoor !== true || !Number.isInteger(x.personIndex) || x.personIndex < 0 || x.personIndex > 1 || typeof x.confirmationToken !== 'string' || x.confirmationToken.length > 16000) return null;
    const parts = x.confirmationToken.split('.'); if (parts.length !== 2) return null;
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    if (!Number.isFinite(data.expiresAt) || data.expiresAt <= now || data.snapshot?.restrictions?.noAdvertisingMail !== true || data.snapshot.isEntity) return null;
    if (x.reviewedName !== undefined) {
      const person = x.personIndex === 0 && data.snapshot.ownerAmbiguous ? reviewedOwnerPerson(data.snapshot.ownerRaw, data.snapshot.owner2Raw, x.reviewedName) : null;
      return person ? { personIndex: 0, confirmedAtDoor: true, confirmationToken: x.confirmationToken, reviewedName: person } : null;
    }
    if (data.snapshot.ownerAmbiguous) return null;
    if (!ownerPersonOptions(data.snapshot.ownerRaw, data.snapshot.owner2Raw)[x.personIndex]) return null;
    return { personIndex: x.personIndex, confirmedAtDoor: true, confirmationToken: x.confirmationToken };
  } catch { return null; }
}
