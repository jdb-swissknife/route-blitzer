import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { HomeRecord } from "@/lib/api";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Home as HomeIcon,
  Phone,
  User,
  Wrench,
  XCircle,
} from "lucide-react";
import { Link } from "wouter";

type TaskActionStatus = "completed" | "cancelled";

export interface HomeCardProps {
  home: HomeRecord;
  statusLabel: string;
  statusClassName: string;
  pendingTaskId: number | null;
  onTaskAction: (taskId: number, status: TaskActionStatus) => void;
  onOpenDetails: (homeId: number) => void;
}

function formatDateTime(value: string | null): string | null {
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

export function HomeCard({
  home,
  statusLabel,
  statusClassName,
  pendingTaskId,
  onTaskAction,
  onOpenDetails,
}: HomeCardProps) {
  const appointmentLabel = formatDateTime(home.bookedForAt);
  const dueLabel = formatDateTime(home.openTask?.dueAt ?? null);
  const lastVisitLabel = formatDateTime(home.lastVisitedAt);
  const taskIsPending = pendingTaskId === home.openTask?.id;
  const taskSummary = home.openTask
    ? `${home.openTask.title}${dueLabel ? ` • due ${dueLabel}` : ""}`
    : null;

  return (
    <Card className="border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {home.displayAddress}
              </h3>
              <Badge
                variant="outline"
                className={cn("capitalize", statusClassName)}
              >
                {statusLabel}
              </Badge>
              {home.openTaskCount > 1 && (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
                >
                  {home.openTaskCount} open tasks
                </Badge>
              )}
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {home.neighborhoodName}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenDetails(home.id)}
            >
              Details
            </Button>
            <Link href={`/neighborhoods/${home.neighborhoodId}`}>
              <span className="cursor-pointer text-sm font-medium text-emerald-600 transition-colors hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300">
                Open neighborhood
              </span>
            </Link>
          </div>
        </div>

        {taskSummary && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <div className="flex items-start gap-2">
              <ClipboardList className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">Open task</div>
                <div className="mt-0.5 text-amber-800 dark:text-amber-200">
                  {taskSummary}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {appointmentLabel && (
            <DetailRow
              icon={CalendarClock}
              label="Appointment"
              value={appointmentLabel}
            />
          )}
          {dueLabel && (
            <DetailRow icon={CalendarClock} label="Due" value={dueLabel} />
          )}
          {home.contactName && (
            <DetailRow icon={User} label="Contact" value={home.contactName} />
          )}
          {home.contactPhone && (
            <DetailRow icon={Phone} label="Phone" value={home.contactPhone} />
          )}
          {home.lastRepName && (
            <DetailRow icon={User} label="Rep" value={home.lastRepName} />
          )}
          {lastVisitLabel && (
            <DetailRow
              icon={HomeIcon}
              label="Last visit"
              value={
                home.lastOutcome
                  ? `${lastVisitLabel} • ${home.lastOutcome.replace(/_/g, " ")}`
                  : lastVisitLabel
              }
            />
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {home.hvacAge && (
            <Badge
              variant="outline"
              className="border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              HVAC: {home.hvacAge}
            </Badge>
          )}
          {home.hasGas !== null && (
            <Badge
              variant="outline"
              className="border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {home.hasGas ? "Gas" : "Electric"}
            </Badge>
          )}
          {home.heareEligible && (
            <Badge
              variant="outline"
              className="border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              HEAR: {home.heareEligible}
            </Badge>
          )}
        </div>

        {home.notesSummary && (
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Notes summary
            </div>
            <p className="whitespace-pre-wrap break-words">
              {home.notesSummary}
            </p>
          </div>
        )}

        {home.openTask && (
          <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row dark:border-slate-800">
            <Button
              type="button"
              size="sm"
              disabled={taskIsPending}
              onClick={() => onTaskAction(home.openTask!.id, "completed")}
              className="sm:w-auto"
            >
              <CheckCircle2 className="h-4 w-4" />
              {taskIsPending ? "Updating..." : "Mark complete"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={taskIsPending}
              onClick={() => onTaskAction(home.openTask!.id, "cancelled")}
              className="sm:w-auto"
            >
              <XCircle className="h-4 w-4" />
              Cancel task
            </Button>
          </div>
        )}

        {!home.openTask && (
          <div className="flex items-center gap-2 border-t border-slate-200 pt-3 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Wrench className="h-4 w-4" />
            No open task attached to this home.
          </div>
        )}
      </div>
    </Card>
  );
}
