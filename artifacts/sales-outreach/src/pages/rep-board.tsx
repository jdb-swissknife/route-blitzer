import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { api, type HomeRecord, type HomeDetail, type HomeTask } from "@/lib/api";
import { useSession } from "@/lib/use-session";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarClock, ClipboardList, Home as HomeIcon, MapPin, PhoneCall, Check, X, ChevronRight } from "lucide-react";

export const STATUS_META: Record<string, { label: string; color: string; order: number; dot: string }> = {
  callback_due: { label: "Callback Due", color: "bg-amber-100 text-amber-800 border-amber-200", order: 0, dot: "bg-amber-500" },
  booked: { label: "Booked", color: "bg-emerald-100 text-emerald-800 border-emerald-200", order: 1, dot: "bg-emerald-500" },
  retry_not_home: { label: "Retry / Not Home", color: "bg-slate-200 text-slate-700 border-slate-300", order: 2, dot: "bg-slate-400" },
  to_knock: { label: "To Knock", color: "bg-sky-100 text-sky-800 border-sky-200", order: 3, dot: "bg-sky-500" },
  not_interested: { label: "Not Interested", color: "bg-rose-100 text-rose-800 border-rose-200", order: 4, dot: "bg-rose-500" },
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
function HomeDetailSheet({ homeId, onClose }: { homeId: number; onClose: () => void }) {
  const { data: detail, isLoading } = useQuery({
    queryKey: ["home-detail", homeId],
    queryFn: () => api.getHome(homeId),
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
  const meta = STATUS_META[detail.currentStatus] ?? STATUS_META.to_knock;
  const openTasks = detail.tasks.filter((t) => t.status === "open");
  const closedTasks = detail.tasks.filter((t) => t.status !== "open");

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

  return (
    <div className="space-y-5">
      {/* Status + booked time */}
      <div className="flex items-center gap-3">
        <Badge className={meta.color}>{meta.label}</Badge>
        {detail.bookedForAt && (
          <span className="text-sm font-medium text-emerald-700">
            Appointment: {formatDateTime(detail.bookedForAt)}
          </span>
        )}
      </div>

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
                    <Badge variant="outline" className={vMeta?.color}>
                      {v.outcome.replace(/_/g, " ")}
                    </Badge>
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

      {/* Link to neighborhood */}
      <Link href={`/neighborhoods/${detail.neighborhoodId}`}>
        <div className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-200 py-2 text-sm text-emerald-600 hover:bg-slate-50">
          Open Area <ChevronRight className="h-4 w-4" />
        </div>
      </Link>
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
          disabled={isUpdating}
          className="flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" /> Done
        </button>
        {!showReschedule && (
          <button
            onClick={() => setShowReschedule(true)}
            disabled={isUpdating}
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
  const meta = STATUS_META[home.currentStatus] ?? STATUS_META.to_knock;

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
  const [selectedHomeId, setSelectedHomeId] = useState<number | null>(null);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const { session } = useSession();
  const repName = session?.repName ?? "";

  const { data: homes, isLoading } = useQuery({
    queryKey: ["homes", "board", scope, repName],
    queryFn: () => api.getHomes(scope === "mine" ? { repName } : undefined),
  });

  const grouped = useMemo(() => {
    const rows = homes ?? [];
    return Object.entries(STATUS_META)
      .sort((a, b) => a[1].order - b[1].order)
      .map(([status, meta]) => ({
        status,
        meta,
        homes: rows.filter((home) => home.currentStatus === status),
      }));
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
            Current state of homes, callbacks, and booked appointments. Tap a home for details.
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
          onClose={() => setSelectedHomeId(null)}
        />
      )}
    </div>
  );
}
