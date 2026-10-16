#!/usr/bin/python3
"""Approved pilot encrypted backup transport. Never retrieves plaintext customer data."""
import pathlib,sys,json,subprocess,base64,hashlib,os,datetime,fcntl

def verify_private_metadata(meta, remote_config):
 """Fail closed: require My Drive ownership AND an explicit owner-only ACL."""
 assert remote_config.get('type')=='drive' and not remote_config.get('team_drive'), 'Expected owned My Drive, not Shared Drive'
 assert not meta.get('IsDir',True) and meta.get('ID'), 'Expected exact ciphertext file'
 md=meta.get('Metadata',{})
 assert md.get('owner')=='jb@trustmvs.com', 'Backup owner mismatch'
 assert 'permissions' in md, 'Permissions metadata missing'
 permissions=json.loads(md['permissions'])
 # This installed rclone returns the owner ACL. Reject empty/omitted ACLs rather
 # than assume privacy from ownership or Shared Drive inherited-permission elision.
 assert isinstance(permissions,list) and permissions, 'Explicit ACL required'
 assert all(p.get('type')=='user' and p.get('role')=='owner' and p.get('emailAddress')=='jb@trustmvs.com' and not p.get('deleted',False) for p in permissions), 'Backup is not owner-only'
 return True

os.umask(0o077)
sys.path.insert(0,'/root/business/planning/pulsia-hrn-production-cutover-2026-09-11/homerunnetwork-pivot/html-01/ops');import transport as t
E=pathlib.Path('/root/business/operations/pulsia-georgia');E.mkdir(parents=True,exist_ok=True,mode=0o700)
lock=(E/'backup.lock').open('w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
code="import subprocess,json,pathlib;assert json.loads(pathlib.Path('/etc/pulsia-georgia/APPROVED.json').read_text())['approved'] is True;r=subprocess.run(['/usr/bin/python3','-I','-B','/opt/pulsia-georgia/ops/snapshot.py'],capture_output=True,text=True,timeout=150);assert r.returncode==0, 'Pilot encryption failed';print(r.stdout)"
r=json.loads(t.remote(code,timeout=165));assert r['status']=='ENCRYPTED_PENDING_OFFHOST' and r['file']=='/var/lib/pulsia-georgia/encrypted-backups/'+r['snapshot']+'.tar.gpg'
local=E/(r['snapshot']+'.tar.gpg');assert not local.exists()
with local.open('xb') as f:
 for offset in range(0,r['bytes'],48*1024):
  payload=t.remote('import pathlib,base64;p=pathlib.Path('+repr(r['file'])+');f=p.open("rb");f.seek('+str(offset)+');print(base64.b64encode(f.read(49152)).decode())',timeout=60);f.write(base64.b64decode(payload.strip(),validate=True))
assert local.stat().st_size==r['bytes'] and hashlib.sha256(local.read_bytes()).hexdigest()==r['sha256']
script='''set -eu
source /root/.config/rclone-backup.env
[ "${RCLONE_REMOTE%:}" = "gdrive_jb_trustmvs" ]
target="${RCLONE_REMOTE%:}:${RCLONE_BACKUP_ROOT}/Pulsia Georgia Pilot/Live encrypted backups"
rclone copyto --immutable "$LOCAL" "$target/$NAME"
rclone lsjson -M --drive-metadata-permissions read --stat "$target/$NAME" > "$META"
rclone copyto "$target/$NAME" "$DOWNLOAD"
rclone delete --min-age 336h --include '*.tar.gpg' "$target"
backup-health > "$HEALTH"
'''
metadata=local.with_suffix('.metadata.json');download=local.with_suffix('.readback.gpg');health=E/'backup-health.txt'
result=subprocess.run(['bash','-c',script],env=os.environ|{'LOCAL':str(local),'NAME':local.name,'META':str(metadata),'DOWNLOAD':str(download),'HEALTH':str(health)},capture_output=True,text=True,timeout=150)
assert result.returncode==0,'Off-host backup failed; receipt not advanced'
meta=json.loads(metadata.read_text())
config=json.loads(subprocess.check_output(['rclone','config','dump'],text=True))
verify_private_metadata(meta,config['gdrive_jb_trustmvs'])
del config
assert hashlib.sha256(download.read_bytes()).hexdigest()==r['sha256'] and 'OVERALL: PASS' in health.read_text()
receipt={'status':'PASS','observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'snapshot':r['snapshot'],'sha256':r['sha256'],'owner':'jb@trustmvs.com','remote':'gdrive_jb_trustmvs','bytes':r['bytes'],'audioFiles':r['audioFiles'],'downloadVerified':True,'ownerOnly':True,'driveFileId':meta['ID'],'privacyVerifier':'rclone-native-explicit-owner-only-acl-v1'}
(E/'backup-receipt.json').write_text(json.dumps(receipt,indent=2));assert json.loads((E/'backup-receipt.json').read_text())==receipt
remote='DATA='+repr(receipt)+'\nimport pathlib,json;p=pathlib.Path("/etc/pulsia-georgia/backup-receipt.json");p.write_text(json.dumps(DATA));p.chmod(0o600);print(p.read_text())'
assert json.loads(t.remote(remote))==receipt
prune="import pathlib,time,re;root=pathlib.Path('/var/lib/pulsia-georgia/encrypted-backups');removed=0\nfor p in root.iterdir():\n if p.is_file() and not p.is_symlink() and re.fullmatch(r'[0-9]{8}T[0-9]{6}Z[.]tar[.]gpg',p.name) and p.stat().st_mtime<time.time()-14*86400:p.unlink();removed+=1\nprint(removed)"
int(t.remote(prune).strip())
# Keep only encrypted local copies. The scheduled monitor checks this receipt.
download.unlink()
cutoff=datetime.datetime.now(datetime.timezone.utc).timestamp()-14*86400
for p in E.glob('*.tar.gpg'):
 if p.stat().st_mtime<cutoff:p.unlink()
print(json.dumps(receipt))
