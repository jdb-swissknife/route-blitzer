import { useState, useMemo, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Lightbulb,
  Sparkles,
  TrendingUp,
  Zap,
  Flame,
  Award,
  Target,
  CheckCircle2,
  ArrowUpCircle,
  Quote,
  RefreshCw,
} from "lucide-react";
import { useSuggestions, type Suggestion } from "@/hooks/use-suggestions";
import { useSession } from "@/lib/use-session";
import { fetchAPI } from "@/lib/api";
import { format, parseISO } from "date-fns";

// ---------------------------------------------------------------------------
// XP Summary type (from GET /api/coach/xp-summary)
// ---------------------------------------------------------------------------
interface XpSummary {
  repName: string;
  xp: number;
  level: number;
  xpToNext: number;
  streakDays: number;
  stats: {
    totalVisits: number;
    conversations: number;
    callbacks: number;
    books: number;
    notHome: number;
    notInterested: number;
    completedTasks: number;
    contactRate: number;
    bookRate: number;
  };
}

// ---------------------------------------------------------------------------
// Coaching card -- shows per-visit LLM feedback with structured fields
// ---------------------------------------------------------------------------
function CoachingCard({ s, onDismiss }: { s: Suggestion; onDismiss: (id: number) => void }) {
  const data = (s.data ?? {}) as {
    visitId?: number;
    outcome?: string;
    contactName?: string;
    streetAddress?: string;
    neighborhoodName?: string;
    strengths?: string[];
    improvements?: string[];
    keyInsight?: string;
  };

  const isDebrief = s.type === "debrief";

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            {isDebrief ? (
              <Sparkles className="h-4 w-4 text-emerald-500 shrink-0" />
            ) : (
              <Lightbulb className="h-4 w-4 text-violet-500 shrink-0" />
            )}
            <CardTitle className="text-sm leading-tight">{s.title}</CardTitle>
          </div>
          <Badge
            variant="outline"
            className={`shrink-0 text-[10px] ${
              data.outcome === "book"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : data.outcome === "callback"
                  ? "border-amber-200 bg-amber-50 text-amber-700"
                  : data.outcome === "not_interested"
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            {(data.outcome ?? "visit").replace(/_/g, " ")}
          </Badge>
        </div>
        {(data.neighborhoodName || data.streetAddress) && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {data.neighborhoodName}
            {data.streetAddress ? ` - ${data.streetAddress}` : ""}
            {data.contactName ? ` - ${data.contactName}` : ""}
          </p>
        )}
        <p className="text-[10px] text-muted-foreground">
          {format(parseISO(s.createdAt), "MMM d, yyyy 'at' h:mm a")}
        </p>
      </CardHeader>
      <CardContent className="space-y-3 pt-1">
        <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
          {s.body}
        </p>

        {data.strengths && data.strengths.length > 0 && (
          <div className="space-y-1">
            {data.strengths.map((strength, i) => (
              <div key={i} className="flex items-start gap-1.5 text-xs">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <span>{strength}</span>
              </div>
            ))}
          </div>
        )}

        {data.improvements && data.improvements.length > 0 && (
          <div className="space-y-1">
            {data.improvements.map((improvement, i) => (
              <div key={i} className="flex items-start gap-1.5 text-xs">
                <ArrowUpCircle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>{improvement}</span>
              </div>
            ))}
          </div>
        )}

        {data.keyInsight && (
          <div className="flex items-start gap-1.5 rounded-lg bg-violet-50 dark:bg-violet-950/30 p-2.5 border border-violet-100 dark:border-violet-900">
            <Quote className="h-3.5 w-3.5 text-violet-500 shrink-0 mt-0.5" />
            <span className="text-xs font-medium text-violet-900 dark:text-violet-200">
              {data.keyInsight}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] text-muted-foreground">{s.repName}</span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 text-[11px] text-muted-foreground"
            onClick={() => onDismiss(s.id)}
          >
            Dismiss
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Stats tile
// ---------------------------------------------------------------------------
function StatTile({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: typeof Zap;
  label: string;
  value: string | number;
  sub?: string;
  color: string;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border bg-white dark:bg-slate-900 p-3">
      <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${color}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-lg font-bold leading-none">{value}</p>
        <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{label}</p>
        {sub && <p className="text-[10px] text-muted-foreground/70">{sub}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main coaching page
// ---------------------------------------------------------------------------
export default function CoachingPage() {
  const { session } = useSession();
  const isManager = session?.role === "manager";
  const myRepName = session?.repName ?? "";

  const { suggestions, isLoading, refetch } = useSuggestions();
  const [selectedRep, setSelectedRep] = useState<string>("all");
  const [xpSummary, setXpSummary] = useState<XpSummary | null>(null);
  const [xpLoading, setXpLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Build rep list from coaching suggestions (manager view)
  const repNames = useMemo(() => {
    const names = new Set<string>();
    for (const s of suggestions) {
      if ((s.type === "coaching" || s.type === "debrief") && s.repName) {
        names.add(s.repName);
      }
    }
    return Array.from(names).sort();
  }, [suggestions]);

  // Filter coaching + debrief cards
  const coachingCards = useMemo(() => {
    const filtered = suggestions.filter(
      (s) => s.type === "coaching" || s.type === "debrief",
    );
    if (isManager && selectedRep !== "all") {
      return filtered.filter((s) => s.repName === selectedRep);
    }
    if (!isManager) {
      return filtered.filter((s) => s.repName === myRepName);
    }
    return filtered;
  }, [suggestions, isManager, selectedRep, myRepName]);

  // Determine which rep to fetch XP for
  const xpRepName = isManager
    ? selectedRep !== "all"
      ? selectedRep
      : null
    : myRepName;

  // Fetch XP summary when rep changes
  useEffect(() => {
    if (!xpRepName) {
      setXpSummary(null);
      return;
    }
    let cancelled = false;
    setXpLoading(true);
    fetchAPI<XpSummary>(`/coach/xp-summary?repName=${encodeURIComponent(xpRepName)}&days=30`)
      .then((data) => {
        if (!cancelled) setXpSummary(data);
      })
      .catch(() => {
        if (!cancelled) setXpSummary(null);
      })
      .finally(() => {
        if (!cancelled) setXpLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [xpRepName]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleDismiss = async (id: number) => {
    try {
      await fetchAPI(`/suggestions/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "dismissed" }),
      });
      refetch();
    } catch {
      // best-effort
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Lightbulb className="h-6 w-6 text-violet-500" />
            Coaching
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Per-visit feedback to sharpen your approach
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleRefresh()}
          previewInteractive
          disabled={refreshing}
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Manager rep filter */}
      {isManager && repNames.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Rep:</span>
          <select
            value={selectedRep}
            onChange={(e) => setSelectedRep(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm"
          >
            <option value="all">All Reps ({coachingCards.length} cards)</option>
            {repNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Stats summary */}
      {xpRepName && xpSummary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <StatTile
            icon={Zap}
            label="XP"
            value={xpSummary.xp}
            color="bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-400"
          />
          <StatTile
            icon={Award}
            label="Level"
            value={xpSummary.level}
            sub={`${xpSummary.xpToNext} XP to next`}
            color="bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400"
          />
          <StatTile
            icon={Flame}
            label="Day Streak"
            value={xpSummary.streakDays}
            color="bg-orange-100 text-orange-600 dark:bg-orange-950 dark:text-orange-400"
          />
          <StatTile
            icon={Target}
            label="Book Rate"
            value={`${xpSummary.stats.bookRate}%`}
            sub={`${xpSummary.stats.books} booked`}
            color="bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
          />
          <StatTile
            icon={TrendingUp}
            label="Contact Rate"
            value={`${xpSummary.stats.contactRate}%`}
            sub={`${xpSummary.stats.conversations} talked`}
            color="bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400"
          />
          <StatTile
            icon={CheckCircle2}
            label="Total Visits"
            value={xpSummary.stats.totalVisits}
            sub="last 30 days"
            color="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
          />
        </div>
      )}
      {xpRepName && xpLoading && (
        <p className="text-sm text-muted-foreground text-center py-2">Loading stats...</p>
      )}
      {isManager && selectedRep === "all" && (
        <p className="text-xs text-muted-foreground italic">
          Select a specific rep to see their stats summary.
        </p>
      )}

      {/* Coaching cards */}
      {isLoading ? (
        <p className="text-sm text-muted-foreground text-center py-12">Loading coaching...</p>
      ) : coachingCards.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Lightbulb className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm font-medium">No coaching cards yet</p>
          <p className="text-xs mt-1">
            Coaching feedback appears here automatically as you log visits with notes.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {coachingCards.map((s) => (
            <CoachingCard key={s.id} s={s} onDismiss={handleDismiss} />
          ))}
        </div>
      )}
    </div>
  );
}
