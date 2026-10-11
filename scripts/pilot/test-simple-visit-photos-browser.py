#!/usr/bin/python3
"""Exercise the compiled Georgia UI/API on disposable PostgreSQL, never live."""
import os,pathlib,sys
os.umask(0o077)
R=pathlib.Path(__file__).resolve().parents[2]
D=pathlib.Path(os.environ['GEORGIA_VISIT_PHOTOS_EVIDENCE']);D.mkdir(mode=0o700,parents=True,exist_ok=True)
s=(R/'scripts/pilot/test-field-cleanup-browser.mjs').read_text()
s=s.replace('let campaignId,','let losePhoto=false;\nlet campaignId,',1)
s=s.replace('  await route.fulfill({ response });','  if(losePhoto && /\\/visits\\/\\d+\\/media\\/upload$/.test(u.pathname) && method === "POST") {losePhoto=false;await route.abort("failed");return;}\n  await route.fulfill({ response });',1)
start=s.index('  await page.goto(base + "/my-zone?campaignId=" + campaignId);',s.index('try {\n  await page.goto(access.ownerInviteUrl);'))
s=s[:start]+r'''
  const capture=await api('/field-capture?campaignId='+campaignId),n=capture.neighborhood.id;
  // Exercise additive deployment SQL against a preserved fictional legacy visit.
  db(`INSERT INTO home_visits(neighborhood_id,rep_user_id,blitz_campaign_id,street_address,outcome,hoa_status,financing_readiness) VALUES(${n},${me.userId},${campaignId},'100 LEGACY FICTIONAL LN','callback','yes','positive')`);
  const legacy=Number(db("SELECT id FROM home_visits WHERE street_address='100 LEGACY FICTIONAL LN'"));
  db(`INSERT INTO home_visit_products(home_visit_id,product_id,interest_level,result) SELECT ${legacy},id,'high','interested' FROM products WHERE code='solar'`);
  const oldVisit=JSON.stringify(await api('/visits/'+legacy));
  db("DELETE FROM products WHERE code IN ('roof','water_filtration')");
  const migration=await fs.readFile('scripts/pilot/enable-visit-products.sql','utf8');db(migration);db(migration);
  check('Additive product migration runs twice without changing historical qualifications or interest',JSON.stringify(await api('/visits/'+legacy))===oldVisit);
  check('All four products exist once',Number(db("SELECT count(*) FROM products WHERE code IN ('solar','hvac','roof','water_filtration')"))===4);
  await page.goto(base+'/my-zone?campaignId='+campaignId);await mapReady();await settled();
  const build=await page.locator('[data-field-build]').getAttribute('data-field-build');
  check('Exact immutable build ID recorded for photo acceptance',!!build);
  async function caseTap(){const lat=33.75125+index*.0002,lng=-84.39128+index*.0002;await page.evaluate(({lat,lng})=>document.querySelector('.maplibregl-map').__rbMap.jumpTo({center:[lng,lat],zoom:18}),{lat,lng});await settled(18);await tap(lat,lng);}
  async function files(colors) {return Promise.all(colors.map(async color=>({name:'fictional-'+color+'.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(color=>{const c=document.createElement('canvas');c.width=40;c.height=30;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,40,30);return c.toDataURL('image/png').split(',')[1];},color),'base64')})));}
  const photoCount=id=>Number(db(`SELECT count(*) FROM media WHERE type='photo' AND home_visit_id=${id}`));
  await caseTap();await page.locator('[data-provisional-pin]').waitFor();await logger();
  const sheet=page.getByRole('dialog',{name:'Log Visit',exact:true}),products=sheet.getByRole('group',{name:'Products discussed',exact:true});
  check('Products discussed has exact Solar HVAC Roof Water Filtration checkbox order',JSON.stringify(await products.locator('label').allTextContents())===JSON.stringify(['Solar','HVAC','Roof','Water Filtration']));
  check('No checkbox is preselected',!(await products.locator('input').evaluateAll(inputs=>inputs.some(input=>input.checked))));
  await page.screenshot({path:out+'/clean-visit-card.png',fullPage:true});
  check('Qualifications and interest/result dropdowns removed from Georgia card',!/(Solar qualification|HOA approval|Financing readiness|Solar shading|Property type:|interest level|Conversation result|Server campaign|campaign available)/i.test(await sheet.innerText()));
  check('Products appear after phone/email and before HVAC Notes recording',await sheet.evaluate(e=>{const p=e.querySelector('[aria-label="Products discussed"]'),phone=e.querySelector('input[placeholder="555-123-4567"]'),email=e.querySelector('input[type="email"]'),h=Array.from(e.querySelectorAll('details')).find(item=>item.querySelector('summary')?.textContent.includes('HVAC (secondary')),notes=e.querySelector('textarea');return !!(phone.compareDocumentPosition(p)&4)&&!!(email.compareDocumentPosition(p)&4)&&!!(p.compareDocumentPosition(h)&4)&&!!(h.compareDocumentPosition(notes)&4);}));
  const hvac=sheet.locator('details').filter({hasText:'HVAC (secondary'});
  check('HVAC starts collapsed',await hvac.getAttribute('open')===null);await hvac.locator('summary').click();
  check('Existing HVAC age gas HEAR and condition fields kept',/HVAC Age \(at door\)/.test(await hvac.innerText())&&/Gas Service\?/.test(await hvac.innerText())&&/HEAR Eligible\?/.test(await hvac.innerText())&&/HVAC Condition \(at door\)/.test(await hvac.innerText()));
  await hvac.getByPlaceholder('~20 years').fill('18 years');await hvac.getByRole('button',{name:'Electric',exact:true}).click();await hvac.getByRole('button',{name:'Aging',exact:true}).click();
  for(const label of ['Solar','HVAC','Roof','Water Filtration'])await products.getByRole('checkbox',{name:label,exact:true}).check();
  check('Multiple products selected without additional controls',(await products.locator('input:checked').count())===4&&(await products.locator('select').count())===0);
  const picker=sheet.getByLabel('Visit photo attachments',{exact:true});
  check('Camera and gallery controls available; gallery supports multiple',await picker.getByLabel('Take visit photo',{exact:true}).getAttribute('capture')==='environment'&&await picker.getByLabel('Choose visit photos',{exact:true}).getAttribute('capture')===null&&await picker.getByLabel('Choose visit photos',{exact:true}).getAttribute('multiple')!==null);
  await picker.getByLabel('Choose visit photos',{exact:true}).setInputFiles(await files(['red','blue']));
  await picker.getByAltText('Pending visit photo 2',{exact:true}).waitFor();
  await picker.getByRole('button',{name:'Remove pending photo 2',exact:true}).click();
  check('Pending photo previews can be removed before save',(await picker.locator('img').count())===1);
  await picker.getByLabel('Take visit photo',{exact:true}).setInputFiles((await files(['green']))[0]);await picker.getByAltText('Pending visit photo 2',{exact:true}).waitFor();
  await picker.scrollIntoViewIfNeeded();await page.screenshot({path:out+'/notes-photo-previews.png',fullPage:true});
  await sheet.locator('textarea').fill('Fictional roof and equipment observation.');
  await sheet.getByRole('button',{name:'Confirm',exact:true}).click();await sheet.getByRole('button',{name:'Callback',exact:true}).click();
  await close();await logger();
  check('X/reopen retains pending photos and product selections',(await picker.locator('img').count())===2&&(await products.locator('input:checked').count())===4);
  losePhoto=true;await sheet.getByRole('button',{name:'Log Visit',exact:true}).click();
  await sheet.getByText(/Visit saved, but photos are not confirmed saved/).waitFor();
  const id=Number(db("SELECT id FROM home_visits WHERE street_address LIKE '123 FICTIONAL ROOF LN%'").split('\n')[0]);
  check('Lost photo response keeps the saved visit and pending previews for retry',counts().visits===2&&photoCount(id)===1&&(await picker.locator('img').count())===2);
  await sheet.getByRole('button',{name:'Log Visit',exact:true}).click();await sheet.waitFor({state:'hidden'});
  const detail=await api('/visits/'+id);
  check('Retry saves both photos to exactly one visit',counts().visits===2&&photoCount(id)===2);
  check('Selected products have no inferred interest or result',detail.productInterests.length===4&&detail.productInterests.every(p=>p.interestLevel===null&&p.result===null));
  check('HVAC fields survive save and exact readback',detail.hvacAge==='18 years'&&detail.hasGas===false&&detail.hvacCondition==='aging');
  check('Door outcome and optional note retained',detail.outcome==='callback'&&lastVisitBody.notes==='Fictional roof and equipment observation.');
  check('Removed qualifications are not submitted',!['hoaStatus','financingReadiness','shadeConcern','solarDisposition','propertyType','roofCondition'].some(key=>key in lastVisitBody));
  const media=await api('/visits/'+id+'/media');
  check('Only normalized private visit photos were stored',media.filter(p=>p.type==='photo').every(p=>p.mimeType==='image/jpeg'&&p.transcriptionStatus==='none'&&p.transcriptionMetadata.providerProcessing===false));
  await page.reload();await mapReady();await settled();await noteView();
  const notes=page.getByRole('dialog',{name:'Add note',exact:true});
  await notes.getByAltText('Saved visit photo',{exact:true}).first().waitFor();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('img[alt="Saved visit photo"]')).every(i=>i.complete&&i.naturalWidth>0));
  check('Saved photos reload and render inside Notes',(await notes.getByAltText('Saved visit photo',{exact:true}).count())===2);
  await close();index++;await caseTap();await page.locator('[data-provisional-pin]').waitFor();await logger();await sheet.getByRole('button',{name:'Confirm',exact:true}).click();
  await sheet.getByRole('button',{name:'Not Home',exact:true}).click();await sheet.waitFor({state:'hidden'});
  const quick=Number(db('SELECT max(id) FROM home_visits'));
  check('Not Home still saves immediately with no extra information',counts().visits===3&&(await api('/visits/'+quick)).outcome==='not_home');
  await page.reload();await mapReady();await settled();
  await tap(33.75145,-84.39108);await page.getByRole('button',{name:'Add note',exact:true}).click();await notes.getByLabel('Note for next visit',{exact:true}).waitFor();
  const quickPicker=notes.getByLabel('Visit photo attachments',{exact:true});
  await quickPicker.getByLabel('Choose visit photos',{exact:true}).setInputFiles(await files(['purple']));await quickPicker.getByAltText('Pending visit photo 1',{exact:true}).waitFor();
  losePhoto=true;await notes.getByRole('button',{name:'Save photos',exact:true}).click();await notes.getByText(/Photos not confirmed saved/).waitFor();
  check('Quick-outcome photo response loss preserves pending attachment',photoCount(quick)===1&&(await quickPicker.locator('img').count())===1);
  await notes.getByRole('button',{name:'Save photos',exact:true}).click();await notes.getByText('Photos saved to this visit.',{exact:true}).waitFor();
  check('Reopened quick visit accepts photos without new visit or outcome change',counts().visits===3&&photoCount(quick)===1&&(await api('/visits/'+quick)).outcome==='not_home');
  check('Selected teammate photo listing excludes private audio',(await api('/visits/'+quick+'/media',ctx2)).every(p=>p.type==='photo'));
  check('Unselected teammate denied photo listing',(await call('/visits/'+quick+'/media','GET',undefined,ctx3)).status===404);
  await close();index++;await caseTap();await page.locator('[data-provisional-pin]').waitFor();await logger();await sheet.getByRole('button',{name:'Confirm',exact:true}).click();await sheet.getByRole('button',{name:'Not Interested',exact:true}).click();await sheet.waitFor({state:'hidden'});
  check('Not Interested retains immediate saving',counts().visits===4&&(await api('/visits/'+Number(db('SELECT max(id) FROM home_visits')))).outcome==='not_interested');
  check('Historical qualification and interest unchanged after new visits/photos',JSON.stringify(await api('/visits/'+legacy))===oldVisit);
  check('No browser exceptions',errors.length===0);check('No horizontal mobile overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',buildId:build,checks,errors,scope:'Compiled mobile UI/API and disposable PostgreSQL. Synthetic roof/GPS and generated image fixtures, response-loss injection. Camera input exercised via file fixture, not physical iPhone hardware. No live writes.'},null,2));
}catch(error){await page.screenshot({path:out+'/FAIL.png'}).catch(()=>{});await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,errors,errorType:error.name,error:String(error.message),bodyText:await page.locator('body').innerText().catch(()=>null)},null,2));throw error;}finally{await browser.close();}
'''
p=D/'simple-visit-photos-browser.mjs';p.write_text(s)
harness=(R/'scripts/pilot/test-door-log-browser.py').read_text();line=next(l for l in harness.splitlines() if l.lstrip().startswith("script='test-field-cleanup-browser.mjs'"));harness=harness.replace(line,'  script='+repr(str(p)))
os.environ['GEORGIA_DOORLOG_EVIDENCE']=str(D/'browser');os.environ['GEORGIA_PARCEL_BROWSER']='true';sys.argv=[str(R/'scripts/pilot/test-door-log-browser.py'),'mobile']
exec(compile(harness,sys.argv[0],'exec'),{'__name__':'__main__','__file__':sys.argv[0]})
