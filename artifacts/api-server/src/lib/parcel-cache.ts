import { and, eq, gte, lte, lt } from 'drizzle-orm';
import { db, parcelCacheTable } from '@workspace/db';
import type { CountyId, ParcelPrefill, Point } from '../../../../lib/parcel-prefill';
import { distanceToPolygon } from '../../../../lib/parcel-prefill';
import type { ParcelCache } from './parcel-lookup';
export const postgresParcelCache: ParcelCache = {
  async nearby(countyId: CountyId, point: Point) {
    const delta = 30 / 111195, lonDelta = delta / Math.cos(point.lat * Math.PI / 180);
    const rows = await db.select().from(parcelCacheTable).where(and(eq(parcelCacheTable.countyId, countyId),
      lte(parcelCacheTable.minLat, point.lat + delta), gte(parcelCacheTable.maxLat, point.lat - delta),
      lte(parcelCacheTable.minLon, point.lon + lonDelta), gte(parcelCacheTable.maxLon, point.lon - lonDelta))).limit(100);
    return rows.map(r => r.payload as ParcelPrefill).filter(p => p.restrictions?.noAdvertisingMail === true && p.geometry && distanceToPolygon(point, p.geometry) <= 30);
  },
  async put(p: ParcelPrefill) {
    if (!p.geometry || p.restrictions.noAdvertisingMail !== true) throw new Error('Restricted parcel geometry required');
    const coords = p.geometry.rings.flat();
    const lats = coords.map(c => c[1]), lons = coords.map(c => c[0]);
    const { confirmationToken: _token, cached: _cached, stale: _stale, ...payload } = p;
    const values = { countyId: p.countyId, source: p.source, parcelId: p.parcelId, payload,
      fetchedAt: new Date(p.fetchedAt), sourceUpdatedAt: p.sourceUpdatedAt ? new Date(p.sourceUpdatedAt) : null,
      taxYear: p.taxYear ?? null, noAdvertisingMail: true,
      minLat: Math.min(...lats), maxLat: Math.max(...lats), minLon: Math.min(...lons), maxLon: Math.max(...lons) };
    await db.transaction(async tx => {
      if (p.countyId === 'fulton_ga' && p.taxYear) {
        // County publishes the year, not our calendar. Never invalidate Chatham
        // or another source. Query-selected year changes retire old cached data.
        await tx.delete(parcelCacheTable).where(and(eq(parcelCacheTable.countyId, p.countyId), eq(parcelCacheTable.source, p.source), lt(parcelCacheTable.taxYear, p.taxYear)));
      }
      await tx.insert(parcelCacheTable).values(values).onConflictDoUpdate({ target: [parcelCacheTable.countyId, parcelCacheTable.source, parcelCacheTable.parcelId], set: values });
    });
  },
};
export async function invalidateParcel(p: Pick<ParcelPrefill, 'countyId' | 'source' | 'parcelId'>) {
  await db.delete(parcelCacheTable).where(and(eq(parcelCacheTable.countyId, p.countyId), eq(parcelCacheTable.source, p.source), eq(parcelCacheTable.parcelId, p.parcelId)));
}
