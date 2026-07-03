import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { HomeRecord } from "@/lib/api";
import { HomeCard } from "@/components/daily-route/home-card";
import { Inbox } from "lucide-react";

type TaskActionStatus = "completed" | "cancelled";

export interface StatusSectionProps {
  title: string;
  description: string;
  homes: HomeRecord[];
  statusLabel: string;
  statusClassName: string;
  emptyTitle: string;
  emptyDescription: string;
  pendingTaskId: number | null;
  onTaskAction: (taskId: number, status: TaskActionStatus) => void;
  onOpenDetails: (homeId: number) => void;
}

export function StatusSection({
  title,
  description,
  homes,
  statusLabel,
  statusClassName,
  emptyTitle,
  emptyDescription,
  pendingTaskId,
  onTaskAction,
  onOpenDetails,
}: StatusSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            {title}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>
        <Badge variant="outline" className={statusClassName}>
          {homes.length} {homes.length === 1 ? "home" : "homes"}
        </Badge>
      </div>

      {homes.length > 0 ? (
        <div className="grid gap-4">
          {homes.map((home) => (
            <HomeCard
              key={home.id}
              home={home}
              statusLabel={statusLabel}
              statusClassName={statusClassName}
              pendingTaskId={pendingTaskId}
              onTaskAction={onTaskAction}
              onOpenDetails={onOpenDetails}
            />
          ))}
        </div>
      ) : (
        <Card className="border-dashed border-slate-200 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <Inbox className="mx-auto mb-3 h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="font-medium text-slate-600 dark:text-slate-300">
            {emptyTitle}
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {emptyDescription}
          </p>
        </Card>
      )}
    </section>
  );
}
