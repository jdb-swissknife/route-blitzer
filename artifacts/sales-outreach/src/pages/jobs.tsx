import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Briefcase,
  MapPin,
  User,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  ClipboardCheck,
  Wrench,
  ChevronRight,
  TrendingUp,
  AlertCircle,
  Trophy,
  DollarSign,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { useJobs, useJob, useUpdateJobStage } from "@/hooks/use-jobs";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/lib/use-session";
import type {
  Job,
  JobStageDetail,
  JobStageStatus,
  InstallationOutcome,
} from "@/lib/api";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const STAGE_LABELS: Record<string, string> = {
  site_survey: "Site Survey",
  installation: "Installation",
  done: "Completed",
};

const STAGE_ICONS = {
  site_survey: ClipboardCheck,
  installation: Wrench,
};

const OUTCOME_LABELS: Record<InstallationOutcome, string> = {
  installed: "Installed",
  failed: "Failed",
  delayed: "Delayed",
};

function closerDisplay(job: Pick<Job, "closerFirstName" | "closerLastName" | "closerUsername">): string {
  const f = job.closerFirstName?.trim();
  const l = job.closerLastName?.trim();
  if (f && l) return `${f} ${l[0]}.`;
  if (f) return f;
  return job.closerUsername ?? "Unassigned";
}

function homeownerName(job: Pick<Job, "contactName">): string {
  // Show last name only if we have a full name; else the raw contact_name.
  const n = job.contactName?.trim();
  if (!n) return "Homeowner";
  return n;
}

/** Format USD cents -> "$12,500" or "$12,500.00". */
function formatCurrency(cents: number, opts?: { cents?: boolean }): string {
  if (!cents) return "$0";
  const dollars = cents / 100;
  return dollars.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: opts?.cents ? 2 : 0,
    maximumFractionDigits: opts?.cents ? 2 : 0,
  });
}

function stageStatusBadge(status: JobStageStatus) {
  if (status === "completed") {
    return <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]">Done</Badge>;
  }
  if (status === "cancelled") {
    return <Badge variant="outline" className="border-slate-300 bg-slate-100 text-slate-500 text-[10px]">Cancelled</Badge>;
  }
  return <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700 text-[10px]">Scheduled</Badge>;
}

