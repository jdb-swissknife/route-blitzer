import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Bell, Check, X, Sparkles, MapPin, Calendar, Lightbulb, Zap, FileText } from "lucide-react";
import { useLocation } from "wouter";
import {
  useSuggestionStream,
  useSuggestions,
  useUpdateSuggestionStatus,
  type Suggestion,
} from "@/hooks/use-suggestions";
import { useSession } from "@/lib/use-session";
import { fetchAPI } from "@/lib/api";
import { formatDistanceToNow } from "date-fns";
import { useState, useMemo, useCallback } from "react";

const TYPE_META: Record<string, { icon: typeof Sparkles; color: string; label: string }> = {
  coaching: { icon: Lightbulb, color: "text-violet-500", label: "Coaching" },
  closer_handoff: { icon: FileText, color: "text-cyan-500", label: "Closer Brief" },
  callback_reminder: { icon: Calendar, color: "text-amber-500", label: "Callback" },
  nearby_prospect: { icon: MapPin, color: "text-blue-500", label: "Nearby" },
  debrief: { icon: Sparkles, color: "text-emerald-500", label: "Debrief" },
  calendar_alert: { icon: Calendar, color: "text-red-500", label: "Calendar Alert" },
  calendar_reminder: { icon: Bell, color: "text-orange-500", label: "Reminder" },
  other: { icon: Bell, color: "text-slate-500", label: "Update" },
};

const PRIORITY_BADGE: Record<string, string> = {
  urgent: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",
  high: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30",
  normal: "",
  low: "opacity-50",
};

