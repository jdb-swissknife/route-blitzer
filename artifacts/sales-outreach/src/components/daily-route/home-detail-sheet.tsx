import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { api, type HomeDetail, type HomeTask } from "@/lib/api";
import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Home as HomeIcon,
  Phone,
  User,
  Wrench,
  X,
  XCircle,
} from "lucide-react";

type TaskActionStatus = "completed" | "cancelled";

type HomeDetailSheetProps = {
  homeId: number;
  repName: string;
  onClose: () => void;
};

function formatDateTime(value: string | null | undefined): string | null {
  if (!value) return null;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;

  return parsed.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDateTimeInput(value: string | null | undefined): string {
  const parsed = value ? new Date(value) : new Date();
  if (Number.isNaN(parsed.getTime())) return "";

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  const hours = String(parsed.getHours()).padStart(2, "0");
  const minutes = String(parsed.getMinutes()).padStart(2, "0");

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function outcomeLabel(outcome: string | null): string {
  if (!outcome) return "Unknown";
  return outcome.replace(/_/g, " ");
}

function detailStatusTone(status: HomeDetail["currentStatus"]): string {
  switch (status) {
    case "callback_due":
      return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300";
    case "booked":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300";
    case "retry_not_home":
      return "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
    case "to_knock":
      return "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300";
    case "not_interested":
      return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300";
    default:
      return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
  }
}

function detailStatusLabel(status: HomeDetail["currentStatus"]): string {
  switch (status) {
    case "callback_due":
      return "Callback due";
    case "booked":
      return "Booked";
    case "retry_not_home":
      return "Retry not home";
    case "to_knock":
      return "To knock";
    case "not_interested":
      return "Not interested";
    default:
      return status.replace(/_/g, " ");
  }
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof CalendarClock;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
      <div className="min-w-0">
        <div className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
          {label}
        </div>
        <div className="break-words text-slate-700 dark:text-slate-200">
          {value}
        </div>
      </div>
    </div>
  );
}

function TaskRow({
  task,
  pendingAction,
  onComplete,
  onCancel,
  onReschedule,
}: {
  task: HomeTask;
  pendingAction: string | null;
  onComplete: () => void;
  onCancel: () => void;
  onReschedule: (dueAt: string) => void;
}) {
  const [showReschedule, setShowReschedule] = useState(false);
  const [draftDueAt, setDraftDueAt] = useState(() =>
    formatDateTimeInput(task.dueAt),
  );
  const dueLabel = formatDateTime(task.dueAt);
  const isBusy = pendingAction !== null;

  useEffect(() => {
    setDraftDueAt(formatDateTimeInput(task.dueAt));
  }, [task.dueAt]);

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/30">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {task.title}
            </p>
          </div>
          <p className="text-xs capitalize text-slate-500 dark:text-slate-400">
            {task.taskType}
          </p>
          {dueLabel && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Due: {dueLabel}
            </p>
          )}
          {task.details && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {task.details}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isBusy}
            onClick={onComplete}
          >
            <CheckCircle2 className="h-4 w-4" />
            {pendingAction === "complete" ? "Saving..." : "Mark complete"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={onCancel}
          >
            <XCircle className="h-4 w-4" />
            {pendingAction === "cancel" ? "Saving..." : "Cancel"}
          </Button>
          {!showReschedule ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onClick={() => setShowReschedule(true)}
            >
              <CalendarClock className="h-4 w-4" />
              Reschedule
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onClick={() => setShowReschedule(false)}
            >
              <X className="h-4 w-4" />
              Close
            </Button>
          )}
        </div>
      </div>

      {showReschedule && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            type="datetime-local"
            value={draftDueAt}
            onChange={(event) => setDraftDueAt(event.target.value)}
            className="sm:max-w-xs"
          />
          <Button
            type="button"
            size="sm"
            disabled={isBusy || !draftDueAt}
            onClick={() => onReschedule(new Date(draftDueAt).toISOString())}
          >
            {pendingAction === "reschedule" ? "Saving..." : "Save time"}
          </Button>
        </div>
      )}
    </div>
  );
}

