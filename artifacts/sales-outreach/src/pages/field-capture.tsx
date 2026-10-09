import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { api, fetchAPI, type Neighborhood, type ManagerZone } from "@/lib/api";
import { NeighborhoodDetailMap, VisitSheet } from "./neighborhood-detail";
import { VisitLogForm } from "@/components/visit-form";
import { FieldNavigator, RoofLookupLock, readFieldPosition, saveFieldPosition, validGeorgiaPoint, mappedHomeOrientation, type FieldNavigation } from '@/lib/field-navigation';
import { provisionalDraftKey, readProvisionalDraft, visitDraftKey, type ProvisionalDraft } from '@/lib/field-draft';
import { PRESENCE_IDLE_MS, type FieldPresence } from '../../../../lib/field-presence';
import { FIELD_BUILD, FIELD_BUILD_DISPLAY_TIMESTAMP, logFieldLocate } from '@/lib/field-build';
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/use-session";
import { useGeorgiaReadiness } from "./georgia-setup";
import { useAppointmentAttention, appointmentAttentionBadge } from '@/hooks/use-calendar';
import { hasCompleteAddress, parcelKey, type ParcelPrefill, type ParcelResult } from "../../../../lib/parcel-prefill";

const NO_HOMES: never[] = [];
function zoneCenter(zones:ManagerZone[],campaignId:number,userId?:number){
  const zone=zones.find(z=>z.blitzCampaignId===campaignId && (!z.ownerRep || z.ownerRep.userId===userId));
  if(!zone)return null;
  const points=(zone.boundary ?? zone.hullPolygon ?? zone.neighborhoods.flatMap(n=>validGeorgiaPoint(n.latitude,n.longitude)?[[n.longitude!,n.latitude!]]:[])).filter(p=>validGeorgiaPoint(p[1],p[0]));
  if(!points.length)return null;
  return {lat:points.reduce((s,p)=>s+p[1],0)/points.length,lng:points.reduce((s,p)=>s+p[0],0)/points.length};
}
export function FieldCaptureMap({ campaignId, neighborhood }: { campaignId: number; neighborhood: Neighborhood }) {
  const { session } = useSession();
  const queryClient=useQueryClient();
  const readiness = useGeorgiaReadiness(!!session?.pilotMode);
  const attention = useAppointmentAttention(campaignId,session?.role === 'manager' ? 'team' : 'mine',!!session);
  const calendarBadge = attention.isError ? 'Alerts unavailable' : appointmentAttentionBadge(attention.data,session?.role === 'manager');
  const homes = useQuery({ queryKey: ["homes", "capture", campaignId], queryFn: () => api.getHomes({ campaignId }), refetchInterval: 15000 });
  const zones=useQuery({queryKey:['field-orientation-zones',campaignId,session?.userId],queryFn:()=>session?.role==='manager'?api.getCampaignZones(campaignId):api.getMyZones(),enabled:!!session,retry:false});
  const teamPresence=useQuery({queryKey:['field-presence',campaignId,session?.userId],queryFn:()=>fetchAPI<{presence:FieldPresence[]}>(`/field-capture/presence?campaignId=${campaignId}`),enabled:!!session,refetchInterval:5000,retry:false});
  const positionKey=`${session?.userId}:${campaignId}`;
  const storageKey=provisionalDraftKey(session?.userId ?? 0,campaignId);
  const restored=useRef(readProvisionalDraft(storageKey));
  const [draft,setDraft]=useState<ProvisionalDraft|null>(restored.current);
  const draftRef=useRef(draft);draftRef.current=draft;
  const campaignArea=zoneCenter(zones.data?.zones ?? [],campaignId,session?.userId) ?? mappedHomeOrientation(homes.data ?? []);
  const initialFallback=useRef(readFieldPosition(positionKey));
  const navigatorRef=useRef<FieldNavigator|null>(null);
  const [navigation,setNavigation]=useState<FieldNavigation>({camera:initialFallback.current?{...initialFallback.current,zoom:16,key:0}:null,location:null,following:true,notice:'Finding your location…'});
  const [pin,setPin]=useState<{lat:number;lng:number;label:string;key:number}|null>(restored.current?{lat:restored.current.lat,lng:restored.current.lng,label:restored.current.address,key:0}:null);
  const [parcelResult,setParcelResult]=useState<ParcelResult|null>(null);
  const verifiedResult=useRef<ParcelResult|null>(null),conflictRef=useRef(false);
  const [choices,setChoices]=useState<ParcelResult|null>(null);
  const [parcelOutlines,setParcelOutlines]=useState<ParcelPrefill[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false),[open,setOpen]=useState(false),[formStarted,setFormStarted]=useState(false);
  const [completed,setCompleted]=useState(false);
  const [pauseBlocked,setPauseBlocked]=useState(false),[conflict,setConflict]=useState(false);
  conflictRef.current=conflict;
  const [switchTarget,setSwitchTarget]=useState<{lat:number;lng:number}|'discard'|null>(null);
  const [lease,setLease]=useState<FieldPresence|null>(null),[clock,setClock]=useState(Date.now());
  const lastActivity=useRef(Date.now());
  const lock=useRef(new RoofLookupLock()),generation=useRef(0),lookupAbort=useRef<AbortController|null>(null);
  const active=!!lease && lease.expiresAt>clock && !draft?.left && !draft?.visitSaved;
  useEffect(()=>{
    const nav=new FieldNavigator(initialFallback.current,setNavigation,event=>logFieldLocate(campaignId,event),fix=>saveFieldPosition(positionKey,fix));
    navigatorRef.current=nav;nav.start();if(restored.current)nav.holdSelection(true);
    const prior=document.body.style.overflow;document.body.style.overflow='hidden';
    return()=>{nav.stop();navigatorRef.current=null;generation.current++;lookupAbort.current?.abort();document.body.style.overflow=prior;};
  },[campaignId,positionKey]);
  useEffect(()=>{
    const saved=readFieldPosition(positionKey);
    const center=zoneCenter(zones.data?.zones ?? [],campaignId,session?.userId);
    const mapped=mappedHomeOrientation(homes.data ?? []);
    navigatorRef.current?.setFallback(saved ?? center ?? mapped,saved || center ? 'your saved position or campaign zone' : 'the last mapped campaign area');
  },[zones.data,homes.data,campaignId,positionKey,session?.userId]);
  useEffect(()=>{
    try{if(draft)localStorage.setItem(storageKey,JSON.stringify(draft));else localStorage.removeItem(storageKey);}catch{setMessage('Draft recovery is unavailable on this device. Keep this page open.');}
  },[draft,storageKey]);
  useEffect(()=>{
    const tick=setInterval(()=>setClock(Date.now()),1000);
    const activity=()=>{lastActivity.current=Date.now();};
    document.addEventListener('pointerdown',activity);document.addEventListener('keydown',activity);
    return()=>{clearInterval(tick);document.removeEventListener('pointerdown',activity);document.removeEventListener('keydown',activity);};
  },[]);
  useEffect(()=>{
    const p=teamPresence.data?.presence.find(p=>p.userId===session?.userId&&p.id===draft?.leaseId&&p.parcelKey===draft?.parcelKey);
    if(p&&!draft?.left&&!draft?.visitSaved)setLease(old=>old?.expiresAt===p.expiresAt?old:p);
    else if(teamPresence.isSuccess)setLease(old=>old?.id===draft?.leaseId?null:old);
  },[teamPresence.data,teamPresence.dataUpdatedAt,teamPresence.isSuccess,session?.userId,draft?.leaseId,draft?.parcelKey,draft?.left,draft?.visitSaved]);
  useEffect(()=>{
    if(!lease?.id||draft?.left||draft?.visitSaved)return;
    let alive=true,renewing=false;
    const renew=async()=>{
      if(renewing||document.visibilityState!=='visible'||Date.now()-lastActivity.current>PRESENCE_IDLE_MS)return;
      if(lease.expiresAt<=Date.now()){if(alive)setLease(null);return;}
      renewing=true;
      try{
        const r=await fetchAPI<{presence:FieldPresence}>('/field-capture/presence',{method:'PATCH',body:JSON.stringify({campaignId,id:lease.id}),signal:AbortSignal.timeout(8000)});
        const read=await fetchAPI<{presence:FieldPresence[]}>(`/field-capture/presence?campaignId=${campaignId}`,{signal:AbortSignal.timeout(8000)});
        if(!read.presence.some(p=>p.id===r.presence.id&&p.expiresAt>=r.presence.expiresAt))throw new Error('Team activity could not be verified.');
        if(alive){queryClient.setQueryData(['field-presence',campaignId,session?.userId],read);setLease(r.presence);}
      }catch(error){if(alive){setLease(null);setMessage('At-door sharing paused. Your draft is safe; resume at door to share again.');}}
      finally{renewing=false;}
    };
    const timer=setInterval(()=>{void renew();},25000);
    return()=>{alive=false;clearInterval(timer);};
  },[lease?.id,lease?.expiresAt,campaignId,draft?.left,draft?.visitSaved]);
  const onDirty=useCallback((dirty:boolean)=>setDraft(old=>old&&old.dirty!==dirty?{...old,dirty,updatedAt:Date.now()}:old),[]);
  const onSaved=useCallback(()=>{
    setLease(null);setDraft(old=>old?{...old,visitSaved:true,left:true,leaseId:undefined,updatedAt:Date.now()}:old);
    queryClient.setQueryData<{presence:FieldPresence[]}>(['field-presence',campaignId,session?.userId],old=>old?{presence:old.presence.filter(p=>!(p.userId===session?.userId&&p.parcelKey===draftRef.current?.parcelKey))}:old);
    void teamPresence.refetch();
  },[teamPresence.refetch,queryClient,campaignId,session?.userId]);
  const onCompleted=useCallback(()=>{setCompleted(true);setDraft(null);draftRef.current=null;},[]);
  function pause(){if(pauseBlocked){setMessage('Stop recording or wait for saving before pausing.');return;}if(completed){clearDraft();return;}setOpen(false);navigatorRef.current?.holdSelection(true);}
  function clearDraft(){
    const old=draftRef.current;
    if(old&&session)try{localStorage.removeItem(visitDraftKey(session.userId,campaignId,neighborhood.id,undefined,true,old.lat,old.lng));}catch{}
    setDraft(null);draftRef.current=null;verifiedResult.current=null;conflictRef.current=false;setCompleted(false);setOpen(false);setFormStarted(false);setPin(null);setParcelResult(null);setChoices(null);setParcelOutlines([]);setLease(null);setConflict(false);setMessage('');navigatorRef.current?.holdSelection(false);
  }
  async function leave(){
    const id=lease?.id ?? draftRef.current?.leaseId;
    if(id){
      await fetchAPI('/field-capture/presence',{method:'DELETE',body:JSON.stringify({campaignId,id}),signal:AbortSignal.timeout(8000)});
      const read=await fetchAPI<{presence:FieldPresence[]}>(`/field-capture/presence?campaignId=${campaignId}`,{signal:AbortSignal.timeout(8000)});
      if(read.presence.some(p=>p.id===id))throw new Error('Leave door could not be verified.');
      queryClient.setQueryData(['field-presence',campaignId,session?.userId],read);
    }
    setLease(null);setDraft(old=>old?{...old,left:true,leaseId:undefined,updatedAt:Date.now()}:old);navigatorRef.current?.holdSelection(false);
  }
  async function leaveDoor(){if(pauseBlocked||busy)return;setBusy(true);try{await leave();pause();setMessage('Left door. Draft kept.');}catch{setMessage('Could not share Leave door. Draft kept; the indicator will expire automatically.');}finally{setBusy(false);}}
  async function share(p:ParcelPrefill,lat:number,lng:number){
    if(!hasCompleteAddress(p.completeAddress)){setMessage('House number needs verification. Open the visit log to confirm.');return;}
    try{
      const r=await fetchAPI<{presence:FieldPresence}>('/field-capture/presence',{method:'POST',body:JSON.stringify({campaignId,lat,lng,confirmationToken:p.confirmationToken}),signal:AbortSignal.timeout(8000)});
      const read=await fetchAPI<{presence:FieldPresence[]}>(`/field-capture/presence?campaignId=${campaignId}`,{signal:AbortSignal.timeout(8000)});
      if(!read.presence.some(q=>q.id===r.presence.id&&q.userId===session?.userId&&q.parcelKey===parcelKey(p)))throw new Error('Team activity could not be verified.');
      queryClient.setQueryData(['field-presence',campaignId,session?.userId],read);
      setLease(r.presence);setDraft(old=>old?{...old,left:false,leaseId:r.presence.id,updatedAt:Date.now()}:old);conflictRef.current=false;setConflict(false);setMessage('');lastActivity.current=Date.now();void teamPresence.refetch();
    }catch(error){setLease(null);conflictRef.current=String(error).includes('409:');setConflict(conflictRef.current);setMessage(conflictRef.current?String(error).replace(/^Error: 409: /,''):'Team activity was not shared. Draft kept; reconnect or refresh the address and retry.');}
  }

  async function acceptCandidate(p:ParcelPrefill,lat:number,lng:number,key:number,resume:boolean){
    if(resume&&draftRef.current?.parcelKey!==parcelKey(p))throw new Error('The parcel at this pin changed. Your draft was not moved to another home.');
    const selected:ParcelResult={status:'ok',ambiguous:false,candidates:[p]};
    verifiedResult.current=selected;
    setPin({lat,lng,label:p.completeAddress||'Confirm house number',key});setParcelResult(selected);setChoices(null);setParcelOutlines([p]);
    const old=draftRef.current;
    const next:ProvisionalDraft={lat,lng,address:p.completeAddress||'Confirm house number',parcelKey:parcelKey(p),dirty:resume?old?.dirty??false:false,left:resume?old?.left??false:false,leaseId:resume?old?.leaseId:undefined,visitSaved:resume?old?.visitSaved:false,updatedAt:Date.now()};
    draftRef.current=next;setDraft(next);setMessage('');
    if(!next.left&&!next.visitSaved)await share(p,lat,lng);
  }
  async function performSelect(lat:number,lng:number,resume=false){
    await lock.current.run(async()=>{
      if(!validGeorgiaPoint(lat,lng)){setMessage('Choose an actual roof in Georgia. No door selected.');return;}
      setBusy(true);
      const version=++generation.current;
      const pinKey=resume?pin?.key??version:version;
      try{
        if(!resume&&draftRef.current){await leave();clearDraft();}
        navigatorRef.current?.holdSelection(true);
        if(!resume){setOpen(false);setParcelResult(null);verifiedResult.current=null;setChoices(null);setParcelOutlines([]);}
        setPin({lat,lng,label:'Finding address...',key:pinKey});setMessage('');
        const controller=new AbortController();lookupAbort.current=controller;const timer=setTimeout(()=>controller.abort(),15000);
        let result:ParcelResult;
        try{
          const params=new URLSearchParams({lat:String(lat),lon:String(lng),mode:'tap',campaignId:String(campaignId)});
          const response=await fetch('/api/parcel-prefill/lookup?'+params,{credentials:'include',signal:controller.signal});
          if(!response.ok)throw new Error('Parcel lookup failed. Reconnect and tap the roof again.');
          result=await response.json() as ParcelResult;
        }finally{clearTimeout(timer);}
        if(version!==generation.current)return;
        const candidates=result.candidates?.filter(p=>p.confirmationToken&&p.lookupMode==='tap')??[];
        if(result.status!=='ok'||!candidates.length)throw new Error('No verified parcel/address was found for this roof. No visit selected. Try another roof or ask your manager about county coverage.');
        setParcelOutlines(candidates);
        if(resume){const p=candidates.find(p=>parcelKey(p)===draftRef.current?.parcelKey);if(!p)throw new Error('The parcel at this pin changed. Your draft was not moved to another home.');await acceptCandidate(p,lat,lng,pinKey,true);}
        else if(result.ambiguous||candidates.length>1){setChoices({...result,candidates});setPin({lat,lng,label:'Choose the property',key:version});}
        else await acceptCandidate(candidates[0],lat,lng,version,false);
      }catch(error){
        if(version===generation.current){
          const old=draftRef.current;setPin(old?{lat:old.lat,lng:old.lng,label:old.address,key:pinKey}:{lat,lng,label:'Address not found — tap to retry',key:pinKey});
          setMessage(error instanceof Error&&error.name!=='AbortError'?error.message:'Address lookup timed out. Tap the roof to retry. No visit selected.');
          if(!old)navigatorRef.current?.holdSelection(false);
        }
      }finally{if(version===generation.current)setBusy(false);}
    });
  }
  function selectRoof(lat:number,lng:number){
    if(busy||pauseBlocked)return;
    if(!validGeorgiaPoint(lat,lng)){setMessage('Choose an actual roof in Georgia. No door selected.');return;}
    if(draft?.dirty||draft?.visitSaved){setSwitchTarget({lat,lng});return;}
    void performSelect(lat,lng);
  }
  async function openLogger(){
    if(busy||conflict||homes.isError||!draftRef.current)return;
    if(!verifiedResult.current){const old=draftRef.current;await performSelect(old.lat,old.lng,true);}
    // A refresh failure must not open the form with an unverified/expired parcel.
    if(!draftRef.current||!verifiedResult.current||conflictRef.current)return;
    setFormStarted(true);setOpen(true);navigatorRef.current?.holdSelection(true);lastActivity.current=Date.now();
  }
  async function resumeAtDoor(){
    if(busy||pauseBlocked||!draft)return;
    setDraft(old=>old?{...old,left:false,updatedAt:Date.now()}:old);draftRef.current={...draft,left:false};
    const p=parcelResult?.candidates[0];
    if(p){await lock.current.run(async()=>{setBusy(true);try{await share(p,draft.lat,draft.lng);}finally{setBusy(false);}});}
    else await performSelect(draft.lat,draft.lng,true);
  }
  async function discardAndSwitch(){
    if(!switchTarget||pauseBlocked)return;const target=switchTarget;setSwitchTarget(null);
    if(target==='discard'){setBusy(true);try{await leave();clearDraft();}catch{setMessage('Could not clear team activity. Draft kept; try again.');}finally{setBusy(false);}return;}
    await performSelect(target.lat,target.lng);
  }
  const origin=initialFallback.current ?? {lat:0,lng:0};
  const firstAddress=parcelResult?.candidates[0]?.completeAddress??'';
  const action=draft?.dirty||draft?.visitSaved?'Resume visit':'Log visit';
  const doors=(teamPresence.data?.presence??[]).filter(p=>p.expiresAt>clock&&!(p.userId===session?.userId&&p.parcelKey===draft?.parcelKey));
  return <div className="fixed inset-0 z-40 flex flex-col gap-2 bg-white p-2" aria-label="Georgia field capture map">
    <header className="flex items-center justify-between gap-2"><strong>Georgia Field</strong><Link href={`/my-zone?campaignId=${campaignId}&view=zones`} className="min-h-11 p-2 text-sm">My zones</Link><Link href={`/calendar?campaignId=${campaignId}`} className={`min-h-11 p-2 text-sm ${attention.data?.overdue || attention.data?.late || attention.isError ? 'font-semibold text-rose-700' : ''}`}>Calendar{calendarBadge ? ` · ${calendarBadge}` : ' / Back'}</Link></header>
    {readiness.data?.writePaused && <p role="status" className="text-xs text-amber-900">{readiness.data.preflightAllowed ? 'Supervised phone preflight is temporarily enabled for your account only. Normal capture remains paused.' : 'Setup only — field capture remains paused pending phone acceptance.'}</p>}
    {session?.role==='manager' && <Link href="/pilot-setup" className="text-xs text-emerald-800 underline">Pilot accounts / campaign selection</Link>}
    <div className="flex gap-2"><Button className="flex-1" disabled={busy||!draft||conflict||homes.isError} onClick={()=>{void openLogger();}}>{busy?'Finding address...':draft?.dirty||draft?.visitSaved?'Resume Visit':'Log This Door'}</Button>
      {draft&&!draft.visitSaved&&(active?<Button variant="outline" disabled={busy||pauseBlocked} onClick={()=>{void leaveDoor();}}>Leave door</Button>:<Button variant="outline" disabled={busy||pauseBlocked} onClick={()=>{void resumeAtDoor();}}>Resume at door</Button>)}
      {draft&&<Button variant="ghost" disabled={busy||pauseBlocked} onClick={()=>setSwitchTarget('discard')}>Discard</Button>}</div>
    {message && <p role="status" className="text-xs">{message}</p>}
    {draft&&parcelResult&&!active&&!draft.visitSaved&&<Button variant="outline" disabled={busy||pauseBlocked} onClick={()=>{void performSelect(draft.lat,draft.lng,true);}}>Refresh address</Button>}
    {teamPresence.isError&&<p role="status" className="text-xs text-amber-800">Team activity unavailable. Saved visits and your draft are unchanged.</p>}
    {campaignArea && <Button variant="outline" onClick={()=>navigatorRef.current?.showCampaignArea(campaignArea)}>Show Georgia campaign area</Button>}
    {homes.isError ? <p role="alert">Could not verify saved pins. Reconnect and reload before logging.</p> : navigation.camera ? <NeighborhoodDetailMap nb={neighborhood} homes={homes.data ?? NO_HOMES} campaignId={campaignId} centerLat={origin.lat} centerLng={origin.lng} hull={null} zoneColor={null} expanded focusLocation={completed?null:pin} parcelOutlines={completed?[]:parcelOutlines} fieldNavigation={navigation} selectionBusy={busy}
      focusActive={active} focusAction={action} onFocusClick={draft&&!conflict?()=>{void openLogger();}:undefined} activeDoors={doors}
      onFieldInteraction={active=>navigatorRef.current?.pause(active)} onFieldInteractionEnd={()=>navigatorRef.current?.endInteraction()} onFieldRecenter={()=>navigatorRef.current?.recenter()} onMapClick={selectRoof} /> : <div className="flex-1 rounded bg-slate-50 p-4"><p role="status">{navigation.notice}</p><Button variant="outline" onClick={()=>navigatorRef.current?.recenter()}>Recenter and retry GPS</Button><p className="mt-2 text-xs">No default statewide view or invented campaign center is used.</p></div>}
    {choices&&pin&&<section aria-label="Choose provisional property" className="rounded border bg-white p-2"><p>Choose the property</p>{choices.candidates.map(p=><Button key={parcelKey(p)} variant="outline" className="my-1 h-auto min-h-11 w-full whitespace-normal" disabled={busy} onClick={()=>{void lock.current.run(async()=>{setBusy(true);try{await acceptCandidate(p,pin.lat,pin.lng,pin.key,false);}catch(error){setMessage(String(error));}finally{setBusy(false);}});}}>{p.completeAddress||'Confirm house number'}</Button>)}</section>}
    <p className="text-xs">{homes.data?.length ?? 0} saved homes · Team-shared status pins.</p>
    <small data-field-build={FIELD_BUILD.id} data-field-build-time={FIELD_BUILD.timestamp} title={FIELD_BUILD.id} className="self-end text-[10px] text-slate-500">{FIELD_BUILD.version} · {FIELD_BUILD_DISPLAY_TIMESTAMP}</small>
    <VisitSheet open={open&&!!pin&&!!parcelResult} keepMounted={formStarted&&!!draft} closeDisabled={pauseBlocked} onClose={pause} title="Log Visit">
      {formStarted&&pin&&parcelResult&&<VisitLogForm key={pin.key} neighborhoodId={neighborhood.id} campaignId={campaignId} initialAddress={firstAddress} initialLat={pin.lat} initialLng={pin.lng} fieldCapture parcelMode="tap" initialParcelResult={parcelResult} requireRoofParcel readOnly={conflict} onParcelOutlines={setParcelOutlines} onDraftDirtyChange={onDirty} onPauseBlockedChange={setPauseBlocked} onVisitSaved={onSaved} onVisitCompleted={onCompleted} onCancel={pause} onNotThisHouse={()=>{if(pauseBlocked)return;pause();setSwitchTarget('discard');}} onDone={clearDraft}/>}
    </VisitSheet>
    <VisitSheet open={!!switchTarget} onClose={()=>setSwitchTarget(null)} title="Keep this draft?">
      <p className="mb-3 text-sm">{draft?.visitSaved?'This visit is already saved. Discard clears only the local card.':'Your unfinished information belongs to this home.'}</p>
      <div className="flex gap-2"><Button variant="outline" onClick={()=>setSwitchTarget(null)}>Keep draft</Button><Button onClick={()=>{void discardAndSwitch();}}>{switchTarget==='discard'?'Discard draft':'Discard and switch'}</Button></div>
    </VisitSheet>
  </div>;
}
