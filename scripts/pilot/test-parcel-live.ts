import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FultonArcGIS, ChathamSAGIS } from '../../artifacts/api-server/src/lib/parcel-providers';
import { ParcelLookupService, resolveParcelCounty, type ParcelCache } from '../../artifacts/api-server/src/lib/parcel-lookup';
import { parcelKey, type ParcelPrefill } from '../../lib/parcel-prefill';
if(process.env.PULSIA_PARCEL_LIVE_READONLY_TEST!=='true')throw Error('Explicit on-demand live probe flag required');
const output=process.env.GEORGIA_EVIDENCE_DIR!;if(!output)throw Error('Evidence directory required');fs.mkdirSync(output,{recursive:true,mode:0o700});
const items=new Map<string,ParcelPrefill>();const cache:ParcelCache={nearby:async()=>[...items.values()],put:async p=>{items.set(parcelKey(p),p);}};
const service=new ParcelLookupService(cache);
const scenarios=[{countyId:'fulton_ga',point:{lat:33.7873,lon:-84.3840}},{countyId:'fulton_ga',point:{lat:33.7590,lon:-84.3680}},{countyId:'chatham_ga',point:{lat:32.0809,lon:-81.0912}},{countyId:'chatham_ga',point:{lat:32.011,lon:-80.8509}}];
const observations=[];
for(const scenario of scenarios){
 assert.equal(resolveParcelCounty(scenario.point),scenario.countyId);
 const r=await service.lookup(scenario.point,{mode:'tap',accuracy:10,allowChatham:true});
 const observation={countyId:scenario.countyId,point:scenario.point,status:r.status,latencyMs:r.latencyMs,candidateCount:r.candidates.length,ambiguous:r.ambiguous,
  candidates:r.candidates.map(p=>({countyId:p.countyId,source:p.source,hasParcelId:!!p.parcelId,hasSitus:!!p.situsAddress,hasCity:!!p.city,hasZip:!!p.zip,hasOwner:!!p.ownerRaw,hasOwner2:!!p.owner2Raw,isEntity:p.isEntity,ownerAmbiguous:p.ownerAmbiguous,taxYear:p.taxYear,sourceUpdatedAt:p.sourceUpdatedAt,hasNumber:!!p.addressNumber&&p.addressNumber!=='0',restrictions:p.restrictions,distanceM:p.distanceM,hasGeometry:!!p.geometry}))};
 observations.push(observation);console.log(JSON.stringify(observation));
 // Conservative parser additionally exercised on actual returned raw values,
 // without persisting/distributing those names in test artifacts.
 for(const p of r.candidates){assert.equal(p.ownerGreeting,'');assert.equal(p.restrictions.noAdvertisingMail,true);if(p.countyId==='chatham_ga')assert.equal(p.taxYear,undefined);}
}
function percentile(values:number[],q:number){const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.max(0,Math.ceil(q*sorted.length)-1)];}
const summary={observedAt:new Date().toISOString(),scope:'Four on-demand geographic probes, owner values retained in memory only; no county mirror or live pilot DB writes',observations,
 metrics:['fulton_ga','chatham_ga'].map(countyId=>{const rows=observations.filter(o=>o.countyId===countyId),times=rows.map(o=>o.latencyMs!);return{countyId,probes:rows.length,ok:rows.filter(o=>o.status==='ok').length,p50Ms:percentile(times,.5),p95Ms:percentile(times,.95),note:'Two-point probe, not a representative field SLA'};})};
fs.writeFileSync(output+'/LIVE-COUNTY-PROBES.json',JSON.stringify(summary,null,2),{mode:0o600});console.log(JSON.stringify(summary.metrics));
