import boundaries from './parcel-county-boundaries.json';
import libertyBoundary from './parcel-liberty-boundary.json';
import { distanceToPolygon, parcelKey, PARCEL_SOURCES, type CountyId, type ParcelPrefill, type ParcelResult, type Point } from '../../../../lib/parcel-prefill';
import { ChathamSAGIS, FultonArcGIS, LibertyCRC, type ParcelProvider } from './parcel-providers';
import { parseOwner } from './parcel-owner';
import { buildNominatimUserAgent } from '@workspace/market-config';
export const CACHE_DAYS = { fulton_ga: 30, chatham_ga: 7, liberty_ga: 7 } as const;
export function cacheFresh(p: ParcelPrefill, now = Date.now()): boolean {
  const fetched = new Date(p.fetchedAt);
  if (!Number.isFinite(fetched.getTime())) return false;
  const age = now - fetched.getTime(), date = new Date(now);
  if (age < 0 || age >= CACHE_DAYS[p.countyId] * 86400000) return false;
  // Recheck after year turnover. If January digest is not ready, keep checking
  // daily, rather than pretending that a new tax year was published Jan 1.
  if (p.countyId === 'fulton_ga' && date.getUTCMonth() === 0 &&
      (fetched.getUTCFullYear() < date.getUTCFullYear() || (p.taxYear !== date.getUTCFullYear() && age >= 86400000))) return false;
  return true;
}
export function resolveParcelCounty(point: Point): CountyId | undefined {
  const matches = [...boundaries.features, ...libertyBoundary.features].filter(f => {
    const g = f.geometry as { type: string; coordinates: number[][][] | number[][][][] };
    const polygons = g.type === 'MultiPolygon' ? g.coordinates as number[][][][] : [g.coordinates as number[][][]];
    return polygons.some(rings => distanceToPolygon(point, { rings }) === 0);
  });
  if (matches.length !== 1) return;
  const counties: Record<string, CountyId> = { '13121':'fulton_ga', '13051':'chatham_ga', '13179':'liberty_ga' };
  return counties[matches[0].properties.GEOID];
}
export interface ParcelCache {
  nearby(countyId: CountyId, point: Point): Promise<ParcelPrefill[]>;
  put(p: ParcelPrefill): Promise<void>;
}
export function rankCandidates(candidates: ParcelPrefill[], point: Point, accuracy?: number, mode: 'gps' | 'tap' = 'gps'): ParcelResult {
  const unique = new Map(candidates.map(p => [parcelKey(p), p]));
  const ranked: ParcelPrefill[] = [...unique.values()].flatMap(p => {
    const distanceM = p.geometry ? distanceToPolygon(point, p.geometry) : Infinity;
    // Derive current owner interpretation from unchanged source lines, including
    // legacy cached records. Do not require a cache purge/source rewrite or
    // change historical saved-visit snapshots to correct the old blanket flag.
    const owner = parseOwner(p.ownerRaw, p.owner2Raw);
    return distanceM <= 30 ? [{ ...p, ownerDisplay: owner.display, ownerAmbiguous: owner.ambiguous, isEntity: owner.isEntity,
      distanceM, confidence: distanceM === 0 ? 'inside' as const : 'snapped' as const }] : [];
  }).sort((a, b) => a.distanceM - b.distanceM);
  // A deliberate map tap is not a GPS estimate. A unique containing parcel
  // wins even in a dense block; neighboring lots do not require another choice.
  // Inclusive shared edges/overlapping parcels still require explicit choice.
  const containing = ranked.filter(p => p.distanceM === 0);
  if (mode === 'tap' && containing.length) {
    const ambiguous = containing.length > 1;
    if (ambiguous) for (const p of containing) p.confidence = 'ambiguous';
    return { status: 'ok', candidates: containing, ambiguous, countyId: containing[0].countyId };
  }
  const ambiguous = mode === 'gps' && accuracy !== undefined && accuracy > 25 || ranked.length > 1 && ranked[1].distanceM - ranked[0].distanceM <= 10;
  if (ambiguous) for (const p of ranked) p.confidence = 'ambiguous';
  return { status: ranked.length ? 'ok' : 'empty', candidates: ranked, ambiguous, countyId: ranked[0]?.countyId };
}
// Only locality fields are used. Never substitute a reverse-geocoded house
// number, street or owner mailing address for the selected parcel's situs.
let lastLocalityRequestAt = 0;
export async function reverseParcelLocality(point: Point, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<{ city?: string; state?: string; zip?: string }> {
  // Respect the public geocoder's one-request/second limit. If busy, do not
  // queue or consume the door's budget: the rep supplies missing locality.
  if (Date.now() - lastLocalityRequestAt < 1000) return {};
  lastLocalityRequestAt = Date.now();
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  for (const [k, v] of Object.entries({ lat: String(point.lat), lon: String(point.lon), format: 'jsonv2', addressdetails: '1', zoom: '18' })) url.searchParams.set(k, v);
  const r = await fetcher(url, { signal, headers: { 'User-Agent': buildNominatimUserAgent('route') } });
  if (!r.ok) return {};
  const d = await r.json() as { address?: Record<string, string> }; const a = d.address ?? {};
  return { city: a.city || a.town || a.village || a.hamlet, state: a['ISO3166-2-lvl4'] === 'US-GA' || a.state === 'Georgia' ? 'GA' : undefined, zip: /^\d{5}(?:-\d{4})?$/.test(a.postcode ?? '') ? a.postcode : undefined };
}
export class ParcelLookupService {
  private observedFultonTaxYear = 0;
  private candidatesCache = new Map<string, { at: number; point: Point; candidates: ParcelPrefill[] }>();
  constructor(private cache: ParcelCache, private providers: Partial<Record<CountyId, ParcelProvider>> = { fulton_ga: new FultonArcGIS(), chatham_ga: new ChathamSAGIS(), liberty_ga: new LibertyCRC() },
    private locality = reverseParcelLocality, private resolveCounty = resolveParcelCounty, private budgetMs = 4000,
    private onFailure: (event: {countyId: CountyId; stage: string; code: string}) => void = () => {}) {}
  clearCandidateCache() { this.candidatesCache.clear(); }
  async lookup(point: Point, options: { accuracy?: number; mode: 'gps' | 'tap'; allowChatham: boolean; allowLiberty?: boolean; refresh?: boolean }): Promise<ParcelResult> {
    const started = performance.now(), countyId = this.resolveCounty(point);
    const done = (r: ParcelResult): ParcelResult => ({ ...r, countyId, latencyMs: Math.round(performance.now() - started) });
    if (!countyId || countyId === 'chatham_ga' && !options.allowChatham || countyId === 'liberty_ga' && !options.allowLiberty || !this.providers[countyId]) return done({ status: 'unsupported', candidates: [], reason: countyId ? 'County pilot access not enabled for this tester' : 'County unsupported' });
    const signal = AbortSignal.timeout(this.budgetMs);
    // ~10m cell is only a candidate-list accelerator. Never cache a selected
    // address. Polygon ranking AND current GPS ambiguity are rerun per request.
    const source = PARCEL_SOURCES[countyId];
    const cell = `${countyId}:${source}:${Math.floor(point.lat * 11119)}:${Math.floor(point.lon * 11119 * Math.cos(point.lat * Math.PI / 180))}:${options.mode}`;
    let stale: ParcelPrefill[] = [];
    let stage = 'cache_read';
    const timed = async <T>(p: Promise<T>): Promise<T> => {
      if (signal.aborted) throw new Error('Parcel budget exceeded');
      return new Promise<T>((resolve, reject) => {
        const abort = () => reject(new Error('Parcel budget exceeded'));
        signal.addEventListener('abort', abort, { once: true });
        p.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
      });
    };
    try {
      const memo = this.candidatesCache.get(cell);
      // Reuse only an exact point response; another door in the same cell may
      // have additional candidates that the original 30m buffer did not include.
      if (!options.refresh && memo && Date.now() - memo.at < 60000 && memo.point.lat === point.lat && memo.point.lon === point.lon && memo.candidates.every(p => cacheFresh(p))) {
        return done(rankCandidates(memo.candidates.map(p => ({ ...p, cached: true })), point, options.accuracy, options.mode));
      }
      stale = await timed(this.cache.nearby(countyId, point));
      // Persistence cache is usable for point-in-polygon only if unambiguous
      // candidate coverage was already observed for this exact point. Otherwise
      // fresh query obtains full nearby coverage before we reuse per-parcel data.
      let r: ParcelResult = { status: 'empty', candidates: [] }; let retried = false;
      const call = async (buffer: boolean) => {
        stage = buffer ? 'provider_buffer' : 'provider_point';
        const run = () => buffer ? this.providers[countyId]!.nearby(point, 30, signal) : this.providers[countyId]!.lookup(point, signal);
        try { return await timed(run()); }
        catch (e) { if (signal.aborted || retried) throw e; retried = true; return await timed(run()); }
      };
      // Both GPS and taps start with an exact point query. Only a miss needs
      // the bounded 30m fallback; never expand a precise roof tap by default.
      r = await call(false);
      if (r.status === 'empty') r = await call(true);
      if (r.status === 'unavailable') throw new Error('Parcel provider unavailable');
      if (r.status !== 'ok') return done(r);
      const observedYear = countyId === 'fulton_ga' ? Math.max(0, ...r.candidates.map(p => p.taxYear ?? 0)) : 0;
      if (observedYear > this.observedFultonTaxYear) {
        this.observedFultonTaxYear = observedYear; this.clearCandidateCache();
      }
      // Each returned identity gets its own TTL, not the geocell's TTL.
      const cached = new Map(stale.map(p => [parcelKey(p), p]));
      let candidates = r.candidates.map(p => {
        const old = cached.get(parcelKey(p));
        const yearChanged = p.countyId === 'fulton_ga' && p.taxYear !== old?.taxYear;
        return !options.refresh && old && cacheFresh(old) && !yearChanged ? { ...old, geometry: p.geometry, cached: true } : p;
      });
      // Locality may be missing or incomplete; manual correction remains valid.
      // Query once at the selected parcel's polygon vertex (NOT owner's mailing
      // location and not the rep's potentially street-side/neighbor position).
      candidates = rankCandidates(candidates, point, options.accuracy, options.mode).candidates;
      if (candidates.some(p => !p.city || !p.zip)) {
        const locs = new Map<string, { city?: string; state?: string; zip?: string }>();
        await Promise.all(candidates.slice(0, 1).map(async p => {
          if (p.city && p.zip) return;
          const vertex = p.geometry?.rings[0]?.[0];
          if (!vertex) return;
          try { locs.set(parcelKey(p), await timed(this.locality({ lat: vertex[1], lon: vertex[0] }, signal))); } catch { /* manual locality, no fake data */ }
        }));
        candidates = candidates.map(p => {
          const loc = locs.get(parcelKey(p));
          const city = p.city || loc?.city, state = p.state || loc?.state, zip = p.zip || loc?.zip;
          return { ...p, city, state, zip, completeAddress: [p.situsAddress, city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') };
        });
      }
      if (signal.aborted) return done({ status: 'unavailable', candidates: [], reason: '4-second lookup budget reached; enter manually' });
      stage = 'cache_write';
      await timed(Promise.all(candidates.map(p => this.cache.put(p))));
      if (this.candidatesCache.size >= 1000) this.candidatesCache.delete(this.candidatesCache.keys().next().value!);
      this.candidatesCache.set(cell, { at: Date.now(), point: { ...point }, candidates });
      return done(rankCandidates(candidates, point, options.accuracy, options.mode));
    } catch (error) {
      const failure = error as { code?: string; name?: string; cause?: {code?: string} };
      const rawCode = failure?.cause?.code ?? failure?.code ?? failure?.name ?? 'unavailable';
      this.onFailure({countyId,stage,code:/^[A-Za-z0-9_]{1,50}$/.test(rawCode) ? rawCode : 'unavailable'});
      if (stale.length && !options.refresh) {
        const fallback = rankCandidates(stale.map(p => ({ ...p, cached: true, stale: !cacheFresh(p) })), point, 26);
        return done({ ...fallback, reason: 'Cached candidates only; current neighboring coverage unavailable. Explicit choice required.' });
      }
      return done({ status: 'unavailable', candidates: [], reason: 'No parcel data, enter the address' });
    }
  }
}
