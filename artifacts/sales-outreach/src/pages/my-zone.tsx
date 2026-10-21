import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Redirect, useSearch } from "wouter";
import { api, fetchAPI, type Neighborhood, type ManagerZone, type HomeRecord, type RepZoneTint } from "@/lib/api";
import { FieldCaptureMap } from "./field-capture";
import { useSession } from "@/lib/use-session";
import { assignedZonesForCampaign, homesForAssignedZone, nextAssignedZoneId } from "@/lib/assigned-zone-navigation";
import { NeighborhoodDetailMap, VisitSheet, type HomeTarget } from "@/pages/neighborhood-detail";
import { VisitLogForm } from "@/components/visit-form";
import { Button } from "@/components/ui/button";
import RepPreviewField from "./rep-preview-field";

export default function MyZone() {
  const { session } = useSession();
  const search = useSearch();
  const rawCampaign = new URLSearchParams(search).get("campaignId");
  const invalidCampaign = rawCampaign !== null && (!/^[1-9]\d*$/.test(rawCampaign) || !Number.isSafeInteger(Number(rawCampaign)));
  const active = useQuery({ queryKey: ["active-campaign"], queryFn: api.getActiveCampaign, enabled: !!session && rawCampaign === null });
  const campaignId = rawCampaign && !invalidCampaign ? Number(rawCampaign) : active.data?.campaign?.id;
  const capture = useQuery({ queryKey: ["field-capture", campaignId, session?.userId], queryFn: () => fetchAPI<{enabled: boolean; neighborhood: Neighborhood}>(`/field-capture?campaignId=${campaignId}`), enabled: !!session && !!campaignId && !invalidCampaign, retry: false });
  const zonesQuery = useQuery({ queryKey: ["my-zones", session?.userId], queryFn: api.getMyZones, enabled: session?.role === "rep", refetchInterval: 30_000 });
  const homesQuery = useQuery({ queryKey: ["homes", "my-zone", campaignId, session?.userId], queryFn: () => api.getHomes({ campaignId }), enabled: session?.role === "rep" && !!campaignId && !invalidCampaign, refetchInterval: 30_000 });
  const tintQuery = useQuery({ queryKey: ["my-zone-homes", campaignId], queryFn: () => api.getMyZoneHomes(campaignId!), enabled: session?.role === "rep" && !!campaignId && !invalidCampaign, refetchInterval: 30_000 });
  const storageKey = `pulsia:last-zone:${session?.userId}:${campaignId}`;
  const [chosenId, setChosenId] = useState<number | null>(null);
  useEffect(() => { try { const id = Number(localStorage.getItem(storageKey)); setChosenId(Number.isSafeInteger(id) && id > 0 ? id : null); } catch { setChosenId(null); } }, [storageKey]);
  if (session?.readOnlyPreview) {
    if (invalidCampaign) return <p role="alert">Invalid campaign.</p>;
    if (active.isError) return <p role="alert">The rep's campaign could not be verified.</p>;
    if (rawCampaign === null && active.isPending) return <p role="status">Loading the rep's campaign…</p>;
    return <RepPreviewField campaignId={campaignId} />;
  }
  if (session?.role === "manager" && rawCampaign === null && active.isPending) return <p role="status">Opening Field map…</p>;
  if (campaignId && capture.isPending) return <p role="status">Opening Field map…</p>;
  if (capture.data?.enabled && new URLSearchParams(search).get("view") !== "zones") return <FieldCaptureMap key={`${session?.userId}:${campaignId}`} campaignId={campaignId!} neighborhood={capture.data.neighborhood} />;
  if (session?.pilotMode && !active.isPending && !campaignId && !active.isError) return session.role === "manager" ? <Redirect to="/pilot-setup" /> : <p>Your account is active. Ask John or Erica to select you in Georgia pilot setup, then reload Field.</p>;
  if (session?.role === "manager") return <Redirect to={campaignId ? `/territory?campaignId=${campaignId}` : "/territory"} />;
  if (invalidCampaign) return <p role="alert">Invalid campaign. Open Field from your account.</p>;
  if (active.isError || zonesQuery.isError || homesQuery.isError || tintQuery.isError) return <p role="alert">Your assignments could not be verified. Reload or contact your manager.</p>;
  if (!session || zonesQuery.isPending || (rawCampaign === null && active.isPending)) return <p role="status">Opening your assigned map…</p>;
  if (!campaignId) return <p>No active campaign assigned. Ask your manager for an assignment.</p>;
  if (homesQuery.isPending || tintQuery.isPending) return <p role="status">Loading your assigned doors…</p>;
  const zones = assignedZonesForCampaign(zonesQuery.data?.zones ?? [], campaignId, session.userId);
  const zone = zones.find(z => z.id === chosenId) ?? zones[0];
  function nextZone() {
    const next = nextAssignedZoneId(zones, zone?.id ?? null);
    setChosenId(next);
    try { if (next !== null) localStorage.setItem(storageKey, String(next)); } catch { /* Memory-only selection is sufficient. */ }
  }
  if (!zone) {
    // Legacy neighborhood assignments remain usable; never invent a zone or
    // choose from the manager's unrestricted territory listing.
    const first = [...(homesQuery.data ?? [])].sort((a, b) => a.neighborhoodId - b.neighborhoodId || a.id - b.id)[0];
    return first ? <Redirect to={`/neighborhoods/${first.neighborhoodId}?campaignId=${campaignId}&map=full`} /> :
      <p>{capture.data?.enabled ? <Link href={`/my-zone?campaignId=${campaignId}`}>Open Georgia field capture — no assigned zone needed</Link> : "No mapped doors or zones assigned yet. Ask your manager to assign your working area."}</p>;
  }
  const homes = homesForAssignedZone(homesQuery.data ?? [], zone, tintQuery.data!);
  return <ZoneMap key={`${campaignId}:${zone.id}`} zone={zone} homes={homes} tint={tintQuery.data!} index={zones.findIndex(z => z.id === zone.id)} total={zones.length} onNext={nextZone} />;
}

