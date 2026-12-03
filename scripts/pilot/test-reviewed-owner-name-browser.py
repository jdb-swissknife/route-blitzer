#!/usr/bin/python3
"""Greyfield reviewed-name workflow: built UI/compiled API on disposable DB only."""
import json, os, pathlib, subprocess, sys
os.umask(0o077)
R=pathlib.Path(__file__).resolve().parents[2]
D=pathlib.Path(os.environ['GEORGIA_OWNER_REVIEW_EVIDENCE']);D.mkdir(mode=0o700,parents=True,exist_ok=True)
source=json.loads(pathlib.Path(os.environ['GEORGIA_OWNER_REVIEW_SOURCE']).read_text())
assert source['requestedAddress']=='169 greyfield cir, port wentowrth, GA' and len(source['records'])==1
record=source['records'][0];assert record['owner_raw']=='POVEDA ANGEL ULLOA' and not record['owner2_raw']
helper=D/'owner-helper.mjs'
subprocess.run(['pnpm','--filter','@workspace/api-server','exec','node','-e','require("esbuild").buildSync('+json.dumps({'entryPoints':[str(R/'lib/parcel-owner.ts')],'bundle':True,'platform':'node','format':'esm','outfile':str(helper)})+')'],cwd=R,check=True)
s=(R/'scripts/pilot/test-field-cleanup-browser.mjs').read_text()
s='import {parseOwner} from '+json.dumps(str(helper))+';\n'+s
s=s.replace('let campaignId,','let nameMode="review";\nlet campaignId,')
s=s.replace('ownerRaw: "",','ownerRaw: nameMode==="review" ? '+json.dumps(record['owner_raw'])+' : nameMode==="fragment" ? "SOUTH P" : nameMode==="multiple" ? "NGUYEN LAN & TRAN MINH" : "HOMES FOR ALL LLC",\n    owner2Raw: nameMode==="fragment" ? "OINT* " : "",')
s=s.replace('    situsAddress: `${123 + i} FICTIONAL ROOF LN`,','    situsAddress: nameMode==="review" ? '+json.dumps(record['situs_address'])+' : `${123 + i} FICTIONAL ROOF LN`,')
s=s.replace('    addressNumber: String(123 + i),','    addressNumber: nameMode==="review" ? "169" : String(123 + i),')
s=s.replace('    completeAddress: `${123 + i} FICTIONAL ROOF LN, Atlanta, GA 30303`,','    completeAddress: nameMode==="review" ? '+json.dumps(record['source_address'])+' : `${123 + i} FICTIONAL ROOF LN, Atlanta, GA 30303`,')
s=s.replace('  const { geometry, ...snapshot } = p,','''  const owner=parseOwner(p.ownerRaw,p.owner2Raw);
  Object.assign(p,{ownerDisplay:owner.display,ownerAmbiguous:owner.ambiguous,isEntity:owner.isEntity});
  const { geometry, ...snapshot } = p,''')
