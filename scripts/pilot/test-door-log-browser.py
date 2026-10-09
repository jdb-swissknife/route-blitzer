#!/usr/bin/python3
"""Built-UI test on a disposable DB; never authenticates on or writes to HRN."""
import pathlib,tempfile,os,pwd,subprocess,shutil,json,urllib.request,time,sys
os.umask(0o077)
R=pathlib.Path(__file__).resolve().parents[2];D=pathlib.Path(__file__).parent
E=pathlib.Path(os.environ['GEORGIA_DOORLOG_EVIDENCE'])/sys.argv[1];E.mkdir(mode=0o700,parents=True,exist_ok=True)
root=pathlib.Path(tempfile.mkdtemp(prefix='pulsia-ga-doorlog-',dir='/tmp'));pg='/usr/lib/postgresql/16/bin';user=pwd.getpwnam('postgres');os.chown(root,user.pw_uid,user.pw_gid)
socket=root/'socket';socket.mkdir();os.chown(socket,user.pw_uid,user.pw_gid)
env=os.environ|{'NODE_ENV':'test','LOG_LEVEL':'silent','DATABASE_URL':f'postgresql://postgres@localhost/pulsia_ga_disposable?host={socket}&port=25439','SESSION_SECRET':'disposable-doorlog-session-not-live','PULSIA_GEORGIA_PILOT':'true','PULSIA_PILOT_ORIGIN':'https://pulsia-georgia.trustmvs.com','PULSIA_PILOT_UPLOAD_DIR':str(root/'uploads'),'PULSIA_PILOT_WRITE_PAUSE_FILE':str(root/'WRITE-PAUSED'),'GEORGIA_EVIDENCE_DIR':str(E),'HOST':'127.0.0.1','PORT':'18449','DOORLOG_TEST_STAGE':sys.argv[1]}
started=False;server=None
if os.environ.get('GEORGIA_PARCEL_BROWSER') == 'true':
 env.update({'PULSIA_PARCEL_PREFILL':'true','PULSIA_PARCEL_CHATHAM_PILOT':'true','PULSIA_PARCEL_CHATHAM_TESTER_IDS':'1','PULSIA_PARCEL_LIBERTY_PILOT':'true','PULSIA_PARCEL_LIBERTY_TESTER_IDS':'1'})
try:
 with (E/'database.log').open('w') as log:
  subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/initdb','-D',str(root/'data'),'--auth=trust','--no-locale'],stdout=log,stderr=log,check=True)
  subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-l',str(root/'server.log'),'-o',f"-k {socket} -p 25439 -h ''",'start'],stdout=log,stderr=log,check=True);started=True
  subprocess.run(['createdb','-h',str(socket),'-p','25439','-U','postgres','pulsia_ga_disposable'],stdout=log,stderr=log,check=True)
  subprocess.run(['pnpm','--filter','@workspace/db','exec','drizzle-kit','push','--force'],cwd=R,env=env,stdout=log,stderr=log,check=True)
  subprocess.run(['pnpm','--filter','@workspace/api-server','exec','tsx','tests/georgia-bootstrap-browser-fixture.ts'],cwd=R,env=env,stdout=log,stderr=log,check=True)
 (root/'WRITE-PAUSED').write_text('Disposable UI test only')
 (root/'SETUP-WINDOW.json').write_text(json.dumps({'scope':'Georgia account and campaign setup only','startsAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime(time.time()-1)),'expiresAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime(time.time()+3600))}))
 with (E/'service.log').open('w') as log:
  server=subprocess.Popen(['node',str(R/'artifacts/api-server/dist/pilot-index.mjs')],env=env,cwd=R,stdout=log,stderr=log)
  deadline=time.monotonic()+20
  while True:
   try:
    with urllib.request.urlopen('http://127.0.0.1:18449/api/healthz',timeout=1) as r:assert r.status==200
    break
   except Exception:
    assert server.poll() is None and time.monotonic()<deadline,'Disposable service not ready'
    time.sleep(.2)
  script='test-field-cleanup-browser.mjs' if os.environ.get('GEORGIA_FIELD_CLEANUP_BROWSER') == 'true' else ('test-roof-navigation-browser.mjs' if os.environ.get('GEORGIA_ROOF_BROWSER') == 'true' else ('test-gps-origin-browser.mjs' if os.environ.get('GEORGIA_GPS_BROWSER') == 'true' else ('test-scheduling-browser.mjs' if os.environ.get('GEORGIA_SCHEDULING_BROWSER') == 'true' else ('test-parcel-live-egress.mjs' if os.environ.get('GEORGIA_PARCEL_LIVE_EGRESS') == 'true' else ('test-parcel-browser.mjs' if os.environ.get('GEORGIA_PARCEL_BROWSER') == 'true' else 'test-door-log-browser.mjs')))))
  subprocess.run(['node',str(D/script)],env=env,cwd=R,check=True,timeout=240)
 print((E/'RESULT.json').read_text())
finally:
 if server:server.terminate();server.wait(timeout=15)
 if started:subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-m','fast','stop'],capture_output=True,check=True)
 shutil.rmtree(root)
 (E/'.browser-access.json').unlink(missing_ok=True)
