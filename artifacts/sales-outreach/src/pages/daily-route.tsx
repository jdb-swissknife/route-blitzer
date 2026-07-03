import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Route, User } from "lucide-react";
import { HomeDetailSheet } from "@/components/daily-route/home-detail-sheet";
import { StatusSection } from "@/components/daily-route/status-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  api,
  getRepName,
  subscribeToRepName,
  type HomeRecord,
} from "@/lib/api";
import { cn } from "@/lib/utils";

type BoardStatus = HomeRecord["currentStatus"];
type TaskActionStatus = "completed" | "cancelled";

type StatusMeta = {
  title: string;
  description: string;
  label: string;
  summaryLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  badgeClassName: string;
};

const STATUS_META: Record<BoardStatus, StatusMeta> = {
  callback_due: {
    title: "Callback Due",
    description: "Homes waiting on a follow-up call or return contact.",
    label: "Callback due",
    summaryLabel: "Callbacks",
    emptyTitle: "No callbacks due",
    emptyDescription:
      "Fresh callback requests will land here as reps log doors.",
    badgeClassName:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
  },
  booked: {
    title: "Booked",
    description:
      "Appointments that need to stay visible until they are worked through.",
    label: "Booked",
    summaryLabel: "Booked",
    emptyTitle: "No booked appointments",
    emptyDescription:
      "Booked homes will appear here with appointment timing and task status.",
    badgeClassName:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300",
  },
  retry_not_home: {
    title: "Retry Not Home",
    description:
      "Previously visited doors that should be retried on a future pass.",
    label: "Retry not home",
    summaryLabel: "Retry",
    emptyTitle: "No retry homes",
    emptyDescription:
      "Not-home follow-ups will appear here after visit logging updates the home state.",
    badgeClassName:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
  },
  to_knock: {
    title: "To Knock",
    description:
      "Ready-to-work homes that do not currently have a follow-up task attached.",
    label: "To knock",
    summaryLabel: "To knock",
    emptyTitle: "No homes queued to knock",
    emptyDescription:
      "Untouched or reset homes for this rep will show up here.",
    badgeClassName:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300",
  },
  not_interested: {
    title: "Not Interested",
    description:
      "Kept separate so the main board stays focused on actionable work.",
    label: "Not interested",
    summaryLabel: "Archived",
    emptyTitle: "No archived homes",
    emptyDescription:
      "Homes marked not interested stay out of the main working sections.",
    badgeClassName:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300",
  },
};

const PRIMARY_STATUSES: BoardStatus[] = [
  "callback_due",
  "booked",
  "retry_not_home",
  "to_knock",
];
const SECONDARY_STATUSES: BoardStatus[] = ["not_interested"];

function SummaryCard({
  label,
  count,
  badgeClassName,
}: {
  label: string;
  count: number;
  badgeClassName: string;
}) {
  return (
    <Card className="border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
            {label}
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-50">
            {count}
          </div>
        </div>
        <Badge variant="outline" className={cn("capitalize", badgeClassName)}>
          {count === 1 ? "1 home" : `${count} homes`}
        </Badge>
      </div>
    </Card>
  );
}

