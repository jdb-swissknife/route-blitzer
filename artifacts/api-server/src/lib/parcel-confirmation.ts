import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod/v4';
import type { ParcelPrefill, SavedParcelPrefill, Point } from '../../../../lib/parcel-prefill';
import { hasCompleteAddress, parcelKey, PARCEL_SOURCES, type CountyId } from '../../../../lib/parcel-prefill';
import { ownerPersonOptions, reviewedOwnerPerson } from './parcel-owner';
export const parcelFeatureEnabled = () => process.env.PULSIA_GEORGIA_PILOT === 'true' && process.env.PULSIA_PARCEL_PREFILL === 'true';
export const chathamTesterAllowed = (userId: number) => process.env.PULSIA_PARCEL_CHATHAM_PILOT === 'true' &&
  (process.env.PULSIA_PARCEL_CHATHAM_TESTER_IDS ?? '').split(',').some(id => /^\d+$/.test(id.trim()) && Number(id.trim()) === userId);
export const libertyTesterAllowed = (userId: number) => process.env.PULSIA_PARCEL_LIBERTY_PILOT === 'true' &&
  (process.env.PULSIA_PARCEL_LIBERTY_TESTER_IDS ?? '').split(',').some(id => /^\d+$/.test(id.trim()) && Number(id.trim()) === userId);
export const countyTesterAllowed = (countyId: CountyId, userId: number) =>
  countyId === 'fulton_ga' || countyId === 'chatham_ga' && chathamTesterAllowed(userId) || countyId === 'liberty_ga' && libertyTesterAllowed(userId);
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
  ownerDisplay: z.string().trim().max(400), ownerGreeting: z.string().trim().max(100), houseNumberConfirmed: z.literal(true).optional(),
  ownerContact: z.object({ personIndex: z.number().int().min(0).max(1), confirmedAtDoor: z.literal(true), confirmationToken: z.string().max(16000),
    reviewedName: z.object({ firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().min(1).max(100) }).strict().optional()
  }).strict().optional() }).strict();
