import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, CheckCircle2, Mic, RefreshCw, Send, ShieldAlert } from "lucide-react";
import { api, type KnowledgeCaptureRecord } from "@/lib/api";
import { ConversationRecorder, type PendingConversation } from "@/components/visit-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the recording"));
    reader.readAsDataURL(blob);
  });
}

function draftText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function draftList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

type ManualDraft = {
  title: string;
  topic: string;
  principle: string;
  situation: string;
  rules: string[];
  goodExamples: string[];
  badExamples: string[];
  triggerPhrases: string[];
  aiShouldDo: string[];
  aiShouldNeverDo: string[];
  complianceNotes: string;
  sourceConfidence: "high" | "medium" | "low" | "unknown";
};

const EMPTY_MANUAL_DRAFT: ManualDraft = {
  title: "", topic: "", principle: "", situation: "", rules: [], goodExamples: [], badExamples: [],
  triggerPhrases: [], aiShouldDo: [], aiShouldNeverDo: [], complianceNotes: "", sourceConfidence: "unknown",
};

function manualDraftFrom(value: Record<string, unknown> | null | undefined): ManualDraft {
  const sourceConfidence = value?.sourceConfidence;
  return {
    title: draftText(value?.title), topic: draftText(value?.topic), principle: draftText(value?.principle), situation: draftText(value?.situation),
    rules: draftList(value?.rules), goodExamples: draftList(value?.goodExamples), badExamples: draftList(value?.badExamples),
    triggerPhrases: draftList(value?.triggerPhrases), aiShouldDo: draftList(value?.aiShouldDo), aiShouldNeverDo: draftList(value?.aiShouldNeverDo),
    complianceNotes: draftText(value?.complianceNotes), sourceConfidence: sourceConfidence === "high" || sourceConfidence === "medium" || sourceConfidence === "low" ? sourceConfidence : "unknown",
  };
}

function ManualDraftEditor({ draft, onChange }: { draft: ManualDraft; onChange: (draft: ManualDraft) => void }) {
  const update = <K extends keyof ManualDraft>(key: K, value: ManualDraft[K]) => onChange({ ...draft, [key]: value });
  const updateList = (key: "rules" | "goodExamples" | "badExamples" | "triggerPhrases" | "aiShouldDo" | "aiShouldNeverDo", value: string) => update(key, value.split("\n").map((item) => item.trim()).filter(Boolean));
  const listText = (value: string[]) => value.join("\n");
  return <details open className="rounded-md border border-emerald-100 bg-emerald-50/40 p-3">
    <summary className="cursor-pointer text-sm font-semibold text-emerald-900">Manual Erica knowledge draft</summary>
    <p className="mt-1 text-xs text-slate-600">Create a human-authored draft from the cleaned transcript. One item per line in list fields. This draft is not approved until manager review.</p>
    <div className="mt-3 grid gap-3 md:grid-cols-2">
      <div><Label>Title</Label><input className="mt-1 min-h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={draft.title} onChange={(event) => update("title", event.target.value)} /></div>
      <div><Label>Topic</Label><input className="mt-1 min-h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={draft.topic} onChange={(event) => update("topic", event.target.value)} /></div>
      <div><Label>Principle</Label><Textarea rows={3} value={draft.principle} onChange={(event) => update("principle", event.target.value)} /></div>
      <div><Label>Situation</Label><Textarea rows={3} value={draft.situation} onChange={(event) => update("situation", event.target.value)} /></div>
      <div><Label>Source confidence</Label><select className="mt-1 min-h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={draft.sourceConfidence} onChange={(event) => update("sourceConfidence", event.target.value as ManualDraft["sourceConfidence"])}><option value="unknown">Unknown</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div>
      <div><Label>Compliance notes</Label><Textarea rows={3} value={draft.complianceNotes} onChange={(event) => update("complianceNotes", event.target.value)} /></div>
      {([["rules", "Rules"], ["goodExamples", "Good examples"], ["badExamples", "Bad examples"], ["triggerPhrases", "Trigger phrases"], ["aiShouldDo", "AI should do"], ["aiShouldNeverDo", "AI should never do"]] as const).map(([key, label]) => <div key={key}><Label>{label} (one per line)</Label><Textarea rows={4} value={listText(draft[key])} onChange={(event) => updateList(key, event.target.value)} /></div>)}
    </div>
  </details>;
}

function statusLabel(capture: KnowledgeCaptureRecord): string {
  if (capture.transcriptionStatus === "transcribing") return "Transcribing";
  if (capture.transcriptionStatus === "drafting") return "Drafting";
  if (capture.transcriptionStatus === "transcription_error") return "Transcript unavailable — recording saved";
  if (capture.transcriptionStatus === "analysis_error") return "Draft unavailable — transcript saved";
  if (capture.approvalState === "in_review") return "In human review";
  if (capture.approvalState === "approved") return "Approved for governed knowledge";
  if (capture.approvalState === "rejected") return "Rejected — revision allowed";
  return capture.transcriptionStatus.replaceAll("_", " ");
}

