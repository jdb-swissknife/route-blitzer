import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { api, type Neighborhood } from "@/lib/api";
import { NeighborhoodDetailMap, VisitSheet, type HomeTarget } from "./neighborhood-detail";
import { VisitLogForm } from "@/components/visit-form";
import { watchLocationBestFix } from "@/lib/geolocation";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/use-session";
import { useGeorgiaReadiness } from "./georgia-setup";
import { useAppointmentAttention, appointmentAttentionBadge } from '@/hooks/use-calendar';
import type { ParcelPrefill } from "../../../../lib/parcel-prefill";

export function FieldCaptureMap({ campaignId, neighborhood }: { campaignId: number; neighborhood: Neighborhood }) {
  const { session } = useSession();
  const readiness = useGeorgiaReadiness(!!session?.pilotMode);
  const attention = useAppointmentAttention(campaignId,session?.role === 'manager' ? 'team' : 'mine',!!session);
  const calendarBadge = attention.isError ? 'Alerts unavailable' : appointmentAttentionBadge(attention.data,session?.role === 'manager');
  const homes = useQuery({ queryKey: ["homes", "capture", campaignId], queryFn: () => api.getHomes({ campaignId }), refetchInterval: 15000 });
  const [pin, setPin] = useState<{ lat: number; lng: number; label: string; key: number; accuracy?: number; mode: "gps" | "tap" } | null>(null);
  const [parcelOutlines, setParcelOutlines] = useState<ParcelPrefill[]>([]);
  const [target, setTarget] = useState<HomeTarget | null>(null);
  const [message, setMessage] = useState("Tap a roof to open the visit form. With no door selected, Log This Door uses GPS. The starting map center is not your location.");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const generation = useRef(0);
  useEffect(() => { const prior = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prior; generation.current++; }; }, []);
  function select(latitude: number, longitude: number, label: string, accuracy?: number) {
    generation.current++; setBusy(false); setTarget(null); setOpen(false); setPin(null);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < 30.3 || latitude > 35.1 || longitude < -85.7 || longitude > -80.7) { setMessage("Choose a location in Georgia. No door was selected."); return false; }
    setPin({ lat: latitude, lng: longitude, label, key: Date.now(), accuracy, mode: accuracy === undefined ? "tap" : "gps" });
    setMessage(`${label}. Check the actual door and address before saving. Tap another roof to change the door, or Log This Door to reopen the form.`);
    return true;
  }
  async function locate() {
    const version = ++generation.current; setPin(null); setTarget(null); setOpen(false); setBusy(true); setMessage("Requesting a fresh location…");
    try {
      const fix = await watchLocationBestFix();
      if (version !== generation.current) return;
      const selected = select(fix.latitude, fix.longitude, `GPS ±${Math.round(fix.accuracy)} m`, fix.accuracy);
      if (fix.accuracy > 50) { setPin(null); setMessage(`GPS is too broad (±${Math.round(fix.accuracy)} m). Tap the actual door on the map or enter confirmed coordinates; no door selected.`); }
      else if (selected) { setOpen(true); }
    } catch { if (version === generation.current) { setPin(null); setMessage("GPS denied or unavailable. Tap the actual door on the map or enter its coordinates. No previous location was reused."); } }
    finally { if (version === generation.current) setBusy(false); }
  }
  function logThisDoor() {
    // A deliberately selected door takes priority over another GPS request.
    if (pin || target) { generation.current++; setBusy(false); setOpen(true); }
    else { void locate(); }
  }
  return <div className="fixed inset-0 z-40 flex flex-col gap-2 bg-white p-2" aria-label="Georgia field capture map">
    <header className="flex items-center justify-between gap-2"><div><strong>Georgia Field</strong><p className="text-xs">Regrid for reference · Pulsia for visits</p></div><Link href={`/my-zone?campaignId=${campaignId}&view=zones`} className="min-h-11 p-2 text-sm">My zones</Link><Link href={`/calendar?campaignId=${campaignId}`} className={`min-h-11 p-2 text-sm ${attention.data?.overdue || attention.data?.late || attention.isError ? 'font-semibold text-rose-700' : ''}`}>Calendar{calendarBadge ? ` · ${calendarBadge}` : " / Back"}</Link></header>
    {readiness.data?.writePaused && <p role="status" className="text-xs text-amber-900">{readiness.data.preflightAllowed ? "Supervised phone preflight is temporarily enabled for your account only. Normal capture remains paused. Confirm each save and upload before leaving." : "Setup only — field capture remains paused pending phone acceptance. No visits or recordings can be saved yet."}</p>}
    {session?.role === "manager" && <Link href="/pilot-setup" className="text-xs text-emerald-800 underline">Pilot accounts / campaign selection</Link>}
    <Button onClick={logThisDoor} disabled={busy || homes.isError}>{busy ? "Locating…" : "Log This Door"}</Button>
    <p role="status" className="text-xs">{message}</p>
    {homes.isError ? <p role="alert">Could not verify saved pins. Reconnect and reload before logging.</p> : <NeighborhoodDetailMap nb={neighborhood} homes={homes.data ?? []} campaignId={campaignId} centerLat={32.7} centerLng={-83.4} hull={null} zoneColor={null} expanded focusLocation={pin} parcelOutlines={parcelOutlines} onMapClick={(a,b) => { if (select(a,b,"Manually selected pin")) setOpen(true); }} onHomeClick={t => { generation.current++; setBusy(false); setPin(null); setTarget(t); setOpen(true); }} />}
    <details className="text-xs"><summary className="min-h-11 py-3">Enter a confirmed location manually</summary><div className="flex gap-2"><input aria-label="Door latitude" type="number" step="any" value={lat} onChange={e => setLat(e.target.value)} placeholder="Latitude" className="min-h-11 w-1/3 border"/><input aria-label="Door longitude" type="number" step="any" value={lng} onChange={e => setLng(e.target.value)} placeholder="Longitude" className="min-h-11 w-1/3 border"/><Button variant="outline" onClick={() => select(lat.trim() ? Number(lat) : NaN,lng.trim() ? Number(lng) : NaN,"Manually entered pin")}>Set pin</Button></div></details>

    <p className="text-xs">{homes.data?.length ?? 0} saved homes · Team-shared status pins. No offline saving or automatic customer messages.</p>
    <VisitSheet open={open && !!(pin || target)} onClose={() => setOpen(false)} title={target ? "Review Door" : "Log Visit"}>
      {(pin || target) && <VisitLogForm key={target ? `home-${target.homeId}` : `${pin!.lat}:${pin!.lng}`} neighborhoodId={neighborhood.id} campaignId={campaignId} homeId={target?.homeId} initialAddress={target?.displayAddress ?? ""} initialLat={target?.latitude ?? pin?.lat} initialLng={target?.longitude ?? pin?.lng} fieldCapture parcelAccuracy={pin?.accuracy} parcelMode={pin?.mode ?? "tap"} onParcelOutlines={setParcelOutlines} onNotThisHouse={() => { setOpen(false); setMessage("Parcel outlines are shown. Tap the actual house to run a new 30 m parcel selection."); }} sourceLabel={target ? "Existing confirmed door" : pin!.label} readOnly={target?.currentStatus === "booked" && session?.role !== "manager"} onDone={() => { setOpen(false); setPin(null); setTarget(null); setParcelOutlines([]); }} />}
    </VisitSheet>
  </div>;
}
