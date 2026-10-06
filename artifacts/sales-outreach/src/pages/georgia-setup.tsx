import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { fetchAPI } from "@/lib/api";
import { useSession } from "@/lib/use-session";
import { Button } from "@/components/ui/button";

export type GeorgiaReadiness = { writePaused: boolean; preflightAllowed: boolean; setupWindow: {expiresAt: string} | null; campaignId: number | null; campaignName: string; startDate: string; endDate: string; members: {id: number; userId: number; name: string; role: string; status: string; selected: boolean}[] };
export function useGeorgiaReadiness(enabled = true) {
  return useQuery({ queryKey: ["georgia-readiness"], queryFn: () => fetchAPI<GeorgiaReadiness>("/field-capture/readiness"), enabled, refetchInterval: 15000 });
}
const roster = [{firstName:"John",lastName:"Bird",role:"manager"},{firstName:"Erica",lastName:"Torres",role:"manager"},{firstName:"Julian",lastName:"Rodriguez",role:"rep"},{firstName:"Ilia",lastName:"Kvasha",role:"rep"}];
export default function GeorgiaSetup() {
  const { session } = useSession();
  const readiness = useGeorgiaReadiness(!!session?.pilotMode);
  const client = useQueryClient();
  const [selected, setSelected] = useState<number[]>([]);
  const [invitation, setInvitation] = useState<{username:string; token:string; expiresAt:string}|null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!session?.pilotMode || session.role !== "manager") return <p>Manager access required. <Link href="/my-zone">Open Field</Link></p>;
  if (readiness.isPending) return <p role="status">Checking Georgia setup…</p>;
  if (readiness.isError) return <p role="alert">Could not verify pilot setup. Reload before continuing.</p>;
  const r = readiness.data;
  const ownMembership = r.members.find(m => m.userId === session.userId)?.id;
  const ids = [...new Set([...selected, ...(ownMembership ? [ownMembership] : [])])];
  async function prepare() {
    setBusy(true); setError(""); setSaved(false);
    try {
      await fetchAPI("/field-capture/setup", {method:"POST",body:JSON.stringify({name:r.campaignName,startDate:r.startDate,endDate:r.endDate,teamMembershipIds:ids,acknowledge:"Georgia GPS capture; no imported homes; team-shared pins"})});
      await client.invalidateQueries({queryKey:["georgia-readiness"]});
      await client.invalidateQueries({queryKey:["active-campaign"]});
      setSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Setup did not complete"); }
    finally { setBusy(false); }
  }
  async function invite(person: typeof roster[number]) {
    setBusy(true); setError(""); setInvitation(null);
    try { setInvitation(await fetchAPI("/manager/invites", {method:"POST",body:JSON.stringify({...person,deliveryMode:"private_forward"})})); }
    catch (e) { setError(e instanceof Error ? e.message : "Invite did not complete"); }
    finally { setBusy(false); }
  }
  return <section className="mx-auto max-w-xl space-y-4 p-3">
    <h1 className="text-xl font-semibold">Georgia pilot setup</h1>
    <p>{r.writePaused ? "Field capture is paused pending device acceptance. Account setup does not unlock capture." : "Field capture is enabled. John is the stop owner."}</p>
    <p className="text-sm">Georgia statewide · Solar-first with full HVAC logging · Solar / detached residential are editable defaults, not inferred qualification · Pilot through {new Date(`${r.endDate}T12:00:00Z`).toLocaleDateString("en-US", {month:"long",day:"numeric",year:"numeric",timeZone:"America/New_York"})} · America/New_York. No imported homes, county or ZIP selection.</p>
    <p className="text-sm">Solar opens first. Expand HVAC when discussed to log equipment age, condition, gas/electric service and reported HEAR eligibility. Choose Solar, HVAC or Solar + HVAC for the outcome; record product interest explicitly. Notes, consented recording, callbacks, appointments and closer handoffs support both offerings.</p>
    {r.writePaused && !r.setupWindow && <p role="alert">Setup window is closed. Contact John to arrange a bounded maintenance window.</p>}
    <h2 className="font-semibold">1. Individual invitations</h2>
    <p className="text-sm">Create a private link, then forward it only to that named person. No email is required and nothing is sent automatically. Each person chooses their own password. Do not open another person’s invite to test it.</p>
    {roster.map(person => { const name=`${person.firstName} ${person.lastName}`; const m=r.members.find(m=>m.name===name); return <div key={name} className="flex items-center justify-between gap-2 border-b py-2"><span>{name}<br/><small>{person.role === "manager" ? "Manager + setter/closer" : "Setter/closer · no manager access"}</small></span>{m ? <span className="text-sm">Account present · {m.status}</span> : <Button disabled={busy} variant="outline" onClick={()=>invite(person)}>Create private link for {person.firstName}</Button>}</div>; })}
    {invitation && <div className="space-y-2 rounded border p-3"><p>Private invitation for {invitation.username}. Expires {new Date(invitation.expiresAt).toLocaleString()}.</p><input readOnly aria-label="Private invitation URL" value={`${window.location.origin}/invite/${invitation.token}`} className="w-full border p-2"/><Button onClick={async()=>{try { await navigator.clipboard.writeText(`${window.location.origin}/invite/${invitation.token}`); } catch {setError("Copy unavailable; select the private URL manually.");}}}>Copy private link</Button><Button variant="outline" onClick={()=>setInvitation(null)}>Hide link</Button></div>}
    <h2 className="font-semibold">2. Select participating accounts</h2>
    <p className="text-sm">After each person accepts, select them here and prepare/update the map. Your own membership is included. Existing selected members are preserved; this does not remove anyone.</p>
    {r.members.filter(m=>m.status==="active").map(m=><label key={m.id} className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={ids.includes(m.id)} disabled={m.id===ownMembership} onChange={e=>setSelected(e.target.checked?[...selected,m.id]:selected.filter(id=>id!==m.id))}/>{m.name} · {m.selected?"selected in campaign":"not selected yet"}</label>)}
    <Button onClick={prepare} disabled={busy || !ownMembership}>Prepare / update Georgia map</Button>
    {saved && <p role="status">Campaign selection saved and checked. Open Field, or return here after another invitation is accepted.</p>}
    {error && <p role="alert">{error}</p>}
    <p><Link href="/my-zone" className="text-emerald-800 underline">Open working map</Link></p>
    <p className="text-sm">Daily use: sign in with your full-name username and password → working map. Regrid stays separate. Before first shift, John/Erica coordinate a phone GPS, recording-consent, save/reload/playback and closer-handoff check.</p>
  </section>;
}
