#!/usr/bin/python3
"""Dedicated Georgia pilot launcher. No standing/production service mutation."""
import os,pathlib,json,hashlib,sys
C=pathlib.Path('/etc/pulsia-georgia');O=pathlib.Path('/opt/pulsia-georgia');S=pathlib.Path('/var/lib/pulsia-georgia')
a=json.loads((C/'APPROVED.json').read_text());assert a['approved'] is True and a['scope']=='Georgia real-data Field pilot'
assert hashlib.sha256((C/'OWNER-AUTHORIZATION.txt').read_bytes()).hexdigest()==a['ownerAuthorizationSha256']
mode=sys.argv[1]
if mode=='postgres':
 binary=O/'tools/postgresql16/usr/lib/postgresql/16/bin/postgres'
 os.execve(str(binary),[str(binary),'-D',str(S/'postgres')],{'HOME':str(S/'postgres'),'PATH':'/usr/bin:/bin','LC_ALL':'C'})
if mode=='ingress':
 binary=O/'tools/cloudflared';cfg=json.loads((C/'edge.json').read_text());assert hashlib.sha256(binary.read_bytes()).hexdigest()==cfg['binarySha256']
 os.execve(str(binary),[str(binary),'--no-autoupdate','tunnel','--config','/dev/null','--metrics','127.0.0.1:18441','run','--token-file',str(C/'ingress-token')],{'HOME':str(S/'ingress'),'PATH':'/usr/bin:/bin'})
assert mode=='field'
root=(O/'releases/current').resolve();assert root.parent==O/'releases'
m=json.loads((root/'RELEASE-MANIFEST.json').read_text())
for name,digest in m['files'].items():
 p=root/name;assert p.resolve().is_relative_to(root) and not p.is_symlink() and hashlib.sha256(p.read_bytes()).hexdigest()==digest
config=C/'environment.json';assert config.stat().st_uid==0 and not config.stat().st_mode&0o027
env=json.loads(config.read_text());assert env['PULSIA_GEORGIA_PILOT']=='true' and 'PULSIA_CONNECTED_CONFIG' not in env and env['PULSIA_PILOT_ORIGIN']=='https://pulsia-georgia.trustmvs.com'
os.chdir(S/'app');os.execve('/usr/local/bin/node',['node',str(root/'artifacts/api-server/dist/pilot-index.mjs')],env)
