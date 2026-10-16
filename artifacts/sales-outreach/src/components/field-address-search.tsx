import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { validFieldAddress, type FieldAddressInput } from "../../../../lib/field-address";

export function FieldAddressSearch({ disabled, onSearch }: {
  disabled: boolean;
  onSearch: (input: FieldAddressInput) => Promise<string | undefined>;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [street, setStreet] = useState(""), [city, setCity] = useState(""), [zip, setZip] = useState("");
  const [pending, setPending] = useState(false), [status, setStatus] = useState("");
  const lock = useRef(false);
  const locked = disabled || pending;
  return <section aria-label="Start from a Georgia address" className="shrink-0">
    <Button variant="outline" className="min-h-11 w-full" disabled={locked}
      aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
      {expanded ? "Hide address search" : "Start from address"}
    </Button>
    {expanded && <form id={id} className="mt-2 space-y-2 rounded border p-2" onSubmit={async event => {
      event.preventDefault();
      if (locked || lock.current) return;
      const input = { street: street.trim(), city: city.trim(), zip: zip.trim() };
      if (!validFieldAddress(input)) { setStatus("Enter a street number, street and city. ZIP is optional; if supplied, use five digits."); return; }
      lock.current = true; setPending(true); setStatus("");
      try {
        const address = await onSearch(input);
        if (address) setStatus(`Showing ${address}. Address pin placed unless this door is already marked. Check the address, then choose the actual roof to start logging. No visit has been saved.`);
      } catch (error) { setStatus(error instanceof Error ? error.message.replace(/^\d{3}: /, "") : "Address lookup unavailable. Your draft is unchanged."); }
      finally { lock.current = false; setPending(false); }
    }}>
      <label className="block text-xs" htmlFor={`${id}-street`}>Street address</label>
      <input id={`${id}-street`} className="min-h-11 w-full rounded border px-2 text-base" required maxLength={160}
        autoComplete="off" placeholder="House number and street" value={street} disabled={locked}
        onChange={e => { setStreet(e.target.value); setStatus(""); }} />
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
        <div><label className="block text-xs" htmlFor={`${id}-city`}>City, Georgia</label>
          <input id={`${id}-city`} className="min-h-11 w-full rounded border px-2 text-base" required maxLength={80}
            autoComplete="off" value={city} disabled={locked} onChange={e => { setCity(e.target.value); setStatus(""); }} /></div>
        <div><label className="block text-xs" htmlFor={`${id}-zip`}>ZIP (optional)</label>
          <input id={`${id}-zip`} className="min-h-11 w-full rounded border px-2 text-base" maxLength={5} pattern="[0-9]{5}"
            inputMode="numeric" autoComplete="off" value={zip} disabled={locked} onChange={e => { setZip(e.target.value); setStatus(""); }} /></div>
      </div>
      <Button type="submit" className="min-h-11 w-full" disabled={locked}>{pending ? "Finding address…" : "Find on map"}</Button>
      <p className="text-xs text-slate-600">Drops one provisional address pin — not your GPS location or a confirmed roof. Your current draft is kept.</p>
      <p className="text-xs text-slate-600">Uses the U.S. Census geocoder. The address is sent only when you press Find on map.</p>
      {status && <p role="status" className="text-xs">{status}</p>}
    </form>}
  </section>;
}
