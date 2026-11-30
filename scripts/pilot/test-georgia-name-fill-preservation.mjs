import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';
// Set PLAYWRIGHT_MODULE to an installed Playwright ESM entry point when it is
// not available as a local dependency. This harness never contacts the live app.
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
// Real built UI and MapLibre. ALL APIs, basemap and parcel proofs below are
// explicitly fictional fixtures. No live/customer data, accounts or writes.
const origin=process.env.ADDRESS_TEST_ORIGIN??'http://127.0.0.1:4319',out=process.env.ADDRESS_TEST_EVIDENCE;assert.ok(out);await fs.mkdir(out,{recursive:true,mode:0o700});
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const checks=[],errors=[];let currentPage;
const parcelKey=JSON.stringify(['fulton_ga','fulton_arcgis','fictional-address-pin-roof','']);
try{
 for(const viewport of [{width:390,height:844},{width:1280,height:900}])for(const dirty of [true,false]){
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  const tilePage=await context.newPage(),tile=Buffer.from(await tilePage.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle='#e2e8f0';x.fillRect(0,0,256,256);x.fillStyle='#64748b';x.font='14px sans-serif';x.fillText('FICTIONAL QA TILE',24,128);return c.toDataURL('image/png').split(',')[1];}),'base64');await tilePage.close();
  await context.addInitScript(dirty=>{
   Object.defineProperty(navigator,'geolocation',{value:{watchPosition(success,failure){
    if(dirty)queueMicrotask(()=>failure({code:1,message:'Synthetic GPS denial'}));
    else {window.__qaFieldGPS=(lat,lng)=>success({coords:{latitude:lat,longitude:lng,accuracy:10},timestamp:Date.now()});queueMicrotask(()=>window.__qaFieldGPS(33.7503,-84.3903));}
    return 1;},clearWatch(){}}});
   if(dirty)localStorage.setItem('pulsia-field-draft:901:1',JSON.stringify({lat:33.75015,lng:-84.39015,address:'456 UNTOUCHED LN, ATLANTA, GA 30303',parcelKey:JSON.stringify(['fulton_ga','fulton_arcgis','fictional-dirty-roof','']),dirty:true,left:true,operationId:'00000000-0000-4000-8000-000000000901',updatedAt:Date.now()}));
  },dirty);
  let fail=false,addressCalls=0,parcelCalls=0,lease=null;const mutations=[],requests=[];
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.hostname==='server.arcgisonline.com'&&p.includes('/MapServer/tile/')){await route.fulfill({status:200,contentType:'image/png',body:tile});return;}
   if(url.origin!==origin){await route.abort();return;}if(!p.startsWith('/api/')){await route.continue();return;}
   if(p.startsWith('/api/suggestions')){await route.fulfill({status:404,body:''});return;}
   let body={};if(req.method()!=='GET')mutations.push({path:p,method:req.method()});
   if(p==='/api/auth/me')body={userId:901,username:'fictional-rep',role:'rep',repName:'Fictional Rep',mustReset:false,pilotMode:true};
   else if(p==='/api/field-capture')body={enabled:true,neighborhood:{id:1,name:'Fictional container',city:'',zip:'',latitude:null,longitude:null,streets:[]}};
   else if(p==='/api/field-capture/readiness')body={writePaused:false,preflightAllowed:false,members:[]};
   else if(p==='/api/my-zones')body={zones:[]};else if(p==='/api/homes')body=[];
   else if(p==='/api/blitz-campaigns/1')body={campaign:{campaign:{id:1,name:'Fictional campaign',settings:{}},products:[]}};
   else if(p==='/api/blitz-campaigns/active')body={campaign:{id:1}};
   else if(p==='/api/products')body={products:[]};
   else if(p.endsWith('/my-zone-homes'))body={zones:[],unslicedPoints:[],slicedZoneIds:[],campaignId:1};
   else if(p==='/api/field-capture/presence'){
    if(req.method()==='POST'){const b=req.postDataJSON();lease={id:'00000000-0000-4000-8000-000000000902',userId:901,campaignId:1,parcelKey,lat:b.lat,lng:b.lng,address:'123 FICTIONAL LN, ATLANTA, GA 30303',repName:'Fictional Rep',expiresAt:Date.now()+120000};body={presence:lease};}
    else body={presence:lease?[lease]:[],observedAt:Date.now()};
   }
   else if(p==='/api/parcel-prefill/lookup'){
    parcelCalls++;assert.equal(url.searchParams.get('mode'),'tap');
    body={status:'ok',ambiguous:false,candidates:[{countyId:'fulton_ga',source:'fulton_arcgis',parcelId:'fictional-address-pin-roof',completeAddress:'123 FICTIONAL LN, ATLANTA, GA 30303',addressNumber:'123',lookupMode:'tap',confirmationToken:'EXPLICITLY-FICTIONAL-NON-LIVE-PROOF',ownerRaw:'EXAMPLE JANE',owner2Raw:'',ownerDisplay:'Jane Example',ownerAmbiguous:false,isEntity:false,badges:[],ownerNames:[],geometry:null}]};
   }
   else if(p==='/api/field-capture/address-location'){
    addressCalls++;const b=req.postDataJSON();requests.push(b);assert.equal(b.campaignId,1);assert.equal(b.city,'Atlanta');assert.ok(b.zip===''||b.zip==='30303');
    await route.fulfill({status:fail?404:200,contentType:'application/json',body:JSON.stringify(fail?{error:'Fictional no match. Your draft is unchanged.'}:{latitude:b.street.startsWith('789')?33.751:33.75,longitude:-84.39,matchedAddress:b.street.startsWith('789')?'789 OTHER LN, ATLANTA, GA, 30303':'123 FICTIONAL LN, ATLANTA, GA, 30303',source:'census'})});return;
   }
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  });
  const page=await context.newPage();currentPage=page;page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/my-zone?campaignId=1');await page.getByRole('button',{name:'Start from address',exact:true}).click();
  const before=await page.evaluate(()=>localStorage.getItem('pulsia-field-draft:901:1'));
  await page.getByLabel('Street address',{exact:true}).fill('123 Fictional Ln');await page.getByLabel('City, Georgia',{exact:true}).fill('Atlanta');
  assert.equal(await page.getByLabel('ZIP (optional)',{exact:true}).getAttribute('required'),null);
  await page.getByRole('button',{name:'Find on map',exact:true}).click();await page.getByText('Showing 123 FICTIONAL LN',{exact:false}).waitFor();
  const pin=page.locator('[data-address-provisional-pin]');await pin.waitFor();assert.equal(await pin.count(),1);assert.equal(addressCalls,1);assert.equal(requests[0].zip,'');
  assert.equal(await pin.getAttribute('data-active-door'),null);assert.equal(await pin.locator('[data-field-address-flag]').count(),0);
  await pin.getByRole('button',{name:'Pin at 123 FICTIONAL LN, ATLANTA, GA, 30303',exact:true}).click();await page.getByText('Address match only · Roof not confirmed · Visit not saved',{exact:true}).waitFor();
  await pin.getByRole('button',{name:'Pin at 123 FICTIONAL LN, ATLANTA, GA, 30303',exact:true}).click();assert.equal(await pin.locator('[data-field-address-flag]').count(),0);
  assert.equal(parcelCalls,0);assert.equal(await page.evaluate(()=>localStorage.getItem('pulsia-field-draft:901:1')),before);
  await page.evaluate(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.innerText==='Find on map');b.click();b.click();});
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).some(b=>b.innerText==='Finding address…'));
  assert.equal(addressCalls,2);assert.equal(await pin.count(),1);
  await page.getByLabel('Street address',{exact:true}).fill('789 Other Ln');await page.getByLabel('ZIP (optional)',{exact:true}).fill('30303');await page.getByRole('button',{name:'Find on map',exact:true}).click();await page.getByText('Showing 789 OTHER LN',{exact:false}).waitFor();
  assert.equal(await pin.count(),1);assert.equal(await pin.getAttribute('data-pin-latitude'),'33.751');
  fail=true;await page.getByRole('button',{name:'Find on map',exact:true}).click();await page.getByText('Fictional no match. Your draft is unchanged.',{exact:true}).waitFor();
  assert.equal(await pin.count(),1);assert.equal(await pin.getAttribute('data-pin-latitude'),'33.751');assert.equal(await page.evaluate(()=>localStorage.getItem('pulsia-field-draft:901:1')),before);
  fail=false;await pin.getByRole('button',{name:'Pin at 789 OTHER LN, ATLANTA, GA, 30303',exact:true}).click();await page.getByRole('button',{name:'Clear address pin',exact:true}).click();assert.equal(await pin.count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('pulsia-field-draft:901:1')),before);
  await page.getByLabel('Street address',{exact:true}).fill('123 Fictional Ln');await page.getByLabel('ZIP (optional)',{exact:true}).fill('');await page.getByRole('button',{name:'Find on map',exact:true}).click();await pin.waitFor();
  await pin.getByRole('button',{name:'Pin at 123 FICTIONAL LN, ATLANTA, GA, 30303',exact:true}).click();await page.getByRole('button',{name:'Choose actual roof',exact:true}).click();
  assert.equal(await pin.count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('pulsia-field-draft:901:1')),before);
  assert.equal(parcelCalls,0);assert.deepEqual(mutations.filter(x=>x.path!=='/api/field-capture/locate-diagnostics'),Array.from({length:addressCalls},()=>({path:'/api/field-capture/address-location',method:'POST'})));
  if(!dirty){
   // A physical map click now enters the unchanged canonical parcel workflow.
   await page.evaluate(()=>document.querySelector('.maplibregl-map').__rbMap.fire('click',{lngLat:{lat:33.75,lng:-84.39},originalEvent:new MouseEvent('click')}));
   await page.locator('[data-pin-kind="provisional"]').waitFor();await page.waitForFunction(()=>document.querySelector('[data-active-door="true"]'));
   assert.equal(await pin.count(),0);assert.equal(await page.locator('[data-field-property-key]').count(),1);assert.equal(parcelCalls,1);
   const canonical=await page.evaluate(()=>JSON.parse(localStorage.getItem('pulsia-field-draft:901:1')));assert.equal(canonical.parcelKey,parcelKey);
   await page.getByRole('button',{name:'Open visit',exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Recenter and follow GPS',exact:true}).count(),0);
   await page.waitForFunction(()=>!document.querySelector('.maplibregl-map').__rbMap.isMoving());
   const cameraBefore=await page.evaluate(()=>{const m=document.querySelector('.maplibregl-map').__rbMap,c=m.getCenter();return {lat:c.lat,lng:c.lng,zoom:m.getZoom()};});
   await page.evaluate(()=>window.__qaFieldGPS(33.7506,-84.3906));
   const cameraAfter=await page.evaluate(()=>{const m=document.querySelector('.maplibregl-map').__rbMap,c=m.getCenter();return {lat:c.lat,lng:c.lng,zoom:m.getZoom()};});
   assert.deepEqual(cameraAfter,cameraBefore);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('pulsia-field-draft:901:1')).parcelKey),canonical.parcelKey);
   await page.screenshot({path:path.join(out,`door-card-no-gps-${viewport.width}.png`)});
   const selectedPin=page.locator('[data-pin-kind="provisional"]');
   await selectedPin.getByRole('button',{name:'Pin at 123 FICTIONAL LN, ATLANTA, GA 30303',exact:true}).click();
   await page.getByRole('button',{name:'Recenter and follow GPS',exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Open visit',exact:true}).count(),0);
   await selectedPin.getByRole('button',{name:'Pin at 123 FICTIONAL LN, ATLANTA, GA 30303',exact:true}).click();
   await page.getByRole('button',{name:'Open visit',exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Recenter and follow GPS',exact:true}).count(),0);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('pulsia-field-draft:901:1')).parcelKey),canonical.parcelKey);
   await page.evaluate(()=>document.querySelector('.maplibregl-map').__rbMap.fire('click',{lngLat:{lat:33.75001,lng:-84.39001},originalEvent:new MouseEvent('click')}));
   await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).some(b=>b.innerText==='Finding address…'));
   await page.waitForTimeout(250);assert.equal(parcelCalls,2);assert.equal(await page.locator('[data-field-property-key]').count(),1);
   assert.equal(mutations.filter(x=>x.path==='/api/field-capture/presence'&&x.method==='POST').length,1);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('pulsia-field-draft:901:1')).parcelKey),canonical.parcelKey);
   await page.getByLabel('Street address',{exact:true}).fill('789 Other Ln');await page.getByRole('button',{name:'Find on map',exact:true}).click();await pin.waitFor();
   // The existing map-tap path also works directly, without Choose actual roof.
   await page.evaluate(()=>document.querySelector('.maplibregl-map').__rbMap.fire('click',{lngLat:{lat:33.75002,lng:-84.39002},originalEvent:new MouseEvent('click')}));
   await page.waitForFunction(()=>!document.querySelector('[data-address-provisional-pin]'));
   assert.equal(await page.locator('[data-field-property-key]').count(),1);
   assert.equal(mutations.filter(x=>x.path==='/api/field-capture/presence'&&x.method==='POST').length,1);
   await page.getByLabel('Street address',{exact:true}).fill('123 Fictional Ln');
   await page.getByRole('button',{name:'Find on map',exact:true}).click();await page.getByText('Showing 123 FICTIONAL LN',{exact:false}).waitFor();
   assert.equal(await pin.count(),0);assert.equal(await page.locator('[data-field-property-key]').count(),1);
   assert.equal(mutations.filter(x=>x.path==='/api/field-capture/presence'&&x.method==='POST').length,1);
  }
  if(!dirty){
   const openVisit=page.getByRole('button',{name:'Open visit',exact:true});
   if(!await openVisit.count())await page.locator('[data-pin-kind="provisional"]').getByRole('button',{name:'Pin at 123 FICTIONAL LN, ATLANTA, GA 30303',exact:true}).click();
   await openVisit.click();
   const first=page.getByPlaceholder('First name',{exact:true}),last=page.getByPlaceholder('Last name',{exact:true});
   const copy=page.getByRole('button',{name:'I spoke with Jane Example — use name',exact:true});
   await copy.waitFor();assert.equal(await copy.isDisabled(),true);
   await page.getByRole('button',{name:'Confirm',exact:true}).click();
   await copy.click();assert.equal(await first.inputValue(),'Jane');assert.equal(await last.inputValue(),'Example');
   assert.equal(await copy.isDisabled(),true);
   await first.fill('Jane-Edited');assert.equal(await copy.isDisabled(),true);
   assert.ok(await page.getByText(/Name confirmed at the door · county-derived/).isVisible());
   await page.screenshot({path:path.join(out,`name-fill-${viewport.width}.png`)});
   checks.push({viewport,status:'PASS',nameFill:['Property confirmation required','Confirmed owner fills first and last','Manual edit not overwritten','County-derived restriction retained','Runs after newer address-pin and GPS-control checks on the same built application']});
  }
  assert.equal(mutations.filter(x=>!['/api/field-capture/address-location','/api/field-capture/locate-diagnostics','/api/field-capture/presence'].includes(x.path)).length,0);
  const layout=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,heights:Array.from(document.querySelectorAll('section[aria-label="Start from a Georgia address"] input,section[aria-label="Start from a Georgia address"] button')).map(e=>e.getBoundingClientRect().height)}));
  assert.ok(layout.width<=layout.viewport);assert.ok(layout.heights.every(h=>h>=44));
  await page.screenshot({path:path.join(out,`address-pin-${viewport.width}-${dirty?'dirty':'clean'}.png`)});
  checks.push({viewport,dirtyDraft:dirty,status:'PASS',checks:['Blank ZIP succeeds and is not required','One automatic local pin; no pulse or automatic flag','Pin flag toggles without roof lookups','Rapid repeated submission creates one lookup','Different search replaces, failed search preserves one pin','Clear/choose roof preserve exact original draft','No address-triggered parcel/presence/visit writes',...(dirty?[]:['Confirmed roof replaces preview with one canonical pin','Open visit flag has no competing geolocate; closing restores GPS; reopening hides it without changing selected parcel','Nearby same-parcel retap keeps same pin and operation','Same-address repeat reuses canonical pin']), '44px controls and no horizontal overflow']});
  await context.close();
 }
 assert.deepEqual(errors,[]);const result={status:'PASS',scope:'Real compiled app and MapLibre; fictional GPS, API, raster, parcel and lease fixtures ONLY. No live writes or physical-phone certification.',checks,errors};await fs.writeFile(path.join(out,'RESULT.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}catch(e){if(currentPage)await currentPage.screenshot({path:path.join(out,'failure.png')});console.error(JSON.stringify({status:'FAIL',errors,message:e.message,body:currentPage?await currentPage.locator('body').innerText():null}));throw e;}finally{await browser.close();}
