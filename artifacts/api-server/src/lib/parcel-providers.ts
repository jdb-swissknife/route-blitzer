import { parseOwner } from './parcel-owner';
import { PARCEL_SOURCES, type CountyId, type ParcelPrefill, type ParcelResult, type Point, type ParcelGeometry } from '../../../../lib/parcel-prefill';
export const PARCEL_ENDPOINTS = {
  fulton_ga: 'https://gismaps.fultoncountyga.gov/arcgispub/rest/services/OpenData/Tax_Parcels/MapServer/0/query',
  chatham_ga: 'https://pub.sagis.org/arcgis/rest/services/Savannah/CitizenServe/MapServer/2/query',
  liberty_ga: 'https://maps.crc.ga.gov/crcarcgis/rest/services/Liberty/Parcels/MapServer/0/query',
} as const;
// Mailing addresses deliberately NOT requested: pilot has no on-demand matching
// purpose needing them, and may not distribute owners or feed advertising mail.
export const PARCEL_FIELDS = {
  fulton_ga: 'ParcelID,TaxYear,Address,AddrNumber,AddrStreet,Owner,LUCode,ClassCode,LivUnits',
  chatham_ga: 'PIN,Owner,Owner2,PropAddress_Full,PropAddress_Num,PropAddress_City,PropAddress_State,PropAddress_Zip,Property_Use,YearBuilt,Sale_Price,Sale_YY,Sale_MM,Sale_DD,Sale_Quality,Date_Updated',
  liberty_ga: 'Parcels_PIN,Parcel_Number,Owner_Name,Property_Address,House_No,StDirect,Street_Nam,StType,last_edited_date',
};
type Attributes = Record<string, unknown>;
const text = (a: Attributes, key: string) => typeof a[key] === 'string' ? (a[key] as string).trim() : a[key] == null ? '' : String(a[key]);
const raw = (a: Attributes, key: string) => typeof a[key] === 'string' ? a[key] as string : '';
const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
export function calendarDate(year: unknown, month: unknown, day: unknown): string | undefined {
  if (![year, month, day].every(v => typeof v === 'number' && Number.isInteger(v)) || Number(year) < 1800 || Number(year) > 2200) return;
  const d = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) return;
  return d.toISOString().slice(0, 10);
}
export function normalizeParcel(countyId: CountyId, a: Attributes, geometry?: ParcelGeometry, fetchedAt = new Date().toISOString()): ParcelPrefill | null {
  if (countyId === 'liberty_ga') {
    // Preserve the current parcel PIN literally. Never silently use an old PIN
    // or change identifier namespaces when a current PIN is absent.
    const parcelId = raw(a, 'Parcels_PIN');
    if (!parcelId.trim()) return null;
    const ownerRaw = raw(a, 'Owner_Name'), owner = parseOwner(ownerRaw);
    const situsAddress = text(a, 'Property_Address'), addressNumber = text(a, 'House_No');
    const updated = a.last_edited_date;
    const sourceUpdatedAt = typeof updated === 'number' && Number.isFinite(updated) && !Number.isNaN(new Date(updated).getTime()) ? new Date(updated).toISOString() : undefined;
    return { countyId, source: PARCEL_SOURCES[countyId], parcelId, ownerRaw,
      ownerDisplay: owner.display, ownerGreeting: '', ownerAmbiguous: owner.ambiguous, isEntity: owner.isEntity,
      situsAddress, addressNumber, addressStreet: [text(a,'StDirect'),text(a,'Street_Nam'),text(a,'StType')].filter(Boolean).join(' '),
      state: 'GA', completeAddress: [situsAddress, 'GA'].filter(Boolean).join(', '), sourceUpdatedAt,
      // GIS edit timestamp is not a tax year or proof of current ownership.
      badges: ['GIS edit date is not ownership verification', ...(!addressNumber || /^0+$/.test(addressNumber) ? ['Numberless parcel — enter the house number'] : [])],
      restrictions: { noAdvertisingMail: true }, fetchedAt, confidence: 'inside', distanceM: 0, geometry };
  }
  const fulton = countyId === 'fulton_ga';
  // Identifiers are literal county values, including internal/trailing spaces.
  const parcelId = raw(a, fulton ? 'ParcelID' : 'PIN');
  if (!parcelId.trim()) return null;
  const ownerRaw = raw(a, 'Owner'), owner2Raw = fulton ? undefined : raw(a, 'Owner2');
  const owner = parseOwner(ownerRaw, owner2Raw);
  const situsAddress = text(a, fulton ? 'Address' : 'PropAddress_Full');
  const addressNumber = text(a, fulton ? 'AddrNumber' : 'PropAddress_Num');
  const city = fulton ? undefined : text(a, 'PropAddress_City') || undefined;
  const state = fulton ? 'GA' : text(a, 'PropAddress_State') || undefined;
  const zip = fulton ? undefined : text(a, 'PropAddress_Zip') || undefined;
  const completeAddress = [situsAddress, city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const badges: string[] = [];
  if (fulton) {
    const lu = text(a, 'LUCode'), cl = text(a, 'ClassCode');
    if (['100', '101'].includes(lu) && /^R/i.test(cl)) badges.push('Single-family (county classification)');
    else if (lu || cl) badges.push(`County codes: ${lu} / ${cl}`);
    if (Number(a.LivUnits) > 1) badges.push('Multi-unit, confirm unit');
  } else if (a.Property_Use != null) badges.push(`Property use: ${text(a, 'Property_Use')} (raw code)`);
  if (!addressNumber || /^0+$/.test(addressNumber)) badges.push('Numberless parcel — enter the house number');
  const updated = a.Date_Updated;
  const sourceUpdatedAt = !fulton && typeof updated === 'number' && Number.isFinite(updated) && !Number.isNaN(new Date(updated).getTime()) ? new Date(updated).toISOString() : undefined;
  return {
    countyId, source: PARCEL_SOURCES[countyId], parcelId, situsAddress,
    addressNumber, addressStreet: fulton ? text(a, 'AddrStreet') : undefined,
    city, state, zip, completeAddress, ownerRaw, owner2Raw,
    ownerDisplay: owner.display, ownerGreeting: '', ownerAmbiguous: owner.ambiguous, isEntity: owner.isEntity,
    taxYear: fulton ? positive(a.TaxYear) : undefined, sourceUpdatedAt,
    yearBuilt: fulton ? undefined : positive(a.YearBuilt), salePrice: fulton ? undefined : positive(a.Sale_Price),
    saleDate: fulton ? undefined : calendarDate(a.Sale_YY, a.Sale_MM, a.Sale_DD),
    saleQuality: fulton ? undefined : text(a, 'Sale_Quality') || undefined,
    propertyUse: fulton ? undefined : text(a, 'Property_Use') || undefined,
    badges, restrictions: { noAdvertisingMail: true }, fetchedAt, confidence: 'inside', distanceM: 0, geometry,
  };
}
export interface ParcelProvider {
  countyId: CountyId;
  lookup(point: Point, signal: AbortSignal): Promise<ParcelResult>;
  nearby(point: Point, radiusM: number, signal: AbortSignal): Promise<ParcelResult>;
}
export class ArcGISParcelProvider implements ParcelProvider {
  constructor(public countyId: CountyId, private fetcher: typeof fetch = fetch) {}
  lookup(point: Point, signal: AbortSignal) { return this.query(point, signal); }
  nearby(point: Point, radiusM: number, signal: AbortSignal) { return this.query(point, signal, Math.min(30, radiusM)); }
  private async query(point: Point, signal: AbortSignal, radiusM?: number): Promise<ParcelResult> {
    const url = new URL(PARCEL_ENDPOINTS[this.countyId]);
    const params: Record<string, string> = { f: 'json', geometry: `${point.lon},${point.lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: PARCEL_FIELDS[this.countyId], returnGeometry: 'true', outSR: '4326', resultRecordCount: '20' };
    if (radiusM !== undefined) Object.assign(params, { distance: String(radiusM), units: 'esriSRUnit_Meter' });
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const response = await this.fetcher(url, { signal });
    if (!response.ok) throw new Error(`Parcel upstream ${response.status}`);
    const data = await response.json() as { error?: unknown; exceededTransferLimit?: boolean; features?: { attributes: Attributes; geometry?: ParcelGeometry }[] };
    if (data.error || !Array.isArray(data.features) || data.exceededTransferLimit) throw new Error('Incomplete parcel response');
    const candidates = data.features.flatMap(f => {
      if (!f.geometry?.rings?.length || !f.geometry.rings.every(r => r.length >= 4 && r.every(p => p.length >= 2 && p.every(Number.isFinite)))) return [];
      const p = normalizeParcel(this.countyId, f.attributes, f.geometry);
      return p ? [p] : [];
    });
    return { status: candidates.length ? 'ok' : 'empty', countyId: this.countyId, candidates };
  }
}
export class FultonArcGIS extends ArcGISParcelProvider { constructor(fetcher?: typeof fetch) { super('fulton_ga', fetcher); } }
export class ChathamSAGIS extends ArcGISParcelProvider { constructor(fetcher?: typeof fetch) { super('chatham_ga', fetcher); } }
export class LibertyCRC extends ArcGISParcelProvider { constructor(fetcher?: typeof fetch) { super('liberty_ga', fetcher); } }
