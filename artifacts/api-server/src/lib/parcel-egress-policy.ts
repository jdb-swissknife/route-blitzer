import { AsyncLocalStorage } from 'node:async_hooks';
import { PARCEL_ENDPOINTS, PARCEL_FIELDS } from './parcel-providers';
import { validFieldAddress } from '../../../../lib/field-address';
export type ParcelEgressFlags = { pilot: boolean; rehearsal: boolean; parcel: boolean; chatham: boolean; liberty?: boolean };
function validPoint(lon: string | null, lat: string | null): boolean {
  if (!lon || !lat || !/^-?\d+(?:\.\d+)?$/.test(lon) || !/^-?\d+(?:\.\d+)?$/.test(lat)) return false;
  return Number(lat) >= 30.3 && Number(lat) <= 35.1 && Number(lon) >= -85.7 && Number(lon) <= -80.7;
}
export function allowedParcelUrl(input: string | URL | Request, init: RequestInit | undefined, flags: ParcelEgressFlags): URL | undefined {
  if (!flags.pilot || flags.rehearsal || !flags.parcel) return;
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  if (method.toUpperCase() !== 'GET') return;
  let url: URL; try { url = new URL(input instanceof Request ? input.url : String(input)); } catch { return; }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.port && url.port !== '443') return;
  const q = url.searchParams;
  // Duplicate params can have different upstream interpretation. Fail closed.
  if (new Set(q.keys()).size !== [...q.keys()].length) return;
  // Georgia-only single-address orientation, never a bulk/general geocoder.
  if (url.hostname === 'geocoding.geo.census.gov' && url.pathname === '/geocoder/locations/address' &&
      [...q.keys()].length === (q.has('zip') ? 6 : 5) && [...q.keys()].every(k => ['street','city','state','zip','benchmark','format'].includes(k)) &&
      q.get('state') === 'GA' && q.get('benchmark') === 'Public_AR_Current' && q.get('format') === 'json' &&
      validFieldAddress({street:q.get('street') ?? '', city:q.get('city') ?? '', zip:q.get('zip') ?? ''})) return url;
  for (const county of ['fulton_ga', 'chatham_ga', 'liberty_ga'] as const) {
    const expected = new URL(PARCEL_ENDPOINTS[county]);
    if (url.hostname !== expected.hostname || url.pathname !== expected.pathname) continue;
    if (county === 'chatham_ga' && !flags.chatham) return;
    if (county === 'liberty_ga' && !flags.liberty) return;
    const keys = new Set(['f','geometry','geometryType','inSR','spatialRel','outFields','returnGeometry','outSR','resultRecordCount','distance','units']);
    if ([...q.keys()].some(k => !keys.has(k))) return;
    const point = (q.get('geometry') ?? '').split(',');
    if (point.length !== 2 || !validPoint(point[0], point[1])) return;
    if (q.get('f') !== 'json' || q.get('geometryType') !== 'esriGeometryPoint' || q.get('inSR') !== '4326' || q.get('outSR') !== '4326' || q.get('spatialRel') !== 'esriSpatialRelIntersects' || !['true','false'].includes(q.get('returnGeometry') ?? '')) return;
    if (q.get('outFields') !== PARCEL_FIELDS[county] || q.get('resultRecordCount') !== '20') return;
    if (q.has('distance') || q.has('units')) {
      if (q.get('distance') !== '30' || q.get('units') !== 'esriSRUnit_Meter') return;
    }
    return url;
  }
  if (url.hostname === 'nominatim.openstreetmap.org' && url.pathname === '/reverse' &&
      [...q.keys()].every(k => ['lat','lon','format','addressdetails','zoom'].includes(k)) &&
      q.get('format') === 'jsonv2' && q.get('addressdetails') === '1' && q.get('zoom') === '18' && validPoint(q.get('lon'), q.get('lat'))) return url;
  return undefined;
}
export function createParcelEgressGuard(nativeFetch: typeof fetch, flags: () => ParcelEgressFlags, dbSocket: string) {
  const scope = new AsyncLocalStorage<{ host: string }>();
  return {
    socketAllowed(options: {path?: string; host?: string; port?: string | number}) {
      if (options.path === dbSocket) return true;
      const allowed = scope.getStore();
      return !!allowed && !options.path && options.host === allowed.host && Number(options.port) === 443;
    },
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const configuration = flags();
      const url = allowedParcelUrl(input, init, configuration);
      if (!url) {
        const code = !configuration.pilot || configuration.rehearsal || !configuration.parcel
          ? 'CONNECTED_REHEARSAL_PROVIDER_FETCH_DISABLED' : 'PILOT_PARCEL_EGRESS_DENIED';
        throw Object.assign(new Error(code), { code });
      }
      // No redirects to another county layer, arbitrary host, private network,
      // advertising endpoint or county mirror. TCP is scoped to this fetch only.
      return scope.run({host:url.hostname}, () => nativeFetch(input, {...init,redirect:'error'}));
    }) as typeof fetch,
  };
}
