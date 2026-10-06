#!/usr/bin/python3
"""Exercise the real writer function without importing its live CLI preamble."""
import ast,json,os,pathlib,pwd,shutil,subprocess,tempfile,unittest
from typing import Any
SOURCE=pathlib.Path(__file__).with_name('maintenance-window.py')
node=next(n for n in ast.parse(SOURCE.read_text()).body if isinstance(n,ast.FunctionDef) and n.name=='publish_window')
ns: dict[str, Any]={'os':os,'json':json};exec(compile(ast.Module(body=[node],type_ignores=[]),str(SOURCE),'exec'),ns)
publish_window=ns['publish_window']

@unittest.skipUnless(os.geteuid()==0,'Non-root group-read regression requires root operator')
class WindowPermissions(unittest.TestCase):
 def setUp(self):
  self.user=pwd.getpwnam('postgres');self.root=pathlib.Path(tempfile.mkdtemp(prefix='ga-window-permissions-'))
  os.chown(self.root,0,self.user.pw_gid);self.root.chmod(0o750)
  self.old_umask=os.umask(0o077)
 def tearDown(self):
  os.umask(self.old_umask);shutil.rmtree(self.root)
 def as_service(self,code):
  return subprocess.run(['/usr/sbin/runuser','-u',self.user.pw_name,'--','/usr/bin/python3','-I','-B','-c',code],capture_output=True,text=True)
 def test_setup_and_preflight_readable_not_writable_under_restrictive_umask(self):
  for name in ['SETUP-WINDOW.json','PREFLIGHT-WINDOW.json']:
   with self.subTest(name=name):
    p=self.root/name;data={'scope':'disposable permission regression','expiresAt':'2099-01-01T00:00:00Z'}
    publish_window(p,data,self.user.pw_gid)
    s=p.stat();self.assertEqual((s.st_uid,s.st_gid,s.st_mode&0o777),(0,self.user.pw_gid,0o640))
    r=self.as_service(f'import json,pathlib; assert json.loads(pathlib.Path({str(p)!r}).read_text())=={data!r}')
    self.assertEqual(r.returncode,0)
    r=self.as_service(f'import pathlib; pathlib.Path({str(p)!r}).write_text("not allowed")')
    self.assertNotEqual(r.returncode,0);self.assertIn('PermissionError',r.stderr)
    self.assertEqual(json.loads(p.read_text()),data)
 def test_reproduces_old_umask_bug(self):
  p=self.root/'old.json';fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o640);os.close(fd);os.chown(p,0,self.user.pw_gid)
  self.assertEqual(p.stat().st_mode&0o777,0o600)
  r=self.as_service(f'import pathlib; pathlib.Path({str(p)!r}).read_text()')
  self.assertNotEqual(r.returncode,0);self.assertIn('PermissionError',r.stderr)
 def test_repeat_updates_atomically_with_no_pending_file(self):
  p=self.root/'SETUP-WINDOW.json';publish_window(p,{'version':1},self.user.pw_gid);publish_window(p,{'version':2},self.user.pw_gid)
  self.assertEqual(json.loads(p.read_text()),{'version':2});self.assertFalse(p.with_suffix('.pending').exists())
 def test_existing_pending_file_is_not_overwritten(self):
  p=self.root/'SETUP-WINDOW.json';pending=p.with_suffix('.pending');pending.write_text('preserved')
  with self.assertRaises(FileExistsError):publish_window(p,{'version':1},self.user.pw_gid)
  self.assertEqual(pending.read_text(),'preserved');self.assertFalse(p.exists())
if __name__=='__main__':unittest.main(verbosity=2)