export function readSignedParcel(token: string, context: ConfirmationContext): ParcelPrefill {
  const parts = token.split('.'); if (parts.length !== 2) throw new Error('Invalid parcel confirmation');
  const actual = Buffer.from(parts[1], 'base64url'), expected = digest(parts[0]);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Invalid parcel confirmation');
  const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString()) as { snapshot: ParcelPrefill; context: ConfirmationContext; expiresAt: number };
  if (data.expiresAt < Date.now() || JSON.stringify(data.context) !== JSON.stringify(context) || data.snapshot.restrictions?.noAdvertisingMail !== true) throw new Error('Parcel confirmation expired or does not match this door/session');
  if (!countyTesterAllowed(data.snapshot.countyId, context.userId) || data.snapshot.source !== PARCEL_SOURCES[data.snapshot.countyId]) throw new Error('County pilot access or parcel source is not enabled');
  return data.snapshot;
}
export function confirmParcelSelection(value: unknown, context: ConfirmationContext, address: string, contactName?: unknown, requireRoofTap = false): SavedParcelPrefill | null {
  if (value === undefined || value === null) { if(requireRoofTap)throw new Error('Tap the actual roof and confirm its parcel/address before logging a visit'); return null; }
  if (!parcelFeatureEnabled()) throw new Error('Parcel pilot is disabled');
  const selection = selectionSchema.parse(value);
  const original = readSignedParcel(selection.confirmationToken, context);
  if(requireRoofTap && original.lookupMode!=='tap')throw new Error('GPS only orients the map; the visit requires a tapped-roof parcel lookup');
  if (!hasCompleteAddress(address)) throw new Error('Complete the house number, city and GA ZIP before confirming');
  if ((!original.addressNumber || /^0+$/.test(original.addressNumber)) && !selection.houseNumberConfirmed) throw new Error('County house number is missing or zero; explicitly verify the house number');
  if (original.isEntity && selection.ownerGreeting) throw new Error('Entity owners cannot supply a greeting name');
  let ownerContact: SavedParcelPrefill['ownerContact'];
  if (selection.ownerContact) {
    const copySource = readSignedParcel(selection.ownerContact.confirmationToken, context);
    if (parcelKey(copySource) !== parcelKey(original) || copySource.ownerRaw !== original.ownerRaw || (copySource.owner2Raw ?? '') !== (original.owner2Raw ?? '')) throw new Error('Copied name belongs to another parcel or changed owner record; confirm the person again');
    const reviewed = selection.ownerContact.reviewedName !== undefined;
    const person = reviewed
      ? selection.ownerContact.personIndex === 0 && original.ownerAmbiguous
        ? reviewedOwnerPerson(copySource.ownerRaw, copySource.owner2Raw, selection.ownerContact.reviewedName) : null
      : ownerPersonOptions(copySource.ownerRaw, copySource.owner2Raw)[selection.ownerContact.personIndex];
    if (original.isEntity || (!reviewed && original.ownerAmbiguous) || !person) throw new Error('Owner record cannot safely supply this person; review the complete person name or enter the resident independently');
    const visitContactName = z.string().trim().max(200).nullable().optional().parse(contactName) || null;
    ownerContact = { personIndex: selection.ownerContact.personIndex, confirmedAtDoor: true, originalFirstName: person.firstName, originalLastName: person.lastName,
      ...(reviewed ? { reviewedName: person, nameInterpretation: 'rep_reviewed' as const } : {}),
      visitContactName, confirmedAt: new Date().toISOString(), confirmedByUserId: context.userId,
      nameEdited: visitContactName !== `${person.firstName} ${person.lastName}`, restrictions: { noAdvertisingMail: true } };
  }
  return { ...original, ownerDisplay: selection.ownerDisplay, ownerGreeting: selection.ownerGreeting,
    ...(ownerContact ? { ownerContact } : {}),
    restrictions: { noAdvertisingMail: true }, confirmedAt: new Date().toISOString(), confirmedByUserId: context.userId,
    originalCompleteAddress: original.completeAddress, confirmedAddress: address, ...(selection.houseNumberConfirmed ? {houseNumberConfirmed: true as const} : {}),
    edits: { address: address.trim() !== original.completeAddress.trim(), ownerDisplay: selection.ownerDisplay !== original.ownerDisplay, ownerGreeting: selection.ownerGreeting !== '' } };
}
// Copied names live ONLY inside restricted provenance, never ordinary contact columns.
export function parcelForReview(value: unknown, userId: number): SavedParcelPrefill | null {
  const p = value as SavedParcelPrefill | null;
  return p && parcelFeatureEnabled() && countyTesterAllowed(p.countyId, userId) ? p : null;
}
export function visitForReview<T extends { parcelPrefill: unknown; contactName: string | null }>(visit: T, userId: number) {
  const raw = visit.parcelPrefill as SavedParcelPrefill | null;
  const p = parcelForReview(raw, userId);
  return { ...visit, parcelPrefill: p, contactName: raw?.ownerContact ? p?.ownerContact?.visitContactName ?? null : visit.contactName,
    contactNameRestricted: !!raw?.ownerContact };
}
export function restrictedParcelOutput(p: SavedParcelPrefill, purpose: 'visit_review' | 'downstream_sync' | 'advertising_mail' | 'mailer_labels') {
  if (purpose === 'advertising_mail' || purpose === 'mailer_labels') throw new Error('Parcel-derived owner data must never feed advertising mail or label audiences, including edited values');
  // Pilot never distributes owner data in bulk or via sync. Only restriction
  // and identity metadata can leave the authorized individual visit display.
  if (purpose === 'downstream_sync') return { countyId: p.countyId, source: p.source, parcelId: p.parcelId, fetchedAt: p.fetchedAt, restrictions: { noAdvertisingMail: true as const } };
  return { ...p, restrictions: { noAdvertisingMail: true as const } };
}
