import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ParcelLookupService, type ParcelCache } from '../src/lib/parcel-lookup';
import { normalizeParcel } from '../src/lib/parcel-providers';
import { parcelKey, type ParcelPrefill, type Point } from '../../../lib/parcel-prefill';
const point = {lat:33.75,lon:-84.39};
function candidate(p=point,year=2026): ParcelPrefill { return normalizeParcel('fulton_ga',{ParcelID:' ISOLATED ',TaxYear:year,Address:'123 TEST ST',AddrNumber:'123',Owner:'SMITH JOHN'}, {rings:[[[p.lon-.00005,p.lat-.00005],[p.lon+.00005,p.lat-.00005],[p.lon+.00005,p.lat+.00005],[p.lon-.00005,p.lat+.00005],[p.lon-.00005,p.lat-.00005]]]},new Date().toISOString())!; }
const locality=async()=>({city:'Atlanta',state:'GA',zip:'30303'});
test('Structured unavailable result still offers visibly stale cached candidates for explicit choice',async()=>{
 const stale=candidate();stale.fetchedAt=new Date(Date.now()-31*86400000).toISOString();
 const cache:ParcelCache={nearby:async()=>[stale],put:async()=>{throw Error('Must not refresh stale record');}};
 const provider={countyId:'fulton_ga' as const,lookup:async()=>({status:'unavailable' as const,candidates:[]}),nearby:async()=>({status:'unavailable' as const,candidates:[]})};
 const service=new ParcelLookupService(cache,{fulton_ga:provider,chatham_ga:provider as any},locality,()=> 'fulton_ga');
 const r=await service.lookup(point,{mode:'gps',allowChatham:false});assert.equal(r.status,'ok');assert.equal(r.ambiguous,true);assert.equal(r.candidates[0].cached,true);assert.equal(r.candidates[0].stale,true);assert.equal(r.candidates[0].fetchedAt,stale.fetchedAt);
});
test('An actually observed newer Fulton TaxYear invalidates older in-memory candidate lists',async()=>{
 const items=new Map<string,ParcelPrefill>();const cache:ParcelCache={nearby:async()=>[...items.values()],put:async p=>{items.set(parcelKey(p),p);}};
 let year=2026,calls=0;const query=async(p:Point)=>{calls++;return{status:'ok' as const,candidates:[candidate(p,year)]};};
 const provider={countyId:'fulton_ga' as const,lookup:query,nearby:query};
 const service=new ParcelLookupService(cache,{fulton_ga:provider,chatham_ga:provider as any},locality,()=> 'fulton_ga');
 await service.lookup(point,{mode:'gps',allowChatham:false});year=2027;
 await service.lookup({...point,lon:point.lon+.002},{mode:'gps',allowChatham:false});
 const r=await service.lookup(point,{mode:'gps',allowChatham:false});assert.equal(calls,3);assert.equal(r.candidates[0].taxYear,2027);
});