function SuggestionCard({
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
  const dimmed = s.status === "dismissed" || s.status === "acted";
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
      className={`border-l-2 border-l-${meta.color.replace("text-", "")} ${dimmed ? "opacity-50" : ""} ${s.actionUrl ? "cursor-pointer hover:border-primary/50 transition-colors" : ""}`}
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

        {s.status !== "acted" && s.status !== "dismissed" && (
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

const GROUP_ORDER = ["calendar_alert", "calendar_reminder", "closer_handoff", "coaching", "callback_reminder", "nearby_prospect", "debrief", "other"];

export function CoachingFeed() {
  const { suggestions, isLoading, refetch } = useSuggestions();
  const [incoming, setIncoming] = useState<Suggestion | null>(null);
  const onIncoming = useCallback((s: Suggestion) => setIncoming(s), []);
  useSuggestionStream(onIncoming);
  const updateStatus = useUpdateSuggestionStatus(refetch);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"urgent" | "booked" | "coaching" | "history">("booked");

  // Merge incoming SSE suggestions into local state
  const allSuggestions = useMemo(() => {
    if (!incoming) return suggestions;
    return upsertLocal(suggestions, incoming);
  }, [suggestions, incoming]);

  const unread = allSuggestions.filter((s) => s.status === "unread").length;

  const now = Date.now();

  const isActive = useMemo(() => {
    return (s: Suggestion) => {
      if (s.status === "unread" || s.status === "read") return true;
      const ageHours = (now - new Date(s.createdAt).getTime()) / 3_600_000;
      return ageHours < 24;
    };
  }, [now]);

  const bookedTypes = new Set(["closer_handoff", "calendar_alert", "calendar_reminder"]);
  const coachingTypes = new Set(["coaching", "callback_reminder", "nearby_prospect", "debrief"]);

  // Urgent = high-priority calendar_alert or calendar_reminder that are still unread
  // These are items that need manager attention NOW (unassigned appointments, no-shows, 2h reminders)
  const isUrgent = useMemo(() => {
    return (s: Suggestion) => {
      if (s.status !== "unread") return false;
      if (s.priority !== "high") return false;
      return s.type === "calendar_alert" || s.type === "calendar_reminder";
    };
  }, []);

  const { bookedCount, coachingCount, urgentCount } = useMemo(() => {
    const active = allSuggestions.filter(isActive);
    const booked = active.filter((s) => bookedTypes.has(s.type));
    const coaching = active.filter((s) => coachingTypes.has(s.type));
    const urgent = allSuggestions.filter(isUrgent);
    return {
      bookedCount: booked.length,
      coachingCount: coaching.length,
      urgentCount: urgent.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSuggestions, isActive, isUrgent]);

  const filtered = useMemo(() => {
    const sorted = [...allSuggestions].sort((a, b) => {
      const statusOrder = { unread: 0, read: 1, acted: 2, dismissed: 3 };
      if (statusOrder[a.status] !== statusOrder[b.status])
        return statusOrder[a.status] - statusOrder[b.status];
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    if (tab === "urgent") return sorted.filter(isUrgent);
    if (tab === "booked") return sorted.filter((s) => bookedTypes.has(s.type) && isActive(s));
    if (tab === "coaching") return sorted.filter((s) => coachingTypes.has(s.type) && isActive(s));
    return sorted;
  }, [allSuggestions, tab, isActive, isUrgent]);

  const grouped = useMemo(() => {
    const groups: Record<string, Suggestion[]> = {};
    for (const s of filtered) {
      const key = s.type;
      if (!groups[key]) groups[key] = [];
      groups[key].push(s);
    }
    return groups;
  }, [filtered]);

  const { session } = useSession();
  const isManager = session?.role === "manager";
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<string | null>(null);
  const [runningCalendar, setRunningCalendar] = useState(false);
  const [calendarResult, setCalendarResult] = useState<string | null>(null);
  const handleRunCoaching = useCallback(async () => {
    setRunning(true);
    setRunResult(null);
    try {
      const res = await fetchAPI<{ results: Array<{ rep: string; coaching: string; debrief: string; pattern?: string }> }>(
        "/coach/run-coaching",
        { method: "POST" },
      );
      const summary = res.results
        .map((r) => `${r.rep}: ${r.coaching}${r.pattern ? ` (${r.pattern})` : ""}`)
        .join(", ");
      setRunResult(summary || "No reps found");
      refetch();
    } catch (err) {
      setRunResult(`Error: ${err instanceof Error ? err.message : "failed"}`);
    } finally {
      setRunning(false);
    }
  }, [refetch]);

  const handleRunCalendar = useCallback(async () => {
    setRunningCalendar(true);
    setCalendarResult(null);
    try {
      const res = await fetchAPI<{
        result: { unassignedAlerts: number; closerReminders: number; noShowAlerts: number; errors: string[] };
      }>("/coach/run-calendar-agent", { method: "POST" });
      const { unassignedAlerts, closerReminders, noShowAlerts } = res.result;
      const parts: string[] = [];
      if (unassignedAlerts > 0) parts.push(`${unassignedAlerts} unassigned`);
      if (closerReminders > 0) parts.push(`${closerReminders} reminders`);
      if (noShowAlerts > 0) parts.push(`${noShowAlerts} no-shows`);
      setCalendarResult(parts.length > 0 ? `Found: ${parts.join(", ")}` : "All clear - no issues found");
      refetch();
    } catch (err) {
      setCalendarResult(`Error: ${err instanceof Error ? err.message : "failed"}`);
    } finally {
      setRunningCalendar(false);
    }
  }, [refetch]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="relative rounded-full p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Coaching suggestions"
        >
          <Bell className={`h-5 w-5 ${urgentCount > 0 ? "text-red-500" : "text-slate-500 dark:text-slate-400"}`} />
          {urgentCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white animate-pulse">
              {urgentCount > 9 ? "9+" : urgentCount}
            </span>
          )}
          {urgentCount === 0 && unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader className="pb-4 border-b">
          <SheetTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-500" />
            AI Coaching
          </SheetTitle>
          {unread > 0 && (
            <p className="text-sm text-muted-foreground">
              {unread} new suggestion{unread !== 1 ? "s" : ""}
            </p>
          )}
        </SheetHeader>

        <div className="flex gap-1 mt-4 mb-3">
          <Button
            size="sm"
            variant={tab === "urgent" ? "default" : "ghost"}
            onClick={() => setTab("urgent")}
            className={`text-xs ${urgentCount > 0 ? "bg-red-500 text-white hover:bg-red-600" : ""}`}
          >
            <Bell className="h-3 w-3 mr-1" />
            Urgent{" "}
            {urgentCount > 0 && (
              <Badge
                variant="secondary"
                className={`ml-1 text-[10px] ${urgentCount > 0 ? "bg-white text-red-600 hover:bg-white" : ""}`}
              >
                {urgentCount}
              </Badge>
            )}
          </Button>
          <Button
            size="sm"
            variant={tab === "booked" ? "default" : "ghost"}
            onClick={() => setTab("booked")}
            className="text-xs"
          >
            Booked{" "}
            {bookedCount > 0 && (
              <Badge variant="secondary" className="ml-1 text-[10px]">
                {bookedCount}
              </Badge>
            )}
          </Button>
          <Button
            size="sm"
            variant={tab === "coaching" ? "default" : "ghost"}
            onClick={() => setTab("coaching")}
            className="text-xs"
          >
            Coaching{" "}
            {coachingCount > 0 && (
              <Badge variant="secondary" className="ml-1 text-[10px]">
                {coachingCount}
              </Badge>
            )}
          </Button>
          <Button
            size="sm"
            variant={tab === "history" ? "default" : "ghost"}
            onClick={() => setTab("history")}
            className="text-xs"
          >
            History
          </Button>
        </div>

        <div className="space-y-3">
          {isLoading && (
            <p className="text-sm text-muted-foreground text-center py-8">Loading...</p>
          )}
          {!isLoading && filtered.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              <Sparkles className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">
                {tab === "history"
                  ? "No history yet."
                  : tab === "booked"
                    ? "No booked appointments."
                    : tab === "urgent"
                      ? "All caught up. No urgent items."
                      : "No coaching suggestions."}
              </p>
              {tab !== "history" && (
                <p className="text-xs mt-1">
                  {tab === "booked"
                    ? "Closer briefs appear when visits are booked."
                    : tab === "urgent"
                      ? "Urgent items appear here when manager action is needed."
                      : "Coaching cards appear as you log visits."}
                </p>
              )}
            </div>
          )}

          {(tab === "booked" || tab === "coaching" || tab === "urgent")
            ? GROUP_ORDER.filter((g) => grouped[g]?.length).map((type) => (
                <div key={type} className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide pt-2">
                    {TYPE_META[type]?.label ?? type}
                    <Badge variant="secondary" className="text-[10px]">
                      {grouped[type].length}
                    </Badge>
                  </div>
                  {grouped[type].map((s) => (
                    <SuggestionCard
                      key={s.id}
                      s={s}
                      onAction={(id, status) => void updateStatus(id, status)}
                      onNavigate={() => setOpen(false)}
                    />
                  ))}
                </div>
              ))
            : filtered.map((s) => (
                <SuggestionCard
                  key={s.id}
                  s={s}
                  onAction={(id, status) => void updateStatus(id, status)}
                  onNavigate={() => setOpen(false)}
                />
              ))}
        </div>

        {isManager && (
          <div className="mt-6 border-t pt-4 space-y-2">
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                disabled={running}
                onClick={() => void handleRunCoaching()}
              >
                <Zap className="h-3.5 w-3.5 mr-1.5" />
                {running ? "Running..." : "Run coaching"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                disabled={runningCalendar}
                onClick={() => void handleRunCalendar()}
              >
                <Calendar className="h-3.5 w-3.5 mr-1.5" />
                {runningCalendar ? "Checking..." : "Calendar check"}
              </Button>
            </div>
            {runResult && (
              <p className="text-[11px] text-muted-foreground text-center">{runResult}</p>
            )}
            {calendarResult && (
              <p className="text-[11px] text-muted-foreground text-center">{calendarResult}</p>
            )}
          </div>
        )}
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
