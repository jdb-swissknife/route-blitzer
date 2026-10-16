import { Router } from 'express';
import { z } from 'zod/v4';
import { and, eq } from 'drizzle-orm';
import { db, homeVisitsTable } from '@workspace/db';
import { captureCampaign } from '../lib/field-capture';
import { ParcelLookupService } from '../lib/parcel-lookup';
import { postgresParcelCache, invalidateParcel } from '../lib/parcel-cache';
import { parcelFeatureEnabled, chathamTesterAllowed, libertyTesterAllowed, signParcel, readSignedParcel, restrictedParcelOutput, parcelForReview } from '../lib/parcel-confirmation';
import { canAccessVisit } from '../lib/visit-access';
import { logger } from '../lib/logger';
import type { SavedParcelPrefill } from '../../../../lib/parcel-prefill';
export const parcelPrefillRouter = Router();
// Targeted county/status/latency telemetry only. Do not enable general request
// or client-error logging in the privacy-restricted pilot configuration.
const parcelLogger = logger.child({ component: 'parcel_prefill' }, parcelFeatureEnabled() ? { level: 'info' } : {});
export const parcelLookupService = new ParcelLookupService(postgresParcelCache, undefined, undefined, undefined, undefined,
  event => parcelLogger.warn({ parcelLookupFailure: event }, 'Parcel lookup fallback; no owner data logged'));
const querySchema = z.object({ lat: z.coerce.number().finite().min(30.3).max(35.1), lon: z.coerce.number().finite().min(-85.7).max(-80.7),
  accuracy: z.coerce.number().finite().nonnegative().max(10000).optional(), mode: z.enum(['gps', 'tap']).default('gps'),
  campaignId: z.coerce.number().int().positive(), refresh: z.enum(['true','false']).optional() });
const requests = new Map<number, { started: number; count: number }>();
parcelPrefillRouter.get('/parcel-prefill/capabilities', async (req, res) => {
  res.json({ enabled: parcelFeatureEnabled(), chathamPilot: !!req.userId && chathamTesterAllowed(req.userId), libertyPilot: !!req.userId && libertyTesterAllowed(req.userId), restrictions: { noAdvertisingMail: true }, pilotOnly: true });
});
parcelPrefillRouter.get('/parcel-prefill/lookup', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!parcelFeatureEnabled()) { res.json({ status: 'unsupported', candidates: [], reason: 'Parcel pilot is disabled' }); return; }
  const q = querySchema.safeParse(req.query);
  if (!q.success) { res.status(400).json({ error: 'Valid Georgia coordinates, accuracy and campaign required' }); return; }
  const capture = await captureCampaign(req, q.data.campaignId);
  if (!capture) { res.status(404).json({ error: 'Campaign not found' }); return; }
  const userId = req.userId!;
  const count = requests.get(userId);
  if (count && Date.now() - count.started < 60000 && count.count >= 30) { res.status(429).json({ status: 'unavailable', candidates: [], reason: 'Lookup limit reached; enter manually' }); return; }
  requests.set(userId, count && Date.now() - count.started < 60000 ? { ...count, count: count.count + 1 } : { started: Date.now(), count: 1 });
  if (requests.size > 1000) for (const [id, c] of requests) if (Date.now() - c.started >= 60000) requests.delete(id);
  const point = { lat: q.data.lat, lon: q.data.lon };
  const result = await parcelLookupService.lookup(point, { accuracy: q.data.accuracy, mode: q.data.mode, allowChatham: chathamTesterAllowed(userId), allowLiberty: libertyTesterAllowed(userId), refresh: q.data.refresh === 'true' });
  const context = { userId, teamId: req.teamId!, campaignId: q.data.campaignId, point };
  parcelLogger.info({ parcelLookup: { countyId: result.countyId ?? 'unsupported', status: result.status, latencyMs: result.latencyMs,
    confidence: result.candidates[0]?.confidence, cached: result.candidates.some(p => p.cached), candidateCount: result.candidates.length, manualFallback: result.status !== 'ok' } }, 'Parcel lookup');
  res.json({ ...result, candidates: result.candidates.map(p => ({ ...p, lookupMode:q.data.mode, confirmationToken: signParcel({...p,lookupMode:q.data.mode}, context) })) });
});
parcelPrefillRouter.post('/parcel-prefill/report-wrong-owner', async (req, res) => {
  const p = z.object({ confirmationToken: z.string().max(16000), lat: z.number().finite(), lon: z.number().finite(), campaignId: z.number().int().positive() }).safeParse(req.body);
  if (!parcelFeatureEnabled() || !p.success || !(await captureCampaign(req, p.data.campaignId))) { res.status(400).json({ error: 'Authorized parcel selection required' }); return; }
  try {
    const candidate = readSignedParcel(p.data.confirmationToken, { userId: req.userId!, teamId: req.teamId!, campaignId: p.data.campaignId, point: { lat: p.data.lat, lon: p.data.lon } });
    await invalidateParcel(candidate); parcelLookupService.clearCandidateCache();
    res.json({ invalidated: true, restrictions: { noAdvertisingMail: true } });
  } catch { res.status(400).json({ error: 'Invalid parcel selection' }); }
});
// No mailer audience, mailing-label or bulk county-owner distribution feature.
parcelPrefillRouter.all('/parcel-prefill/export', (_req, res) => {
  res.status(403).json({ error: 'County owner bulk distribution and advertising-mail exports are prohibited in the parcel pilot', restrictions: { noAdvertisingMail: true } });
});
parcelPrefillRouter.get('/visits/:id/parcel-provenance', async (req, res) => {
  const id = Number(req.params.id);
  const purpose = z.enum(['visit_review', 'downstream_sync', 'advertising_mail', 'mailer_labels']).safeParse(req.query.purpose ?? 'visit_review');
  if (!Number.isSafeInteger(id) || !purpose.success || !(await canAccessVisit(req, id))) { res.status(404).end(); return; }
  const [visit] = await db.select({ parcelPrefill: homeVisitsTable.parcelPrefill }).from(homeVisitsTable).where(eq(homeVisitsTable.id, id));
  if (!visit?.parcelPrefill) { res.status(404).end(); return; }
  if (purpose.data === 'visit_review' && !parcelForReview(visit.parcelPrefill, req.userId!)) { res.status(403).json({ error: 'Parcel pilot access is not enabled', restrictions: { noAdvertisingMail: true } }); return; }
  try { res.json(restrictedParcelOutput(visit.parcelPrefill as SavedParcelPrefill, purpose.data)); }
  catch (e) { res.status(403).json({ error: (e as Error).message, restrictions: { noAdvertisingMail: true } }); }
});
