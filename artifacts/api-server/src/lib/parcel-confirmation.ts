import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod/v4';
import type { ParcelPrefill, SavedParcelPrefill, Point } from '../../../../lib/parcel-prefill';
import { hasCompleteAddress } from '../../../../lib/parcel-prefill';
export const parcelFeatureEnabled = () => process.env.PULSIA_GEORGIA_PILOT === 'true' && process.env.PULSIA_PARCEL_PREFILL === 'true';
export const chathamTesterAllowed = (userId: number) => process.env.PULSIA_PARCEL_CHATHAM_PILOT === 'true' &&
  (process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS ?? '').split(',').some(id => /^\d+$/.test(id.trim()) && Number(id.trim()) === userId);
export interface ConfirmationContext { userId: number; teamId: number; campaignId: number; point: Point }
function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 20) throw new Error('Parcel confirmation signing is not configured');
  return s;
}
const digest = (s: string) => createHmac('sha256', secret()).update(s).digest();
export function signParcel(candidate: ParcelPrefill, context: ConfirmationContext): string {
  const { geometry: _geometry, confirmationToken: _token, ...snapshot } = candidate;
  const body = Buffer.from(JSON.stringify({ snapshot, context, expiresAt: Date.now() + 3600000 })).toString('base64url');
  return body + '.' + digest(body).toString('base64url');
}
const selectionSchema = z.object({ confirmationToken: z.string().max(16000), confirmed: z.literal(true),
  ownerDisplay: z.string().trim().max(400), ownerGreeting: z.string().trim().max(100), houseNumberConfirmed: z.literal(true).optional() }).strict();
export function readSignedParcel(token: string, context: ConfirmationContext): ParcelPrefill {
  const parts = token.split('.'); if (parts.length !== 2) throw new Error('Invalid parcel confirmation');
  const actual = Buffer.from(parts[1], 'base64url'), expected = digest(parts[0]);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Invalid parcel confirmation');
  const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString()) as { snapshot: ParcelPrefill; context: ConfirmationContext; expiresAt: number };
  if (data.expiresAt < Date.now() || JSON.stringify(data.context) !== JSON.stringify(context) || data.snapshot.restrictions?.noAdvertisingMail !== true) throw new Error('Parcel confirmation expired or does not match this door/session');
  if (data.snapshot.countyId === 'chatham_ga' && !chathamTesterAllowed(context.userId)) throw new Error('Chatham pilot access is not enabled');
  return data.snapshot;
}
export function confirmParcelSelection(value: unknown, context: ConfirmationContext, address: string): SavedParcelPrefill | null {
  if (value === undefined || value === null) return null;
  if (!parcelFeatureEnabled()) throw new Error('Parcel pilot is disabled');
  const selection = selectionSchema.parse(value);
  const original = readSignedParcel(selection.confirmationToken, context);
  if (!hasCompleteAddress(address)) throw new Error('Complete the house number, city and GA ZIP before confirming');
  if ((!original.addressNumber || /^0+$/.test(original.addressNumber)) && !selection.houseNumberConfirmed) throw new Error('County house number is missing or zero; explicitly verify the house number');
  if (original.isEntity && selection.ownerGreeting) throw new Error('Entity owners cannot supply a greeting name');
  return { ...original, ownerDisplay: selection.ownerDisplay, ownerGreeting: selection.ownerGreeting,
    restrictions: { noAdvertisingMail: true }, confirmedAt: new Date().toISOString(), confirmedByUserId: context.userId,
    originalCompleteAddress: original.completeAddress, confirmedAddress: address, ...(selection.houseNumberConfirmed ? {houseNumberConfirmed: true as const} : {}),
    edits: { address: address.trim() !== original.completeAddress.trim(), ownerDisplay: selection.ownerDisplay !== original.ownerDisplay, ownerGreeting: selection.ownerGreeting !== '' } };
}
export function restrictedParcelOutput(p: SavedParcelPrefill, purpose: 'visit_review' | 'downstream_sync' | 'advertising_mail' | 'mailer_labels') {
  if (purpose === 'advertising_mail' || purpose === 'mailer_labels') throw new Error('Parcel-derived owner data must never feed advertising mail or label audiences, including edited values');
  // Pilot never distributes owner data in bulk or via sync. Only restriction
  // and identity metadata can leave the authorized individual visit display.
  if (purpose === 'downstream_sync') return { countyId: p.countyId, source: p.source, parcelId: p.parcelId, fetchedAt: p.fetchedAt, restrictions: { noAdvertisingMail: true as const } };
  return { ...p, restrictions: { noAdvertisingMail: true as const } };
}
