#!/usr/bin/python3
"""Built mobile UI + compiled API on disposable DB; county responses are fixtures."""
import json, os, pathlib, subprocess, sys
os.umask(0o077)
R = pathlib.Path(__file__).resolve().parents[2]
D = pathlib.Path(os.environ['GEORGIA_OWNER_LINES_EVIDENCE'])
D.mkdir(mode=0o700, parents=True, exist_ok=True)
# The diagnosis contains a read-only source snapshot; no production credentials.
source = json.loads(pathlib.Path(os.environ['GEORGIA_OWNER_LINES_SOURCE']).read_text())
assert source['requestedAddress'] == '216 lakepointe dr, savannah, GA 31407'
assert len(source['records']) == 1
record = source['records'][0]
assert record['owner_raw'] == 'ZHANG YONG' and record['owner2_raw'] == 'LIU JUAN*'
helper = D / 'owner-helper.mjs'
subprocess.run(['pnpm', '--filter', '@workspace/api-server', 'exec', 'node', '-e',
    'require("esbuild").buildSync('+json.dumps({'entryPoints':[str(R/'lib/parcel-owner.ts')], 'bundle':True, 'platform':'node', 'format':'esm', 'outfile':str(helper)})+')'], cwd=R, check=True)
s = (R / 'scripts/pilot/test-field-cleanup-browser.mjs').read_text()
s = 'import {parseOwner} from '+json.dumps(str(helper))+';\n' + s
s = s.replace('let campaignId,', 'let nameMode = "separate";\nlet campaignId,')
s = s.replace('ownerRaw: "",', 'ownerRaw: nameMode === "separate" ? '+json.dumps(record['owner_raw'])+' : nameMode === "fragment" ? "SOUTH P" : nameMode === "ambiguous" ? "SMITH JOHN ROBERT" : "HOMES FOR ALL LLC",\n    owner2Raw: nameMode === "separate" ? '+json.dumps(record['owner2_raw'])+' : nameMode === "fragment" ? "OINT* " : "",')
s = s.replace('    situsAddress: `${123 + i} FICTIONAL ROOF LN`,', '    situsAddress: nameMode === "separate" ? '+json.dumps(record['situs_address'])+' : `${123 + i} FICTIONAL ROOF LN`,')
s = s.replace('    addressNumber: String(123 + i),', '    addressNumber: nameMode === "separate" ? "216" : String(123 + i),')
s = s.replace('    completeAddress: `${123 + i} FICTIONAL ROOF LN, Atlanta, GA 30303`,', '    completeAddress: nameMode === "separate" ? '+json.dumps(record['source_address'])+' : `${123 + i} FICTIONAL ROOF LN, Atlanta, GA 30303`,')
s = s.replace('  const { geometry, ...snapshot } = p,', '''  // Explicitly mocked county response; run the actual shared interpretation.
  // Persistent legacy-cache reinterpretation is exercised by separate unit tests.
  const owner = parseOwner(p.ownerRaw, p.owner2Raw);
  Object.assign(p, {ownerDisplay:owner.display,ownerAmbiguous:owner.ambiguous,isEntity:owner.isEntity});
  const { geometry, ...snapshot } = p,''')
