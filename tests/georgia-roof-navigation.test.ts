import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FieldNavigator, accuracyZoom, RoofLookupLock, mappedHomeOrientation, type LocateDiagnostic } from '../artifacts/sales-outreach/src/lib/field-navigation';
import { signParcel, confirmParcelSelection } from '../artifacts/api-server/src/lib/parcel-confirmation';
import type { ParcelPrefill } from '../lib/parcel-prefill';

function harness(fallback:{lat:number;lng:number}|null={lat:32.08,lng:-81.09},deadline=15000){
  let now=Date.now(),success:(p:GeolocationPosition)=>void=()=>{},failure:(e:GeolocationPositionError)=>void=()=>{};
  let calls=0,clears=0;
  const events:LocateDiagnostic[]=[];
  const geo={watchPosition(ok:any,fail:any){calls++;success=ok;failure=fail;return calls;},clearWatch(){clears++;}} as unknown as Geolocation;
  const nav=new FieldNavigator(fallback,()=>{},e=>events.push(e),()=>{},geo,()=>now,deadline);
  return {nav,events,get calls(){return calls;},get clears(){return clears;},advance(ms:number){now+=ms;},fix(accuracy=10,lat=32.08,lng=-81.09,age=0){success({coords:{latitude:lat,longitude:lng,accuracy},timestamp:now-age} as GeolocationPosition);},deny(){failure({code:1} as GeolocationPositionError);}};
}
test('map open creates one watch, starts at neighborhood zoom and progressively reaches roofs',()=>{
  const h=harness();h.nav.start();assert.equal(h.calls,1);
  h.fix(150);assert.equal(h.nav.state.camera?.zoom,16);
  h.fix(40);assert.equal(h.nav.state.camera?.zoom,18);
  h.fix(20);assert.equal(h.nav.state.camera?.zoom,19);
  h.fix(8);assert.equal(h.nav.state.camera?.zoom,20);
  h.fix(200);assert.equal(h.nav.state.camera?.zoom,20);assert.equal(h.calls,1);
  assert.ok(h.events.every(e=>typeof e.timestamp==='string' && 'accuracy' in e));h.nav.stop();assert.equal(h.clears,1);
});
test('accuracy zoom is proportional and bounded',()=>{assert.equal(accuracyZoom(160),16);assert.equal(accuracyZoom(80),17);assert.equal(accuracyZoom(20),19);assert.equal(accuracyZoom(5),20);});
test('address search provides a camera even without GPS, never fabricates a GPS dot, and ignores outside Georgia',()=>{
  const h=harness(null);h.nav.start();h.deny();h.nav.showAddress({lat:33.75,lng:-84.39});
  assert.equal(h.nav.state.camera?.lat,33.75);assert.equal(h.nav.state.camera?.zoom,18);
  assert.equal(h.nav.state.location,null);assert.equal(h.nav.state.following,false);
  assert.match(h.nav.state.notice,/not your GPS position/);assert.match(h.nav.state.notice,/no visit has been logged/);
  const camera=h.nav.state.camera;h.nav.showAddress({lat:44.9,lng:-93.2});assert.equal(h.nav.state.camera,camera);h.nav.stop();
});
test('address orientation does not move GPS or a held door; recenter returns to real GPS',()=>{
  const h=harness();h.nav.start();h.fix();h.nav.holdSelection(true);
  const location=h.nav.state.location;h.nav.showAddress({lat:33.75,lng:-84.39});assert.equal(h.nav.state.location,location);
  h.advance(16000);h.fix(5,32.085);assert.equal(h.nav.state.camera?.lat,33.75);
  h.nav.recenter();assert.equal(h.nav.state.camera?.lat,32.085);assert.equal(h.nav.state.following,true);h.nav.stop();
});
test('Minnesota GPS orients the map, then explicit campaign-area jump stays in Georgia',()=>{
  const h=harness();h.nav.start();h.fix(30,44.9778,-93.265);assert.equal(h.nav.state.camera?.lat,44.9778);assert.match(h.nav.state.notice,/outside Georgia/);assert.equal(h.events.at(-1)?.accuracy,30);
  h.nav.showCampaignArea();assert.equal(h.nav.state.camera?.lat,32.08);assert.equal(h.nav.state.following,false);h.fix(25,44.9779,-93.265);assert.equal(h.nav.state.camera?.lat,32.08);h.nav.stop();
});
test('repeat recenter while no fix is pending never restarts watch or deadline',async()=>{
  const h=harness(null,10);h.nav.start();h.nav.recenter();h.nav.recenter();assert.equal(h.calls,1);await new Promise(r=>setTimeout(r,20));assert.equal(h.events.at(-1)?.phase,'timeout');h.nav.recenter();assert.equal(h.calls,2);h.nav.stop();
});
test('last mapped home fallback excludes missing/invalid coordinates and never selects a home',()=>{
  const homes=[{latitude:null,longitude:null,lastVisitedAt:'2026-10-09'},{latitude:44.9,longitude:-93.2,lastVisitedAt:'2026-10-09'},{latitude:33.75,longitude:-84.39,lastVisitedAt:'2026-10-01'},{latitude:32.08,longitude:-81.09,lastVisitedAt:'2026-10-08'}];
  assert.deepEqual(mappedHomeOrientation(homes),{lat:32.08,lng:-81.09});assert.equal(mappedHomeOrientation([]),null);assert.equal(homes[0].latitude,null);
});
test('one excellent stationary fix stages neighborhood then roof detail without another locate',async()=>{
  const h=harness();h.nav.start();h.fix(10);assert.equal(h.nav.state.camera?.zoom,16);
  await new Promise(r=>setTimeout(r,720));assert.equal(h.nav.state.camera?.zoom,20);assert.equal(h.calls,1);h.nav.stop();
});
test('a tap cancels staged precise zoom and retains the user camera',async()=>{
  const h=harness();h.nav.start();h.fix(10);h.nav.pause();const camera=h.nav.state.camera;
  await new Promise(r=>setTimeout(r,720));assert.equal(h.nav.state.camera,camera);h.nav.stop();
});
test('pan/tap pauses camera immediately, fixes still move dot; recenter resumes',()=>{
  const h=harness();h.nav.start();h.fix();h.fix();h.nav.pause(true);const camera=h.nav.state.camera;
  h.fix(5,32.081);assert.equal(h.nav.state.camera,camera);assert.equal(h.nav.state.location?.lat,32.081);
  h.nav.endInteraction();h.nav.recenter();assert.equal(h.nav.state.following,true);assert.equal(h.nav.state.camera?.lat,32.081);assert.equal(h.calls,1);h.nav.stop();
});
test('significant walking resumes but GPS drift or held fingers cannot',()=>{
  const h=harness();h.nav.start();h.fix();h.nav.pause(true);h.advance(16000);h.fix(5,32.084);assert.equal(h.nav.state.following,false);
  h.nav.endInteraction();h.fix(5,32.0802);assert.equal(h.nav.state.following,false);
  h.fix(5,32.084);assert.equal(h.nav.state.following,true);h.nav.stop();
});
test('door lookup/review holds follow even after significant movement',()=>{
  const h=harness();h.nav.start();h.fix();h.nav.holdSelection(true);h.advance(16000);h.fix(5,32.085);assert.equal(h.nav.state.following,false);
  h.nav.holdSelection(false);h.fix(5,32.085);assert.equal(h.nav.state.following,true);h.nav.stop();
});
test('low accuracy drift, stale and invalid fixes do not hijack camera',()=>{
  const h=harness();h.nav.start();h.fix();h.nav.pause();h.advance(16000);h.fix(500,32.084);assert.equal(h.nav.state.following,false);
  const loc=h.nav.state.location;h.fix(5,0,0);h.fix(5,32.08,-81.09,20000);h.fix(NaN);assert.equal(h.nav.state.location,loc);h.nav.stop();
});
test('permission denial retains neighborhood fallback and recenter retries',()=>{
  const h=harness();h.nav.start();h.deny();assert.equal(h.nav.state.camera?.lat,32.08);assert.equal(h.nav.state.camera?.zoom,16);assert.match(h.nav.state.notice,/GPS unavailable/);assert.equal(h.clears,1);
  h.nav.recenter();assert.equal(h.calls,2);h.nav.stop();
});
test('no fix timeout uses fallback; a late good fix can recover',async()=>{
  const h=harness(undefined,10);h.nav.start();await new Promise(r=>setTimeout(r,20));assert.match(h.nav.state.notice,/GPS unavailable/);assert.equal(h.events.at(-1)?.phase,'timeout');
  h.fix();assert.equal(h.nav.state.location?.accuracy,10);h.nav.stop();
});
test('missing fallback never creates a statewide/default camera',()=>{const h=harness(null);h.nav.start();h.deny();assert.equal(h.nav.state.camera,null);assert.match(h.nav.state.notice,/no saved position or mapped campaign zone/);h.nav.stop();});
test('late arriving mapped zone provides neighborhood camera without overwriting a GPS fix',()=>{const h=harness(null);h.nav.start();h.nav.setFallback({lat:33.75,lng:-84.39});assert.equal(h.nav.state.camera?.zoom,16);h.fix();h.nav.setFallback({lat:33.75,lng:-84.39});assert.equal(h.nav.state.camera?.lat,32.08);h.nav.stop();});
test('unmount clears watch and ignores late callbacks',()=>{const h=harness();h.nav.start();const camera=h.nav.state.camera;h.nav.stop();h.fix();assert.equal(h.nav.state.camera,camera);assert.equal(h.clears,1);});
test('roof lookup synchronously ignores repeat taps and unlocks on success/error',async()=>{
  const lock=new RoofLookupLock();let calls=0,resolve:(v:number)=>void=()=>{};
  const pending=lock.run(()=>{calls++;return new Promise<number>(r=>resolve=r);});
  assert.equal(await lock.run(async()=>{calls++;return 2;}),undefined);assert.equal(calls,1);resolve(1);assert.equal(await pending,1);
  await assert.rejects(lock.run(async()=>{throw new Error('timeout');}),/timeout/);assert.equal(await lock.run(async()=>3),3);
});
test('server rejects raw GPS, GPS-derived token, mismatched roof and accepts signed tapped parcel',()=>{
  process.env.PULSIA_GEORGIA_PILOT='true';process.env.PULSIA_PARCEL_PREFILL='true';process.env.SESSION_SECRET='disposable-roof-tests-only-secret-123';
  const context={userId:1,teamId:1,campaignId:1,point:{lat:33.75,lon:-84.39}};
  const parcel:ParcelPrefill={countyId:'fulton_ga',source:'fulton_arcgis',parcelId:'fictional-roof-test',situsAddress:'1 Fictional Ln',addressNumber:'1',completeAddress:'1 Fictional Ln, Atlanta, GA 30303',ownerRaw:'',ownerDisplay:'',ownerGreeting:'',ownerAmbiguous:false,isEntity:false,badges:[],restrictions:{noAdvertisingMail:true},fetchedAt:new Date().toISOString(),confidence:'inside',distanceM:0};
  const selection=(mode:'gps'|'tap')=>({confirmed:true,ownerDisplay:'',ownerGreeting:'',confirmationToken:signParcel({...parcel,lookupMode:mode},context)});
  assert.throws(()=>confirmParcelSelection(null,context,parcel.completeAddress,undefined,true),/Tap the actual roof/);
  assert.throws(()=>confirmParcelSelection(selection('gps'),context,parcel.completeAddress,undefined,true),/GPS only orients/);
  assert.throws(()=>confirmParcelSelection(selection('tap'),{...context,point:{lat:33.76,lon:-84.39}},parcel.completeAddress,undefined,true),/does not match/);
  assert.equal(confirmParcelSelection(selection('tap'),context,parcel.completeAddress,undefined,true)?.parcelId,parcel.parcelId);
});
