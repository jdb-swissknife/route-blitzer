import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {chromium} from '/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs';
const out=process.env.GEORGIA_EVIDENCE_DIR, stage=process.env.DOORLOG_TEST_STAGE;
const access=JSON.parse(await fs.readFile(out+'/.browser-access.json','utf8'));
const base='https://pulsia-georgia.trustmvs.com', transport='http://127.0.0.1:18449',checks=[],errors=[];
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
await ctx.addInitScript(()=>{
 window.__geoMode='denied';window.__geoCalls=0;
 Object.defineProperty(navigator,'geolocation',{value:{watchPosition(success,error){window.__geoCalls++;queueMicrotask(()=>window.__geoMode==='denied'?error({code:1}):success({coords:{latitude:window.__geoMode==='outside'?40:33.75,longitude:-84.39,accuracy:window.__geoMode==='broad'?250:10},timestamp:Date.now()}));return window.__geoCalls;},clearWatch(){}}});
});
await ctx.route(base+'/**',async route=>{const response=await route.fetch({url:route.request().url().replace(base,transport),headers:{...route.request().headers(),origin:base}});await route.fulfill({response});});
const page=await ctx.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS '+name);};
async function api(path){const cookies=await ctx.cookies(base);const r=await ctx.request.get(transport+'/api'+path,{headers:{cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; ')}});assert.ok(r.ok());return r.json();}
async function manualPin(lat='33.76',lng='-84.38'){
 const details=page.locator('details').filter({has:page.getByText('Enter a confirmed location manually',{exact:true})});
 if(!await details.evaluate(e=>e.open))await page.getByText('Enter a confirmed location manually',{exact:true}).click();
 await page.getByLabel('Door latitude',{exact:true}).fill(lat);await page.getByLabel('Door longitude',{exact:true}).fill(lng);
 await page.getByRole('button',{name:'Set pin',exact:true}).click();
 if(stage==='baseline')await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).waitFor();
 else await page.getByText(/Manually entered pin\. Check the actual door and address/).waitFor();
}
try{
 await page.goto(access.ownerInviteUrl);await page.getByLabel('New password',{exact:true}).fill(access.password);await page.getByLabel('Confirm password',{exact:true}).fill(access.password);await page.getByRole('button',{name:'Create account',exact:true}).click();
 await page.getByRole('heading',{name:'Georgia pilot setup',exact:true}).waitFor();await page.getByRole('button',{name:'Prepare / update Georgia map',exact:true}).click();await page.getByText(/Campaign selection saved and checked/).waitFor();
 const readiness=await api('/field-capture/readiness'),campaignId=readiness.campaignId;
 execFileSync('psql',['-d',process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-c',`UPDATE blitz_campaigns SET end_date='2026-12-31' WHERE id=${Number(campaignId)}`],{stdio:'pipe'});
 await fs.unlink(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE);
 await page.goto(base+'/my-zone?campaignId='+campaignId);await page.getByLabel('Georgia field capture map').waitFor();
 await manualPin();const before=await page.evaluate(()=>window.__geoCalls);
 await page.getByRole('button',{name:'Log This Door',exact:true}).click();
 if(stage==='baseline'){
  await page.getByText(/GPS denied or unavailable/).waitFor();
  check('Reproduced: Log This Door restarts GPS after selected pin',await page.evaluate(()=>window.__geoCalls)>before);
  check('Reproduced: selected pin is lost',await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).count()===0);
  check('Reproduced: visit form does not open',await page.getByRole('button',{name:'Not Home',exact:true}).count()===0);
  await manualPin();await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).click();await page.getByRole('button',{name:'Not Home',exact:true}).waitFor();
  check('Existing confirmation button opens form',true);
 }else{
  await page.getByRole('button',{name:'Not Home',exact:true}).waitFor();
  check('Selected pin opens visit form using Log This Door with GPS denied',true);
  check('Redundant map confirm-door button is absent with a selected pin',await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).count()===0);
  check('No replacement GPS request for selected pin',await page.evaluate(()=>window.__geoCalls)===before);
  check('Redundant address confirmation checkbox removed',await page.getByRole('checkbox',{name:/I confirm this is the actual door/}).count()===0);
  const consent=page.getByRole('checkbox',{name:'Occupant explicitly consented to this recording',exact:true});
  check('Separate recording consent checkbox remains unchecked',await consent.count()===1&&!await consent.isChecked());
  check('Recording still disabled without explicit consent',await page.getByRole('button',{name:'Record Conversation',exact:true}).isDisabled());
  await page.getByRole('button',{name:'Not Home',exact:true}).click();
  await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Street address is required',{exact:true}).waitFor();
  check('Blank address still rejected without a saved visit',(await api('/visits?campaignId='+campaignId)).length===0);
  await page.getByPlaceholder('123 Main St, City, GA 30303').fill('17 Incomplete Address');
  const rejected=page.waitForResponse(r=>r.url()===base+'/api/visits'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Log Visit',exact:true}).click();assert.equal((await rejected).status(),400);await page.getByText('Failed to log visit',{exact:true}).waitFor();
  check('Incomplete address still rejected by server without saving',(await api('/visits?campaignId='+campaignId)).length===0);
  await page.getByPlaceholder('123 Main St, City, GA 30303').fill('17 Isolated UI Test Lane, Atlanta, GA 30303');
  const request=page.waitForRequest(r=>r.url()===base+'/api/visits'&&r.method()==='POST');
  await page.getByRole('button',{name:'Log Visit',exact:true}).click();const payload=(await request).postDataJSON();await page.getByText('Visit logged',{exact:true}).waitFor();
  check('Saved selected-pin coordinates preserved',payload.latitude===33.76&&payload.longitude===-84.38&&payload.locationConfirmed===true);
  check('Exactly one disposable visit persisted',(await api('/visits?campaignId='+campaignId)).length===1);
  await page.getByRole('button',{name:'Done',exact:true}).click();await page.reload();await page.getByLabel('Georgia field capture map').waitFor();
  const homes=await api('/homes?campaignId='+campaignId);check('Home and outcome survive reload',homes.length===1&&homes[0].currentStatus==='retry_not_home');
  // No pin: accurate fresh GPS now opens the form without a second button.
  await page.evaluate(()=>window.__geoMode='good');await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByRole('button',{name:'Not Home',exact:true}).waitFor();
  check('Fresh accurate GPS opens visit form directly',await page.getByText(/GPS ±10 m/).count()>0);
  await page.getByLabel('Close visit form',{exact:true}).click();
  const gpsCalls=await page.evaluate(()=>window.__geoCalls);
  check('No second map-confirm button after closing GPS form',await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).count()===0);
  await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByRole('button',{name:'Not Home',exact:true}).waitFor();
  check('Log This Door reopens the selected GPS pin without another GPS request',await page.evaluate(()=>window.__geoCalls)===gpsCalls&&await page.getByText(/GPS ±10 m/).count()>0);
  await page.getByLabel('Close visit form',{exact:true}).click();
  await page.reload();await page.getByLabel('Georgia field capture map').waitFor();await page.evaluate(()=>window.__geoMode='broad');await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByText(/GPS is too broad/).waitFor();
  check('Poor GPS still cannot open form or select door',await page.getByRole('button',{name:'Not Home',exact:true}).count()===0&&await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).count()===0);
  await page.evaluate(()=>window.__geoMode='outside');await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByText(/Choose a location in Georgia/).waitFor();
  check('Out-of-Georgia GPS still rejected',await page.getByRole('button',{name:'Not Home',exact:true}).count()===0);
  await page.evaluate(()=>window.__geoMode='denied');await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByText(/GPS denied or unavailable/).waitFor();
  check('Denied GPS with no pin keeps manual fallback',await page.getByRole('button',{name:'Not Home',exact:true}).count()===0);
  // Exercise the actual map click listener, not just manual coordinate fields.
  await page.waitForFunction(()=>Boolean(document.querySelector('.maplibregl-map')?.__rbMap));
  await page.evaluate(()=>{const m=document.querySelector('.maplibregl-map').__rbMap;const lngLat={lat:33.77,lng:-84.37};m.fire('click',{lngLat,point:m.project([lngLat.lng,lngLat.lat])});});
  // Map tap now opens the parcel confirmation form immediately (no second GPS or button tap).
  await page.getByRole('button',{name:'Not Home',exact:true}).waitFor();
  check('Actual map-tapped pin opens visit form despite GPS denial',true);
  check('Map tap needs no separate door-confirm button',await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).count()===0);
  const mapGpsCalls=await page.evaluate(()=>window.__geoCalls);await page.getByLabel('Close visit form',{exact:true}).click();
  await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByRole('button',{name:'Not Home',exact:true}).waitFor();
  check('Cancelled map-tap form reopens without GPS or a confirm-door press',await page.evaluate(()=>window.__geoCalls)===mapGpsCalls&&await page.getByText(/Manually selected pin/).count()>0);
  check('Viewport fits phone',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 check('No browser exceptions',errors.length===0);await page.screenshot({path:out+'/door-log.png'});
 await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',stage,checks,errors,scope:'Built UI, real disposable API/DB; emulated geolocation, no live users/data touched'},null,2));
}catch(e){await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',stage,checks,errors,failure:String(e),pageText:await page.locator('body').innerText()},null,2));throw e;}finally{await browser.close();}
