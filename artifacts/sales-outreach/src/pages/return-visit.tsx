import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import { ArrowLeft, CalendarClock, CheckCircle2, FileText, MapPin, Phone, Play, UserRound } from "lucide-react";
import { api, type ReturnVisitBrief, type ReturnVisitOutcome, type VisitMedia } from "@/lib/api";
import { ConversationRecorder, type PendingConversation } from "@/components/visit-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const OUTCOMES: Array<{ value: ReturnVisitOutcome; label: string; description: string }> = [
  { value: "closed_won", label: "Closed won", description: "The customer agreed to move forward." },
  { value: "closed_lost", label: "Closed lost", description: "The customer declined this opportunity." },
  { value: "follow_up_required", label: "Follow-up required", description: "A concrete next contact is still needed." },
  { value: "rescheduled", label: "Rescheduled", description: "Create a new appointment and preserve this one." },
  { value: "no_show", label: "No-show", description: "The customer was not available." },
  { value: "customer_not_ready", label: "Customer not ready", description: "The customer asked for more time." },
  { value: "not_interested", label: "Not interested", description: "The customer is not pursuing the offer." },
];

const formatDateTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not captured";

const displayName = (brief: ReturnVisitBrief) => {
  const { closerFirstName, closerLastName, closerName } = brief.appointment;
  return [closerFirstName, closerLastName].filter(Boolean).join(" ") || closerName || "Unassigned";
};

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the recording"));
    reader.readAsDataURL(blob);
  });
}

function MediaStatus({ media }: { media: VisitMedia[] }) {
  const audioMedia = media.filter((item) => item.type === "audio");
  if (audioMedia.length === 0) return <p className="text-sm text-slate-500">No conversation evidence captured yet.</p>;
  return (
    <div className="space-y-2">
      {audioMedia.map((item) => (
        <div key={item.id} className="rounded-lg border border-slate-200 p-2">
          <div className="flex items-center gap-2 text-sm">
            <audio controls src={item.url} className="h-8 min-w-0 flex-1" />
            <span className="shrink-0 text-xs text-slate-500">
              {item.transcriptionStatus === "processing" ? "Analyzing" : item.transcriptionStatus === "done" ? "Analyzed" : item.transcriptionStatus === "error" ? "Analysis unavailable — recording saved" : "Saved"}
            </span>
          </div>
          {item.transcriptionError && <p className="mt-1 text-xs text-amber-700">{item.transcriptionError}</p>}
        </div>
      ))}
    </div>
  );
}

