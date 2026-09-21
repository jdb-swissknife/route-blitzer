#!/usr/bin/env python3
"""Reusable, fresh Unix-socket-only PostgreSQL verification. No existing DB access."""
import argparse,pathlib,tempfile,os,pwd,subprocess,shutil,json
p=argparse.ArgumentParser();p.add_argument('--evidence',required=True);a=p.parse_args();E=pathlib.Path(a.evidence).resolve();E.mkdir(parents=True,exist_ok=True,mode=0o700)
R=pathlib.Path(__file__).resolve().parents[2];pg='/usr/lib/postgresql/16/bin';assert os.geteuid()==0
root=pathlib.Path(tempfile.mkdtemp(prefix='pulsia-ga-verification-',dir='/tmp'));user=pwd.getpwnam('postgres');os.chown(root,user.pw_uid,user.pw_gid)
socket=root/'socket';socket.mkdir();os.chown(socket,user.pw_uid,user.pw_gid)
env={'HOME':'/root','PATH':'/usr/local/bin:/usr/bin:/bin','NODE_ENV':'test','LOG_LEVEL':'silent','DATABASE_URL':f'postgresql://postgres@localhost/pulsia_ga_disposable?host={socket}&port=25439','SESSION_SECRET':'disposable-verification-only-20260919','PULSIA_PILOT_WRITE_PAUSE_FILE':str(root/'WRITE-PAUSED'),'GEORGIA_EVIDENCE_DIR':str(E)}
started=False
env['RETRY_BROWSER_VERIFY']='true'
try:
 with (E/'database.log').open('w') as log:
  subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/initdb','-D',str(root/'data'),'--auth=trust','--no-locale'],stdout=log,stderr=log,check=True,timeout=30)
  subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-l',str(root/'server.log'),'-o',f"-k {socket} -p 25439 -h ''",'start'],stdout=log,stderr=log,check=True,timeout=30);started=True
  subprocess.run(['createdb','-h',str(socket),'-p','25439','-U','postgres','pulsia_ga_disposable'],stdout=log,stderr=log,check=True)
  subprocess.run(['pnpm','--filter','@workspace/db','exec','drizzle-kit','push','--force'],cwd=R,env=env,stdout=log,stderr=log,check=True,timeout=60)
  # Exercise the additive migration from an old schema, then repeat it safely.
  subprocess.run(['psql',env['DATABASE_URL'],'-v','ON_ERROR_STOP=1','-c','ALTER TABLE home_visits DROP COLUMN request_fingerprint'],stdout=log,stderr=log,check=True)
  for _ in range(2):
   subprocess.run(['psql',env['DATABASE_URL'],'-v','ON_ERROR_STOP=1','-f',str(R/'scripts/migrations/2026-09-21-visit-request-fingerprint.sql')],stdout=log,stderr=log,check=True)
 with (E/'tests.log').open('w') as log:
  subprocess.run(['pnpm','--filter','@workspace/api-server','exec','tsx','--test','tests/georgia-bootstrap.test.ts'],cwd=R,env=env,stdout=log,stderr=log,check=True,timeout=90)
  subprocess.run(['pnpm','--filter','@workspace/api-server','exec','tsx','--test','tests/georgia-capture.test.ts','tests/visit-retry.test.ts','../../tests/georgia-gps.test.ts','../../tests/assigned-zone-navigation.test.ts','tests/connected-staging.test.ts','tests/connected-egress.test.ts','tests/campaign-product-policy.test.ts'],cwd=R,env=env,stdout=log,stderr=log,check=True,timeout=180)
 result={'status':'PASS','scope':'Fresh disposable local PostgreSQL only; no preserved staging mutation','api':json.loads((E/'API-RESULT.json').read_text()),'bootstrap':json.loads((E/'BOOTSTRAP-RESULT.json').read_text())};(E/'RESULT.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
finally:
 if started:subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-m','fast','stop'],capture_output=True,timeout=30,check=True)
 shutil.rmtree(root)