start=s.index('  const ctx2 = await browser.newContext({',s.index('try {\n  await page.goto(access.ownerInviteUrl);'))
s=s[:start]+r'''
  lookupMode='chatham';
  await page.goto(base+'/my-zone?campaignId='+campaignId);await mapReady();await settled();
  const build=await page.locator('[data-field-build]').getAttribute('data-field-build');
  async function caseTap(){const lat=33.75125+index*.0002,lng=-84.39128+index*.0002;await page.evaluate(({lat,lng})=>document.querySelector('.maplibregl-map').__rbMap.jumpTo({center:[lng,lat],zoom:18}),{lat,lng});await settled(18);await tap(lat,lng);}
  await caseTap();await page.locator('[data-provisional-pin]').waitFor();await logger();
  const first=page.getByPlaceholder('First name',{exact:true}),last=page.getByPlaceholder('Last name',{exact:true});
  const review=page.getByRole('button',{name:'Review recorded name',exact:true});
  check('Name filling section remains visible',await page.getByLabel('Name filling',{exact:true}).isVisible());
  check('Review shortcut is visible for the exact three-word Greyfield record',await review.isVisible());
  check('Property confirmation is required before review',await review.isDisabled());
  check('No automatic person split is offered',(await page.getByRole('button',{name:/I spoke with .* — use name/}).count())===0);
  check('Exact source address is unchanged',await page.getByPlaceholder('123 Main St, City, GA 30303',{exact:true}).inputValue()==='169 GREYFIELD CIR, PORT WENTWORTH, GA 31407');
  await page.getByRole('button',{name:'Confirm',exact:true}).click();await review.click();
  const rf=page.getByRole('textbox',{name:'Reviewed first name',exact:true}),rl=page.getByRole('textbox',{name:'Reviewed last name',exact:true});
  const use=page.getByRole('button',{name:'Use reviewed name',exact:true});
  const verify=page.getByRole('checkbox',{name:'I verified this name and its first/last-name split with the person at the door',exact:true});
  check('Complete original county label is displayed verbatim',await page.getByText('Recorded name (unchanged): POVEDA ANGEL ULLOA',{exact:true}).isVisible());
  check('Review starts blank and does not guess first/last name',await rf.inputValue()===''&&await rl.inputValue()===''&&await first.inputValue()===''&&await last.inputValue()==='');
  check('Blank unverified split cannot be used',await use.isDisabled());
  await page.getByRole('button',{name:'Cancel name review',exact:true}).click();
  check('Cancel leaves the resident name untouched',await first.inputValue()===''&&await last.inputValue()==='');
  await review.click();await rf.fill('Angel');
  check('A missing surname cannot be used',await use.isDisabled());
  await rl.fill('Poveda Ulloa');
  check('Typing both names is not itself at-door verification',await use.isDisabled());
  await verify.check();await rf.fill('Ángel');
  check('Editing review fields resets explicit person/split verification',!(await verify.isChecked())&&await use.isDisabled());
  await rf.fill('Angel');await verify.check();await use.click();
  check('Only the explicitly reviewed example split fills resident fields',await first.inputValue()==='Angel'&&await last.inputValue()==='Poveda Ulloa');
  check('Reviewed shortcut cannot overwrite already-entered resident name',await review.isDisabled());
  await last.fill('Poveda Ulloa-Edited');await close();await logger();
  check('Edited reviewed name survives X/reopen with county-derived restriction',await first.inputValue()==='Angel'&&await last.inputValue()==='Poveda Ulloa-Edited'&&await page.getByText(/Name confirmed at the door · county-derived/).isVisible());
  await close();await page.reload();await mapReady();await settled();await page.locator('[data-provisional-pin]').waitFor();await logger();
  check('Reviewed split/proof and edited fields survive actual page refresh',await first.inputValue()==='Angel'&&await last.inputValue()==='Poveda Ulloa-Edited'&&await page.getByText(/Name confirmed at the door · county-derived/).isVisible());
  // Existing roof workflow intentionally requires parcel re-confirmation after refresh.
  await page.getByRole('button',{name:'Confirm',exact:true}).click();
  await page.getByRole('button',{name:'Callback',exact:true}).click();await page.getByRole('button',{name:'Log Visit',exact:true}).click();await page.getByRole('dialog',{name:'Log Visit',exact:true}).waitFor({state:'hidden'});
  const visits=await api('/visits?campaignId='+campaignId),detail=await api('/visits/'+visits[0].id),p=detail.parcelPrefill,c=p.ownerContact;
  check('Real compiled API persists reviewed interpretation rather than inferred county split',c.nameInterpretation==='rep_reviewed'&&c.reviewedName.firstName==='Angel'&&c.reviewedName.lastName==='Poveda Ulloa'&&c.confirmedAtDoor);
  check('Raw county owner/address and ambiguity survive without source rewriting',p.ownerRaw==='POVEDA ANGEL ULLOA'&&p.owner2Raw===''&&p.ownerAmbiguous&&p.originalCompleteAddress==='169 GREYFIELD CIR, PORT WENTWORTH, GA 31407');
  check('Private individual readback returns edited reviewed name',c.visitContactName==='Angel Poveda Ulloa-Edited'&&c.nameEdited);
  check('Edited name retains source and contact no-advertising-mail restrictions',p.restrictions.noAdvertisingMail&&c.restrictions.noAdvertisingMail&&detail.noAdvertisingMail);
  check('Reviewed county name never enters unrestricted ordinary contact column',db(`SELECT coalesce(contact_name,'') FROM home_visits WHERE id=${detail.id}`)==='');
  check('Proof token is not persisted inside reviewed contact',!('confirmationToken' in c));
  check('Shared bulk visit output excludes reviewed names',!JSON.stringify(visits).includes('Poveda Ulloa'));
  for(const mode of ['entity','fragment','multiple']){
    nameMode=mode;index++;await caseTap();await page.locator('[data-provisional-pin]').waitFor();await logger();
    check(mode+': no review shortcut bypasses unsafe source',(await review.count())===0);
    check(mode+': independent resident entry is still possible',await first.isVisible()&&await last.isVisible());
    check(mode+': name filling never silently disappears',await page.getByLabel('Name filling',{exact:true}).isVisible()&&await page.getByText(mode==='entity'?'The county lists a company, trust or other entity, not a resident. Ask for the resident and enter their first and last name manually.':'This county record has an incomplete or uncertain owner name that cannot safely fill a contact. Ask for the resident and enter their first and last name manually.',{exact:true}).isVisible());
    await close();await discard();
  }
  check('No browser exceptions',errors.length===0);
  check('No horizontal mobile overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',buildId:build,checks,errors,scope:'Actual built mobile UI/compiled API and disposable PostgreSQL only. Exact cached Greyfield source strings; fictional IDs/geometry and mocked lookup. Example human-selected split is a test fixture, not an identity assertion. No live writes.'},null,2));
}catch(error){await page.screenshot({path:out+'/FAIL.png'}).catch(()=>{});await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,errors,errorType:error.name,error:String(error.message),dialogText:await page.getByRole('dialog',{name:'Log Visit',exact:true}).innerText().catch(()=>null)},null,2));throw error;}finally{await browser.close();}
'''
p=D/'review-owner-name-browser.mjs';p.write_text(s)
harness=(R/'scripts/pilot/test-door-log-browser.py').read_text()
line=next(l for l in harness.splitlines() if l.lstrip().startswith("script='test-field-cleanup-browser.mjs'"))
harness=harness.replace(line,'  script='+repr(str(p)))
os.environ['GEORGIA_DOORLOG_EVIDENCE']=str(D/'browser');os.environ['GEORGIA_PARCEL_BROWSER']='true'
sys.argv=[str(R/'scripts/pilot/test-door-log-browser.py'),'mobile']
exec(compile(harness,sys.argv[0],'exec'),{'__name__':'__main__','__file__':sys.argv[0]})
