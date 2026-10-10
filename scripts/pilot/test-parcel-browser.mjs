import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { chromium } from '/root/projects/pulsia-standing-staging-20260919/qa/playwright-core/index.mjs';
const out=process.env.GEORGIA_EVIDENCE_DIR,access=JSON.parse(await fs.readFile(out+'/.browser-access.json','utf8'));
const base='https://pulsia-georgia.trustmvs.com',transport='http://127.0.0.1:18449',checks=[],errors=[];
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
await ctx.addInitScript(()=>{
  window.__geoCalls=0;Object.defineProperty(navigator,'geolocation',{value:{watchPosition(success){window.__geoCalls++;queueMicrotask(()=>success({coords:{latitude:33.75,longitude:-84.39,accuracy:10},timestamp:Date.now()}));return window.__geoCalls;},clearWatch(){}}});
});
let mode='fulton',me,campaignId,lookupCalls=0,visitWrites=0,lateCount=0;
function candidate(point,index=0){
  const lib=mode.startsWith('liberty'),ch=['chatham','numberless','chatham-person'].includes(mode),numberless=['numberless','liberty-numberless'].includes(mode),entity=['entity','liberty-entity'].includes(mode),single=['single','chatham-person','liberty-person'].includes(mode);
  const p={countyId:lib?'liberty_ga':ch?'chatham_ga':'fulton_ga',source:lib?'liberty_crc':ch?'chatham_sagis':'fulton_arcgis',parcelId:' ISOLATED '+index,
    situsAddress:numberless?'SAN MARCO DR':`${index?124:123} ISOLATED PARCEL ST`,addressNumber:numberless?'':index?'124':'123',
    city:lib?'Hinesville':ch?'TYBEE ISLAND':'Atlanta',state:'GA',zip:lib?'31313':ch?'31328':'30303',
    completeAddress:numberless?(lib?'SAN MARCO DR, Hinesville, GA 31313':'SAN MARCO DR, TYBEE ISLAND, GA 31328'):`${index?124:123} ISOLATED PARCEL ST, ${lib?'Hinesville, GA 31313':ch?'TYBEE ISLAND, GA 31328':'Atlanta, GA 30303'}`,
    ownerRaw:entity?'HOMES FOR ALL LLC':single?'WILLIAMS TAMIKA':ch?'SOUTH P':'SMITH JOHN & MARY*',owner2Raw:ch&&!single?'OINT* ':undefined,
    ownerDisplay:entity?'Homes For All LLC':single?'Tamika Williams':ch?'South P':'John & Mary Smith',ownerGreeting:'',ownerAmbiguous:ch&&!single,isEntity:entity,
    taxYear:ch||lib?undefined:2026,sourceUpdatedAt:lib?'2025-11-04T22:33:46.000Z':ch?'2026-09-20T00:00:00.000Z':undefined,
    badges:numberless?['Numberless parcel — enter the house number']:[],restrictions:{noAdvertisingMail:true},
    fetchedAt:new Date().toISOString(),confidence:mode==='ambiguous'?'ambiguous':index?'snapped':'inside',distanceM:index?5:0,
    geometry:{rings:[[[point.lon-.00005+index*.00015,point.lat-.00005],[point.lon+.00005+index*.00015,point.lat-.00005],[point.lon+.00005+index*.00015,point.lat+.00005],[point.lon-.00005+index*.00015,point.lat+.00005],[point.lon-.00005+index*.00015,point.lat-.00005]]]}};
  const {geometry,...snapshot}=p;
  const data=Buffer.from(JSON.stringify({snapshot,context:{userId:me.userId,teamId:me.teamId,campaignId,point},expiresAt:Date.now()+3600000})).toString('base64url');
  p.confirmationToken=data+'.'+createHmac('sha256',process.env.SESSION_SECRET).update(data).digest('base64url');return p;
}
await ctx.route(base+'/**',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/parcel-prefill/lookup'){
    lookupCalls++;if(mode==='failure'||mode==='late'&&lateCount++===0){await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({status:'unavailable',candidates:[]})});return;}
    const point={lat:Number(u.searchParams.get('lat')),lon:Number(u.searchParams.get('lon'))};
    const candidates=[candidate(point),...(mode==='ambiguous'?[candidate(point,1)]:[])];
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status:'ok',candidates,ambiguous:mode==='ambiguous',countyId:candidates[0].countyId})});return;
  }
  if(u.pathname==='/api/visits'&&route.request().method()==='POST')visitWrites++;
  const response=await route.fetch({url:route.request().url().replace(base,transport),headers:{...route.request().headers(),origin:base}});await route.fulfill({response});
});
const page=await ctx.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS '+name);};
async function api(path){const cookies=await ctx.cookies(base);const r=await ctx.request.get(transport+'/api'+path,{headers:{cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; ')}});assert.ok(r.ok());return r.json();}
async function reset(newMode){mode=newMode;await page.goto(base+'/my-zone?campaignId='+campaignId);await page.getByLabel('Georgia field capture map').waitFor();}
async function manualPin(lat='33.76',lon='-84.38'){
 await page.getByText('Enter a confirmed location manually',{exact:true}).click();await page.getByLabel('Door latitude',{exact:true}).fill(lat);await page.getByLabel('Door longitude',{exact:true}).fill(lon);await page.getByRole('button',{name:'Set pin',exact:true}).click();await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByRole('button',{name:'Not Home',exact:true}).waitFor();
}
try{
 await page.goto(access.ownerInviteUrl);await page.getByLabel('New password',{exact:true}).fill(access.password);await page.getByLabel('Confirm password',{exact:true}).fill(access.password);await page.getByRole('button',{name:'Create account',exact:true}).click();
 await page.getByRole('heading',{name:'Georgia pilot setup',exact:true}).waitFor();await page.getByRole('button',{name:'Prepare / update Georgia map',exact:true}).click();await page.getByText(/Campaign selection saved and checked/).waitFor();
 campaignId=(await api('/field-capture/readiness')).campaignId;me=await api('/auth/me');
 execFileSync('psql',['-d',process.env.DATABASE_URL,'-v','ON_ERROR_STOP=1','-c',`UPDATE blitz_campaigns SET end_date='2026-12-31' WHERE id=${Number(campaignId)}`],{stdio:'pipe'});await fs.unlink(process.env.PULSIA_PILOT_WRITE_PAUSE_FILE);
 await reset('fulton');await page.getByRole('button',{name:'Log This Door',exact:true}).click();await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();
 check('Fresh GPS produces parcel confirm card',await page.getByLabel('Complete property address for confirmation').inputValue()==='123 ISOLATED PARCEL ST, Atlanta, GA 30303');
 check('Owner display uses record label, not contact',await page.getByLabel('Owner of record',{exact:true}).inputValue()==='John & Mary Smith');
 check('Resident contact remains blank',await page.getByPlaceholder('First name',{exact:true}).inputValue()===''&&await page.getByPlaceholder('Last name',{exact:true}).inputValue()==='');
 check('Greeting not inferred',await page.getByLabel('Rep-confirmed greeting name').inputValue()==='');
 const consent=page.getByRole('checkbox',{name:'Occupant explicitly consented to this recording',exact:true});check('Recording consent remains explicit',!await consent.isChecked()&&await page.getByRole('button',{name:'Record Conversation',exact:true}).isDisabled());
 await page.getByRole('button',{name:'Not Home',exact:true}).click();const beforeWrites=visitWrites;await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Confirm the parcel or enter the address manually first',{exact:true}).waitFor();check('Unconfirmed parcel cannot save',visitWrites===beforeWrites);
 await page.getByLabel('Owner of record',{exact:true}).fill('Rep-edited owner label');await page.getByRole('button',{name:'Confirm',exact:true}).click();
 check('Confirm fills the visit address',await page.getByPlaceholder('123 Main St, City, GA 30303').inputValue()==='123 ISOLATED PARCEL ST, Atlanta, GA 30303');
 await page.getByPlaceholder('First name',{exact:true}).fill('Resident');await page.getByPlaceholder('Last name',{exact:true}).fill('Fixture');
 await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Visit logged',{exact:true}).waitFor();
 const visits=await api('/visits?campaignId='+campaignId),detail=await api('/visits/'+visits[0].id);
 check('Built UI saves owner edits, raw record and restriction',detail.parcelPrefill.ownerRaw==='SMITH JOHN & MARY*'&&detail.parcelPrefill.ownerDisplay==='Rep-edited owner label'&&detail.parcelPrefill.edits.ownerDisplay&&detail.noAdvertisingMail);
 check('Independent resident name wins',detail.contactName==='Resident Fixture');
 await page.getByRole('button',{name:'Done',exact:true}).click();await page.reload();check('Persisted parcel visit reloads',(await api('/visits/'+detail.id)).parcelPrefill.restrictions.noAdvertisingMail);
 await reset('ambiguous');await manualPin();await page.getByText('Ambiguous location — choose the actual house, not just the parcel under GPS.',{exact:true}).waitFor();
 check('Ambiguity lists addresses only',await page.getByLabel('Owner of record',{exact:true}).count()===0);
 await page.getByRole('button',{name:'124 ISOLATED PARCEL ST, Atlanta, GA 30303',exact:true}).click();check('Rep can choose neighbor candidate',await page.getByLabel('Complete property address for confirmation').inputValue().then(v=>v.startsWith('124 ')));
 await page.getByRole('button',{name:'Not this house',exact:true}).click();await page.getByText(/Parcel outlines are shown/).waitFor();
 await page.waitForFunction(()=>Boolean(document.querySelector('.maplibregl-map')?.__rbMap?.getSource('pilot-parcel-outlines')));
 check('Not this house exposes parcel outlines with no owners',await page.evaluate(async()=>{const m=document.querySelector('.maplibregl-map').__rbMap;const d=await m.getSource('pilot-parcel-outlines').getData();return d.features.length===2&&d.features.every(f=>!('ownerRaw' in f.properties));}));
 mode='fulton';await page.evaluate(()=>{const m=document.querySelector('.maplibregl-map').__rbMap;m.jumpTo({center:[-84.3701,33.7701]});});
 const mapBox=await page.locator('.maplibregl-map').boundingBox();await page.mouse.click(mapBox.x+mapBox.width/2,mapBox.y+mapBox.height/2);
 await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();check('Map tap reruns selection and opens confirm card',lookupCalls>=3);
 check('Precise roof tap goes straight to one card without address chooser',await page.getByText('Ambiguous location — choose the actual house, not just the parcel under GPS.',{exact:true}).count()===0&&await page.getByLabel('Parcel confirm card',{exact:true}).count()===1);
 check('Roof tap opens parcel form without the redundant map-confirm button',await page.getByRole('button',{name:'Confirm this door pin · enter address',exact:true}).count()===0);
 let roofOutlineData=null;for(let i=0;i<150;i++){roofOutlineData=await page.evaluate(async()=>{const s=document.querySelector('.maplibregl-map')?.__rbMap?.getSource('pilot-parcel-outlines');return s?await s.getData():null;});if(roofOutlineData?.features?.length===1)break;await page.waitForTimeout(100);}
 check('Precise tap highlights one parcel rather than a neighborhood group',roofOutlineData?.features?.length===1&&roofOutlineData.features.every(f=>!('ownerRaw' in f.properties)));
 const beforeRoofWrites=visitWrites;await page.getByRole('button',{name:'Not Home',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Confirm the parcel or enter the address manually first',{exact:true}).waitFor();check('Fast roof selection still cannot save an unconfirmed address',visitWrites===beforeRoofWrites);
 await reset('entity');await manualPin('33.78','-84.38');await page.getByText('Entity: ask for the resident',{exact:true}).waitFor();check('LLC hides greeting field',await page.getByLabel('Rep-confirmed greeting name').count()===0);check('LLC has no owner-person shortcut',await page.getByLabel('Use confirmed owner name',{exact:true}).count()===0);
 await reset('chatham');await manualPin('32.0809','-81.0912');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();
 check('Chatham uses separate situs city/state/ZIP',await page.getByLabel('Complete property address for confirmation').inputValue()==='123 ISOLATED PARCEL ST, TYBEE ISLAND, GA 31328');
 await page.getByText('Original owner source lines',{exact:true}).click();check('Chatham Owner2 continuation shown as raw line',await page.getByText(/Owner2 raw .*OINT/).count()===1);
 check('Chatham freshness is county update, not fabricated TaxYear',await page.getByText(/County update 2026-09-20/).count()===1&&await page.getByText(/Tax year 2026/).count()===0);
 check('Owner2 continuation does not infer a person shortcut',await page.getByLabel('Use confirmed owner name',{exact:true}).count()===0);
 await reset('numberless');await manualPin('32.0809','-81.0912');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();check('Numberless parcel confirmation disabled',await page.getByRole('button',{name:'Confirm',exact:true}).isDisabled());
 await page.getByLabel('Complete property address for confirmation').fill('151 SAN MARCO DR, TYBEE ISLAND, GA 31328');
 check('Numberless source requires explicit house-number review even after composition',await page.getByRole('button',{name:'Confirm',exact:true}).isDisabled());
 await page.getByRole('checkbox',{name:'I checked the house number at this door',exact:true}).check();
 await page.getByRole('button',{name:'Confirm',exact:true}).click();check('Rep can manually complete numberless situs',await page.getByPlaceholder('123 Main St, City, GA 30303').inputValue()==='151 SAN MARCO DR, TYBEE ISLAND, GA 31328');
 await reset('failure');await manualPin('33.79','-84.39');await page.getByText('No parcel data, enter the address',{exact:true}).waitFor();
 await page.getByPlaceholder('123 Main St, City, GA 30303').fill('200 MANUAL UI FIXTURE LN, Atlanta, GA 30303');await page.getByRole('button',{name:'Not Home',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Visit logged',{exact:true}).waitFor();check('Blocked endpoint still permits actual manual save',(await api('/visits?campaignId='+campaignId)).length===2);
 lateCount=0;await reset('late');await manualPin('33.80','-84.40');await page.getByText('No parcel data, enter the address',{exact:true}).waitFor();
 await page.getByPlaceholder('123 Main St, City, GA 30303').fill('300 TYPED DRAFT LN, Atlanta, GA 30303');await page.getByText(/County data is available/).waitFor();
 check('Background retry offers data without overwriting typed address',await page.getByPlaceholder('123 Main St, City, GA 30303').inputValue()==='300 TYPED DRAFT LN, Atlanta, GA 30303');
 await reset('single');await manualPin('33.81','-84.41');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();
 const singleButton=page.getByRole('button',{name:'I spoke with Tamika Williams — use name',exact:true});
 check('Name shortcut cannot bypass property confirmation',await singleButton.isDisabled());
 await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByPlaceholder('First name',{exact:true}).fill('Independent');
 check('Name shortcut cannot overwrite an independently entered name',await singleButton.isDisabled());
 await page.getByPlaceholder('First name',{exact:true}).fill('');await singleButton.click();
 check('One click fills single-person First and Last names',await page.getByPlaceholder('First name',{exact:true}).inputValue()==='Tamika'&&await page.getByPlaceholder('Last name',{exact:true}).inputValue()==='Williams');
 await page.getByPlaceholder('Last name',{exact:true}).fill('Williams-Verified');
 const protectedDraft=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('route-blitzer:visit-draft:')).map(([,v])=>JSON.parse(v)).find(d=>d.contactFirstName==='Tamika'));
 check('Copied-name draft retains proof and no-advertising-mail marker',protectedDraft.contactNameParcelDerived&&protectedDraft.noAdvertisingMail&&protectedDraft.ownerContactChoice.confirmedAtDoor&&Boolean(protectedDraft.ownerContactChoice.confirmationToken));
 await page.getByPlaceholder('123 Main St, City, GA 30303').fill('125 ISOLATED PARCEL ST, Atlanta, GA 30303');
 await page.getByRole('button',{name:'Confirm',exact:true}).waitFor({state:'visible'});
 check('Address editing after name copy invalidates parcel confirmation',await page.getByRole('button',{name:'Confirm',exact:true}).isVisible());
 await page.getByLabel('Complete property address for confirmation').fill('125 ISOLATED PARCEL ST, Atlanta, GA 30303');await page.getByRole('button',{name:'Confirm',exact:true}).click();
 const idsBeforeCopy=new Set((await api('/visits?campaignId='+campaignId)).map(v=>v.id));
 await page.getByRole('button',{name:'Not Interested',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Visit logged',{exact:true}).waitFor();
 const copyList=await api('/visits?campaignId='+campaignId),copyId=copyList.find(v=>!idsBeforeCopy.has(v.id)).id,copyDetail=await api('/visits/'+copyId);
 check('Copied and edited name saves/reloads as a restricted private visit name',copyDetail.contactName==='Tamika Williams-Verified'&&copyDetail.contactNameRestricted&&copyDetail.noAdvertisingMail&&copyDetail.parcelPrefill.ownerContact.nameEdited&&copyDetail.parcelPrefill.ownerContact.originalLastName==='Williams'&&copyDetail.parcelPrefill.edits.address);
 check('Copied name is absent from bulk contact listing and shared pins',!JSON.stringify(copyList).includes('Tamika Williams-Verified')&&!JSON.stringify(await api('/homes?campaignId='+campaignId)).includes('Tamika Williams-Verified'));
 await reset('fulton');await manualPin('33.82','-84.42');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();await page.getByRole('button',{name:'Confirm',exact:true}).click();
 const jointButtons=page.getByLabel('Use confirmed owner name',{exact:true}).getByRole('button');check('Joint owners have two separate at-door person choices',await jointButtons.count()===2);
 await page.getByRole('button',{name:'I spoke with Mary Smith — use name',exact:true}).click();check('Joint-owner click chooses Mary, not both owners',await page.getByPlaceholder('First name',{exact:true}).inputValue()==='Mary'&&await page.getByPlaceholder('Last name',{exact:true}).inputValue()==='Smith');
 await page.reload();await manualPin('33.82','-84.42');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();
 check('Reopened copied-name draft restores source marker, never ordinary contact',await page.getByPlaceholder('First name',{exact:true}).inputValue()==='Mary'&&await page.getByText(/Name confirmed at the door · county-derived/).count()===1);
 await page.getByRole('button',{name:'Confirm',exact:true}).click();const idsBeforeJoint=new Set((await api('/visits?campaignId='+campaignId)).map(v=>v.id));
 await page.getByRole('button',{name:'Not Interested',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Visit logged',{exact:true}).waitFor();
 const jointId=(await api('/visits?campaignId='+campaignId)).find(v=>!idsBeforeJoint.has(v.id)).id,joint=await api('/visits/'+jointId);
 check('Restored draft saves selected joint person against refreshed same-parcel proof',joint.contactName==='Mary Smith'&&joint.parcelPrefill.ownerContact.personIndex===1&&joint.parcelPrefill.ownerContact.restrictions.noAdvertisingMail);
 await reset('chatham-person');await manualPin('32.09','-81.10');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByRole('button',{name:'I spoke with Tamika Williams — use name',exact:true}).click();
 check('Approved Chatham pilot human has same one-click name flow',await page.getByPlaceholder('First name',{exact:true}).inputValue()==='Tamika'&&await page.getByPlaceholder('Last name',{exact:true}).inputValue()==='Williams');
 const chIds=new Set((await api('/visits?campaignId='+campaignId)).map(v=>v.id));await page.getByRole('button',{name:'Not Interested',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Visit logged',{exact:true}).waitFor();
 const chId=(await api('/visits?campaignId='+campaignId)).find(v=>!chIds.has(v.id)).id,chCopy=await api('/visits/'+chId);check('Chatham copied name persists in county-scoped restricted provenance',chCopy.contactName==='Tamika Williams'&&chCopy.parcelPrefill.countyId==='chatham_ga'&&chCopy.parcelPrefill.ownerContact.restrictions.noAdvertisingMail);
 await reset('liberty-person');await manualPin('31.846','-81.594');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();
 check('Liberty card clearly labels county/source and GIS edit rather than tax year',await page.getByText('Liberty County · liberty_crc · capabilities-testing pilot only',{exact:true}).count()===1&&await page.getByText(/GIS edit 2025-11-04/).count()===1&&await page.getByText(/Tax year 2026/).count()===0);
 check('Liberty resident name remains blank before actual-person confirmation',await page.getByPlaceholder('First name',{exact:true}).inputValue()===''&&await page.getByPlaceholder('Last name',{exact:true}).inputValue()==='');
 const libButton=page.getByRole('button',{name:'I spoke with Tamika Williams — use name',exact:true});check('Liberty name shortcut disabled before property confirmation',await libButton.isDisabled());
 await page.getByRole('button',{name:'Confirm',exact:true}).click();await libButton.click();
 check('Liberty one click visibly fills First and Last',await page.getByPlaceholder('First name',{exact:true}).inputValue()==='Tamika'&&await page.getByPlaceholder('Last name',{exact:true}).inputValue()==='Williams');
 await page.getByPlaceholder('Last name',{exact:true}).fill('Williams-Verified');const libIds=new Set((await api('/visits?campaignId='+campaignId)).map(v=>v.id));
 await page.getByRole('button',{name:'Not Interested',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Visit logged',{exact:true}).waitFor();
 const libId=(await api('/visits?campaignId='+campaignId)).find(v=>!libIds.has(v.id)).id;await page.getByRole('button',{name:'Done',exact:true}).click();await page.reload();const libCopy=await api('/visits/'+libId);
 check('Liberty actual disposable save/full reload preserves edited name, original owner, GIS date and no-mail',libCopy.contactName==='Tamika Williams-Verified'&&libCopy.contactNameRestricted&&libCopy.noAdvertisingMail&&libCopy.parcelPrefill.countyId==='liberty_ga'&&libCopy.parcelPrefill.source==='liberty_crc'&&libCopy.parcelPrefill.ownerRaw==='WILLIAMS TAMIKA'&&libCopy.parcelPrefill.sourceUpdatedAt==='2025-11-04T22:33:46.000Z'&&libCopy.parcelPrefill.ownerContact.originalLastName==='Williams'&&libCopy.parcelPrefill.ownerContact.nameEdited);
 check('Liberty equal parcel ID remains a different saved home from Fulton/Chatham',libCopy.homeId!==copyDetail.homeId&&libCopy.homeId!==chCopy.homeId);
 await reset('liberty-entity');await manualPin('31.85','-81.59');await page.getByText('Entity: ask for the resident',{exact:true}).waitFor();check('Liberty LLC cannot offer person-name fill',await page.getByLabel('Use confirmed owner name',{exact:true}).count()===0);
 await reset('liberty-numberless');await manualPin('31.86','-81.60');await page.getByLabel('Parcel confirm card',{exact:true}).waitFor();await page.getByLabel('Complete property address for confirmation').fill('151 SAN MARCO DR, Hinesville, GA 31313');
 check('Liberty numberless source cannot bypass explicit house-number review',await page.getByRole('button',{name:'Confirm',exact:true}).isDisabled());await page.getByRole('checkbox',{name:'I checked the house number at this door',exact:true}).check();await page.getByRole('button',{name:'Confirm',exact:true}).click();
 check('Liberty house-number correction is editable and confirmed',await page.getByPlaceholder('123 Main St, City, GA 30303').inputValue()==='151 SAN MARCO DR, Hinesville, GA 31313');
 check('Viewport fits mobile',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 check('No browser exceptions',errors.length===0);await page.screenshot({path:out+'/parcel-prefill-mobile.png'});
 await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',checks,errors,lookupCalls,scope:'Built mobile UI and real disposable API/DB; explicitly synthetic signed parcel responses and emulated GPS, no real Georgia pilot actors or records'},null,2));
}catch(e){await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,errors,failure:String(e),pageText:await page.locator('body').innerText()},null,2));throw e;}finally{await browser.close();}
