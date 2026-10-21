import { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { api, type HomeRecord, type HomeDetail, type HomeTask } from "@/lib/api";
import { PhotoUploader, VoiceRecorder, MediaGallery } from "@/components/visit-form";
import { useSession } from "@/lib/use-session";
import { isRepPreview } from "@/lib/rep-preview";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarClock, ClipboardList, Home as HomeIcon, MapPin, PhoneCall, Check, X, ChevronRight } from "lucide-react";

export const STATUS_META: Record<string, { label: string; color: string; order: number; dot: string }> = {
  callback_due: { label: "Callback Due", color: "bg-amber-100 text-amber-800 border-amber-200", order: 0, dot: "bg-amber-500" },
  booked: { label: "Booked", color: "bg-emerald-100 text-emerald-800 border-emerald-200", order: 1, dot: "bg-emerald-500" },
  retry_not_home: { label: "Retry / Not Home", color: "bg-slate-200 text-slate-700 border-slate-300", order: 2, dot: "bg-slate-400" },
  unreviewed: { label: "Available homes", color: "bg-slate-100 text-slate-700 border-slate-300", order: 3, dot: "bg-slate-500" },
  to_knock: { label: "To Knock", color: "bg-sky-100 text-sky-800 border-sky-200", order: 4, dot: "bg-sky-500" },
  not_interested: { label: "Not Interested", color: "bg-rose-100 text-rose-800 border-rose-200", order: 5, dot: "bg-rose-500" },
};

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Not scheduled";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// ---- Home Detail Bottom Sheet ----
function HomeDetailSheet({ homeId, campaignId, onClose }: { homeId: number; campaignId?: number; onClose: () => void }) {
  const { data: detail, isLoading } = useQuery({
    queryKey: ["home-detail", homeId, campaignId],
    queryFn: () => api.getHome(homeId, campaignId),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 truncate">
              {isLoading ? "Loading..." : detail?.displayAddress ?? "Home"}
            </h3>
            {!isLoading && detail && (
              <p className="text-xs text-slate-500">{detail.neighborhoodName}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : !detail ? (
            <p className="text-slate-400">Home not found.</p>
          ) : (
            <HomeDetailContent detail={detail} />
          )}
        </div>
      </div>
    </div>
  );
}

function HomeDetailContent({ detail }: { detail: HomeDetail }) {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const { toast } = useToast();
  const meta = STATUS_META[detail.currentStatus] ?? STATUS_META.unreviewed;
  const openTasks = detail.tasks.filter((t) => t.status === "open");
  const closedTasks = detail.tasks.filter((t) => t.status !== "open");
  const [overrideStatus, setOverrideStatus] = useState(detail.statusOverride ?? "");
  const [overrideReason, setOverrideReason] = useState("");
  const [editingVisitId, setEditingVisitId] = useState<number | null>(null);
  const [reopeningVisitId, setReopeningVisitId] = useState<number | null>(null);

  const invalidateTasks = () => {
    queryClient.invalidateQueries({ queryKey: ["home-detail", detail.id] });
    queryClient.invalidateQueries({ queryKey: ["homes", "board"] });
  };

  const completeMutation = useMutation({
    mutationFn: (taskId: number) => api.updateHomeTask(taskId, { status: "completed" }),
    onSuccess: invalidateTasks,
  });

  const rescheduleMutation = useMutation({
    mutationFn: ({ taskId, dueAt }: { taskId: number; dueAt: string }) =>
      api.updateHomeTask(taskId, { dueAt }),
    onSuccess: invalidateTasks,
  });

  const overrideMutation = useMutation({
    mutationFn: () => api.setHomeStatusOverride(detail.id, { status: overrideStatus || null, reason: overrideReason }),
    onSuccess: () => {
      setOverrideReason("");
      queryClient.invalidateQueries({ queryKey: ["home-detail", detail.id] });
      queryClient.invalidateQueries({ queryKey: ["homes"] });
      queryClient.invalidateQueries({ queryKey: ["neighborhood-homes", detail.neighborhoodId] });
      toast({ title: overrideStatus ? "Home status overridden" : "Status override cleared" });
    },
    onError: (error: Error) => toast({ title: "Could not update status", description: error.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-5">
      {/* Status + booked time */}
      <div className="flex items-center gap-3">
        <Badge className={meta.color}>{meta.label}</Badge>
        {detail.statusOverride && <Badge variant="outline" className="border-violet-200 bg-violet-50 text-violet-700">Manager override</Badge>}
        {detail.bookedForAt && (
          <span className="text-sm font-medium text-emerald-700">
            Appointment: {formatDateTime(detail.bookedForAt)}
          </span>
        )}
      </div>

      {session?.role === "manager" && (
        <div className="rounded-lg border border-violet-100 bg-violet-50/50 p-3">
          <div className="mb-2">
            <p className="text-sm font-semibold text-slate-900">Manager status override</p>
            <p className="text-xs text-slate-500">Correct the team-visible pin without changing visit history. A reason is required.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <select value={overrideStatus} onChange={(event) => setOverrideStatus(event.target.value)} className="min-h-10 rounded-md border border-slate-200 bg-white px-2 text-sm">
              <option value="">Use visit-derived status</option>
              <option value="to_knock">To Knock</option>
              <option value="retry_not_home">Retry / Not Home</option>
              <option value="callback_due">Callback Due</option>
              <option value="booked">Booked</option>
              <option value="not_interested">Not Interested</option>
            </select>
            <input value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} placeholder={overrideStatus ? "Reason for correction" : "Optional when clearing"} className="min-h-10 rounded-md border border-slate-200 bg-white px-2 text-sm" />
            <button type="button" onClick={() => overrideMutation.mutate()} disabled={overrideMutation.isPending || (!!overrideStatus && !overrideReason.trim())} className="min-h-10 rounded-md bg-violet-700 px-3 text-sm font-medium text-white hover:bg-violet-800 disabled:opacity-50">
              {overrideMutation.isPending ? "Saving…" : "Save"}
            </button>
          </div>
          {detail.statusOverrideReason && <p className="mt-2 text-xs text-violet-700">Current reason: {detail.statusOverrideReason}</p>}
        </div>
      )}

      {/* Contact info */}
      {(detail.contactName || detail.contactPhone) && (
        <div className="space-y-1 text-sm">
          {detail.contactName && (
            <p className="text-slate-700">{detail.contactName}</p>
          )}
          {detail.contactPhone && (
            <p className="text-slate-500">{detail.contactPhone}</p>
          )}
        </div>
      )}

      {/* Door details */}
      <div className="flex flex-wrap gap-2">
        {detail.hvacAge && (
          <Badge variant="outline">HVAC: {detail.hvacAge}</Badge>
        )}
        {detail.hasGas != null && (
          <Badge variant="outline">{detail.hasGas ? "Gas" : "Electric"}</Badge>
        )}
        {detail.heareEligible && detail.heareEligible !== "unknown" && (
          <Badge variant="outline">HEAR: {detail.heareEligible}</Badge>
        )}
      </div>

      {/* Notes */}
      {detail.notesSummary && (
        <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          {detail.notesSummary}
        </div>
      )}

      {/* Tasks */}
      {detail.tasks.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Tasks ({detail.tasks.length})
          </h4>
          <div className="space-y-2">
            {openTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                onComplete={() => completeMutation.mutate(task.id)}
                onReschedule={(dueAt) => rescheduleMutation.mutate({ taskId: task.id, dueAt })}
                isUpdating={completeMutation.isPending || rescheduleMutation.isPending}
              />
            ))}
            {closedTasks.length > 0 && (
              <details className="text-xs text-slate-400">
                <summary className="cursor-pointer">{closedTasks.length} completed/cancelled</summary>
                <div className="mt-2 space-y-1">
                  {closedTasks.map((task) => (
                    <div key={task.id} className="flex items-center gap-2 p-1">
                      <div className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                      <span className="line-through">{task.title}</span>
                      <span className="capitalize">({task.status})</span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
      )}

      {/* Visit history */}
      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Visit History ({detail.visits.length})
        </h4>
        {detail.visits.length === 0 ? (
          <p className="text-sm text-slate-400">No visits recorded.</p>
        ) : (
          <div className="space-y-2">
            {detail.visits.map((v) => {
              const vMeta = STATUS_META[
                v.outcome === "book" ? "booked" :
                v.outcome === "callback" ? "callback_due" :
                v.outcome === "not_interested" ? "not_interested" :
                "retry_not_home"
              ];
              return (
                <div key={v.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-800">
                      {new Date(v.visitedAt).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={vMeta?.color}>
                        {v.outcome.replace(/_/g, " ")}
                      </Badge>
                      <button type="button" onClick={() => setReopeningVisitId(v.id)} className="text-xs font-medium text-sky-700 hover:underline">
                        Open full log
                      </button>
                      <button type="button" disabled={isRepPreview()} onClick={() => setEditingVisitId(v.id)} className="text-xs font-medium text-emerald-700 hover:underline disabled:opacity-50">
                        Revise
                      </button>
                    </div>
                  </div>
                  {v.notes && (
                    <p className="mt-1 text-xs text-slate-500">{v.notes}</p>
                  )}
                  {v.contactName && (
                    <p className="mt-0.5 text-xs text-slate-400">Contact: {v.contactName}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {editingVisitId !== null && (
        <VisitRevisionSheet
          visitId={editingVisitId}
          onClose={() => setEditingVisitId(null)}
          onSaved={() => {
            setEditingVisitId(null);
            invalidateTasks();
          }}
        />
      )}
      {reopeningVisitId !== null && (
        <VisitLogResumeSheet
          visitId={reopeningVisitId}
          onClose={() => setReopeningVisitId(null)}
          onSaved={() => {
            setReopeningVisitId(null);
            invalidateTasks();
          }}
        />
      )}

      {/* Link to neighborhood */}
      <Link href={`/neighborhoods/${detail.neighborhoodId}`}>
        <div className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 text-sm text-emerald-600 hover:bg-slate-50">
          Open Area <ChevronRight className="h-4 w-4" />
        </div>
      </Link>
    </div>
  );
}

// ---- Reopen full visit log -----------------------------------------------
function VisitLogResumeSheet({
  visitId,
  onClose,
  onSaved,
}: {
  visitId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [showRevision, setShowRevision] = useState(false);
  const { data: visit, isLoading } = useQuery({
    queryKey: ["visit-detail", visitId],
    queryFn: () => api.getVisitDetail(visitId),
  });

  if (showRevision) {
    return (
      <VisitRevisionSheet
        visitId={visitId}
        onClose={() => setShowRevision(false)}
        onSaved={onSaved}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center">
      <div className="flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="font-semibold text-slate-900">Reopen visit log #{visitId}</h3>
            <p className="text-xs text-slate-500">Continue adding field notes, photos, or voice evidence to this visit.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        {isLoading || !visit ? (
          <div className="p-5 text-sm text-slate-500">Loading visit log…</div>
        ) : (
          <div className="space-y-4 overflow-y-auto p-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold capitalize text-slate-800">{visit.outcome.replace(/_/g, " ")}</span>
                <span className="text-xs text-slate-500">{new Date(visit.visitedAt).toLocaleString()}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{visit.streetAddress}</p>
              {visit.contactName && <p className="mt-2 text-sm text-slate-700">Contact: {visit.contactName}</p>}
              {visit.contactNameRestricted && <p className="mt-1 text-xs text-slate-500">Confirmed at door · county-derived name · no advertising mail. Name edits stay restricted.</p>}
              {visit.notes.filter((note) => note.type === "text").map((note) => note.content).filter(Boolean).map((note, index) => <p key={`${visitId}-note-${index}`} className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{note}</p>)}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Continue this visit log</p>
              <div className="flex flex-wrap items-center gap-2">
                <PhotoUploader visitId={visitId} />
                <VoiceRecorder visitId={visitId} />
                <button type="button" onClick={() => setShowRevision(true)} className="min-h-9 rounded-md border border-emerald-200 px-3 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
                  Revise visit fields
                </button>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Existing photos and recordings</p>
              <MediaGallery visitId={visitId} />
            </div>

            <button type="button" onClick={onClose} className="min-h-10 w-full rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700">Done</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Visit revision sheet --------------------------------------------------
type VisitRevisionDraft = {
  outcome: string;
  contactName: string;
  contactPhone: string;
  productContext: string;
  solarDisposition: string;
  doorContactObservation: string;
  solarPitchStatus: string;
  hoaStatus: string;
  financingReadiness: string;
  shadeConcern: string;
  propertyType: string;
  hvacAge: string;
  hvacCondition: string;
  roofCondition: string;
  hasGas: string;
  heareEligible: string;
  nextActionDate: string;
  notes: string;
  reason: string;
};

function visitDateTimeLocal(value: string | null | undefined): string {
  return value ? new Date(value).toISOString().slice(0, 16) : "";
}

function VisitRevisionSheet({
  visitId,
  onClose,
  onSaved,
}: {
  visitId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: visit, isLoading } = useQuery({
    queryKey: ["visit-detail", visitId],
    queryFn: () => api.getVisitDetail(visitId),
  });
  const [draft, setDraft] = useState<VisitRevisionDraft | null>(null);

  useEffect(() => {
    if (!visit) return;
    setDraft({
      outcome: visit.outcome,
      contactName: visit.contactName ?? "",
      contactPhone: visit.contactPhone ?? "",
      productContext: visit.productContext ?? "",
      solarDisposition: visit.solarDisposition ?? "",
      doorContactObservation: visit.doorContactObservation ?? "",
      solarPitchStatus: visit.solarPitchStatus ?? "",
      hoaStatus: visit.hoaStatus ?? "",
      financingReadiness: visit.financingReadiness ?? "",
      shadeConcern: visit.shadeConcern ?? "",
      propertyType: visit.propertyType ?? "",
      hvacAge: visit.hvacAge ?? "",
      hvacCondition: visit.hvacCondition ?? "",
      roofCondition: visit.roofCondition ?? "",
      hasGas: visit.hasGas == null ? "" : visit.hasGas ? "yes" : "no",
      heareEligible: visit.heareEligible ?? "",
      nextActionDate: visit.nextActionDate ? visitDateTimeLocal(visit.nextActionDate) : "",
      notes: visit.notes?.filter((note) => note.type === "text").map((note) => note.content ?? "").filter(Boolean).join("\n") ?? "",
      reason: "",
    });
  }, [visit]);

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error("Visit is still loading");
      return api.updateVisit(visitId, {
        outcome: draft.outcome,
        contactName: draft.contactName.trim() || null,
        contactPhone: draft.contactPhone.trim() || null,
        productContext: draft.productContext.trim() || null,
        solarDisposition: draft.solarDisposition.trim() || null,
        doorContactObservation: draft.doorContactObservation.trim() || null,
        solarPitchStatus: draft.solarPitchStatus.trim() || null,
        hoaStatus: draft.hoaStatus.trim() || null,
        financingReadiness: draft.financingReadiness.trim() || null,
        shadeConcern: draft.shadeConcern.trim() || null,
        propertyType: draft.propertyType.trim() || null,
        hvacAge: draft.hvacAge.trim() || null,
        hvacCondition: draft.hvacCondition.trim() || null,
        roofCondition: draft.roofCondition.trim() || null,
        hasGas: draft.hasGas === "yes" ? true : draft.hasGas === "no" ? false : null,
        heareEligible: draft.heareEligible.trim() || null,
        nextActionDate: draft.nextActionDate ? new Date(draft.nextActionDate).toISOString() : null,
        notes: draft.notes.trim() || null,
        reason: draft.reason.trim() || null,
      });
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["visit-detail", visitId] });
      toast({ title: "Visit revised", description: `${result.changedFields.length} field${result.changedFields.length === 1 ? "" : "s"} updated. Original values were preserved.` });
      onSaved();
    },
    onError: (error: Error) => toast({ title: "Could not revise visit", description: error.message, variant: "destructive" }),
  });

  const setField = <K extends keyof VisitRevisionDraft>(field: K, value: VisitRevisionDraft[K]) => {
    setDraft((current) => current ? { ...current, [field]: value } : current);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center">
      <div className="flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="font-semibold text-slate-900">Revise visit #{visitId}</h3>
            <p className="text-xs text-slate-500">Correct the visit record; the original values remain in revision history.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        {isLoading || !draft ? (
          <div className="p-5 text-sm text-slate-500">Loading visit details…</div>
        ) : (
          <div className="space-y-3 overflow-y-auto p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">Outcome<select value={draft.outcome} onChange={(e) => setField("outcome", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"><option value="not_home">Not home</option><option value="callback">Callback</option><option value="book">Book</option><option value="not_interested">Not interested</option></select></label>
              <label className="text-xs font-medium text-slate-600">Callback / appointment date<input type="datetime-local" value={draft.nextActionDate} onChange={(e) => setField("nextActionDate", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">Contact name<input value={draft.contactName} onChange={(e) => setField("contactName", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">Contact phone<input value={draft.contactPhone} onChange={(e) => setField("contactPhone", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">Solar disposition<input value={draft.solarDisposition} onChange={(e) => setField("solarDisposition", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">Shading observation<input value={draft.shadeConcern} onChange={(e) => setField("shadeConcern", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">Door contact observation<input value={draft.doorContactObservation} onChange={(e) => setField("doorContactObservation", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">Pitch status<input value={draft.solarPitchStatus} onChange={(e) => setField("solarPitchStatus", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">HVAC age<input value={draft.hvacAge} onChange={(e) => setField("hvacAge", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">HVAC condition<input value={draft.hvacCondition} onChange={(e) => setField("hvacCondition", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">Roof condition<input value={draft.roofCondition} onChange={(e) => setField("roofCondition", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">Gas service<select value={draft.hasGas} onChange={(e) => setField("hasGas", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"><option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option></select></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">Property type<input value={draft.propertyType} onChange={(e) => setField("propertyType", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">HEAR eligibility<input value={draft.heareEligible} onChange={(e) => setField("heareEligible", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">HOA status<input value={draft.hoaStatus} onChange={(e) => setField("hoaStatus", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs font-medium text-slate-600">Financing readiness<input value={draft.financingReadiness} onChange={(e) => setField("financingReadiness", e.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
            </div>
            <label className="text-xs font-medium text-slate-600">Notes<textarea value={draft.notes} onChange={(e) => setField("notes", e.target.value)} rows={4} className="mt-1 w-full rounded-md border border-slate-200 px-2 py-2 text-sm" /></label>
            <label className="text-xs font-medium text-slate-600">Why are you revising this? (optional)<input value={draft.reason} onChange={(e) => setField("reason", e.target.value)} placeholder="Corrected phone number, homeowner clarified status…" className="mt-1 min-h-10 w-full rounded-md border border-slate-200 px-2 text-sm" /></label>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending} className="min-h-10 rounded-md bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{updateMutation.isPending ? "Saving…" : "Save revision"}</button>
              <button type="button" onClick={onClose} disabled={updateMutation.isPending} className="min-h-10 rounded-md border border-slate-200 px-4 text-sm text-slate-600">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Task row with lifecycle actions ----
function TaskRow({
  task,
  onComplete,
  onReschedule,
  isUpdating,
}: {
  task: HomeTask;
  onComplete: () => void;
  onReschedule: (dueAt: string) => void;
  isUpdating: boolean;
}) {
  const [showReschedule, setShowReschedule] = useState(false);

  const handleDateChange = (value: string) => {
    if (value) onReschedule(new Date(value).toISOString());
    setShowReschedule(false);
  };

  const dueLocal = task.dueAt
    ? new Date(task.dueAt).toISOString().slice(0, 16)
    : new Date().toISOString().slice(0, 16);

  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2">
      <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-500" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-800">{task.title}</p>
        {task.dueAt && (
          <p className="text-xs text-slate-500">Due: {formatDateTime(task.dueAt)}</p>
        )}
        <p className="text-xs capitalize text-slate-400">
          {task.taskType}
        </p>

        {showReschedule && (
          <div className="mt-2 flex items-center gap-2">
            <input
              type="datetime-local"
              defaultValue={dueLocal}
              onChange={(e) => handleDateChange(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
            />
            <button
              onClick={() => setShowReschedule(false)}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <button
          onClick={onComplete}
          disabled={isUpdating || isRepPreview()}
          className="flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" /> Done
        </button>
        {!showReschedule && (
          <button
            onClick={() => setShowReschedule(true)}
            disabled={isUpdating || isRepPreview()}
            className="text-xs text-slate-400 transition-colors hover:text-slate-600 disabled:opacity-50"
          >
            Reschedule
          </button>
        )}
      </div>
    </div>
  );
}

// ---- Home card on the board ----
function HomeCardRow({ home, onClick }: { home: HomeRecord; onClick: () => void }) {
  const meta = STATUS_META[home.currentStatus] ?? STATUS_META.unreviewed;

  return (
    <Card className="cursor-pointer p-3 transition-shadow hover:shadow-md" onClick={onClick}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
            <p className="font-medium text-slate-900 text-sm truncate">{home.displayAddress}</p>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{home.neighborhoodName}</p>
          <div className="mt-2 space-y-1 text-xs text-slate-500">
            {home.lastVisitedAt && (
              <p>
                Latest: {home.lastOutcome?.replace(/_/g, " ") || "visit"} on {formatDateTime(home.lastVisitedAt)}
              </p>
            )}
            {home.openTask && (
              <p>
                Task: {home.openTask.title}
                {home.openTask.dueAt ? ` - ${formatDateTime(home.openTask.dueAt)}` : " - unscheduled"}
              </p>
            )}
            {!home.openTask && home.bookedForAt && (
              <p className="font-medium text-emerald-700">Appointment: {formatDateTime(home.bookedForAt)}</p>
            )}
            {home.contactName && <p>Contact: {home.contactName}</p>}
            {home.notesSummary && <p className="line-clamp-2">{home.notesSummary}</p>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <Badge className={meta.color}>{meta.label}</Badge>
        </div>
      </div>
    </Card>
  );
}

export default function RepBoard() {
  const [location] = useLocation();
  const [selectedHomeId, setSelectedHomeId] = useState<number | null>(null);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const { session } = useSession();
  const repName = session?.repName ?? "";
  const activeCampaignQuery = useQuery({ queryKey: ["active-campaign"], queryFn: api.getActiveCampaign, enabled: session !== null });
  const queryCampaignId = new URLSearchParams(location.split("?")[1] ?? "").get("campaignId");
  const campaignId = queryCampaignId && /^\d+$/.test(queryCampaignId)
    ? Number(queryCampaignId)
    : activeCampaignQuery.data?.campaign?.id ?? undefined;

  const { data: homes, isLoading } = useQuery({
    queryKey: ["homes", "board", scope, repName, campaignId],
    queryFn: () => api.getHomes({ ...(scope === "mine" ? { repName } : {}), campaignId }),
    enabled: session !== null && (campaignId !== undefined || activeCampaignQuery.isSuccess),
  });

  const grouped = useMemo(() => {
    const rows = homes ?? [];
    return Object.entries(STATUS_META)
      .sort((a, b) => a[1].order - b[1].order)
      .map(([status, meta]) => ({
        status,
        meta,
        homes: rows.filter((home) => home.currentStatus === status),
      }))
      .filter((lane) => lane.status === "unreviewed" || lane.homes.length > 0);
  }, [homes]);

  const summary = useMemo(() => {
    const rows = homes ?? [];
    return {
      trackedHomes: rows.length,
      callbackDue: rows.filter((home) => home.currentStatus === "callback_due").length,
      booked: rows.filter((home) => home.currentStatus === "booked").length,
      openTasks: rows.reduce((sum, home) => sum + home.openTaskCount, 0),
    };
  }, [homes]);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Rep Board</h1>
          <p className="text-sm text-slate-500 mt-1">
            {activeCampaignQuery.data?.campaign?.name ?? "Campaign"}: homes, callbacks, and booked appointments. Tap a home for details.
          </p>
        </div>
        <div className="flex rounded-lg border border-slate-300 bg-white p-0.5">
          <button
            onClick={() => setScope("mine")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              scope === "mine"
                ? "bg-emerald-50 text-emerald-700"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            Mine
          </button>
          <button
            onClick={() => setScope("all")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              scope === "all"
                ? "bg-emerald-50 text-emerald-700"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            All Reps
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-slate-500 text-sm">
            <HomeIcon className="h-4 w-4" /> Homes tracked
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.trackedHomes}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-slate-500 text-sm">
            <PhoneCall className="h-4 w-4" /> Callback due
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.callbackDue}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-slate-500 text-sm">
            <CalendarClock className="h-4 w-4" /> Booked
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.booked}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-slate-500 text-sm">
            <ClipboardList className="h-4 w-4" /> Open tasks
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.openTasks}</p>
        </Card>
      </div>

      {isLoading ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : homes && homes.length > 0 ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {grouped.map((lane) => (
            <Card key={lane.status} className="p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">{lane.meta.label}</h2>
                  <p className="text-xs text-slate-500">{lane.homes.length} homes</p>
                </div>
                <Badge className={lane.meta.color}>{lane.homes.length}</Badge>
              </div>

              {lane.homes.length > 0 ? (
                <div className="space-y-2">
                  {lane.homes.map((home) => (
                    <HomeCardRow
                      key={home.id}
                      home={home}
                      onClick={() => setSelectedHomeId(home.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-200 p-4 text-sm text-slate-400">
                  No homes in this lane yet.
                </div>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card className="border-dashed p-8 text-center text-slate-400">
          <ClipboardList className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="font-medium text-slate-500">No homes tracked yet</p>
          <p className="mt-1 text-sm">Log a door from Territory to start building the board.</p>
        </Card>
      )}

      {selectedHomeId != null && (
        <HomeDetailSheet
          homeId={selectedHomeId}
          campaignId={campaignId}
          onClose={() => setSelectedHomeId(null)}
        />
      )}
    </div>
  );
}
