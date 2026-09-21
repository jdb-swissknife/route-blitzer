#!/usr/bin/python3
"""Read-only HRN pilot state; reports initialization/acceptance without zero-DB assumptions."""
import pathlib,json,subprocess,hashlib,urllib.request,datetime,shutil
C=pathlib.Path('/etc/pulsia-georgia');O=pathlib.Path('/opt/pulsia-georgia');S=pathlib.Path('/var/lib/pulsia-georgia');R=(O/'releases/current').resolve();checks={}
m=json.loads((R/'RELEASE-MANIFEST.json').read_text());checks['immutableAppFiles']=all(hashlib.sha256((R/p).read_bytes()).hexdigest()==v for p,v in m['files'].items())
approval=json.loads((C/'APPROVED.json').read_text());checks['approval']=approval['approved'] is True
checks['uploadsPrivate']=S.joinpath('uploads').stat().st_mode&0o077==0;checks['environmentRestricted']=C.joinpath('environment.json').stat().st_mode&0o027==0
services=subprocess.run(['/usr/bin/supervisorctl','status','pulsia-georgia-postgres','pulsia-georgia-field','pulsia-georgia-ingress'],capture_output=True,text=True).stdout
checks['servicesRunning']=all(any(l.startswith(n+' ') and 'RUNNING' in l for l in services.splitlines()) for n in ['pulsia-georgia-postgres','pulsia-georgia-field','pulsia-georgia-ingress'])
args=['/usr/sbin/runuser','-u','pulsia-ga-app','--','/usr/bin/psql','-h',str(S/'socket'),'-p','25439','-U','ga_app','-X','-qAt','-v','ON_ERROR_STOP=1']
for label,db,sql in [('appSelect','pulsia_ga_pilot','SELECT 1'),('appDDLDenied','pulsia_ga_pilot','BEGIN; CREATE TABLE pilot_denial_probe(id int); ROLLBACK;'),('appOtherDatabaseDenied','postgres','SELECT 1')]:
 r=subprocess.run(args+['-d',db,'-c',sql],capture_output=True,text=True);checks[label]=r.returncode==0 if label=='appSelect' else r.returncode!=0
def query(sql):return subprocess.run(args+['-d','pulsia_ga_pilot','-c',sql],capture_output=True,text=True,check=True).stdout.strip()
tables={}
for table in query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines():
 assert table.replace('_','').isalpha()
 tables[table]=json.loads(query(f'''SELECT json_build_object('count',count(*),'digest',md5(COALESCE(string_agg(j,',' ORDER BY j),''))) FROM (SELECT row_to_json(t)::text j FROM "{table}" t) x'''))
counts={k:tables[t]['count'] for k,t in {'users':'users','workspaces':'workspaces','teams':'teams','memberships':'team_memberships','invites':'invites','products':'products','campaigns':'blitz_campaigns','selectedMembers':'blitz_campaign_members','homes':'homes','visits':'home_visits','appointments':'appointments','media':'media'}.items()}
roster=json.loads(query("SELECT coalesce(json_agg(x),'[]'::json) FROM (SELECT u.id,u.username AS name,u.role,(u.password_hash IS NOT NULL AND NOT u.must_reset) AS accepted,m.id AS membership_id,m.role AS membership_role,m.status AS membership_status,m.team_id FROM users u LEFT JOIN team_memberships m ON m.user_id=u.id ORDER BY u.id) x"))
checks['approvedIdentityRoles']=all({'name':u['name'],'role':u['role']} in approval['roster'] and u['membership_role']==('leader' if u['name']=='John Bird' else u['role']) and u['team_id']==1 for u in roster)
checks['canonicalInitialized']=counts['workspaces']==1 and counts['teams']==1 and counts['products']==2 and any(u['name']=='John Bird' for u in roster)
checks['solarActive']=query("SELECT count(*) FROM products WHERE code='solar' AND name='Solar' AND status='active'")=='1'
checks['hvacActive']=query("SELECT count(*) FROM products WHERE code='hvac' AND name='HVAC' AND status='active'")=='1'
with urllib.request.urlopen('http://127.0.0.1:18439/api/healthz') as r:checks['health']=r.status==200 and json.load(r)['status']=='ok'
sockets=subprocess.check_output(['ss','-lnt'],text=True);checks['loopbackOnly']='127.0.0.1:18439' in sockets and '0.0.0.0:18439' not in sockets
windows={name:json.loads((C/file).read_text()) if (C/file).exists() else None for name,file in [('setup','SETUP-WINDOW.json'),('preflight','PREFLIGHT-WINDOW.json')]}
result={'status':'PASS' if all(checks.values()) else 'FAIL','observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Operational/initialization invariants, not human-device readiness','checks':checks,'counts':counts,'roster':roster,'writePaused':(C/'WRITE-PAUSED').exists(),'windows':windows,'appCommit':m['commit'],'release':R.name,'tableStates':tables,'hostFreeBytes':shutil.disk_usage('/').free,'allFourAccepted':len(roster)==4 and all(u['accepted'] for u in roster)}
print(json.dumps(result));assert all(checks.values())
