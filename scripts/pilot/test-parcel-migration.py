#!/usr/bin/python3
"""Exercise additive migration TWICE on old schema plus saved synthetic visits."""
import pathlib, tempfile, os, pwd, subprocess, shutil, json
os.umask(0o077)
R=pathlib.Path(__file__).resolve().parents[2]; B=pathlib.Path(os.environ['PULSIA_PARCEL_BASELINE_REPO']).resolve()
E=pathlib.Path(os.environ['GEORGIA_EVIDENCE_DIR']); E.mkdir(parents=True,exist_ok=True)
root=pathlib.Path(tempfile.mkdtemp(prefix='pulsia-ga-parcel-migrate-',dir='/tmp'));pg='/usr/lib/postgresql/16/bin';u=pwd.getpwnam('postgres');os.chown(root,u.pw_uid,u.pw_gid)
socket=root/'socket';socket.mkdir();os.chown(socket,u.pw_uid,u.pw_gid)
env=os.environ|{'NODE_ENV':'test','LOG_LEVEL':'silent','DATABASE_URL':f'postgresql://postgres@localhost/pulsia_ga_disposable?host={socket}&port=25439','SESSION_SECRET':'disposable-parcel-migration-secret','PULSIA_PILOT_WRITE_PAUSE_FILE':str(root/'WRITE-PAUSED'),'PULSIA_PILOT_UPLOAD_DIR':str(root/'uploads'),'GEORGIA_EVIDENCE_DIR':str(E)}
started=False
args=['psql','-h',str(socket),'-p','25439','-U','postgres','-d','pulsia_ga_disposable','-X','-qAt','-v','ON_ERROR_STOP=1']
def query(sql):return subprocess.run(args+['-c',sql],capture_output=True,text=True,check=True).stdout.strip()
def snapshot():
 result={}
 for table in query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'parcel_cache' ORDER BY tablename").splitlines():
  assert table.replace('_','').isalpha()
  expression="to_jsonb(t) - 'parcel_prefill' - 'no_advertising_mail'" if table=='home_visits' else "to_jsonb(t) - 'parcel_identity'" if table=='homes' else 'to_jsonb(t)'
  result[table]=json.loads(query(f"SELECT json_build_object('count',count(*),'digest',md5(coalesce(string_agg(j,',' ORDER BY j),''))) FROM (SELECT ({expression})::text j FROM {table} t) x"))
 return result
try:
 with (E/'MIGRATION.log').open('w') as log:
  def run(args,**kw):return subprocess.run(args,stdout=log,stderr=log,check=True,**kw)
  run(['/usr/sbin/runuser','-u','postgres','--',pg+'/initdb','-D',str(root/'data'),'--auth=trust','--no-locale'])
  run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-l',str(root/'server.log'),'-o',f"-k {socket} -p 25439 -h ''",'start']);started=True
  run(['createdb','-h',str(socket),'-p','25439','-U','postgres','pulsia_ga_disposable'])
  run(['pnpm','--filter','@workspace/db','exec','drizzle-kit','push','--force'],cwd=B,env=env)
  run(['pnpm','--filter','@workspace/api-server','exec','tsx','--test','tests/georgia-capture.test.ts'],cwd=B,env=env,timeout=180)
  before=snapshot();assert before['home_visits']['count']>0 and before['homes']['count']>0
  for _ in range(2):run(args+['-f',str(R/'scripts/migrations/2026-10-08-parcel-prefill.sql')])
  after=snapshot();assert after==before,'Existing data changed during migration'
  assert query('SELECT count(*) FROM parcel_cache')=='0'
  assert query('SELECT count(*) FROM home_visits WHERE parcel_prefill IS NOT NULL OR no_advertising_mail')=='0'
  assert query('SELECT count(*) FROM homes WHERE parcel_identity IS NOT NULL')=='0'
  constraints=query("SELECT conname FROM pg_constraint WHERE conname IN ('home_visits_parcel_no_mail','parcel_cache_no_advertising_mail','parcel_cache_county_source') ORDER BY conname").splitlines();assert len(constraints)==3
  proof={'status':'PASS','checks':['Additive migration applies on previous Georgia schema','Second application is idempotent','All prior row counts and column-excluded digests identical','No owner/address backfill','No county mirroring','Restriction and county/source constraints installed'],'baselineCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=B,text=True).strip(),'before':before,'after':after,'scope':'Disposable PostgreSQL; prior schema plus synthetic persisted Georgia capture fixtures. No live pilot data accessed.'}
  (E/'MIGRATION-RESULT.json').write_text(json.dumps(proof,indent=2));print(json.dumps({'status':'PASS','checks':proof['checks'],'baselineVisits':before['home_visits']['count'],'baselineHomes':before['homes']['count']}))
finally:
 if started:subprocess.run(['/usr/sbin/runuser','-u','postgres','--',pg+'/pg_ctl','-D',str(root/'data'),'-m','fast','stop'],capture_output=True,check=True)
 shutil.rmtree(root)
