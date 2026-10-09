import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { api, type Neighborhood, type ManagerZone } from "@/lib/api";
import { NeighborhoodDetailMap, VisitSheet } from "./neighborhood-detail";
import { VisitLogForm } from "@/components/visit-form";
import { FieldNavigator, RoofLookupLock, readFieldPosition, saveFieldPosition, validGeorgiaPoint, mappedHomeOrientation, type FieldNavigation } from '@/lib/field-navigation';
import { FIELD_BUILD, logFieldLocate } from '@/lib/field-build';
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/use-session";
import { useGeorgiaReadiness } from "./georgia-setup";
import { useAppointmentAttention, appointmentAttentionBadge } from '@/hooks/use-calendar';
import type { ParcelPrefill, ParcelResult } from "../../../../lib/parcel-prefill";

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
  const readiness = useGeorgiaReadiness(!!session?.pilotMode);
  const attention = useAppointmentAttention(campaignId,session?.role === 'manager' ? 'team' : 'mine',!!session);
  const calendarBadge = attention.isError ? 'Alerts unavailable' : appointmentAttentionBadge(attention.data,session?.role === 'manager');
  const homes = useQuery({ queryKey: ["homes", "capture", campaignId], queryFn: () => api.getHomes({ campaignId }), refetchInterval: 15000 });
  const zones=useQuery({queryKey:['field-orientation-zones',campaignId,session?.userId],queryFn:()=>session?.role==='manager'?api.getCampaignZones(campaignId):api.getMyZones(),enabled:!!session,retry:false});
  const positionKey=`${session?.userId}:${campaignId}`;
  const campaignArea=zoneCenter(zones.data?.zones ?? [],campaignId,session?.userId) ?? mappedHomeOrientation(homes.data ?? []);
  const initialFallback=useRef(readFieldPosition(positionKey));
  const navigatorRef=useRef<FieldNavigator|null>(null);
  const [navigation,setNavigation]=useState<FieldNavigation>({camera:initialFallback.current?{...initialFallback.current,zoom:16,key:0}:null,location:null,following:true,notice:'Finding your location…'});
  const [pin,setPin]=useState<{lat:number;lng:number;label:string;key:number}|null>(null);
  const [parcelResult,setParcelResult]=useState<ParcelResult|null>(null);
  const [parcelOutlines,setParcelOutlines]=useState<ParcelPrefill[]>([]);
  const [message,setMessage]=useState('Tap the actual roof to find its parcel/address and open the visit form. GPS only orients the map.');
  const [busy,setBusy]=useState(false),[open,setOpen]=useState(false);
  const lock=useRef(new RoofLookupLock()),generation=useRef(0),lookupAbort=useRef<AbortController|null>(null);
  useEffect(()=>{
    const nav=new FieldNavigator(initialFallback.current,setNavigation,event=>logFieldLocate(campaignId,event),fix=>saveFieldPosition(positionKey,fix));
    navigatorRef.current=nav;nav.start();
    const prior=document.body.style.overflow;document.body.style.overflow='hidden';
    return()=>{nav.stop();navigatorRef.current=null;generation.current++;lookupAbort.current?.abort();document.body.style.overflow=prior;};
  },[campaignId,positionKey]);
  useEffect(()=>{
    const saved=readFieldPosition(positionKey);
    const center=zoneCenter(zones.data?.zones ?? [],campaignId,session?.userId);
    const mapped=mappedHomeOrientation(homes.data ?? []);
    navigatorRef.current?.setFallback(saved ?? center ?? mapped,saved || center ? 'your saved position or campaign zone' : 'the last mapped campaign area');
  },[zones.data,homes.data,campaignId,positionKey,session?.userId]);
  async function selectRoof(lat:number,lng:number){
    await lock.current.run(async()=>{
      if(!validGeorgiaPoint(lat,lng)){setMessage('Choose an actual roof in Georgia. No door selected.');return;}
      const version=++generation.current;
      navigatorRef.current?.holdSelection(true);
      setBusy(true);setOpen(false);setParcelResult(null);setParcelOutlines([]);
      setPin({lat,lng,label:'Finding address...',key:version});setMessage('Finding address...');
      const controller=new AbortController();lookupAbort.current=controller;
      const timer=setTimeout(()=>controller.abort(),15000);
      try{
        const params=new URLSearchParams({lat:String(lat),lon:String(lng),mode:'tap',campaignId:String(campaignId)});
        const response=await fetch('/api/parcel-prefill/lookup?'+params,{credentials:'include',signal:controller.signal});
        if(!response.ok)throw new Error('Parcel lookup failed. Reconnect and tap the roof again.');
        const result=await response.json() as ParcelResult;
        if(version!==generation.current)return;
        setParcelOutlines(result.candidates ?? []);
        if(result.status!=='ok'||!result.candidates?.some(p=>p.confirmationToken))throw new Error('No verified parcel/address was found for this roof. No visit selected. Try another roof or ask your manager about county coverage.');
        const label=result.ambiguous?'Choose the roof’s parcel':result.candidates[0].completeAddress || 'Confirm house number';
        setPin({lat,lng,label,key:version});setParcelResult(result);setMessage('Review and confirm the parcel/address for the tapped roof. GPS cannot change this door.');setOpen(true);
      }catch(error){
        if(version===generation.current){setPin({lat,lng,label:'Address not found — tap to retry',key:version});setMessage(error instanceof Error && error.name!=='AbortError'?error.message:'Address lookup timed out. Tap the roof to retry. No visit selected.');navigatorRef.current?.holdSelection(false);}
      }finally{clearTimeout(timer);if(version===generation.current)setBusy(false);}
    });
  }
  const origin=initialFallback.current ?? {lat:0,lng:0};
  const firstAddress=parcelResult && !parcelResult.ambiguous ? parcelResult.candidates[0]?.completeAddress ?? '' : '';
  return <div className="fixed inset-0 z-40 flex flex-col gap-2 bg-white p-2" aria-label="Georgia field capture map">
    <header className="flex items-center justify-between gap-2"><div><strong>Georgia Field</strong><p className="text-xs">GPS for orientation · Tap a roof for visits</p></div><Link href={`/my-zone?campaignId=${campaignId}&view=zones`} className="min-h-11 p-2 text-sm">My zones</Link><Link href={`/calendar?campaignId=${campaignId}`} className={`min-h-11 p-2 text-sm ${attention.data?.overdue || attention.data?.late || attention.isError ? 'font-semibold text-rose-700' : ''}`}>Calendar{calendarBadge ? ` · ${calendarBadge}` : ' / Back'}</Link></header>
    {readiness.data?.writePaused && <p role="status" className="text-xs text-amber-900">{readiness.data.preflightAllowed ? 'Supervised phone preflight is temporarily enabled for your account only. Normal capture remains paused.' : 'Setup only — field capture remains paused pending phone acceptance.'}</p>}
    {session?.role==='manager' && <Link href="/pilot-setup" className="text-xs text-emerald-800 underline">Pilot accounts / campaign selection</Link>}
    <Button disabled={busy || !parcelResult || homes.isError} onClick={()=>{navigatorRef.current?.holdSelection(true);setOpen(true);}}>{busy?'Finding address...':'Log This Door'}</Button>
    <p role="status" className="text-xs">{message}</p>
    {campaignArea && <Button variant="outline" onClick={()=>navigatorRef.current?.showCampaignArea(campaignArea)}>Show Georgia campaign area</Button>}
    {homes.isError ? <p role="alert">Could not verify saved pins. Reconnect and reload before logging.</p> : navigation.camera ? <NeighborhoodDetailMap nb={neighborhood} homes={homes.data ?? NO_HOMES} campaignId={campaignId} centerLat={origin.lat} centerLng={origin.lng} hull={null} zoneColor={null} expanded focusLocation={pin} parcelOutlines={parcelOutlines} fieldNavigation={navigation} selectionBusy={busy}
      onFieldInteraction={active=>navigatorRef.current?.pause(active)} onFieldInteractionEnd={()=>navigatorRef.current?.endInteraction()} onFieldRecenter={()=>navigatorRef.current?.recenter()} onMapClick={(a,b)=>{void selectRoof(a,b);}} /> : <div className="flex-1 rounded bg-slate-50 p-4"><p role="status">{navigation.notice}</p><Button variant="outline" onClick={()=>navigatorRef.current?.recenter()}>Recenter and retry GPS</Button><p className="mt-2 text-xs">No default statewide view or invented campaign center is used.</p></div>}
    <p className="text-xs">{homes.data?.length ?? 0} saved homes · Team-shared status pins. No offline saving or automatic customer messages.</p>
    <small data-field-build={FIELD_BUILD.id} title={FIELD_BUILD.id} className="self-end text-[10px] text-slate-500">{FIELD_BUILD.version} · {FIELD_BUILD.timestamp}</small>
    <VisitSheet open={open && !!pin && !!parcelResult} onClose={()=>{setOpen(false);navigatorRef.current?.holdSelection(false);}} title="Log Visit — tapped roof">
      {pin && parcelResult && <VisitLogForm key={`${pin.key}`} neighborhoodId={neighborhood.id} campaignId={campaignId} initialAddress={firstAddress} initialLat={pin.lat} initialLng={pin.lng} fieldCapture parcelMode="tap" initialParcelResult={parcelResult} requireRoofParcel onParcelOutlines={setParcelOutlines} onNotThisHouse={()=>{setOpen(false);setParcelResult(null);navigatorRef.current?.holdSelection(false);setMessage('Tap the actual roof to find its parcel/address.');}} sourceLabel="Tapped roof — verified parcel lookup, never GPS" onDone={()=>{setOpen(false);setPin(null);setParcelResult(null);setParcelOutlines([]);navigatorRef.current?.holdSelection(false);}} />}
    </VisitSheet>
  </div>;
}