export default function DailyRoute() {
  const [repName, setRepName] = useState(() => getRepName());
  const [showSecondary, setShowSecondary] = useState(false);
  const [selectedHomeId, setSelectedHomeId] = useState<number | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  useEffect(() => subscribeToRepName(setRepName), []);

  const {
    data: homes,
    isLoading,
    isError,
    error,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["homes", "daily-route-board", repName],
    queryFn: () => api.getHomes({ repName }),
  });

  const taskMutation = useMutation({
    mutationFn: ({
      taskId,
      status,
    }: {
      taskId: number;
      status: TaskActionStatus;
    }) => api.updateHomeTask(taskId, { status }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["homes"] });
      toast({
        title:
          variables.status === "completed"
            ? "Task completed"
            : "Task cancelled",
      });
    },
    onError: (mutationError: Error) => {
      toast({
        title: "Task update failed",
        description: mutationError.message,
        variant: "destructive",
      });
    },
  });

  const groupedHomes = useMemo(() => {
    const initial: Record<BoardStatus, HomeRecord[]> = {
      callback_due: [],
      booked: [],
      retry_not_home: [],
      to_knock: [],
      not_interested: [],
    };

    for (const home of homes ?? []) {
      initial[home.currentStatus].push(home);
    }

    return initial;
  }, [homes]);

  const totalHomes = homes?.length ?? 0;
  const actionableHomes = PRIMARY_STATUSES.reduce(
    (sum, status) => sum + groupedHomes[status].length,
    0,
  );
  const pendingTaskId = taskMutation.isPending
    ? (taskMutation.variables?.taskId ?? null)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
              Daily Route
            </h1>
            <Badge
              variant="outline"
              className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              Live board
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Rep-facing board powered by home state and open task data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <User className="h-4 w-4 text-slate-400 dark:text-slate-500" />
            Showing board for{" "}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {repName}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isRefetching}
            onClick={() => refetch()}
          >
            <RefreshCw
              className={cn("h-4 w-4", isRefetching && "animate-spin")}
            />
            Refresh
          </Button>
        </div>
      </div>

      <Card className="border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Route className="h-5 w-5" />
            </div>
            <div>
              <p className="font-medium text-slate-900 dark:text-slate-50">
                Actionable homes: {actionableHomes}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Callback, booked, retry, and ready-to-knock work stays in the
                main board. Not interested homes are tucked into a secondary
                section.
              </p>
            </div>
          </div>
          <div className="text-sm text-slate-500 dark:text-slate-400">
            Total homes in scope:{" "}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {totalHomes}
            </span>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PRIMARY_STATUSES.map((status) => (
            <SummaryCard
              key={status}
              label={STATUS_META[status].summaryLabel}
              count={groupedHomes[status].length}
              badgeClassName={STATUS_META[status].badgeClassName}
            />
          ))}
        </div>
      )}

      {isError && (
        <Card className="border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40">
          <p className="font-medium text-rose-900 dark:text-rose-100">
            Could not load the Daily Route board
          </p>
          <p className="mt-1 text-sm text-rose-700 dark:text-rose-200">
            {error instanceof Error ? error.message : "Unknown error"}
          </p>
        </Card>
      )}

      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {PRIMARY_STATUSES.map((status) => (
            <StatusSection
              key={status}
              title={STATUS_META[status].title}
              description={STATUS_META[status].description}
              homes={groupedHomes[status]}
              statusLabel={STATUS_META[status].label}
              statusClassName={STATUS_META[status].badgeClassName}
              emptyTitle={STATUS_META[status].emptyTitle}
              emptyDescription={STATUS_META[status].emptyDescription}
              pendingTaskId={pendingTaskId}
              onTaskAction={(taskId, taskStatus) =>
                taskMutation.mutate({ taskId, status: taskStatus })
              }
              onOpenDetails={setSelectedHomeId}
            />
          ))}

          <section className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
                  Secondary
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Lower-priority board state kept out of the main workflow.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowSecondary((open) => !open)}
              >
                {showSecondary ? "Hide archived homes" : "Show archived homes"}
              </Button>
            </div>

            {showSecondary && (
              <div className="space-y-6">
                {SECONDARY_STATUSES.map((status) => (
                  <StatusSection
                    key={status}
                    title={STATUS_META[status].title}
                    description={STATUS_META[status].description}
                    homes={groupedHomes[status]}
                    statusLabel={STATUS_META[status].label}
                    statusClassName={STATUS_META[status].badgeClassName}
                    emptyTitle={STATUS_META[status].emptyTitle}
                    emptyDescription={STATUS_META[status].emptyDescription}
                    pendingTaskId={pendingTaskId}
                    onTaskAction={(taskId, taskStatus) =>
                      taskMutation.mutate({ taskId, status: taskStatus })
                    }
                    onOpenDetails={setSelectedHomeId}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {selectedHomeId !== null && (
        <HomeDetailSheet
          homeId={selectedHomeId}
          repName={repName}
          onClose={() => setSelectedHomeId(null)}
        />
      )}
    </div>
  );
}