function ZoneMap({ zone, homes, tint, index, total, onNext }: { zone: ManagerZone; homes: HomeRecord[]; tint: RepZoneTint; index: number; total: number; onNext: () => void }) {
  const [target, setTarget] = useState<HomeTarget | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);
  const { session } = useSession();
  const neighborhoodId = homes[0]?.neighborhoodId ?? zone.neighborhoods[0]?.id;
  const neighborhood = useQuery({ queryKey: ["neighborhood", neighborhoodId, tint.campaignId], queryFn: () => api.getNeighborhood(neighborhoodId!, tint.campaignId), enabled: !!neighborhoodId });
  // A cached selection can become revoked; never leave its form mounted.
  const selected = target && homes.some(h => h.id === target.homeId && h.neighborhoodId === target.neighborhoodId) ? target : null;
  const matches = query.trim() ? homes.filter(h => h.fullAddress.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8) : [];
  const nb = neighborhood.data;
  const centerHome = homes.find(h => h.latitude !== null && h.longitude !== null);
  const lat = centerHome?.latitude ?? nb?.latitude;
  const lng = centerHome?.longitude ?? nb?.longitude;
  const selectedTint = { ...tint, zones: tint.zones.filter(z => z.zoneId === zone.id), unslicedPoints: [] };
  return <div className="fixed inset-0 z-40 flex min-h-0 flex-col gap-2 bg-white p-2 sm:p-4" aria-label="Assigned zone map">
    <div className="flex shrink-0 items-center justify-between gap-2 border-b pb-2">
      <div className="min-w-0"><p className="font-semibold">Field map</p><p className="truncate text-xs text-slate-600" data-testid="current-zone">{zone.name} · {index + 1} of {total}</p></div>
      <Button type="button" variant="outline" className="min-h-11 shrink-0" onClick={onNext} disabled={total < 2} aria-label={total > 1 ? "My zone — next assigned zone" : "My zone — only assigned zone"}>My zone{total > 1 ? " →" : ""}</Button>
      <Link href={`/territory?campaignId=${tint.campaignId}`} className="flex min-h-11 items-center text-sm text-emerald-800">Back</Link>
      <Link href={`/my-zone?campaignId=${tint.campaignId}`} className="flex min-h-11 items-center text-sm text-emerald-800">Field capture</Link>
    </div>
    <div className="relative z-20 shrink-0">
      <input aria-label="Find a home in my zone" placeholder="Find a home in my zone" value={query} onChange={e => setQuery(e.target.value)} className="min-h-12 w-full rounded-lg border px-3 text-sm" />
      {query.trim() && <div className="absolute left-0 right-0 top-12 max-h-52 overflow-y-auto rounded-lg border bg-white shadow-lg">
        {matches.length ? matches.map(home => <button key={home.id} className="block min-h-11 w-full border-b px-3 py-2 text-left text-sm" onClick={() => { setTarget({ homeId: home.id, campaignId: tint.campaignId, neighborhoodId: home.neighborhoodId, displayAddress: home.fullAddress, latitude: home.latitude, longitude: home.longitude, parcelId: home.parcelId ?? null, currentStatus: home.currentStatus }); setQuery(""); }}>{home.fullAddress}</button>) : <p className="p-3 text-sm">No matching assigned home in this zone.</p>}
      </div>}
    </div>
    {neighborhood.isError ? <p role="alert">The assigned map could not be loaded.</p> : neighborhood.isPending && neighborhoodId ? <p role="status">Loading zone map…</p> : nb && lat != null && lng != null ?
      <NeighborhoodDetailMap nb={nb} homes={homes} campaignId={tint.campaignId} centerLat={lat} centerLng={lng} hull={zone.boundary ?? zone.hullPolygon} zoneColor={zone.color} zoneTint={selectedTint} expanded onHomeClick={setTarget} /> :
      <p>This zone has no mapped coordinates yet. Ask your manager to load its doors.</p>}
    <div className="shrink-0 text-xs text-slate-600">
      <p>{homes.length} assigned homes · Tap a home to review or log it.</p>
      <details><summary className="flex min-h-11 cursor-pointer items-center text-emerald-800">Neighborhood details / add a door</summary><div className="max-h-32 overflow-y-auto">{zone.neighborhoods.map(n => <Link key={n.id} href={`/neighborhoods/${n.id}?campaignId=${tint.campaignId}&map=full`} className="block min-h-11 p-2">{n.name}</Link>)}</div></details>
    </div>
    <VisitSheet open={!!selected} onClose={() => setTarget(null)} title="Review Door">
      {selected && <VisitLogForm key={selected.homeId} neighborhoodId={selected.neighborhoodId} homeId={selected.homeId} campaignId={selected.campaignId} initialAddress={selected.displayAddress} initialLat={selected.latitude ?? undefined} initialLng={selected.longitude ?? undefined} sourceLabel="Assigned zone home" readOnly={selected.currentStatus === "booked" && session?.role !== "manager"} onDone={() => setTarget(null)} />}
    </VisitSheet>
  </div>;
}
