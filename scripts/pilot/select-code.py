#!/usr/bin/env python3
"""Select immutable pilot code only. Does not connect to or restore a database.
After selection the operator restarts ONLY the separate pilot service.
"""
import argparse,hashlib,json,os,pathlib,re
p=argparse.ArgumentParser();p.add_argument('--root',required=True);p.add_argument('--release',required=True);p.add_argument('--expected-current',required=True);p.add_argument('--fixture',action='store_true');a=p.parse_args()
root=pathlib.Path(a.root)
if a.fixture:assert root==pathlib.Path('/tmp/pulsia-ga-fixture-20260919/releases')
else:
 assert root==pathlib.Path('/opt/pulsia-georgia/releases')
 approval=json.loads(pathlib.Path('/etc/pulsia-georgia/APPROVED.json').read_text());assert approval.get('approved') is True and approval.get('scope')=='Georgia real-data Field pilot'
assert re.fullmatch(r'[a-zA-Z0-9_-]+',a.release)
current=root/'current';assert current.is_symlink() and current.resolve().name==a.expected_current,'Current release drift: no change made'
target=root/a.release;manifest=json.loads((target/'RELEASE-MANIFEST.json').read_text())
for name,digest in manifest['files'].items():
 f=target/name;assert f.resolve().is_relative_to(target.resolve()) and not f.is_symlink() and hashlib.sha256(f.read_bytes()).hexdigest()==digest
next_link=root/'.next';assert not next_link.exists() and not next_link.is_symlink();next_link.symlink_to(target);os.replace(next_link,current)
assert current.resolve()==target.resolve()
print(json.dumps({'status':'PASS','selected':a.release,'previous':a.expected_current,'databaseActions':0,'restartRequired':'pulsia-georgia-field only'}))
