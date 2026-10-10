#!/usr/bin/python3
"""Fresh disposable PostgreSQL per suite. Does not connect to HRN or live DB."""
import pathlib, tempfile, os, pwd, subprocess, shutil, json
os.umask(0o077)
R=pathlib.Path(__file__).resolve().parents[2]
E=pathlib.Path(os.environ['GEORGIA_EVIDENCE_DIR']);E.mkdir(parents=True,exist_ok=True)
root=pathlib.Path(tempfile.mkdtemp(prefix='pulsia-ga-parcel-',dir='/tmp'));pg='/usr/lib/postgresql/16/bin';u=pwd.getpwnam('postgres');os.chown(root,u.pw_uid,u.pw_gid)
socket=root/'socket';socket.mkdir();os.chown(socket,u.pw_uid,u.pw_gid)
env=os.environ|{'NODE_ENV':'test','LOG_LEVEL':'silent','DATABASE_URL':f'postgresql://postgres@localhost/pulsia_ga_disposable?host={socket}&port=25439','SESSION_SECRET':'disposable-parcel-session-secret-not-live','PULSIA_PILOT_WRITE_PAUSE_FILE':str(root/'WRITE-PAUSED'),'PULSIA_PILOT_UPLOAD_DIR':str(root/'uploads'),'GEORGIA_EVIDENCE_DIR':str(E)}
started=False
try:
 with (E/'database.log').open('w') as log:
  subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/initdb','-D',str(root/'data'),'--auth=trust','--no-locale'],stdout=log,stderr=log,check=True)
  subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-l',str(root/'server.log'),'-o',f"-k {socket} -p 25439 -h ''",'start'],stdout=log,stderr=log,check=True);started=True
  for test in ['georgia-capture.test.ts','georgia-bootstrap.test.ts','parcel-prefill-api.test.ts']:
   subprocess.run(['createdb','-h',str(socket),'-p','25439','-U','postgres','pulsia_ga_disposable'],stdout=log,stderr=log,check=True)
   subprocess.run(['pnpm','--filter','@workspace/db','exec','drizzle-kit','push','--force'],cwd=R,env=env,stdout=log,stderr=log,check=True)
   for p in ['WRITE-PAUSED','SETUP-WINDOW.json','PREFLIGHT-WINDOW.json']:(root/p).unlink(missing_ok=True)
   result=subprocess.run(['pnpm','--filter','@workspace/api-server','exec','tsx','--test','tests/'+test],cwd=R,env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180)
   (E/(test+'.log')).write_text(result.stdout);print(result.stdout);result.check_returncode()
   subprocess.run(['dropdb','-h',str(socket),'-p','25439','-U','postgres','pulsia_ga_disposable'],stdout=log,stderr=log,check=True)
 (E/'REGRESSION-RESULT.json').write_text(json.dumps({'status':'PASS','suites':['georgia-capture.test.ts','georgia-bootstrap.test.ts','parcel-prefill-api.test.ts'],'scope':'Three newly created disposable databases; zero live pilot connections'},indent=2))
finally:
 if started:subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-m','fast','stop'],capture_output=True,check=True)
 shutil.rmtree(root)
