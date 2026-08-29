import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, ClipboardList } from "lucide-react";

export default function DoorLog() {
  const [location] = useLocation();
  const queryCampaignId = new URLSearchParams(location.split("?")[1] ?? "").get("campaignId");
  const campaignId = queryCampaignId && /^\d+$/.test(queryCampaignId) ? Number(queryCampaignId) : undefined;
  const { data: visits, isLoading } = useQuery({
    queryKey: ["visits", "recent", campaignId],
    queryFn: () => api.getVisits(undefined, campaignId),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Visit History</h1>
        <p className="text-sm text-slate-500 mt-1">
          All door knocks logged across subdivisions
        </p>
      </div>

      {/* Info banner */}
      <Card className="border-emerald-200 bg-emerald-50 p-4">
        <div className="flex items-start gap-3">
          <ClipboardList className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-emerald-900">
              Log doors from the subdivision page
            </p>
            <p className="text-xs text-emerald-700 mt-1">
              Open a subdivision from Today's Route or Territory to use GPS door logging.
              This page shows all visits recorded so far.
            </p>
          </div>
        </div>
      </Card>

      {/* Visit list */}
      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : visits && visits.length > 0 ? (
        <div className="space-y-2">
          {visits.map((v) => (
            <Card key={v.id} className="p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-slate-900 text-sm">
                    {v.streetAddress || "Unknown address"}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {v.neighborhoodName || `NBHD #${v.neighborhoodId}`}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {new Date(v.visitedAt).toLocaleString()}
                    {v.contactName && ` - ${v.contactName}`}
                    {v.heareEligible === "yes" && " - HEAR eligible"}
                  </p>
                  {v.notes && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{v.notes}</p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <Badge variant="outline" className="capitalize">
                    {v.outcome.replace(/_/g, " ")}
                  </Badge>
                  <Link href={`/neighborhoods/${v.neighborhoodId}`}>
                    <span className="flex items-center gap-1 text-xs text-emerald-600 hover:text-emerald-700 cursor-pointer">
                      <MapPin className="h-3 w-3" />
                      View
                    </span>
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="p-8 text-center text-slate-400 border-dashed">
          <ClipboardList className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="font-medium text-slate-500">No visits logged yet</p>
          <p className="text-sm mt-1">
            Open a subdivision and tap "Log This Door" to get started
          </p>
        </Card>
      )}
    </div>
  );
}
