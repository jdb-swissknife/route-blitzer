import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ParcelPrefill, ParcelResult, ParcelSelection, OwnerContactChoice } from '../../../../lib/parcel-prefill';
import { ownerPersonOptions, ownerNameReviewAllowed, reviewedOwnerPerson, type OwnerPersonOption } from '../../../../lib/parcel-owner';
import { hasCompleteAddress, parcelKey } from '../../../../lib/parcel-prefill';
export type { ParcelSelection } from '../../../../lib/parcel-prefill';
export function ParcelPrefillPanel({ lat, lon, accuracy, mode, campaignId, onConfirm, onBlocked, onOutlines, onNotThisHouse, manualEntry, onUseOwnerName, canUseOwnerName, initialResult, requireParcel = false }: {
  lat: number; lon: number; accuracy?: number; mode: 'gps' | 'tap'; campaignId: number;
  onConfirm: (selection: ParcelSelection, address?: string) => void; onBlocked: (blocked: boolean) => void;
  onOutlines?: (candidates: ParcelPrefill[]) => void; onNotThisHouse?: () => void; manualEntry: boolean;
  onUseOwnerName?: (person: OwnerPersonOption, choice: OwnerContactChoice) => void; canUseOwnerName?: boolean;
  initialResult?: ParcelResult; requireParcel?: boolean;
}) {
  const [result, setResult] = useState<ParcelResult | null>(null), [candidate, setCandidate] = useState<ParcelPrefill | null>(null);
  const [busy, setBusy] = useState(true), [manual, setManual] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [complete, setComplete] = useState(''), [owner, setOwner] = useState(''), [greeting, setGreeting] = useState('');
  const [notice, setNotice] = useState(''), [attempt, setAttempt] = useState(0);
  const [houseNumberConfirmed, setHouseNumberConfirmed] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false), [reviewFirst, setReviewFirst] = useState(''), [reviewLast, setReviewLast] = useState('');
  const [reviewVerified, setReviewVerified] = useState(false);
  const missingCountyNumber = !!candidate && (!candidate.addressNumber || /^0+$/.test(candidate.addressNumber));
  const canConfirm = hasCompleteAddress(complete) && (!missingCountyNumber || houseNumberConfirmed);
  const people = candidate && !candidate.isEntity && !candidate.ownerAmbiguous ? ownerPersonOptions(candidate.ownerRaw, candidate.owner2Raw) : [];
  const reviewAllowed = !!candidate && !candidate.isEntity && candidate.ownerAmbiguous && ownerNameReviewAllowed(candidate.ownerRaw, candidate.owner2Raw);
  const reviewedPerson = candidate ? reviewedOwnerPerson(candidate.ownerRaw, candidate.owner2Raw, { firstName: reviewFirst, lastName: reviewLast }) : null;
  const selection = (display = owner, name = greeting): ParcelSelection => ({ confirmationToken: candidate!.confirmationToken!, confirmed: true,
    ownerDisplay: display, ownerGreeting: candidate!.isEntity ? '' : name, ...(missingCountyNumber && houseNumberConfirmed ? {houseNumberConfirmed: true as const} : {}) });
  const mounted = useRef(true), untouched = useRef(true), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({ onConfirm, onBlocked, onOutlines }); callbacks.current = { onConfirm, onBlocked, onOutlines };
  const typed = useRef(manualEntry); typed.current = manualEntry;
  function choose(p: ParcelPrefill) { setCandidate(p); setComplete(p.completeAddress); setOwner(p.ownerDisplay); setGreeting(''); setHouseNumberConfirmed(false); setConfirmed(false); setManual(false); setReviewOpen(false); setReviewFirst(''); setReviewLast(''); setReviewVerified(false); callbacks.current.onBlocked(true); }
  useEffect(() => {
    mounted.current = true; let ctrl = new AbortController(); let retry: ReturnType<typeof setTimeout> | undefined; let active = true;
    untouched.current = true; setBusy(true); setCandidate(null); setConfirmed(false);
    callbacks.current.onBlocked(requireParcel);
    if(initialResult && attempt===0){
      setResult(initialResult);setBusy(false);callbacks.current.onOutlines?.(initialResult.candidates);
      if(initialResult.status==='ok' && !initialResult.ambiguous && initialResult.candidates[0])choose(initialResult.candidates[0]);
      return ()=>{active=false;mounted.current=false;};
    }
    const run = async (background: boolean) => {
      if (!active) return;
      if (background) ctrl = new AbortController();
      const budget = setTimeout(() => ctrl.abort(), 4300);
      try {
        const params = new URLSearchParams({ lat: String(lat), lon: String(lon), mode, campaignId: String(campaignId), ...(accuracy === undefined ? {} : { accuracy: String(accuracy) }), ...(attempt ? { refresh: 'true' } : {}) });
        const response = await fetch('/api/parcel-prefill/lookup?' + params, { credentials: 'include', signal: ctrl.signal });
        if(!response.ok)throw new Error('Parcel lookup failed');
        const data = await response.json() as ParcelResult;
        if (!active || ctrl.signal.aborted) return;
        setResult(data); callbacks.current.onOutlines?.(data.candidates ?? []);
        if (data.status === 'ok' && data.candidates.length) {
          // Late retry never overwrites what the rep typed. Offer instead.
          if (!background && !typed.current && untouched.current && !data.ambiguous) choose(data.candidates[0]);
          else if (background) setNotice('County data is available. Choose Fill from county data to review; nothing you typed was overwritten.');
        } else {
          setNotice(data.status === 'unsupported' ? 'No parcel data for this location or pilot access. Enter the address manually.' : 'No parcel data, enter the address');
          if (!background && data.status !== 'unsupported') retry = setTimeout(() => { void run(true); }, 1000);
        }
      } catch {
        if (active) {
          setNotice('No parcel data, enter the address');
          if (!background) retry = setTimeout(() => { void run(true); }, 1000);
        }
      }
      finally { clearTimeout(budget); if (active) setBusy(false); }
    };
    // A settled GPS fix arrives from the caller. One request per door; explicit
    // map taps are distinct selections, not a continuous GPS subscription.
    timer.current = setTimeout(() => { void run(false); }, 150);
    return () => { active = false; mounted.current = false; ctrl.abort(); clearTimeout(timer.current!); if (retry) clearTimeout(retry); };
  }, [lat, lon, accuracy, mode, campaignId, attempt, initialResult, requireParcel]);
  useEffect(() => {
    if (!manualEntry) return;
    untouched.current = false;
    if (confirmed) { setConfirmed(false); setManual(false); callbacks.current.onBlocked(true); }
    else { setManual(true); callbacks.current.onBlocked(requireParcel); }
    // Only a new manual-address edit invalidates confirmation. Confirming the
    // card resets manualEntry in the caller; owner/name edits do not trigger it.
  }, [manualEntry]);
  function confirm() {
    if (!candidate?.confirmationToken || !canConfirm) return;
    setConfirmed(true); callbacks.current.onBlocked(false);
    callbacks.current.onConfirm(selection(), complete);
  }
  function editOwner(value: string) {
    setOwner(value);
    if (confirmed && candidate?.confirmationToken) callbacks.current.onConfirm(selection(value));
  }
  async function wrongOwner() {
    if (!candidate?.confirmationToken) return;
    const r = await fetch('/api/parcel-prefill/report-wrong-owner', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmationToken: candidate.confirmationToken, lat, lon, campaignId }) });
    if (r.ok) { setNotice('Cached owner invalidated. Original provenance on saved visits is unchanged.'); setAttempt(a => a + 1); }
    else setNotice('Could not invalidate cached owner. You can edit the owner label manually.');
  }
  return <section className="rounded border border-slate-200 p-3 space-y-2" aria-label="County parcel pre-fill">
    <div aria-label="Name filling" className="space-y-1">
      <p className="text-sm font-medium">Fill contact name</p>
      <p className="text-xs">Confirm the property, then choose the person you spoke with below. Names are never filled automatically or used to overwrite your entry.</p>
      {busy ? <p role="status" className="text-xs">Checking county owner names…</p> : !candidate ?
        <p role="status" className="text-xs">Select the correct county property below to see its name-filling options. If no county record is available, enter the resident's first and last name manually.</p> :
        people.length === 0 && !reviewAllowed && <p role="status" className="text-xs">{candidate.isEntity ?
          'The county lists a company, trust or other entity, not a resident. Ask for the resident and enter their first and last name manually.' :
          'This county record has an incomplete or uncertain owner name that cannot safely fill a contact. Ask for the resident and enter their first and last name manually.'}</p>}
    </div>
    {busy && <p role="status" className="text-xs">Finding address... {requireParcel ? 'Wait for the tapped roof parcel.' : 'You can enter the address manually now.'}</p>}
    {notice && <p role="status" className="text-xs">{notice}</p>}
    {!confirmed && (!candidate || manual) && result?.status === 'ok' && <div>
      <p className="text-sm">{result.ambiguous ? 'Choose the property' : 'Choose an address'}</p>
      {result.candidates.map(p => <Button className="my-1 w-full whitespace-normal h-auto min-h-11" variant="outline" key={parcelKey(p)} onClick={() => choose(p)}>{p.completeAddress || 'Numberless parcel — manual address needed'}</Button>)}
    </div>}
    {candidate && (!manual || confirmed) && <div className="space-y-2" aria-label="Parcel confirm card">
      {candidate.stale && <p role="status" className="text-xs text-amber-800">Address data may be outdated — verify carefully.</p>}
      <label className="block text-xs">Complete property address for confirmation<Input aria-label="Complete property address for confirmation" value={complete} onChange={e => { setComplete(e.target.value); setHouseNumberConfirmed(false); if (confirmed) { setConfirmed(false); callbacks.current.onBlocked(true); } }} /></label>
      {missingCountyNumber && <label className="flex items-center gap-2 text-xs min-h-11"><input type="checkbox" checked={houseNumberConfirmed} onChange={e => setHouseNumberConfirmed(e.target.checked)} />I checked the house number at this door</label>}
      <label className="block text-xs">Owner of record<Input aria-label="Owner of record" value={owner} onChange={e => editOwner(e.target.value)} /></label>
      {candidate.ownerAmbiguous && <p className="text-xs">Name order/continuation uncertain — review the source lines, do not infer a spouse.</p>}
      <details className="text-xs"><summary className="min-h-9">Original owner source lines</summary><p>Owner raw: {candidate.ownerRaw}</p>{candidate.owner2Raw && <p>Owner2 raw (continuation, not necessarily a person): {candidate.owner2Raw}</p>}</details>
      {candidate.isEntity ? <p className="text-xs">Entity: ask for the resident</p> : <label className="block text-xs">Greeting name (only if you explicitly confirm it)<Input aria-label="Rep-confirmed greeting name" value={greeting} onChange={e => { setGreeting(e.target.value); if (confirmed) callbacks.current.onConfirm(selection(owner, e.target.value)); }} /></label>}
      {candidate.badges.map(b => <p className="text-xs" key={b}>{b}</p>)}
      <p className="text-xs">Owner of record is not automatically the person at the door. Confirm who you spoke with or enter the resident contact independently. No advertising mail or owner-data distribution.</p>
      {onUseOwnerName && people.length > 0 && <div className="space-y-1" aria-label="Use confirmed owner name">
        {people.length > 1 && <p className="text-xs">Multiple recorded owner names — choose only the person you spoke with.</p>}
        {people.map((person, personIndex) => <Button key={personIndex} type="button" variant="outline" className="w-full whitespace-normal h-auto min-h-11"
          disabled={!confirmed || !canUseOwnerName || !candidate.confirmationToken}
          onClick={() => onUseOwnerName(person, { personIndex, confirmedAtDoor: true, confirmationToken: candidate.confirmationToken! })}>
          I spoke with {person.firstName} {person.lastName} — use name
        </Button>)}
        {!confirmed && <p className="text-xs">Confirm the property address first. Then one click fills First name and Last name.</p>}
        {confirmed && !canUseOwnerName && <p className="text-xs">Your entered name is not overwritten. Keep it, or clear both name fields before using this shortcut.</p>}
      </div>}
      {onUseOwnerName && reviewAllowed && <div className="space-y-2" aria-label="Review recorded owner name">
        <Button type="button" variant="outline" className="w-full min-h-11" disabled={!confirmed || !canUseOwnerName || !candidate.confirmationToken}
          onClick={() => { setReviewOpen(true); setReviewVerified(false); }}>Review recorded name</Button>
        {!confirmed && <p className="text-xs">Confirm the property address first, then review the full name.</p>}
        {confirmed && !canUseOwnerName && <p className="text-xs">Your entered name is not overwritten. Clear both name fields before reviewing this shortcut.</p>}
        {reviewOpen && <div className="space-y-2 rounded border p-2">
          <p className="text-xs break-words">Recorded name (unchanged): {candidate.ownerRaw}</p>
          <p className="text-xs">No name order is assumed. Ask the person to verify their given name(s) and surname(s), then enter both below.</p>
          <label className="block text-xs">First / given name(s)<Input aria-label="Reviewed first name" maxLength={100} value={reviewFirst} onChange={e => { setReviewFirst(e.target.value); setReviewVerified(false); }} /></label>
          <label className="block text-xs">Last / surname(s)<Input aria-label="Reviewed last name" maxLength={100} value={reviewLast} onChange={e => { setReviewLast(e.target.value); setReviewVerified(false); }} /></label>
          <label className="flex items-start gap-2 text-xs min-h-11"><input type="checkbox" checked={reviewVerified} onChange={e => setReviewVerified(e.target.checked)} />I verified this name and its first/last-name split with the person at the door</label>
          <Button type="button" className="w-full min-h-11" disabled={!confirmed || !canUseOwnerName || !candidate.confirmationToken || !reviewVerified || !reviewedPerson}
            onClick={() => { if (reviewedPerson && candidate.confirmationToken) { onUseOwnerName(reviewedPerson, { personIndex: 0, confirmedAtDoor: true, confirmationToken: candidate.confirmationToken, reviewedName: reviewedPerson }); setReviewOpen(false); } }}>Use reviewed name</Button>
          <Button type="button" variant="outline" onClick={() => { setReviewOpen(false); setReviewFirst(''); setReviewLast(''); setReviewVerified(false); }}>Cancel name review</Button>
          <p className="text-xs">This remains county-derived information. Edits retain the no-advertising-mail restriction.</p>
        </div>}
      </div>}
      {!hasCompleteAddress(complete) && <p className="text-xs text-amber-800">Enter the house number, city, GA and ZIP. County street-only data cannot be saved as a complete home address.</p>}
      {!confirmed ? <div className="flex gap-2"><Button onClick={confirm} disabled={!canConfirm}>Confirm</Button><Button variant="outline" onClick={() => { setManual(true); untouched.current = false; callbacks.current.onBlocked(true); onNotThisHouse?.(); }}>Not this house</Button></div> : <p role="status" className="text-xs">Address confirmed.</p>}
      <Button variant="outline" onClick={() => { void wrongOwner(); }}>Report wrong owner</Button>
    </div>}
    {!requireParcel && !confirmed && <Button variant="outline" onClick={() => { setManual(true); untouched.current = false; callbacks.current.onBlocked(false); }}>Enter everything manually</Button>}
  </section>;
}
