#!/usr/bin/env python3
"""Pilot HTTP+DB readiness / verified backup freshness monitor.
Not scheduled or allowed to notify until real-pilot approval is installed.
"""
import argparse,datetime,json,pathlib,time,urllib.request,urllib.error,hashlib,os

def inspect(origin,receipt_path,now=None):
 now=time.time() if now is None else now;failures=[]
 try:
  request=urllib.request.Request(origin+'/api/healthz',headers={'User-Agent':'PulsiaPilotMonitor/1.0','Accept':'application/json'})
  with urllib.request.urlopen(request,timeout=10) as r:
   if r.status!=200 or json.load(r).get('status')!='ok':failures.append('Field service/database unavailable')
 except Exception:failures.append('Field service/database unavailable')
 try:
  receipt=json.loads(pathlib.Path(receipt_path).read_text());stamp=datetime.datetime.fromisoformat(receipt['observedAt']).timestamp()
  if receipt.get('status')!='PASS' or receipt.get('owner')!='jb@trustmvs.com' or receipt.get('remote')!='gdrive_jb_trustmvs' or not 0<=now-stamp<=7200:failures.append('Verified encrypted backup is missing or over two hours old')
 except Exception:failures.append('Verified encrypted backup is missing or over two hours old')
 return {'status':'FAIL' if failures else 'PASS','failures':failures,'observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}

def notify(result,state):
 approval=json.loads(pathlib.Path('/etc/pulsia-georgia/APPROVED.json').read_text());assert approval.get('approved') is True and approval.get('scope')=='Georgia real-data Field pilot'
 if result['status']=='PASS':return
 config=json.loads(pathlib.Path('/etc/pulsia-georgia/notifications.json').read_text());target=json.loads(pathlib.Path(config['targetFile']).read_text());token=pathlib.Path(config['tokenFile']).read_text().strip()
 assert target['type']=='private' and target['first_name'].lower() in ['john','jb']
 def call(method,data):
  req=urllib.request.Request('https://api.telegram.org/bot'+token+'/'+method,data=json.dumps(data).encode(),headers={'Content-Type':'application/json'})
  try:
   with urllib.request.urlopen(req,timeout=20) as r:return r.status,json.load(r)
  except urllib.error.HTTPError as e:return e.code,json.load(e)
 code,chat=call('getChat',{'chat_id':target['chat_id']});assert code==200 and chat['result']['id']==target['chat_id'] and all(chat['result'].get(k)==target[k] for k in ['type','first_name','username'])
 # One durable intent per incident. Unknown outcomes require reconciliation;
 # never send another alert blindly on a network timeout.
 if state.exists():return
 text='Pulsia Georgia pilot requires attention: '+ '; '.join(result['failures'])+'. John is the stop owner. Check service and backups; pause Field writes if records cannot be confirmed. No customer messages were sent.'
 state.write_text(json.dumps({'status':'SEND_OUTCOME_UNKNOWN','textSha256':hashlib.sha256(text.encode()).hexdigest(),'at':result['observedAt']}));state.chmod(0o600)
 code,r=call('sendMessage',{'chat_id':target['chat_id'],'text':text,'disable_notification':False,'protect_content':True,'link_preview_options':{'is_disabled':True}});assert code==200 and r.get('ok') and r['result']['text']==text
 mid=r['result']['message_id'];code,r=call('editMessageText',{'chat_id':target['chat_id'],'message_id':mid,'text':text,'link_preview_options':{'is_disabled':True}});assert code==400 and 'message is not modified' in r.get('description','').lower()
 state.write_text(json.dumps({'status':'SENT_AND_VERIFIED','messageId':mid,'at':result['observedAt']}))

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--origin',required=True);p.add_argument('--backup-receipt',required=True);p.add_argument('--notify',action='store_true');a=p.parse_args()
 assert a.origin=='https://pulsia-georgia.trustmvs.com' or (not a.notify and a.origin=='http://127.0.0.1:18439')
 result=inspect(a.origin,a.backup_receipt)
 if a.notify:
  os.umask(0o077);state=pathlib.Path('/var/lib/pulsia-georgia/monitor-incident.json');notify(result,state)
  if result['status']=='PASS' and state.exists() and json.loads(state.read_text()).get('status')=='SENT_AND_VERIFIED':state.unlink()
 print(json.dumps(result));raise SystemExit(0 if result['status']=='PASS' else 1)
