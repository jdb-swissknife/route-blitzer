import { useEffect, useState } from "react";
import { useRoute } from "wouter";

type Handoff = {
  state: string; username: string; userId: number; role: string;
  team_name: string; teamId: number; workspace_name: string; workspaceId: number;
  campaign_name: string; campaignId: number; installerRef: string;
  region: string; stateCode: string; fieldPath: string; disclosure: string;
  membershipId: number; expiresAt: string; reference: string;
  productCodes: string[];
};

export default function WorkspaceHandoff() {
  const [, params] = useRoute("/workspace-handoff/:reference");
  const [value, setValue] = useState<Handoff | null>(null);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    document.title = "Pulsia Field · Confirm connected handoff";
    const controller = new AbortController();
    setValue(null); setError(""); setConfirmed(false);
    fetch(`/api/workspace-handoff/${encodeURIComponent(params?.reference || "")}${window.location.search}`, { credentials:"include", cache:"no-store", signal:controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Handoff unavailable for this account and scope. Stop and contact your manager.");
        const data = await response.json();
        if (data.state !== "connected_scope_verified" || data.fieldPath !== `/territory?campaignId=${data.campaignId}` || !Number.isSafeInteger(data.campaignId)) throw new Error("Invalid handoff context");
        setValue(data);
      }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [params?.reference]);
  async function enter() {
    if (!value || !confirmed) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/workspace-handoff/${encodeURIComponent(params?.reference || "")}${window.location.search}`, { credentials:"include", cache:"no-store" });
      const fresh = await response.json();
      if (!response.ok || JSON.stringify(fresh) !== JSON.stringify(value)) throw new Error("Scope changed or unavailable. Reload and confirm before continuing.");
      window.location.assign(value.role === "rep" ? `/my-zone?campaignId=${value.campaignId}` : value.fieldPath);
    } catch (e) { setValue(null); setError(e instanceof Error ? e.message : "Handoff unavailable"); setBusy(false); }
  }
  return <section className="mx-auto max-w-2xl space-y-4 p-4" aria-label="Workspace handoff">
    <h1 className="text-2xl font-bold">Pulsia Field — confirm your connected scope</h1>
    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Synthetic practice only. No real customer data or live Field authorization.</p>
    {error ? <p role="alert">{error}</p> : !value ? <p role="status">Pulsia Field is verifying identity and campaign…</p> : <>
      <dl className="space-y-3 rounded-xl border bg-white p-4 text-sm">
        <div><dt className="font-semibold">Account and role</dt><dd>{value.username} · Account {value.userId} · {value.role}</dd></div>
        <div><dt className="font-semibold">Workspace and team</dt><dd>{value.workspace_name} · Workspace {value.workspaceId} · {value.team_name} · Team {value.teamId} · Membership {value.membershipId}</dd></div>
        <div><dt className="font-semibold">Installer, region and campaign</dt><dd>{value.installerRef} · {value.stateCode} / {value.region} · {value.campaign_name} · Campaign {value.campaignId}</dd></div>
        <div><dt className="font-semibold">Scope reference and availability</dt><dd>{value.reference} · {value.expiresAt ?? "Standing private staging — no rehearsal deadline"}</dd></div>
        <div><dt className="font-semibold">Reviewed rehearsal products</dt><dd>{value.productCodes.join(", ")} · availability is not recorded homeowner interest</dd></div>
      </dl>
      <p className="text-sm">{value.disclosure}</p>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I confirm this is my account, team, role and assigned connected campaign.</label>
      <button className="rounded-lg bg-emerald-700 px-4 py-3 text-white disabled:opacity-50" disabled={!confirmed || busy} onClick={() => void enter()}>{busy ? "Rechecking scope…" : "Continue to connected Field"}</button>
    </>}
  </section>;
}