function BriefTimeline({ brief }: { brief: ReturnVisitBrief }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-900">Shared home timeline</h2>
          <p className="text-xs text-slate-500">Every visit and appointment remains a separate record.</p>
        </div>
        <Badge variant="outline">{brief.visits.length} visits · {brief.appointments.length} appointments</Badge>
      </div>
      <div className="space-y-2">
        {brief.visits.map((visit) => (
          <div key={visit.id} className="rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-800">Visit #{visit.id} · {formatDateTime(visit.visitedAt)}</span>
              <Badge variant="outline">{visit.outcome.replaceAll("_", " ")}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">Rep: {visit.repName || "Not captured"} · {visit.notes || "Notes not captured"}</p>
            {visit.productContext && visit.productContext !== "general" && <p className="mt-1 text-xs text-slate-600">Recorded product context: {visit.productContext}</p>}
            {(brief.productInterests ?? []).filter((product) => product.homeVisitId === visit.id).map((product) => <p key={product.id} className="mt-1 text-xs text-slate-600">{product.productName} · explicit interest: {product.interestLevel ?? "not captured"} · result: {product.result ?? "not captured"}</p>)}
          </div>
        ))}
        {brief.visits.length === 0 && <p className="text-sm text-slate-500">No prior visits were captured.</p>}
      </div>
      {brief.tasks.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Open and historical tasks</h3>
          <div className="mt-2 space-y-1 text-sm text-slate-600">
            {brief.tasks.slice(-5).map((task) => <p key={task.id}>• {task.title} · {task.status} · {formatDateTime(task.dueAt)}</p>)}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function ReturnVisitPage() {
  const [, params] = useRoute("/appointments/:id/return");
  const appointmentId = Number(params?.id);
  const briefQuery = useQuery({
    queryKey: ["return-visit-brief", appointmentId],
    queryFn: () => api.getReturnVisitBrief(appointmentId),
    enabled: Number.isInteger(appointmentId) && appointmentId > 0,
  });
  const [started, setStarted] = useState(false);
  const [outcome, setOutcome] = useState<ReturnVisitOutcome | null>(null);
  const [notes, setNotes] = useState("");
  const [dealValue, setDealValue] = useState("");
  const [productContext, setProductContext] = useState("general");
  const [nextActionDate, setNextActionDate] = useState("");
  const [captureMode, setCaptureMode] = useState<"full" | "key" | "private" | "notes">("full");
  const [pendingConversation, setPendingConversation] = useState<PendingConversation | null>(null);
  const [recordingConsentConfirmed, setRecordingConsentConfirmed] = useState(false);
  const clientRequestIdRef = useRef<string>(crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [savedVisitId, setSavedVisitId] = useState<number | null>(null);
  const [captureStatus, setCaptureStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mediaQuery = useQuery({
    queryKey: ["return-visit-media", savedVisitId],
    queryFn: () => api.getMedia(savedVisitId!),
    enabled: savedVisitId !== null,
    refetchInterval: (query) => query.state.data?.some((item) => item.transcriptionStatus === "processing") ? 3000 : false,
  });

  const brief = briefQuery.data;
  const canSave = !!brief && !!outcome && !saving && (outcome !== "rescheduled" || !!nextActionDate);

  const saveVisit = async () => {
    if (!brief || !outcome) return;
    setSaving(true);
    setError(null);
    setCaptureStatus(null);
    try {
      const dollars = Number.parseFloat(dealValue);
      const visit = await api.createVisit({
        clientRequestId: clientRequestIdRef.current,
        neighborhoodId: brief.home?.neighborhoodId ?? brief.appointment.sourceNeighborhoodId ?? 0,
        appointmentId,
        streetAddress: brief.home?.displayAddress ?? brief.appointment.locationAddress,
        outcome,
        notes: notes.trim() || undefined,
        outcomeNotes: notes.trim() || undefined,
        productContext,
        nextActionDate: nextActionDate ? new Date(nextActionDate).toISOString() : undefined,
        rescheduleTo: outcome === "rescheduled" && nextActionDate ? new Date(nextActionDate).toISOString() : undefined,
        dealValueCents: outcome === "closed_won" && Number.isFinite(dollars) && dollars >= 0 ? Math.round(dollars * 100) : undefined,
      });
      setSavedVisitId(visit.id);
      if (pendingConversation && captureMode !== "notes") {
        setCaptureStatus("Uploading");
        try {
          await api.uploadMedia(visit.id, {
            type: "audio",
            base64: await readBlob(pendingConversation.blob),
            filename: pendingConversation.filename,
            mimeType: pendingConversation.mimeType,
            caption: captureMode === "private" ? "Private post-visit voice recap" : captureMode === "key" ? "Key moment capture" : "Customer conversation — permission confirmed",
          });
          setCaptureStatus("Analyzing");
        } catch (uploadError) {
          setCaptureStatus("Analysis unavailable — visit saved and recording could not be uploaded");
          setError(uploadError instanceof Error ? uploadError.message : "Recording upload failed");
        }
      } else {
        setCaptureStatus("Visit saved");
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Visit could not be saved");
    } finally {
      setSaving(false);
    }
  };

  if (briefQuery.isLoading) return <div className="p-6 text-sm text-slate-500">Loading return-visit brief…</div>;
  if (briefQuery.error || !brief) return <div className="space-y-3 p-6"><Link href="/calendar" className="inline-flex items-center gap-1 text-sm text-emerald-700"><ArrowLeft className="h-4 w-4" /> Back to calendar</Link><Card className="p-5 text-sm text-red-700">This appointment is unavailable, outside your assignment, or the timeline could not be loaded. {briefQuery.error instanceof Error ? briefQuery.error.message : ""}</Card></div>;

  const savedMedia = savedVisitId ? (mediaQuery.data ?? []) : brief.media;
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-12">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/calendar" className="inline-flex items-center gap-1 text-sm text-emerald-700 hover:underline"><ArrowLeft className="h-4 w-4" /> Calendar</Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Return Visit Brief</h1>
          <p className="mt-1 text-sm text-slate-500">Review the customer context, then capture this interaction as a new visit.</p>
        </div>
        <Badge className="bg-emerald-100 text-emerald-800">{brief.appointment.status.replaceAll("_", " ")}</Badge>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold text-slate-900">{brief.home?.displayAddress ?? brief.appointment.locationAddress ?? "Address not captured"}</h2>
            <div className="flex flex-wrap gap-3 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1"><CalendarClock className="h-4 w-4" /> {formatDateTime(brief.appointment.scheduledAt)} · {brief.appointment.durationMinutes} min</span>
              <span className="inline-flex items-center gap-1"><UserRound className="h-4 w-4" /> Assigned: {displayName(brief)}</span>
            </div>
            <p className="text-sm text-slate-600">Contact: {brief.home?.contactName || "Name not captured"} · {brief.home?.contactPhone || "Phone not captured"}</p>
            {brief.appointment.notes && <p className="rounded-md bg-slate-50 p-2 text-sm text-slate-600">Why they agreed / appointment notes: {brief.appointment.notes}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {brief.home?.contactPhone && <><a href={`tel:${brief.home.contactPhone}`}><Button size="sm" variant="outline"><Phone className="mr-1 h-4 w-4" /> Call</Button></a><a href={`sms:${brief.home.contactPhone}`}><Button size="sm" variant="outline">Text</Button></a></>}
            {brief.home?.latitude != null && brief.home.longitude != null && <a href={`https://www.google.com/maps/dir/?api=1&destination=${brief.home.latitude},${brief.home.longitude}`} target="_blank" rel="noreferrer"><Button size="sm" variant="outline"><MapPin className="mr-1 h-4 w-4" /> Navigate</Button></a>}
          </div>
        </div>
        {!started && !savedVisitId && <Button className="mt-4" onClick={() => setStarted(true)}><Play className="mr-1 h-4 w-4" /> Start appointment</Button>}
        {started && !savedVisitId && <p className="mt-4 rounded-md bg-emerald-50 p-2 text-sm text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4" /> Appointment started. Recording is off until you explicitly begin it.</p>}
      </Card>

      <BriefTimeline brief={brief} />
      {started && !savedVisitId && <Card className="p-4"><Label htmlFor="return-product-context">Product for this outcome</Label><select id="return-product-context" value={productContext} onChange={(event) => setProductContext(event.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"><option value="general">Not recorded</option><option value="solar">Solar</option><option value="hvac">HVAC</option><option value="both">Solar + HVAC</option><option value="other">Other</option></select><p className="mt-1 text-xs text-slate-500">Record only the product discussed for this outcome. Prior interest or campaign availability does not establish a sale or installer eligibility.</p></Card>}

      {brief.media.length > 0 && <Card className="p-4"><h2 className="mb-2 flex items-center gap-2 font-semibold text-slate-900"><FileText className="h-4 w-4" /> Prior conversation evidence</h2><MediaStatus media={brief.media} /></Card>}
      {brief.coaching.length > 0 && <Card className="p-4"><h2 className="font-semibold text-slate-900">Last coaching insight</h2><p className="mt-1 text-sm text-slate-600">{brief.coaching[0].body}</p></Card>}

      {(started || savedVisitId) && <Card className="p-4">
        <h2 className="text-lg font-semibold text-slate-900">Capture this visit</h2>
        <p className="mt-1 text-sm text-slate-500">Keep the conversation focused. Complete the checklist from what was actually observed; unknown information stays unknown.</p>
        {!savedVisitId ? <div className="mt-4 space-y-4">
          <div><Label className="text-sm font-medium">Conversation capture</Label><div className="mt-2 grid gap-2 sm:grid-cols-4">{(["full", "key", "private", "notes"] as const).map((mode) => <button key={mode} type="button" onClick={() => setCaptureMode(mode)} className={`rounded-lg border p-3 text-left text-sm ${captureMode === mode ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600"}`}><strong className="block capitalize">{mode === "full" ? "Full conversation" : mode === "key" ? "Key moment" : mode === "private" ? "Private recap" : "Notes only"}</strong><span className="mt-1 block text-xs">{mode === "full" ? "Use when permission is confirmed." : mode === "key" ? "Objection, commitment, or close." : mode === "private" ? "Rep-only post-visit recap." : "No audio required."}</span></button>)}</div></div>
          {captureMode !== "notes" && <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3"><label className="mb-3 flex items-start gap-2 text-xs text-slate-700"><input type="checkbox" checked={recordingConsentConfirmed} onChange={(event) => setRecordingConsentConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span>I confirm recording permission was obtained, or this is a private rep-only recap recorded after the customer interaction.</span></label><p className="mb-2 text-xs text-slate-600">Recording is explicit. Stop and restart are available; the recording stays local until this visit is saved.</p><ConversationRecorder onReady={setPendingConversation} consentConfirmed={recordingConsentConfirmed} /></div>}
          <div><Label className="text-sm font-medium">Checklist and evidence</Label><Textarea className="mt-1" rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Decision-maker present, prior concern confirmed, new information, customer/rep promises…" /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="text-sm">Outcome</Label><select className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={outcome ?? ""} onChange={(event) => setOutcome(event.target.value as ReturnVisitOutcome)}><option value="">Select one…</option>{OUTCOMES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><p className="mt-1 text-xs text-slate-500">{OUTCOMES.find((item) => item.value === outcome)?.description ?? "One explicit outcome is required."}</p></div>
            {outcome === "closed_won" && <div><Label className="text-sm">Deal value ($, optional)</Label><Input className="mt-1" type="number" min="0" step="0.01" value={dealValue} onChange={(event) => setDealValue(event.target.value)} placeholder="Not captured" /></div>}
            {(outcome === "rescheduled" || outcome === "follow_up_required" || outcome === "customer_not_ready") && <div><Label className="text-sm">Next action date/time</Label><Input className="mt-1" type="datetime-local" value={nextActionDate} onChange={(event) => setNextActionDate(event.target.value)} /><p className="mt-1 text-xs text-slate-500">Required for rescheduling; optional for other follow-up.</p></div>}
          </div>
          {error && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          <Button className="w-full sm:w-auto" disabled={!canSave} onClick={saveVisit}>{saving ? "Saving visit…" : "Save return visit"}</Button>
        </div> : <div className="space-y-3"><p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="mr-1 inline h-4 w-4" /> New visit #{savedVisitId} saved and linked to appointment #{appointmentId}. Appointment history was preserved.</p>{captureStatus && <p className="text-sm text-slate-600">{captureStatus}</p>}<MediaStatus media={savedMedia} />{error && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">{error}</p>}<Link href="/calendar"><Button variant="outline">Return to calendar</Button></Link></div>}
      </Card>}

      {!started && !savedVisitId && <p className="text-center text-sm text-slate-500">Open the brief, navigate or contact the customer, then start the appointment when ready.</p>}
    </div>
  );
}
