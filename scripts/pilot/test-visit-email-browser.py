#!/usr/bin/python3
"""Email UI/API/persistence/authorization + migration on disposable PostgreSQL."""
import os,pathlib,sys
os.umask(0o077)
R=pathlib.Path(__file__).resolve().parents[2];D=pathlib.Path(os.environ['GEORGIA_VISIT_EMAIL_EVIDENCE']);D.mkdir(mode=0o700,parents=True,exist_ok=True)
s=(R/'scripts/pilot/test-field-cleanup-browser.mjs').read_text()
start=s.index('  await page.goto(base + "/my-zone?campaignId=" + campaignId);',s.index('try {\n  await page.goto(access.ownerInviteUrl);'))
s=s[:start]+r'''
  const capture=await api('/field-capture?campaignId='+campaignId),n=capture.neighborhood.id;
  db('ALTER TABLE home_visits DROP COLUMN contact_email');
  db(`INSERT INTO home_visits(neighborhood_id,rep_user_id,blitz_campaign_id,street_address) VALUES(${n},${me.userId},${campaignId},'100 LEGACY FICTIONAL LN')`);
  const legacy=Number(db("SELECT id FROM home_visits WHERE street_address='100 LEGACY FICTIONAL LN'"));
  const digest=()=>db("SELECT md5(coalesce(jsonb_agg(to_jsonb(v) ORDER BY id)::text,'[]')) FROM (SELECT id,neighborhood_id,rep_user_id,blitz_campaign_id,street_address,outcome,visited_at FROM home_visits) v");
  const original=digest(),migration=await fs.readFile('scripts/migrations/2026-10-09-visit-contact-email.sql','utf8');
  db(migration);db(migration);
  check('Additive email migration is repeatable and preserves existing historical row data',digest()===original);
  check('Historical visit email is NULL, never guessed or backfilled',db(`SELECT contact_email IS NULL FROM home_visits WHERE id=${legacy}`)==='t');
  check('Legacy authorized visit readback stays compatible',(await api('/visits/'+legacy)).contactEmail===null);
  await page.goto(base+'/my-zone?campaignId='+campaignId);await mapReady();await settled();
  const build=await page.locator('[data-field-build]').getAttribute('data-field-build');
  async function caseTap(){const lat=33.75125+index*.0002,lng=-84.39128+index*.0002;await page.evaluate(({lat,lng})=>document.querySelector('.maplibregl-map').__rbMap.jumpTo({center:[lng,lat],zoom:18}),{lat,lng});await settled(18);await tap(lat,lng);}
  await caseTap();await page.locator('[data-provisional-pin]').waitFor();await logger();
  const email=page.getByRole('textbox',{name:'Homeowner email (optional)',exact:true}),phone=page.getByPlaceholder('555-123-4567',{exact:true});
  check('Optional email replaces the Product Focus choice',await email.isVisible()&&(await page.getByText('Product focus',{exact:true}).count())===0&&(await page.getByRole('combobox',{name:'Product focus',exact:true}).count())===0);
  check('Phone and email occupy the same adjacent input row',await email.evaluate((e)=>e.parentElement.parentElement.contains(document.querySelector('input[placeholder="555-123-4567"]'))));
  check('Email is blank by default with mobile email keyboard and no autocapitalization',await email.inputValue()===''&&await email.getAttribute('inputmode')==='email'&&await email.getAttribute('autocapitalize')==='none'&&await email.getAttribute('type')==='email');
  check('Existing explicit Products discussed section remains available',await page.getByText('Products discussed',{exact:true}).isVisible());
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await email.fill('invalid-address');
  const beforeInvalid=JSON.stringify(counts());await page.getByRole('button',{name:'Not Home',exact:true}).click();
  await page.getByText('Check homeowner email',{exact:true}).waitFor();
  check('Invalid email also blocks quick-outcome autosave without losing the card',writes===0&&JSON.stringify(counts())===beforeInvalid&&await email.inputValue()==='invalid-address');
  await email.fill('Home.Owner+solar@Example.COM');await phone.fill('5551234567');await close();await logger();
  check('Phone and email survive X/reopen',await email.inputValue()==='Home.Owner+solar@Example.COM'&&await phone.inputValue()==='555-123-4567');
  await close();await page.reload();await mapReady();await settled();await page.locator('[data-provisional-pin]').waitFor();await logger();
  check('Email survives actual page refresh through draft recovery',await email.inputValue()==='Home.Owner+solar@Example.COM');
  await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByRole('button',{name:'Callback',exact:true}).click();
  loseVisit=true;await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByText('Failed to log visit',{exact:true}).waitFor();
  check('A lost response retains the entered email while the API commits one visit',await email.inputValue()==='Home.Owner+solar@Example.COM'&&counts().visits===2);
  await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByRole('dialog',{name:'Log Visit',exact:true}).waitFor({state:'hidden'});
  const rows=await api('/visits?campaignId='+campaignId),id=Number(db("SELECT id FROM home_visits WHERE contact_email='Home.Owner+solar@Example.COM'")),detail=await api('/visits/'+id);
  check('Actual API/database save retains exact email case and plus addressing',detail.contactEmail==='Home.Owner+solar@Example.COM'&&db(`SELECT contact_email FROM home_visits WHERE id=${id}`)==='Home.Owner+solar@Example.COM');
  check('Response-loss retry remains idempotent and cannot create duplicate emails/visits',counts().visits===2&&Number(db("SELECT count(*) FROM home_visits WHERE contact_email='Home.Owner+solar@Example.COM'"))===1);
  check('Removing Product Focus keeps campaign defaults without inventing interest',detail.productContext==='solar'&&lastVisitBody.productContext==='solar'&&detail.productInterests.length===0);
  check('Saved phone is unchanged by email capture',detail.contactPhone==='5551234567');
  check('Bulk visit output does not broadcast homeowner email',!JSON.stringify(rows).includes('Home.Owner+solar')&&rows.every(v=>!('contactEmail' in v)));
  check('Team-shared map homes do not broadcast homeowner email',!JSON.stringify(await api('/homes?campaignId='+campaignId)).includes('Home.Owner+solar'));
  check('Team-shared note/history response excludes homeowner email',!JSON.stringify(await api('/field-capture/homes/'+detail.homeId+'/notes?campaignId='+campaignId,ctx2)).includes('Home.Owner+solar'));
  check('Selected teammate cannot read the private contact without visit authorization',(await call('/visits/'+id,'GET',undefined,ctx2)).status===404);
  check('Unselected actor cannot read the private contact',(await call('/visits/'+id,'GET',undefined,ctx3)).status===404);
  const existing=JSON.stringify(counts());
  for(const bad of ['invalid-address','a@b',false,{},'a\nb@example.com']) check('Server rejects malformed email before any write: '+JSON.stringify(bad),(await call('/visits','POST',{...lastVisitBody,clientRequestId:crypto.randomUUID(),contactEmail:bad})).status===400&&JSON.stringify(counts())===existing);
  const patch=(fields)=>call('/visits/'+id,'PATCH',{...fields,reason:'Disposable email acceptance test'});
  check('Malformed revision cannot alter saved email',(await patch({contactEmail:'invalid'})).status===400&&(await api('/visits/'+id)).contactEmail==='Home.Owner+solar@Example.COM');
  check('Authorized revision persists trimmed email without changing its case',(await patch({contactEmail:' Revised+Home@Example.COM '})).status===200&&(await api('/visits/'+id)).contactEmail==='Revised+Home@Example.COM');
  check('Unrelated revision does not erase an existing email',(await patch({notes:'Fictional observation'})).status===200&&(await api('/visits/'+id)).contactEmail==='Revised+Home@Example.COM');
  check('Explicit blank clears optional email',(await patch({contactEmail:' '})).status===200&&(await api('/visits/'+id)).contactEmail===null);
  check('Email revisions keep the existing parcel no-advertising-mail restriction',(await api('/visits/'+id)).noAdvertisingMail===true);
  index++;await caseTap();await page.locator('[data-provisional-pin]').waitFor();await logger();
  check('New house starts with a blank email, not the previous homeowner email',await email.inputValue()==='');
  await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByRole('button',{name:'Not Home',exact:true}).click();await page.getByRole('dialog',{name:'Log Visit',exact:true}).waitFor({state:'hidden'});
  const newest=await api('/visits?campaignId='+campaignId),blank=await api('/visits/'+newest[0].id);
  check('Blank email does not block quick-outcome saves',blank.contactEmail===null&&blank.outcome==='not_home'&&counts().visits===3);
  check('No browser exceptions',errors.length===0);check('No horizontal mobile overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',buildId:build,checks,errors,scope:'Built mobile UI and compiled API on real disposable PostgreSQL, synthetic parcel/GPS fixtures and response-loss injection; migration applied twice to a fictional historical row. No live database, account, visit, email sending or permission changes.'},null,2));
}catch(error){await page.screenshot({path:out+'/FAIL.png'}).catch(()=>{});await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,errors,errorType:error.name,error:String(error.message),dialogText:await page.getByRole('dialog',{name:'Log Visit',exact:true}).innerText().catch(()=>null)},null,2));throw error;}finally{await browser.close();}
'''
p=D/'visit-email-browser.mjs';p.write_text(s)
harness=(R/'scripts/pilot/test-door-log-browser.py').read_text();line=next(l for l in harness.splitlines() if l.lstrip().startswith("script='test-field-cleanup-browser.mjs'"));harness=harness.replace(line,'  script='+repr(str(p)))
os.environ['GEORGIA_DOORLOG_EVIDENCE']=str(D/'browser');os.environ['GEORGIA_PARCEL_BROWSER']='true';sys.argv=[str(R/'scripts/pilot/test-door-log-browser.py'),'mobile']
exec(compile(harness,sys.argv[0],'exec'),{'__name__':'__main__','__file__':sys.argv[0]})
