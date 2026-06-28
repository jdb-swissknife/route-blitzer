import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type RoutePlan } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import { Navigation, Flame, DollarSign, ChevronRight, Sparkles, TrendingUp, Map as MapIcon } from "lucide-react";
import { RouteMap } from "@/components/route-map";

const TIER_COLORS: Record<string, string> = {
  priority: "bg-emerald-500",
  strong: "bg-green-500",
  backup: "bg-amber-500",
  skip: "bg-red-500",
};

const TIER_TEXT: Record<string, string> = {
  priority: "text-emerald-700 bg-emerald-50 border-emerald-200",
  strong: "text-green-700 bg-green-50 border-green-200",
  backup: "text-amber-700 bg-amber-50 border-amber-200",
  skip: "text-red-700 bg-red-50 border-red-200",
};

function ScoreBadge({ score }: { score: number }) {
  const tier = score >= 90 ? "priority" : score >= 80 ? "strong" : score >= 70 ? "backup" : "skip";
  return (
    <div className="flex items-center gap-2">
      <div className={`flex h-10 w-10 items-center justify-center rounded-full ${TIER_COLORS[tier]} text-white font-bold text-sm`}>
        {score}
      </div>
    </div>
  );
}

function StopCard({ stop, stopNum, totalStops }: { stop: RoutePlan["stops"][number]; stopNum: number; totalStops: number }) {
  const nb = stop.neighborhood;
  return (
    <Link href={`/neighborhoods/${nb.id}`}>
      <Card className="p-4 hover:shadow-md transition-shadow cursor-pointer border-slate-200">
        <div className="flex items-start gap-4">
          {/* Stop number */}
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white text-sm font-bold">
            {stopNum}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900 truncate">{nb.name}</h3>
                <p className="text-sm text-slate-500">{nb.city}, {nb.zip}</p>
              </div>
              <ScoreBadge score={nb.knockScore} />
            </div>

            {/* Score factors */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {nb.isGas && (
                <Badge variant="outline" className="gap-1 text-orange-600 border-orange-200 bg-orange-50">
                  <Flame className="h-3 w-3" /> Gas
                </Badge>
              )}
              {nb.yearBuiltAvg && (
                <Badge variant="outline" className="gap-1 text-blue-600 border-blue-200 bg-blue-50">
                  Built ~{nb.yearBuiltAvg}
                </Badge>
              )}
              {nb.medianIncome && (
                <Badge variant="outline" className="gap-1 text-emerald-600 border-emerald-200 bg-emerald-50">
                  <DollarSign className="h-3 w-3" /> ${(nb.medianIncome / 1000).toFixed(0)}K median
                </Badge>
              )}
              {nb.ownerOccupancyPct != null && (
                <Badge variant="outline" className="gap-1 text-purple-600 border-purple-200 bg-purple-50">
                  {nb.ownerOccupancyPct.toFixed(0)}% owner occupied
                </Badge>
              )}
            </div>

            {/* Drive time to next */}
            {stopNum < totalStops && stop.driveTimeFromPrevMin != null && stopNum > 1 && (
              <div className="mt-2 flex items-center gap-1 text-xs text-slate-400">
                <Navigation className="h-3 w-3" />
                {stop.driveDistFromPrevMiles?.toFixed(1)} mi / {stop.driveTimeFromPrevMin} min from previous
              </div>
            )}
          </div>
          <ChevronRight className="h-5 w-5 text-slate-300 shrink-0" />
        </div>
      </Card>
    </Link>
  );
}

function DayRoute({ plan }: { plan: RoutePlan }) {
  const date = new Date(plan.routeDate + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isToday = date.getTime() === today.getTime();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = date.getTime() === tomorrow.getTime();

  const label = isToday ? "Today" : isTomorrow ? "Tomorrow" : date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

  const hasCoords = plan.stops.some((s) => s.neighborhood.latitude && s.neighborhood.longitude);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-xl font-bold text-slate-900">{label}</h2>
        <span className="text-sm text-slate-400">{date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
        <Badge variant="outline" className="ml-auto capitalize">{plan.status}</Badge>
      </div>

      {/* Route map */}
      {hasCoords && (
        <div className="mb-4">
          <RouteMap stops={plan.stops} />
        </div>
      )}

      <div className="space-y-3">
        {plan.stops.map((stop, i) => (
          <StopCard key={stop.neighborhood.id} stop={stop} stopNum={i + 1} totalStops={plan.stops.length} />
        ))}
      </div>
    </div>
  );
}

export default function DailyRoute() {
  const [startDate] = useState(() => new Date().toISOString().split("T")[0]);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: routes, isLoading } = useQuery({
    queryKey: ["routes", startDate],
    queryFn: () => api.getRoutes(startDate),
  });

  const generateMutation = useMutation({
    mutationFn: () => api.generateRoutes(startDate),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["routes"] });
      queryClient.invalidateQueries({ queryKey: ["neighborhoods"] });
      toast({ title: "Routes generated", description: `${data.length} day(s) of routes created` });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to generate routes", description: err.message, variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const hasRoutes = routes && routes.length > 0;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Route</h1>
          <p className="text-sm text-slate-500 mt-1">2 days of neighborhoods, ranked by Knock Score</p>
        </div>
        {!hasRoutes && (
          <Button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending}>
            <Sparkles className="mr-2 h-4 w-4" />
            {generateMutation.isPending ? "Generating..." : "Generate 2-Day Route"}
          </Button>
        )}
      </div>

      {generateMutation.isError && (
        <Card className="border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">{(generateMutation.error as Error).message}</p>
          <p className="text-xs text-red-500 mt-1">
            Make sure neighborhoods are seeded with scores and coordinates first.
          </p>
        </Card>
      )}

      {hasRoutes ? (
        routes.map((plan) => <DayRoute key={plan.id} plan={plan} />)
      ) : (
        !generateMutation.isError && (
          <Card className="p-8 text-center border-dashed">
            <TrendingUp className="mx-auto h-12 w-12 text-slate-300 mb-3" />
            <p className="text-slate-500">No routes yet. Click "Generate 2-Day Route" to create today and tomorrow's plan.</p>
          </Card>
        )
      )}
    </div>
  );
}
