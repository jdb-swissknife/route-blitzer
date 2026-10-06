#!/usr/bin/python3
"""Root-only bounded setup/preflight windows. Never removes WRITE-PAUSED.
Run on the approved HRN host, not the operations/build host.
"""
import argparse,pathlib,os,json,pwd,datetime,hashlib,subprocess

def publish_window(target, data, app_gid):
 """Publish root-controlled, app-readable metadata independently of umask."""
 assert os.geteuid()==0
 temp=target.with_suffix('.pending')
 fd=os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
 with os.fdopen(fd,'w') as f:
  json.dump(data,f);f.flush();os.fsync(f.fileno())
  os.fchown(f.fileno(),0,app_gid)
  os.fchmod(f.fileno(),0o640)
 os.replace(temp,target)
 st=target.stat()
 assert st.st_uid==0 and st.st_gid==app_gid and st.st_mode&0o777==0o640
 assert json.loads(target.read_text())==data

p=argparse.ArgumentParser();p.add_argument('action',choices=['status','setup','preflight','close']);p.add_argument('--minutes',type=int);p.add_argument('--user-id',type=int,action='append',default=[]);a=p.parse_args()
assert os.geteuid()==0
C=pathlib.Path('/etc/pulsia-georgia');O=pathlib.Path('/opt/pulsia-georgia');S=pathlib.Path('/var/lib/pulsia-georgia')
approval=json.loads((C/'APPROVED.json').read_text());assert approval['approved'] and approval['scope']=='Georgia real-data Field pilot' and approval['computerId']=='16febc14-a26c-420a-93f8-c6fd9261ca21'
assert approval['ownerAuthorizationSha256']==hashlib.sha256((C/'OWNER-AUTHORIZATION.txt').read_bytes()).hexdigest()
assert O.is_dir() and S.joinpath('socket').is_dir() and (C/'WRITE-PAUSED').is_file(),'This command never enables normal capture'
paths={'setup':C/'SETUP-WINDOW.json','preflight':C/'PREFLIGHT-WINDOW.json'}
now=datetime.datetime.now(datetime.timezone.utc)
if a.action=='close':
 for target in paths.values():target.unlink(missing_ok=True)
elif a.action in paths:
 limit=72*60 if a.action=='setup' else 30
 assert a.minutes and 1<=a.minutes<=limit
 data={'scope':'Georgia account and campaign setup only' if a.action=='setup' else 'Georgia supervised device preflight only','startsAt':now.isoformat(),'expiresAt':(now+datetime.timedelta(minutes=a.minutes)).isoformat(),'ownerAuthorizationSha256':approval['ownerAuthorizationSha256']}
 if a.action=='preflight':
  ids=sorted(set(a.user_id));assert 1<=len(ids)<=4 and all(i>0 for i in ids)
  sql="SELECT coalesce(json_agg(x),'[]'::json) FROM (SELECT u.id,u.username,u.role FROM users u JOIN team_memberships m ON m.user_id=u.id JOIN teams t ON t.id=m.team_id JOIN blitz_campaigns c ON c.team_id=t.id JOIN blitz_campaign_members cm ON cm.blitz_campaign_id=c.id AND cm.team_membership_id=m.id WHERE u.password_hash IS NOT NULL AND u.must_reset=false AND u.deactivated_at IS NULL AND m.status='active' AND t.slug='georgia-field-pilot' AND c.status='active' AND c.settings->>'fieldCaptureMode'='georgia_gps_v1' AND cm.participation_status='selected' AND u.id IN ("+','.join(map(str,ids))+") ORDER BY u.id) x"
  r=subprocess.run(['/usr/sbin/runuser','-u','pulsia-ga-app','--','/usr/bin/psql','-h',str(S/'socket'),'-p','25439','-U','ga_app','-d','pulsia_ga_pilot','-X','-qAt','-v','ON_ERROR_STOP=1','-c',sql],capture_output=True,text=True,check=True)
  members=json.loads(r.stdout);assert [m['id'] for m in members]==ids and all({'name':m['username'],'role':m['role']} in approval['roster'] for m in members),'Selected, accepted, approved accounts required'
  data['userIds']=ids
 publish_window(paths[a.action],data,pwd.getpwnam('pulsia-ga-app').pw_gid)
result={'status':'PASS','observedAt':now.isoformat(),'writePaused':(C/'WRITE-PAUSED').exists(),'windows':{name:json.loads(f.read_text()) if f.exists() else None for name,f in paths.items()}}
print(json.dumps(result))
