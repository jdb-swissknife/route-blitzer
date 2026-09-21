import ast,copy,json,pathlib,datetime
p=pathlib.Path(__file__).with_name('backup-live.py')
tree=ast.parse(p.read_text());fn=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='verify_private_metadata')
ns={'json':json};exec(compile(ast.Module(body=[fn],type_ignores=[]),str(p),'exec'),ns);verify=ns[fn.name]
owner={'type':'user','role':'owner','emailAddress':'jb@trustmvs.com'}
base={'ID':'test-fixture','IsDir':False,'Metadata':{'owner':'jb@trustmvs.com','permissions':json.dumps([owner])}}
config={'type':'drive','team_drive':''};checks={}
checks['explicit-owner-only-accepted']=verify(base,config)
cases=[]
def case(name,mutate):
 m=copy.deepcopy(base);c=copy.deepcopy(config);mutate(m,c);cases.append((name,m,c))
case('missing-acl',lambda m,c:m['Metadata'].pop('permissions'))
case('empty-acl',lambda m,c:m['Metadata'].update(permissions='[]'))
case('malformed-acl',lambda m,c:m['Metadata'].update(permissions='bad'))
case('non-list-acl',lambda m,c:m['Metadata'].update(permissions='{}'))
case('wrong-owner',lambda m,c:m['Metadata'].update(owner='someone@example.com'))
case('shared-drive',lambda m,c:c.update(team_drive='shared-drive-fixture'))
case('wrong-backend',lambda m,c:c.update(type='local'))
case('folder',lambda m,c:m.update(IsDir=True))
case('missing-file-id',lambda m,c:m.pop('ID'))
for label,acl in [('public',{'type':'anyone','role':'reader'}),('domain',{'type':'domain','role':'reader','domain':'example.com'}),('other-user',{'type':'user','role':'reader','emailAddress':'someone@example.com'}),('owner-reader',dict(owner,role='reader')),('deleted-owner',dict(owner,deleted=True))]:
 case(label,lambda m,c,acl=acl:m['Metadata'].update(permissions=json.dumps([owner,acl])))
for name,m,c in cases:
 try:verify(m,c)
 except (AssertionError,ValueError,TypeError,AttributeError):checks[name+'-rejected']=True
 else:checks[name+'-rejected']=False
assert all(checks.values())
r={'status':'PASS','observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'checks':checks,'count':len(checks),'scope':'Synthetic verifier unit tests; not Drive evidence'}
print(json.dumps(r))
