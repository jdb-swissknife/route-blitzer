import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Bell, Check, X, Calendar, Lightbulb, Briefcase, AlertTriangle } from "lucide-react";
import { useLocation } from "wouter";
import {
  useSuggestionStream,
  useSuggestions,
  useUpdateSuggestionStatus,
  type Suggestion,
} from "@/hooks/use-suggestions";
import { formatDistanceToNow } from "date-fns";
import { useState, useMemo, useCallback } from "react";

// Only actionable types belong in the bell now.
// Coaching/handoff/debrief/nearby_prospect live in the Coaching page.
const ACTIONABLE_TYPES = new Set([
  "calendar_alert",
  "calendar_reminder",
  "callback_reminder",
  "stage_reminder",
  "stage_overdue",
]);

const TYPE_META: Record<string, { icon: typeof Calendar; color: string; label: string }> = {
  calendar_alert: { icon: Calendar, color: "text-red-500", label: "Calendar Alert" },
  calendar_reminder: { icon: Bell, color: "text-orange-500", label: "Reminder" },
  callback_reminder: { icon: Calendar, color: "text-amber-500", label: "Callback" },
  stage_reminder: { icon: Briefcase, color: "text-blue-500", label: "Job Stage" },
  stage_overdue: { icon: AlertTriangle, color: "text-red-500", label: "Stage Overdue" },
  other: { icon: Bell, color: "text-slate-500", label: "Alert" },
};

const PRIORITY_BADGE: Record<string, string> = {
  urgent: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",
  high: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30",
  normal: "",
  low: "opacity-50",
};

function AlertCard({
  s,
  onAction,
  onNavigate,
}: {
  s: Suggestion;
  onAction: (id: number, status: Suggestion["status"]) => void;
  onNavigate: () => void;
}) {
  const meta = TYPE_META[s.type] ?? TYPE_META.other;
  const Icon = meta.icon;
  const isPending = s.status !== "acted" && s.status !== "dismissed";
  const [, setLocation] = useLocation();

  const handleClick = () => {
    if (s.actionUrl) {
      if (isPending) onAction(s.id, "acted");
      onNavigate();
      setLocation(s.actionUrl);
    }
  };

  return (
    <Card
      className={`border-l-2 border-l-${meta.color.replace("text-", "")} ${s.actionUrl ? "cursor-pointer hover:border-primary/50 transition-colors" : ""}`}
      onClick={handleClick}
    >
      <CardContent className="p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon className={`h-4 w-4 shrink-0 ${meta.color}`} />
            <span className="text-xs font-medium text-muted-foreground">{meta.label}</span>
          </div>
          <div className="flex items-center gap-1">
            {(s.priority === "urgent" || s.priority === "high") && (
              <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${PRIORITY_BADGE[s.priority]}`}>
                {s.priority}
              </Badge>
            )}
            <span className="text-[10px] text-muted-foreground">
              {formatDistanceToNow(new Date(s.createdAt), { addSuffix: true })}
            </span>
          </div>
        </div>

        <h4 className="text-sm font-semibold leading-tight">{s.title}</h4>
        <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">{s.body}</p>

        {isPending && (
          <div className="flex items-center gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => onAction(s.id, "dismissed")}
            >
              <X className="h-3 w-3 mr-1" /> Dismiss
            </Button>
          </div>
        )}

        {s.status === "acted" && (
          <div className="flex items-center gap-1 text-xs text-emerald-500">
            <Check className="h-3 w-3" /> Acted on
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function CoachingFeed() {
  const { suggestions, isLoading, refetch } = useSuggestions();
  const [incoming, setIncoming] = useState<Suggestion | null>(null);
  const onIncoming = useCallback((s: Suggestion) => setIncoming(s), []);
  useSuggestionStream(onIncoming);
  const updateStatus = useUpdateSuggestionStatus(refetch);
  const [open, setOpen] = useState(false);

  // Merge incoming SSE suggestions into local state
  const allSuggestions = useMemo(() => {
    if (!incoming) return suggestions;
    return upsertLocal(suggestions, incoming);
  }, [suggestions, incoming]);

  // Only actionable, non-dismissed, non-acted items show in the bell.
  // Once acted on or dismissed, they disappear from the list.
  const alerts = useMemo(() => {
    return allSuggestions
      .filter((s) => ACTIONABLE_TYPES.has(s.type))
      .filter((s) => s.status !== "acted" && s.status !== "dismissed")
      .sort((a, b) => {
        // Urgent/high priority first, then recency
        const prio = (p: string) => (p === "urgent" ? 0 : p === "high" ? 1 : 2);
        const pa = prio(a.priority);
        const pb = prio(b.priority);
        if (pa !== pb) return pa - pb;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [allSuggestions]);

  const highPriorityCount = useMemo(
    () => alerts.filter((s) => s.priority === "urgent" || s.priority === "high").length,
    [alerts],
  );
  const totalCount = alerts.length;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="relative rounded-full p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Alerts"
        >
          <Bell
            className={`h-5 w-5 ${highPriorityCount > 0 ? "text-red-500" : "text-slate-500 dark:text-slate-400"}`}
          />
          {totalCount > 0 && (
            <span
              className={`absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                highPriorityCount > 0 ? "bg-red-500 animate-pulse" : "bg-emerald-600"
              }`}
            >
              {totalCount > 9 ? "9+" : totalCount}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader className="pb-4 border-b">
          <SheetTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-slate-500" />
            Alerts
          </SheetTitle>
          {totalCount > 0 && (
            <p className="text-sm text-muted-foreground">
              {totalCount} item{totalCount !== 1 ? "s" : ""} need{totalCount === 1 ? "s" : ""} your attention
            </p>
          )}
        </SheetHeader>

        <div className="space-y-3 mt-4">
          {isLoading && (
            <p className="text-sm text-muted-foreground text-center py-8">Loading...</p>
          )}
          {!isLoading && alerts.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              <Bell className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">All caught up.</p>
              <p className="text-xs mt-1">Urgent items appear here when action is needed.</p>
            </div>
          )}

          {alerts.map((s) => (
            <AlertCard
              key={s.id}
              s={s}
              onAction={(id, status) => void updateStatus(id, status)}
              onNavigate={() => setOpen(false)}
            />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function upsertLocal(current: Suggestion[], incoming: Suggestion): Suggestion[] {
  const idx = current.findIndex((s) => s.id === incoming.id);
  if (idx === -1) return [incoming, ...current].slice(0, 50);
  const next = [...current];
  next[idx] = { ...next[idx], ...incoming };
  return next;
}
