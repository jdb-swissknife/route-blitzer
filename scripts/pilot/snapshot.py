#!/usr/bin/python3
"""Create a consistent encrypted DB+recording backup on the pilot host.
Only encrypted bytes leave this host; immutable media is copied after the DB dump.
"""
import pathlib,json,subprocess,datetime,hashlib,os,tempfile,tarfile,shutil,fcntl
C=pathlib.Path('/etc/pulsia-georgia');S=pathlib.Path('/var/lib/pulsia-georgia');O=pathlib.Path('/opt/pulsia-georgia')
assert os.geteuid()==0 and json.loads((C/'APPROVED.json').read_text())['approved'] is True
os.umask(0o077);backups=S/'encrypted-backups';backups.mkdir(exist_ok=True)
lock=(backups/'.lock').open('w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ');target=backups/(stamp+'.tar.gpg');assert not target.exists()
# Media is immutable and written before its DB row commits. Taking a DB snapshot
# first, then copying all immutable audio safely includes every referenced file.
# Concurrent uploads may add unreferenced files, never remove a referenced one.
root=pathlib.Path(tempfile.mkdtemp(prefix='snapshot-',dir=S));os.chmod(root,0o700)
try:
 dump=root/'database.dump'
 with dump.open('wb') as output:
  subprocess.run(['/usr/sbin/runuser','-u','pulsia-ga-pg','--',str(O/'tools/postgresql16/usr/lib/postgresql/16/bin/pg_dump'),'-h',str(S/'socket'),'-p','25439','-U','ga_owner','-d','pulsia_ga_pilot','-Fc','--no-owner','--no-acl'],stdout=output,stderr=subprocess.PIPE,check=True,timeout=90)
 shutil.copytree(S/'uploads',root/'audio')
 files={str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}
 (root/'manifest.json').write_text(json.dumps({'snapshot':stamp,'database':'pulsia_ga_pilot','files':files},sort_keys=True))
 archive=root/'snapshot.tar'
 with tarfile.open(archive,'w') as tf:
  for name in ['database.dump','audio','manifest.json']:tf.add(root/name,arcname=name)
 recipient=(C/'backup-recipient').read_text().strip()
 subprocess.run(['gpg','--homedir',str(C/'backup-gpg'),'--batch','--yes','--trust-model','always','--recipient',recipient,'--encrypt','--output',str(target),str(archive)],check=True,capture_output=True,timeout=120)
 result={'status':'ENCRYPTED_PENDING_OFFHOST','snapshot':stamp,'file':str(target),'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'audioFiles':sum(n.startswith('audio/') for n in files)}
 (backups/'LATEST.json').write_text(json.dumps(result));assert json.loads((backups/'LATEST.json').read_text())==result
 print(json.dumps(result))
finally:shutil.rmtree(root)