start = s.index('  const ctx2 = await browser.newContext({', s.index('try {\n  await page.goto(access.ownerInviteUrl);'))
s = s[:start] + r'''
  lookupMode = 'chatham';
  await page.goto(base + '/my-zone?campaignId=' + campaignId);
  await mapReady(); await settled();
  const build = await page.locator('[data-field-build]').getAttribute('data-field-build');
  const first = page.getByPlaceholder('First name',{exact:true});
  const last = page.getByPlaceholder('Last name',{exact:true});
  async function caseTap() {
    const lat=33.75125+index*.0002, lng=-84.39128+index*.0002;
    await page.evaluate(({lat,lng})=>document.querySelector('.maplibregl-map').__rbMap.jumpTo({center:[lng,lat],zoom:18}),{lat,lng});
    await settled(18); await tap(lat,lng);
  }
  for (const chosen of [process.env.GEORGIA_OWNER_LINES_PERSON]) {
    nameMode='separate'; index++;
    await caseTap();
    await page.locator('[data-provisional-pin]').waitFor(); await logger();
    const zhang = page.getByRole('button',{name:'I spoke with Yong Zhang — use name',exact:true});
    const liu = page.getByRole('button',{name:'I spoke with Juan Liu — use name',exact:true});
    check(chosen+': name filling section remains visible',await page.getByLabel('Name filling',{exact:true}).isVisible());
    check(chosen+': both separate-source owner choices are visible',await zhang.isVisible() && await liu.isVisible());
    check(chosen+': exact source address is retained',await page.getByPlaceholder('123 Main St, City, GA 30303',{exact:true}).inputValue()==='216 LAKEPOINTE DR, SAVANNAH, GA 31407');
    check(chosen+': copying stays blocked until home confirmation',await zhang.isDisabled() && await liu.isDisabled());
    await page.getByRole('button',{name:'Confirm',exact:true}).click();
    await (chosen==='Yong' ? zhang : liu).click();
    const surname=chosen==='Yong'?'Zhang':'Liu';
    check(chosen+': chosen recorded person fills first and last correctly',await first.inputValue()===chosen && await last.inputValue()===surname);
    check(chosen+': another option cannot overwrite entered name',await (chosen==='Yong'?liu:zhang).isDisabled());
    await first.fill(chosen+'-Edited');
    await close(); await logger();
    check(chosen+': copied name and edits survive close/reopen',await first.inputValue()===chosen+'-Edited' && await last.inputValue()===surname);
    await first.fill(chosen);
    await page.getByRole('button',{name:'Callback',exact:true}).click();
    await page.getByRole('button',{name:'Log Visit',exact:true}).click();
    await page.getByRole('dialog',{name:'Log Visit',exact:true}).waitFor({state:'hidden'});
    const visits=await api('/visits?campaignId='+campaignId);
    const details=await Promise.all(visits.map(v=>api('/visits/'+v.id)));
    const detail=details.find(d=>d.parcelPrefill?.ownerContact?.originalFirstName===chosen);
    check(chosen+': real compiled API saves explicitly chosen source name',detail?.parcelPrefill?.ownerContact?.originalLastName===surname && detail.parcelPrefill.ownerContact.confirmedAtDoor);
    check(chosen+': literal county source lines survive save',detail.parcelPrefill.ownerRaw==='ZHANG YONG' && detail.parcelPrefill.owner2Raw==='LIU JUAN*');
    check(chosen+': source and edited-name restrictions survive save',detail.parcelPrefill.ownerContact.restrictions.noAdvertisingMail && detail.noAdvertisingMail);
    check(chosen+': ordinary resident contact column remains empty',db(`SELECT coalesce(contact_name,'') FROM home_visits WHERE id=${detail.id}`)==='');
  }
  for (const mode of ['fragment','ambiguous','entity']) {
    nameMode=mode; index++;
    await caseTap();
    await page.locator('[data-provisional-pin]').waitFor(); await logger();
    check(mode+': unsafe source offers no inferred owner-copy shortcut',(await page.getByRole('button',{name:/I spoke with .* — use name/}).count())===0);
    check(mode+': independent resident name entry remains available',await first.isVisible() && await last.isVisible());
    await close(); await discard();
  }
  check('No browser exceptions',errors.length===0);
  await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'PASS',buildId:build,checks,errors,
    scope:'Local built mobile UI and actual compiled API on disposable PostgreSQL. Cached county strings from read-only Lakepointe diagnosis; fictional IDs/geometry and mocked lookup responses. Zero live visits or edits.'},null,2));
}catch(error){
  await page.screenshot({path:out+'/FAIL.png'}).catch(()=>{});
  await fs.writeFile(out+'/RESULT.json',JSON.stringify({status:'FAIL',checks,errors,errorType:error.name,error:String(error.message),dialogText:await page.getByRole('dialog',{name:'Log Visit',exact:true}).innerText().catch(()=>null)},null,2));
  throw error;
}finally{await browser.close();}
'''
p = D / 'name-owner-lines-browser.mjs'
p.write_text(s)
harness = (R/'scripts/pilot/test-door-log-browser.py').read_text()
line = next(l for l in harness.splitlines() if l.lstrip().startswith("script='test-field-cleanup-browser.mjs'"))
harness = harness.replace(line, '  script='+repr(str(p)))
os.environ['GEORGIA_DOORLOG_EVIDENCE'] = str(D/'browser')
os.environ['GEORGIA_PARCEL_BROWSER'] = 'true'
for person in ['Yong', 'Juan']:
    # Each choice gets the same exact source address in a fresh disposable DB.
    # Do not invent two different parcel identities/roofs for one real address.
    os.environ['GEORGIA_OWNER_LINES_PERSON'] = person
    sys.argv = [str(R/'scripts/pilot/test-door-log-browser.py'), 'mobile-'+person.lower()]
    exec(compile(harness, sys.argv[0], 'exec'), {'__name__':'__main__', '__file__':sys.argv[0]})