function CaptureCard({ capture, onSelect }: { capture: KnowledgeCaptureRecord; onSelect: () => void }) {
  return <button type="button" onClick={onSelect} className="w-full rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-emerald-300">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-slate-900">{capture.structuredDraft?.title as string || capture.originalFilename || `Capture #${capture.id}`}</strong><Badge variant="outline">{statusLabel(capture)}</Badge></div>
    <p className="mt-1 text-xs text-slate-500">{capture.originType.replaceAll("_", " ")} · {capture.sourceKind.replaceAll("_", " ")} · {new Date(capture.updatedAt).toLocaleString()}</p>
    {capture.lastError && <p className="mt-2 text-xs text-amber-700">{capture.lastError}</p>}
  </button>;
}

export default function KnowledgeCapturesPage() {
  const listQuery = useQuery({ queryKey: ["knowledge-captures"], queryFn: api.listKnowledgeCaptures, refetchInterval: (query) => query.state.data?.some((item) => ["recorded", "transcribing", "drafting"].includes(item.transcriptionStatus)) ? 3000 : false });
  const [pending, setPending] = useState<PendingConversation | null>(null);
  const [consent, setConsent] = useState(false);
  const [sourceKind, setSourceKind] = useState("training_explanation");
  const [targetCorpus, setTargetCorpus] = useState("field_sales");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [sanitized, setSanitized] = useState("");
  const [privacyReviewed, setPrivacyReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState<ManualDraft>(EMPTY_MANUAL_DRAFT);
  const detailQuery = useQuery({ queryKey: ["knowledge-capture", selectedId], queryFn: () => api.getKnowledgeCapture(selectedId!), enabled: selectedId !== null });
  const selected = detailQuery.data ?? listQuery.data?.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    if (selected) {
      setSanitized(selected.sanitizedTranscript ?? "");
      setPrivacyReviewed(selected.privacyState === "reviewed" || selected.privacyState === "consent_confirmed");
      setManualDraft(manualDraftFrom(selected.editedDraft ?? selected.structuredDraft));
    }
  }, [selected]);

  const saveRecording = async () => {
    if (!pending) return;
    setBusy(true); setMessage(null);
    try {
      const capture = await api.uploadKnowledgeCapture({ base64: await readBlob(pending.blob), filename: pending.filename, mimeType: pending.mimeType, sourceKind, consentState: consent ? "confirmed" : undefined, targetCorpus });
      setPending(null); setSelectedId(capture.id); setMessage("Recording stored. Processing is asynchronous; the original remains in Route Blitzer.");
      await listQuery.refetch();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Recording could not be stored"); }
    finally { setBusy(false); }
  };

  const manualDraftPayload = () => ({
    ...manualDraft,
    governance: { observedGuidance: [], modelGeneralizations: [], unknowns: [], reviewRequirements: [] },
  });

  const saveDraft = async () => {
    if (!selected) return;
    setBusy(true); setMessage(null);
    try {
      await api.updateKnowledgeDraft(selected.id, { sanitizedTranscript: sanitized || null, privacyState: privacyReviewed ? "reviewed" : "review_required", sourceKind, targetCorpus, editedDraft: manualDraftPayload() });
      await listQuery.refetch(); await detailQuery.refetch(); setMessage("Draft review fields saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Draft could not be saved"); }
    finally { setBusy(false); }
  };

  const submitDraft = async () => {
    if (!selected) return;
    setBusy(true); setMessage(null);
    try { await api.submitKnowledgeCapture(selected.id, { sanitizedTranscript: sanitized || null, privacyState: privacyReviewed ? "reviewed" : "review_required", sourceKind, targetCorpus, editedDraft: manualDraftPayload() }); await listQuery.refetch(); await detailQuery.refetch(); setMessage("Submitted to the staging/review queue. It is not approved or searchable."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Draft could not be submitted"); }
    finally { setBusy(false); }
  };

  const refreshCaptures = async () => {
    setMessage(null);
    await listQuery.refetch();
    if (selectedId !== null) await detailQuery.refetch();
  };

  const retryAnalysis = async () => {
    if (!selected) return;
    setBusy(true); setMessage(null);
    try {
      await api.retryKnowledgeAnalysis(selected.id);
      await listQuery.refetch();
      await detailQuery.refetch();
      setMessage("Transcript cleanup retry queued. The saved recording and raw transcript were preserved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Analysis retry could not be queued"); }
    finally { setBusy(false); }
  };

  const retryTransfer = async () => {
    if (!selected) return;
    setBusy(true); setMessage(null);
    try {
      await api.retryKnowledgeTransfer(selected.id);
      await listQuery.refetch();
      await detailQuery.refetch();
      setMessage("Transfer retry queued.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Transfer retry could not be queued"); }
    finally { setBusy(false); }
  };

  return <div className="mx-auto max-w-6xl space-y-5 pb-12">
    <div><Link href="/" className="inline-flex items-center gap-1 text-sm text-emerald-700"><ArrowLeft className="h-4 w-4" /> Route Blitzer</Link><h1 className="mt-2 text-2xl font-bold text-slate-900">Erica knowledge capture</h1><p className="mt-1 text-sm text-slate-500">Record a standalone explanation, preserve the source, review the draft, and submit only selected content for human approval.</p></div>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Card className="p-4"><h2 className="flex items-center gap-2 font-semibold text-slate-900"><Mic className="h-4 w-4" /> Standalone recording</h2><p className="mt-1 text-xs text-slate-500">No residential visit is required. The browser keeps the blob until the server confirms storage.</p>
        <div className="mt-4 space-y-3"><div><Label>Source classification</Label><select className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={sourceKind} onChange={(event) => setSourceKind(event.target.value)}>{["training_explanation", "field_coaching", "company_policy", "customer_conversation", "customer_observation", "unknown"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></div><div><Label>Target corpus (server-managed)</Label><input readOnly className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm" value={targetCorpus} aria-label="Server-managed target corpus" /></div><label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span>Consent is confirmed, or this is a private rep-only training explanation. Customer conversation material requires consent and privacy review.</span></label><ConversationRecorder onReady={setPending} consentConfirmed={consent} />{pending && <div className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4" /> Recording ready ({Math.round(pending.blob.size / 1024)} KB). It has not been uploaded yet.<Button className="ml-3" size="sm" disabled={busy} onClick={saveRecording}>{busy ? "Saving…" : "Store recording"}</Button></div>}</div>
      </Card>
      <Card className="p-4"><div className="flex items-center justify-between gap-2"><div><h2 className="font-semibold text-slate-900">Capture and review queue</h2><p className="text-xs text-slate-500">Drafts are not approved knowledge and are excluded from coach retrieval.</p></div><Button variant="outline" size="sm" disabled={busy || listQuery.isFetching || detailQuery.isFetching} onClick={refreshCaptures}><RefreshCw className="mr-1 h-4 w-4" /> {listQuery.isFetching || detailQuery.isFetching ? "Refreshing…" : "Refresh"}</Button></div><div className="mt-4 space-y-2">{listQuery.data?.map((capture) => <CaptureCard key={capture.id} capture={capture} onSelect={() => setSelectedId(capture.id)} />)}{listQuery.data?.length === 0 && <p className="text-sm text-slate-500">No captures yet.</p>}</div></Card>
    </div>
    {selected && <Card className="space-y-4 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-slate-900">{selected.structuredDraft?.title as string || `Capture #${selected.id}`}</h2><p className="text-xs text-slate-500">{statusLabel(selected)} · revision {selected.revision} · analysis {selected.analysisModel || "not run"}</p></div><Badge variant="outline">Transfer: {selected.transferStatus}</Badge></div>{selected.rawTranscript && <div><Label>Immutable raw transcript</Label><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs text-slate-700">{selected.rawTranscript}</pre></div>}{selected.cleanedTranscript && <div><Label>Internal cleaned transcript</Label><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-emerald-50 p-3 text-xs text-slate-700">{selected.cleanedTranscript}</pre><p className="mt-1 text-xs text-slate-500">Deterministic editorial cleanup only; this is not privacy redaction or approved knowledge.</p></div>}{selected.privacyFindings && Object.entries(selected.privacyFindings).some(([, value]) => value) && <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">Privacy screening flagged possible source details for human review: {Object.entries(selected.privacyFindings).filter(([, value]) => value).map(([key]) => key).join(", ")}. Automated screening is not perfect.</p>}<div><Label>Sanitized transcript / selected excerpt for review</Label><Textarea rows={5} value={sanitized} onChange={(event) => setSanitized(event.target.value)} placeholder="Remove names, addresses, contact details, customer-specific promises, and unverified claims before submission." /></div><label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={privacyReviewed} onChange={(event) => setPrivacyReviewed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span><ShieldAlert className="mr-1 inline h-4 w-4 text-amber-600" />I completed the human privacy/source review. Automated screening is assistance, not a perfect redaction.</span></label><ManualDraftEditor draft={manualDraft} onChange={setManualDraft} />{selected.structuredDraft && <details><summary className="cursor-pointer text-sm font-medium text-slate-700">Structured Erica draft</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs">{JSON.stringify(selected.structuredDraft, null, 2)}</pre></details>}{selected.lastError && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">{selected.lastError}</p>}<div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={saveDraft}>Save review fields</Button><Button variant="outline" disabled={busy || !(selected.editedDraft ?? selected.structuredDraft) || selected.approvalState === "in_review" || selected.approvalState === "approved"} onClick={submitDraft}><Send className="mr-1 h-4 w-4" /> Submit for staging review</Button>{selected.transcriptionStatus === "analysis_error" && <Button variant="outline" disabled={busy} onClick={retryAnalysis}><RefreshCw className="mr-1 h-4 w-4" /> Retry cleanup</Button>}</div>{message && <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">{message}</p>}</Card>}
  </div>;
}