function HomeDetailContent({
  detail,
  repName,
}: {
  detail: HomeDetail;
  repName: string;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const openTasks = useMemo(
    () => detail.tasks.filter((task) => task.status === "open"),
    [detail.tasks],
  );
  const closedTasks = useMemo(
    () => detail.tasks.filter((task) => task.status !== "open"),
    [detail.tasks],
  );
  const [pendingTaskAction, setPendingTaskAction] = useState<{
    taskId: number;
    action: string;
  } | null>(null);

  const invalidateBoard = () => {
    void queryClient.invalidateQueries({
      queryKey: ["home-detail", detail.id],
    });
    void queryClient.invalidateQueries({
      queryKey: ["homes", "daily-route-board", repName],
    });
  };

  const taskMutation = useMutation({
    mutationFn: ({
      taskId,
      status,
    }: {
      taskId: number;
      status: TaskActionStatus;
    }) => api.updateHomeTask(taskId, { status }),
    onMutate: ({ taskId, status }) => {
      setPendingTaskAction({
        taskId,
        action: status === "completed" ? "complete" : "cancel",
      });
    },
    onSuccess: (_, variables) => {
      invalidateBoard();
      toast({
        title:
          variables.status === "completed"
            ? "Task completed"
            : "Task cancelled",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Task update failed",
        description: error.message,
        variant: "destructive",
      });
    },
    onSettled: () => {
      setPendingTaskAction(null);
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: ({ taskId, dueAt }: { taskId: number; dueAt: string }) =>
      api.updateHomeTask(taskId, { dueAt }),
    onMutate: ({ taskId }) => {
      setPendingTaskAction({ taskId, action: "reschedule" });
    },
    onSuccess: () => {
      invalidateBoard();
      toast({ title: "Task rescheduled" });
    },
    onError: (error: Error) => {
      toast({
        title: "Reschedule failed",
        description: error.message,
        variant: "destructive",
      });
    },
    onSettled: () => {
      setPendingTaskAction(null);
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className={detailStatusTone(detail.currentStatus)}
        >
          {detailStatusLabel(detail.currentStatus)}
        </Badge>
        {detail.bookedForAt && (
          <Badge
            variant="outline"
            className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            Appointment {formatDateTime(detail.bookedForAt)}
          </Badge>
        )}
        {detail.lastRepName && (
          <Badge
            variant="outline"
            className="border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Rep {detail.lastRepName}
          </Badge>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {detail.contactName && (
          <DetailRow icon={User} label="Contact" value={detail.contactName} />
        )}
        {detail.contactPhone && (
          <DetailRow icon={Phone} label="Phone" value={detail.contactPhone} />
        )}
        {detail.lastVisitedAt && (
          <DetailRow
            icon={HomeIcon}
            label="Last visit"
            value={
              detail.lastOutcome
                ? `${formatDateTime(detail.lastVisitedAt)} • ${outcomeLabel(detail.lastOutcome)}`
                : (formatDateTime(detail.lastVisitedAt) ?? "")
            }
          />
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {detail.hvacAge && (
          <Badge
            variant="outline"
            className="border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            HVAC: {detail.hvacAge}
          </Badge>
        )}
        {detail.hasGas !== null && (
          <Badge
            variant="outline"
            className="border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {detail.hasGas ? "Gas" : "Electric"}
          </Badge>
        )}
        {detail.heareEligible && (
          <Badge
            variant="outline"
            className="border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            HEAR: {detail.heareEligible}
          </Badge>
        )}
      </div>

      {detail.notesSummary && (
        <Card className="border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Notes summary
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-200">
            {detail.notesSummary}
          </p>
        </Card>
      )}

      <section className="space-y-3">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Open tasks ({openTasks.length})
          </h4>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Work the task here without losing the board context.
          </p>
        </div>

        {openTasks.length > 0 ? (
          <div className="space-y-3">
            {openTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                pendingAction={
                  pendingTaskAction?.taskId === task.id
                    ? pendingTaskAction.action
                    : null
                }
                onComplete={() =>
                  taskMutation.mutate({ taskId: task.id, status: "completed" })
                }
                onCancel={() =>
                  taskMutation.mutate({ taskId: task.id, status: "cancelled" })
                }
                onReschedule={(dueAt) =>
                  rescheduleMutation.mutate({ taskId: task.id, dueAt })
                }
              />
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <Wrench className="h-4 w-4" />
            No open task attached to this home.
          </div>
        )}

        {closedTasks.length > 0 && (
          <details className="rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <summary className="cursor-pointer text-sm font-medium text-slate-700 dark:text-slate-200">
              Closed tasks ({closedTasks.length})
            </summary>
            <div className="mt-3 space-y-2 text-sm text-slate-500 dark:text-slate-400">
              {closedTasks.map((task) => (
                <div
                  key={task.id}
                  className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800"
                >
                  <div className="font-medium text-slate-700 line-through dark:text-slate-200">
                    {task.title}
                  </div>
                  <div className="mt-1 text-xs capitalize">{task.status}</div>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Visit history ({detail.visits.length})
          </h4>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Recent door outcomes and notes for this address.
          </p>
        </div>

        {detail.visits.length > 0 ? (
          <div className="space-y-3">
            {detail.visits.map((visit) => (
              <Card
                key={visit.id}
                className="border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {formatDateTime(visit.visitedAt)}
                    </div>
                    <div className="mt-1 text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      {outcomeLabel(visit.outcome)}
                    </div>
                  </div>
                  {visit.contactName && (
                    <div className="text-sm text-slate-500 dark:text-slate-400">
                      Contact: {visit.contactName}
                    </div>
                  )}
                </div>
                {visit.notes && (
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                    {visit.notes}
                  </p>
                )}
              </Card>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <ClipboardList className="h-4 w-4" />
            No visits recorded for this home yet.
          </div>
        )}
      </section>

      <Link href={`/neighborhoods/${detail.neighborhoodId}`}>
        <div className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 text-sm font-medium text-emerald-600 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900">
          Open neighborhood
          <ChevronRight className="h-4 w-4" />
        </div>
      </Link>
    </div>
  );
}

export function HomeDetailSheet({
  homeId,
  repName,
  onClose,
}: HomeDetailSheetProps) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["home-detail", homeId],
    queryFn: () => api.getHome(homeId),
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close details"
        className="absolute inset-0 bg-slate-950/50"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950 sm:max-w-3xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-semibold text-slate-900 dark:text-slate-50">
              {isLoading
                ? "Loading home..."
                : (data?.displayAddress ?? "Home details")}
            </h3>
            {!isLoading && data && (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {data.neighborhoodName}
              </p>
            )}
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="overflow-y-auto px-4 py-4 sm:px-6">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : isError ? (
            <Card className="border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40">
              <p className="font-medium text-rose-900 dark:text-rose-100">
                Could not load home details
              </p>
              <p className="mt-1 text-sm text-rose-700 dark:text-rose-200">
                {error instanceof Error ? error.message : "Unknown error"}
              </p>
            </Card>
          ) : data ? (
            <HomeDetailContent detail={data} repName={repName} />
          ) : (
            <Card className="border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Home not found.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