/** Lifecycle progress stepper: [Closed] -> [Survey] -> [Install] -> [Done] */
function ProgressStepper({ job }: { job: Job }) {
  const survey = job.stages.find((s) => s.stageType === "site_survey");
  const install = job.stages.find((s) => s.stageType === "installation");

  const surveyDone = survey?.status === "completed";
  const installDone = install?.status === "completed";

  const steps = [
    { label: "Closed", done: true, icon: CheckCircle2 },
    { label: "Survey", done: !!surveyDone, icon: ClipboardCheck },
    { label: "Install", done: !!installDone, icon: Wrench },
    { label: "Done", done: !!installDone, icon: Trophy },
  ];

  return (
    <div className="flex items-center gap-0.5">
      {steps.map((s, i) => {
        const Icon = s.icon;
        return (
          <div key={s.label} className="flex items-center">
            <div
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                s.done
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-400"
              }`}
              title={s.label}
            >
              <Icon className="h-3 w-3" />
              <span className="hidden sm:inline">{s.label}</span>
            </div>
            {i < steps.length - 1 && (
              <ChevronRight className="h-3 w-3 text-slate-300" />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Job card (list view)
// ---------------------------------------------------------------------------

function JobCard({
  job,
  onOpen,
}: {
  job: Job;
  onOpen: (appointmentId: number) => void;
}) {
  const nextStage = job.stages.find((s) => s.status === "scheduled");
  return (
    <Card
      className="cursor-pointer transition-shadow hover:shadow-md"
      onClick={() => onOpen(job.appointmentId)}
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate font-medium text-slate-900">
                {homeownerName(job)}
              </span>
            </div>
            {job.locationAddress && (
              <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{job.locationAddress}</span>
              </div>
            )}
            <div className="mt-1 text-xs text-slate-400">
              Closed {format(parseISO(job.closedAt), "MMM d, yyyy")}
            </div>
          </div>
          <div className="text-right text-xs text-slate-400">
            <div>{closerDisplay(job)}</div>
            {job.dealValueCents > 0 && (
              <div className="mt-0.5 font-semibold text-emerald-600">
                {formatCurrency(job.dealValueCents)}
              </div>
            )}
          </div>
        </div>

        <div className="mt-3">
          <ProgressStepper job={job} />
        </div>

        {nextStage && (
          <div className="mt-2 flex items-center gap-2 text-xs">
            <Clock className="h-3 w-3 text-amber-500" />
            <span className="text-slate-600">
              Next: {STAGE_LABELS[nextStage.stageType] ?? nextStage.stageType}
            </span>
            <span className="text-slate-400">
              {format(parseISO(nextStage.scheduledAt), "MMM d 'at' h:mm a")}
            </span>
          </div>
        )}

        {job.currentStage === "done" && (
          <div className="mt-2 flex items-center gap-2 text-xs text-emerald-600">
            <CheckCircle2 className="h-3 w-3" />
            <span>Job complete</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Stage row (detail view)
// ---------------------------------------------------------------------------

function StageRow({
  stage,
  isManager,
  onEdit,
}: {
  stage: JobStageDetail;
  isManager: boolean;
  onEdit: (stage: JobStageDetail) => void;
}) {
  const Icon = STAGE_ICONS[stage.stageType] ?? Circle;
  const canEdit = stage.status !== "completed" && stage.status !== "cancelled";
  return (
    <div className="flex items-start gap-3 py-3">
      <div
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          stage.status === "completed"
            ? "bg-emerald-100 text-emerald-600"
            : stage.status === "cancelled"
              ? "bg-slate-100 text-slate-400"
              : "bg-blue-100 text-blue-600"
        }`}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-900">
              {STAGE_LABELS[stage.stageType] ?? stage.stageType}
            </span>
            {stageStatusBadge(stage.status)}
          </div>
          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => onEdit(stage)}
            >
              Edit
            </Button>
          )}
        </div>
        <div className="mt-1 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3 w-3" />
            <span>
              {format(parseISO(stage.scheduledAt), "EEE MMM d, yyyy 'at' h:mm a")}
            </span>
          </div>
          {stage.completedAt && (
            <div className="mt-0.5 flex items-center gap-1.5 text-emerald-600">
              <CheckCircle2 className="h-3 w-3" />
              <span>
                Completed {format(parseISO(stage.completedAt), "MMM d, yyyy")}
              </span>
            </div>
          )}
        </div>
        {stage.outcome && (
          <div className="mt-1">
            <Badge
              variant="outline"
              className={
                stage.outcome === "installed"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]"
                  : stage.outcome === "failed"
                    ? "border-red-200 bg-red-50 text-red-700 text-[10px]"
                    : "border-amber-200 bg-amber-50 text-amber-700 text-[10px]"
              }
            >
              {OUTCOME_LABELS[stage.outcome]}
            </Badge>
          </div>
        )}
        {stage.stageType === "installation" && stage.dealValueCents > 0 && (
          <div className="mt-1 text-xs font-semibold text-emerald-700">
            Final value: {formatCurrency(stage.dealValueCents)}
          </div>
        )}
        {stage.notes && (
          <p className="mt-1.5 text-xs text-slate-600">{stage.notes}</p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stage edit dialog
// ---------------------------------------------------------------------------

function StageEditDialog({
  stage,
  open,
  onClose,
  onSubmit,
}: {
  stage: JobStageDetail | null;
  open: boolean;
  onClose: () => void;
  onSubmit: (
    id: number,
    data: {
      status?: JobStageStatus;
      scheduledAt?: string;
      notes?: string | null;
      outcome?: InstallationOutcome | null;
      dealValueCents?: number;
    },
  ) => Promise<boolean>;
}) {
  const { toast } = useToast();
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledTime, setScheduledTime] = useState("10:00");
  const [notes, setNotes] = useState("");
  const [outcome, setOutcome] = useState<InstallationOutcome | "">("");
  const [dealValue, setDealValue] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Sync form fields when a stage is loaded.
  useMemo(() => {
    if (!stage) return;
    const dt = parseISO(stage.scheduledAt);
    setScheduledDate(format(dt, "yyyy-MM-dd"));
    setScheduledTime(format(dt, "HH:mm"));
    setNotes(stage.notes ?? "");
    setOutcome(stage.outcome ?? "");
    setDealValue(stage.dealValueCents ? (stage.dealValueCents / 100).toString() : "");
  }, [stage]);

  if (!stage) return null;

  const isInstallation = stage.stageType === "installation";

  async function handleSubmit() {
    if (!stage) return;
    setSubmitting(true);
    // Build ISO timestamp from date + time.
    const iso = new Date(`${scheduledDate}T${scheduledTime}:00`).toISOString();
    const data: {
      status?: JobStageStatus;
      scheduledAt?: string;
      notes?: string | null;
      outcome?: InstallationOutcome | null;
      dealValueCents?: number;
    } = {
      scheduledAt: iso,
      notes: notes.trim() || null,
    };
    if (isInstallation && outcome) {
      data.outcome = outcome as InstallationOutcome;
    }
    if (isInstallation) {
      const dollars = parseFloat(dealValue);
      if (Number.isFinite(dollars) && dollars >= 0) {
        data.dealValueCents = Math.round(dollars * 100);
      }
    }
    const ok = await onSubmit(stage.id, data);
    setSubmitting(false);
    if (ok) {
      toast({ title: "Stage updated" });
      onClose();
    } else {
      toast({ title: "Failed to update stage", variant: "destructive" });
    }
  }

  async function handleComplete() {
    if (!stage) return;
    setSubmitting(true);
    const data: {
      status: JobStageStatus;
      notes?: string | null;
      outcome?: InstallationOutcome | null;
      dealValueCents?: number;
    } = {
      status: "completed",
      notes: notes.trim() || null,
    };
    if (isInstallation && outcome) {
      data.outcome = outcome as InstallationOutcome;
    }
    if (isInstallation) {
      const dollars = parseFloat(dealValue);
      if (Number.isFinite(dollars) && dollars >= 0) {
        data.dealValueCents = Math.round(dollars * 100);
      }
    }
    const ok = await onSubmit(stage.id, data);
    setSubmitting(false);
    if (ok) {
      toast({
        title: isInstallation
          ? "Installation marked complete. Job done."
          : "Survey complete. Installation stage auto-created.",
      });
      onClose();
    } else {
      toast({ title: "Failed to mark complete", variant: "destructive" });
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Edit {STAGE_LABELS[stage.stageType] ?? "Stage"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Date</Label>
              <Input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">Time</Label>
              <Input
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
              />
            </div>
          </div>
          {isInstallation && (
            <div>
              <Label className="text-xs">Outcome</Label>
              <div className="flex gap-2">
                {(["installed", "failed", "delayed"] as const).map((o) => (
                  <Button
                    key={o}
                    type="button"
                    variant={outcome === o ? "default" : "outline"}
                    size="sm"
                    onClick={() => setOutcome(o)}
                  >
                    {OUTCOME_LABELS[o]}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {isInstallation && (
            <div>
              <Label className="text-xs">Final deal value ($)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={dealValue}
                onChange={(e) => setDealValue(e.target.value)}
                placeholder="e.g. 12500 (after change orders)"
              />
            </div>
          )}
          <div>
            <Label className="text-xs">Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Stage notes..."
              rows={3}
            />
          </div>
        </div>
        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button
            variant="default"
            onClick={handleComplete}
            disabled={submitting}
            className="bg-emerald-600 hover:bg-emerald-700"
          >
            <CheckCircle2 className="mr-1.5 h-4 w-4" />
            Mark Complete
          </Button>
          <Button
            variant="outline"
            onClick={handleSubmit}
            disabled={submitting}
          >
            Save Changes
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Job detail sheet
// ---------------------------------------------------------------------------

function JobDetailSheet({
  appointmentId,
  open,
  onClose,
  onStageEdit,
  refreshTick,
}: {
  appointmentId: number | null;
  open: boolean;
  onClose: () => void;
  onStageEdit: (stage: JobStageDetail) => void;
  /** Incremented by parent after a stage mutation; triggers refetch. */
  refreshTick?: number;
}) {
  const { appointment, stages, isLoading, refetch } = useJob(appointmentId);

  // Refetch detail when the parent signals a stage mutation completed.
  useEffect(() => {
    if (appointmentId != null && refreshTick !== undefined && refreshTick > 0) {
      void refetch();
    }
  }, [refreshTick, appointmentId, refetch]);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b pb-4">
          <SheetTitle className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-emerald-600" />
            Job Detail
          </SheetTitle>
          {appointment && (
            <div className="space-y-1 pt-1 text-sm text-slate-600">
              <div className="flex items-center gap-2 font-medium text-slate-900">
                <User className="h-4 w-4 text-slate-400" />
                {appointment.contactName ?? "Homeowner"}
              </div>
              {appointment.locationAddress && (
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  {appointment.locationAddress}
                </div>
              )}
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-slate-400" />
                Closer: {closerDisplay(appointment)}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Closed {format(parseISO(appointment.closedAt), "MMM d, yyyy")}
              </div>
              {appointment.outcomeNotes && (
                <p className="pt-1 text-xs italic text-slate-500">
                  "{appointment.outcomeNotes}"
                </p>
              )}
              {appointment.dealValueCents > 0 && (
                <div className="pt-1 text-sm font-semibold text-emerald-700">
                  Deal value: {formatCurrency(appointment.dealValueCents)}
                </div>
              )}
            </div>
          )}
        </SheetHeader>

        <div className="px-1 py-2">
          {isLoading ? (
            <p className="py-8 text-center text-sm text-slate-400">Loading...</p>
          ) : stages.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              No stages yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {stages.map((s) => (
                <StageRow
                  key={s.id}
                  stage={s}
                  isManager={false}
                  onEdit={onStageEdit}
                />
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function JobsPage() {
  const [location] = useLocation();
  const { session } = useSession();
  const isManager = session?.role === "manager";
  const { toast } = useToast();
  const queryCampaignId = new URLSearchParams(location.split("?")[1] ?? "").get("campaignId");
  const campaignId = queryCampaignId && /^\d+$/.test(queryCampaignId) ? Number(queryCampaignId) : null;

  const [statusFilter, setStatusFilter] = useState<"open" | "completed" | "all">(
    "open",
  );
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [editingStage, setEditingStage] = useState<JobStageDetail | null>(null);
  // Bumped after each stage mutation so the detail sheet refetches.
  const [detailTick, setDetailTick] = useState(0);

  const { jobs, isLoading, refetch: refetchJobs } = useJobs({ status: statusFilter, campaignId: campaignId ?? undefined });

  const updateStage = useUpdateJobStage(async () => {
    await refetchJobs();
    setDetailTick((t) => t + 1);
  });

  function openJob(id: number) {
    setSelectedJobId(id);
  }

  function closeJob() {
    setSelectedJobId(null);
  }

  function openStageEdit(stage: JobStageDetail) {
    setEditingStage(stage);
  }

  if (isManager && !campaignId) {
    return (
      <Card className="border-dashed border-amber-300 bg-amber-50/60 p-6">
        <CardHeader><CardTitle>Campaign context required</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm text-amber-900">
          <p>Select a campaign before reviewing jobs. Legacy Georgia records are not shown without an explicit campaign context.</p>
          <Link href="/campaigns"><Button variant="outline">Open campaigns</Button></Link>
        </CardContent>
      </Card>
    );
  }

  async function handleStageSubmit(
    id: number,
    data: {
      status?: JobStageStatus;
      scheduledAt?: string;
      notes?: string | null;
      outcome?: InstallationOutcome | null;
      dealValueCents?: number;
    },
  ): Promise<boolean> {
    const ok = await updateStage(id, data);
    return ok;
  }

  const summary = useMemo(() => {
    const open = jobs.filter((j) => j.hasOpenStages).length;
    const completed = jobs.filter((j) => j.allStagesDone).length;
    // Revenue = sum of installation final deal value for completed installs,
    // falling back to the appointment close value. Uses whichever is set per
    // job: install stage value if present, else the close value.
    const revenueCents = jobs.reduce((sum, j) => {
      const install = j.stages.find((s) => s.stageType === "installation");
      const value = install?.dealValueCents ?? j.dealValueCents ?? 0;
      return sum + value;
    }, 0);
    return { open, completed, total: jobs.length, revenueCents };
  }, [jobs]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Briefcase className="h-5 w-5 text-emerald-600" />
          Jobs
        </h1>
      </div>
      {/* Summary tiles */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3">
            <div className="flex items-center gap-2 text-amber-600">
              <Clock className="h-4 w-4" />
              <span className="text-2xl font-bold">{summary.open}</span>
            </div>
            <p className="text-xs text-slate-500">Open</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <div className="flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-2xl font-bold">{summary.completed}</span>
            </div>
            <p className="text-xs text-slate-500">Completed</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <div className="flex items-center gap-2 text-slate-600">
              <TrendingUp className="h-4 w-4" />
              <span className="text-2xl font-bold">{summary.total}</span>
            </div>
            <p className="text-xs text-slate-500">Total</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <div className="flex items-center gap-2 text-emerald-700">
              <DollarSign className="h-4 w-4" />
              <span className="text-xl font-bold">{formatCurrency(summary.revenueCents)}</span>
            </div>
            <p className="text-xs text-slate-500">Pipeline Value</p>
          </CardContent>
        </Card>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1">
        {(["open", "completed", "all"] as const).map((f) => (
          <Button
            key={f}
            previewInteractive
            variant={statusFilter === f ? "default" : "outline"}
            size="sm"
            onClick={() => setStatusFilter(f)}
            className="capitalize"
          >
            {f === "open" ? "Open" : f === "completed" ? "Completed" : "All"}
          </Button>
        ))}
      </div>

      {/* Job list */}
      {isLoading ? (
        <p className="py-12 text-center text-sm text-slate-400">
          Loading jobs...
        </p>
      ) : jobs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-slate-300" />
            <p className="text-sm text-slate-500">
              {statusFilter === "open"
                ? "No open jobs. Closed-won appointments will appear here."
                : statusFilter === "completed"
                  ? "No completed jobs yet."
                  : "No jobs yet. Mark an appointment as Closed Won to create a job."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {jobs.map((job) => (
            <JobCard key={job.appointmentId} job={job} onOpen={openJob} />
          ))}
        </div>
      )}

      {/* Detail sheet */}
      <JobDetailSheet
        appointmentId={selectedJobId}
        open={selectedJobId != null}
        onClose={closeJob}
        onStageEdit={openStageEdit}
        refreshTick={detailTick}
      />

      {/* Stage edit dialog */}
      <StageEditDialog
        stage={editingStage}
        open={!!editingStage}
        onClose={() => setEditingStage(null)}
        onSubmit={handleStageSubmit}
      />
    </div>
  );
}
