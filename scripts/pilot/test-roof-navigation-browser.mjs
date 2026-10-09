import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {chromium} from '/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs';
const out=process.env.GEORGIA_EVIDENCE_DIR,access=JSON.parse(await fs.readFile(out+'/.browser-access.json','utf8'));
const base='https://pulsia-georgia.trustmvs.com',transport='http://127.0.0.1:18449',checks=[],errors=[],diagnostics=[],writeResults=[];
let lookupCalls=0,writes=0,lookupMode='ok',releaseLookup=null,lastLookup=null,campaignId,me,fixtureZone=false,hideHomes=false,fixtureRepUi=false;
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'America/New_York',serviceWorkers:'block'});
await ctx.addInitScript(()=>{
 window.__geoCalls=0;window.__geoClears=0;window.__gpsWatch=null;
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{watchPosition(ok,fail){window.__geoCalls++;window.__gpsWatch={ok,fail};if(localStorage.getItem('qa-gps-mode')==='denied')queueMicrotask(()=>fail({code:1}));else if(localStorage.getItem('qa-gps-mode')!=='silent')queueMicrotask(()=>ok({coords:{latitude:33.75,longitude:-84.39,accuracy:150},timestamp:Date.now()}));return window.__geoCalls;},clearWatch(){window.__geoClears++;}}});
 window.__gpsEmit=(accuracy,lat=33.75,lng=-84.39)=>window.__gpsWatch.ok({coords:{latitude:lat,longitude:lng,accuracy},timestamp:Date.now()});
});
function candidate(point,index=0){
 const p={countyId:'fulton_ga',source:'fulton_arcgis',parcelId:' FICTIONAL ROOF '+index,lookupMode:'tap',situsAddress:`${123+index} FICTIONAL ROOF LN`,addressNumber:String(123+index),completeAddress:`${123+index} FICTIONAL ROOF LN, Atlanta, GA 30303`,ownerRaw:'',ownerDisplay:'',ownerGreeting:'',ownerAmbiguous:false,isEntity:false,taxYear:2026,badges:[],restrictions:{noAdvertisingMail:true},fetchedAt:new Date().toISOString(),confidence:index?'snapped':'inside',distanceM:index?10:0,geometry:{rings:[[[point.lon-.00004,point.lat-.00004],[point.lon+.00004,point.lat-.00004],[point.lon+.00004,point.lat+.00004],[point.lon-.00004,point.lat+.00004],[point.lon-.00004,point.lat-.00004]]]}};
 if(lookupMode==='chatham')Object.assign(p,{countyId:'chatham_ga',source:'chatham_sagis',taxYear:undefined,sourceUpdatedAt:'2026-10-08',cached:true});
 const {geometry,...snapshot}=p;
 const body=Buffer.from(JSON.stringify({snapshot,context:{userId:me.userId,teamId:me.teamId,campaignId,point:{lat:point.lat,lon:point.lon}},expiresAt:Date.now()+3600000})).toString('base64url');
 return {...p,confirmationToken:body+'.'+createHmac('sha256',process.env.SESSION_SECRET).update(body).digest('base64url')};
}
await ctx.route(base+'/**',async route=>{
 const u=new URL(route.request().url());
 if(fixtureRepUi && u.pathname==='/api/auth/me'){await route.fulfill({status:200,json:{...me,role:'rep'}});return;}
 if(hideHomes && u.pathname==='/api/homes'){await route.fulfill({status:200,json:[]});return;}
 if(fixtureZone && u.pathname===`/api/blitz-campaigns/${campaignId}/zones`){
  await route.fulfill({status:200,json:{zones:[{id:9001,name:'Explicitly fictional QA zone',blitzCampaignId:campaignId,ownerRep:null,boundary:[[-84.392,33.749],[-84.388,33.749],[-84.388,33.751],[-84.392,33.751]],hullPolygon:null,neighborhoods:[]}]}});return;
 }
 if(u.pathname==='/api/parcel-prefill/lookup'){
  lookupCalls++;lastLookup={lat:Number(u.searchParams.get('lat')),lon:Number(u.searchParams.get('lon')),mode:u.searchParams.get('mode')};
  if(lookupMode==='hold')await new Promise(r=>releaseLookup=r);
  if(lookupMode==='fail'){await route.fulfill({status:503,json:{status:'unavailable',candidates:[]}});return;}
  const candidates=[candidate(lastLookup),...(lookupMode==='ambiguous'?[candidate(lastLookup,1)]:[])];
  await route.fulfill({status:200,json:{status:'ok',candidates,ambiguous:lookupMode==='ambiguous'}});return;
 }
 if(u.pathname==='/api/visits'&&route.request().method()==='POST')writes++;
 if(u.pathname==='/api/field-capture/locate-diagnostics')diagnostics.push(route.request().postDataJSON());
 const response=await route.fetch({url:route.request().url().replace(base,transport),headers:{...route.request().headers(),origin:base}});
 if(u.pathname==='/api/visits'&&route.request().method()==='POST'){const body=await response.json();writeResults.push({status:response.status(),body});console.log('Disposable visit response',response.status(),JSON.stringify(body));}
 await route.fulfill({response});
});
const page=await ctx.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS '+name);};
async function api(path){const cookies=await ctx.cookies(base);const r=await ctx.request.get(transport+'/api'+path,{headers:{cookie:cookies.map(c=>c.name+'='+c.value).join('; ')}});assert.ok(r.ok());return r.json();}
async function mapReady(){await page.getByLabel('Georgia field capture map').waitFor();await page.waitForFunction(()=>!!document.querySelector('.maplibregl-map')?.__rbMap?.isStyleLoaded());}
async function settled(zoom){await page.waitForFunction(expected=>{const m=document.querySelector('.maplibregl-map').__rbMap;return !m.isMoving()&&(expected===undefined||Math.abs(m.getZoom()-expected)<0.01);},zoom);}
const camera=()=>page.evaluate(()=>{const m=document.querySelector('.maplibregl-map').__rbMap;return {lat:m.getCenter().lat,lng:m.getCenter().lng,zoom:m.getZoom()};});
async function tap(lat=33.75005,lng=-84.39008){await page.evaluate(({lat,lng})=>{const m=document.querySelector('.maplibregl-map').__rbMap;const originalEvent=new MouseEvent('click',{bubbles:true});Object.defineProperty(originalEvent,'target',{value:m.getCanvas()});m.fire('click',{lngLat:{lat,lng},point:m.project([lng,lat]),originalEvent});},{lat,lng});}
try{
 await page.goto(access.ownerInviteUrl);await page.getByLabel('New password',{exact:true}).fill(access.password);await page.getByLabel('Confirm password',{exact:true}).fill(access.password);await page.getByRole('button',{name:'Create account',exact:true}).click();
 await page.getByRole('heading',{name:'Georgia pilot setup',exact:true}).waitFor();await page.getByRole('button',{name:'Prepare / update Georgia map',exact:true}).click();await page.getByText(/Campaign selection saved and checked/).waitFor();
 campaignId=(await api('/field-capture/readiness')).campaignId;me=await api('/auth/me');
 execFileSync('psql',['-d',process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-c',`UPDATE blitz_campaigns SET end_date='2026-12-31' WHERE id=${Number(campaignId)}`],{stdio:'pipe'});await fs.unlink(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE);
 await page.goto(base+'/my-zone?campaignId='+campaignId);await mapReady();await settled();
 check('Open automatically starts one GPS watch and opens at neighborhood zoom16',await page.evaluate(()=>window.__geoCalls===1)&&(await camera()).zoom===16);
 check('GPS never opens logger or selects address',lookupCalls===0&&writes===0&&await page.getByRole('button',{name:'Log This Door',exact:true}).isDisabled());
 check('Clean map has no GPS banner or roof-tapping instructions',!/(GPS for orientation|GPS only orients|Tap (?:a|the actual) roof|GPS ±)/.test(await page.locator('body').innerText()));
 const build=await page.locator('[data-field-build]').getAttribute('data-field-build');check('Visible version and immutable timestamp stamp',build.startsWith('ga-roof-1-')&&/\d{4}-\d\d-\d\dT/.test(await page.locator('[data-field-build]').innerText()));
 await page.evaluate(()=>window.__gpsEmit(40));await settled(18);check('40m accuracy progressively zooms18',Math.abs((await camera()).zoom-18)<0.01);
 await page.evaluate(()=>window.__gpsEmit(10));await settled(20);check('10m accuracy reaches roof zoom20',Math.abs((await camera()).zoom-20)<0.01);
 const box=await page.locator('.maplibregl-map').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
 await page.evaluate(()=>window.__gpsEmit(5,33.751,-84.391));const fingerCamera=await camera();
 check('GPS cannot move camera while finger is held',Math.abs(fingerCamera.lat-33.75)<0.00001);
 await page.mouse.move(box.x+box.width/2+55,box.y+box.height/2+40,{steps:5});await page.mouse.up();await settled();const panned=await camera();
 check('Finger pan changes camera without opening a visit',Math.abs(panned.lat-33.75)>0.000001&&lookupCalls===0);
 await page.evaluate(()=>window.__gpsEmit(5,33.7512,-84.3912));await settled();check('Panned camera stays paused while blue dot moves',Math.abs((await camera()).lat-panned.lat)<0.00001);
 await page.getByRole('button',{name:'Recenter and follow GPS',exact:true}).click();await settled();check('Recenter resumes following without another GPS watch',Math.abs((await camera()).lat-33.7512)<0.00001&&await page.evaluate(()=>window.__geoCalls===1));
 lookupMode='hold';await tap(33.75125,-84.39128);await page.waitForFunction(()=>document.querySelector('.maplibregl-marker')?.textContent?.includes('Finding address...'));
 check('Finding address indicator is visibly attached to tapped pin',await page.locator('.maplibregl-marker').getByRole('status').isVisible());
 await page.screenshot({path:out+'/finding-address-mobile.png'});
 await tap(33.752,-84.392);check('Repeat taps ignored while lookup is pending',lookupCalls===1);
 await page.evaluate(()=>window.__gpsEmit(3,33.754,-84.394));await settled();check('Lookup pauses camera and never switches selected roof to GPS',Math.abs((await camera()).lat-33.7512)<0.00001&&lastLookup.lat===33.75125&&lastLookup.mode==='tap');
 lookupMode='ok';releaseLookup();await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();
 check('One resolved lookup opens one form with parcel address and no duplicate fetch',lookupCalls===1&&await page.getByLabel('Complete property address for confirmation').inputValue()==='123 FICTIONAL ROOF LN, Atlanta, GA 30303');
 check('Visit logger omits county source, tax year, fetch/cache metadata and GPS provenance text',!/(Fulton County|Chatham County|Liberty County|fulton_arcgis|chatham_sagis|liberty_crc|Tax year|Fetched |capabilities-testing pilot|Tapped roof — verified)/.test(await page.locator('body').innerText()));
 await page.screenshot({path:out+'/clean-visit-log-mobile.png'});
 await page.getByRole('button',{name:'Not Home',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();
 await page.getByText('Confirm the parcel/address of the tapped roof first',{exact:true}).waitFor();check('Cannot save before parcel confirmation',writes===0);
 await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Visit logged',{exact:true}).waitFor();
 const visits=await api('/visits?campaignId='+campaignId),detail=await api('/visits/'+visits[0].id),savedHomes=await api('/homes?campaignId='+campaignId),savedHome=savedHomes.find(h=>h.id===detail.homeId);
 check('Real disposable DB save/readback uses tapped roof coords and signed parcel, not moving GPS',savedHome.latitude===33.75125&&savedHome.longitude===-84.39128&&detail.parcelPrefill.lookupMode==='tap'&&detail.streetAddress==='123 FICTIONAL ROOF LN, Atlanta, GA 30303');
 await page.getByRole('button',{name:'Done',exact:true}).click();
 lookupMode='chatham';await tap(33.75128,-84.39128);await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();
 check('Chatham visit card shows address confirmation without county/pilot/source/cache details',!/(Chatham County|chatham_sagis|capabilities-testing pilot|County update|Fetched | · cached)/.test(await page.locator('body').innerText())&&await page.getByRole('button',{name:'Confirm',exact:true}).isVisible());
 await page.screenshot({path:out+'/clean-chatham-visit-log-mobile.png'});await page.getByRole('button',{name:'Not this house',exact:true}).click();
 lookupMode='fail';await tap(33.7513,-84.3913);await page.getByText('Parcel lookup failed. Reconnect and tap the roof again.',{exact:true}).waitFor();check('Failed lookup does not open logger or permit GPS/manual save',await page.getByRole('button',{name:'Log This Door',exact:true}).isDisabled()&&writes===1);
 lookupMode='ambiguous';await tap(33.7514,-84.3914);await page.getByText('Choose the property',{exact:true}).waitFor();check('Ambiguous roof lookup requires an explicit parcel choice',await page.getByLabel('Parcel confirm card',{exact:true}).count()===0);
 await page.getByRole('button',{name:'124 FICTIONAL ROOF LN, Atlanta, GA 30303',exact:true}).click();await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();await page.getByRole('button',{name:'Not this house',exact:true}).click();
 check('Not this house returns to clean roof selection without a GPS-selected visit',await page.getByRole('button',{name:'Log This Door',exact:true}).isDisabled()&&await page.getByLabel('Parcel confirm card',{exact:true}).count()===0);
 await page.evaluate(()=>localStorage.setItem('qa-gps-mode','denied'));await page.reload();await mapReady();await settled();
 check('Denied GPS restores rep saved position at neighborhood zoom, not statewide',Math.abs((await camera()).lat-33.754)<0.00001&&(await camera()).zoom===16&&diagnostics.some(d=>d.phase==='error'&&d.code===1));
 // The fixture owner ID is not assumed when deleting the scoped position.
 await page.evaluate(({userId,campaignId})=>{localStorage.removeItem(`pulsia-field-position:${userId}:${campaignId}`);},{userId:me.userId,campaignId});await page.reload();await mapReady();await settled();
 check('Denied GPS with no saved position or zone still renders last mapped campaign home area',Math.abs((await camera()).lat-savedHome.latitude)<0.00001&&(await camera()).zoom===16&&await page.getByRole('button',{name:'Log This Door',exact:true}).isDisabled());
 await page.evaluate(()=>localStorage.setItem('qa-gps-mode','silent'));await page.reload();await mapReady();await page.evaluate(()=>window.__gpsEmit(30,44.9778,-93.265));await settled();
 check('Minnesota GPS opens a clean map instead of being silently discarded',Math.abs((await camera()).lat-44.9778)<0.00001&&!/You are outside Georgia|GPS ±/.test(await page.locator('body').innerText()));
 const beforeOutsideTap=lookupCalls;await tap(44.9778,-93.265);check('Minnesota roof cannot start a Georgia parcel lookup',lookupCalls===beforeOutsideTap&&await page.getByRole('button',{name:'Log This Door',exact:true}).isDisabled());
 await page.getByRole('button',{name:'Show Georgia campaign area',exact:true}).click();await settled(16);check('Explicit Georgia-area button returns from Minnesota without selecting a visit',Math.abs((await camera()).lat-savedHome.latitude)<0.00001&&await page.getByRole('button',{name:'Log This Door',exact:true}).isDisabled());
 await page.evaluate(()=>window.__gpsEmit(25,44.9779,-93.265));await settled();check('Minnesota GPS updates do not fight explicit Georgia-area selection',Math.abs((await camera()).lat-savedHome.latitude)<0.00001);
 fixtureRepUi=true;await page.goto(base+'/territory?campaignId='+campaignId);await page.getByRole('button',{name:'Locate me and start logging',exact:true}).click();await mapReady();check('Rep UI Georgia territory Locate button opens field map without nearest-neighborhood gate',new URL(page.url()).pathname==='/my-zone');
 fixtureRepUi=false;hideHomes=true;await page.evaluate(()=>localStorage.setItem('qa-gps-mode','denied'));await page.reload();
 await page.getByText(/GPS unavailable and no saved position or mapped campaign zone/).waitFor();check('No-GPS/no-zone first run is explicit recovery, never fabricated statewide view',await page.locator('.maplibregl-map').count()===0);
 fixtureZone=true;await page.reload();await mapReady();await settled();
 check('Denied GPS falls back to mapped campaign zone center at neighborhood scale',Math.abs((await camera()).lat-33.75)<0.00001&&Math.abs((await camera()).lng+84.39)<0.00001&&(await camera()).zoom===16);
 const diagnosticStart=diagnostics.length;await page.evaluate(()=>localStorage.setItem('qa-gps-mode','silent'));await page.reload();await mapReady();
 const deadline=Date.now()+20000;while(!diagnostics.slice(diagnosticStart).some(d=>d.phase==='timeout'&&d.code===3)){assert.ok(Date.now()<deadline,'15s locate timeout diagnostics');await new Promise(r=>setTimeout(r,100));}
 check('Actual15s no-fix deadline retains mapped campaign zone, not statewide',(await camera()).zoom===16&&diagnostics.some(d=>d.phase==='timeout'&&d.code===3));
 check('Locate diagnostics carry exact build ID, accuracy and timestamps without coordinates',diagnostics.length>0&&diagnostics.every(d=>d.buildId===build&&'accuracy' in d&&d.timestamp&&!('latitude' in d))&&diagnostics.some(d=>d.accuracy===10));
 const logs=await fs.readFile(out+'/service.log','utf8');check('Remote server log readback contains the same build ID and GPS quality',logs.includes(build)&&logs.includes('"accuracy": 10'));
 check('No browser exceptions',errors.length===0);check('Mobile viewport has no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:out+'/roof-navigation-mobile.png'});
 await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',checks,errors,buildId:build,lookupCalls,writes,scope:'Actual built mobile UI and compiled API with real disposable PostgreSQL persistence/log readback. Explicitly synthetic GPS and signed county parcel responses; no live pilot actors/data or physical-phone GPS certification.'},null,2));
}catch(error){await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,errors,writes,writeResults,failure:String(error),pageText:await page.locator('body').innerText()},null,2));throw error;}finally{await browser.close();}
