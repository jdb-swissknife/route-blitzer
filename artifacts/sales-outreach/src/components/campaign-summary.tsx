import { AlertTriangle, ClipboardList, RefreshCw, TrendingUp } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api, type CampaignSummary, type CampaignSummaryCounts } from "@/lib/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type Props = { campaignId: number };

function money(cents: number): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
}

function Metric({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-xs uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 text-lg font-bold text-slate-900">{value}</p>{detail && <p className="mt-0.5 text-[11px] text-slate-500">{detail}</p>}</div>;
}

function OutcomeCells({ row }: { row: CampaignSummaryCounts }) {
  return <><td className="px-3 py-2 text-right">{row.visits}</td><td className="px-3 py-2 text-right">{row.conversations}</td><td className="px-3 py-2 text-right">{row.callbacks}</td><td className="px-3 py-2 text-right">{row.appointmentsBooked}</td><td className="px-3 py-2 text-right">{row.bookRate}%</td></>;
}

function SummaryTables({ summary }: { summary: CampaignSummary }) {
  return <div className="space-y-5">
    <div>
      <div className="mb-2 flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-600" /><h3 className="font-semibold text-slate-900">By rep</h3></div>
      {summary.byRep.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">No attributed visits yet.</p> : <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[680px] text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2 text-left">Rep</th><th className="px-3 py-2 text-right">Visits</th><th className="px-3 py-2 text-right">Conversations</th><th className="px-3 py-2 text-right">Callbacks</th><th className="px-3 py-2 text-right">Appointments</th><th className="px-3 py-2 text-right">Book rate</th></tr></thead><tbody className="divide-y">{summary.byRep.map((row) => <tr key={`${row.repUserId ?? "legacy"}-${row.repName}`}><td className="px-3 py-2 font-medium">{row.repName}</td><OutcomeCells row={row} /></tr>)}</tbody></table></div>}
    </div>
    <div>
      <div className="mb-2 flex items-center gap-2"><ClipboardList className="h-4 w-4 text-sky-600" /><h3 className="font-semibold text-slate-900">By ZIP</h3></div>
      {summary.byZip.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">No attributed ZIP results yet.</p> : <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[680px] text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2 text-left">ZIP</th><th className="px-3 py-2 text-right">Visits</th><th className="px-3 py-2 text-right">Conversations</th><th className="px-3 py-2 text-right">Callbacks</th><th className="px-3 py-2 text-right">Appointments</th><th className="px-3 py-2 text-right">Book rate</th></tr></thead><tbody className="divide-y">{summary.byZip.map((row) => <tr key={row.zip}><td className="px-3 py-2 font-medium">{row.zip}</td><OutcomeCells row={row} /></tr>)}</tbody></table></div>}
    </div>
  </div>;
}

export function CampaignSummaryPanel({ campaignId }: Props) {
  const query = useQuery({ queryKey: ["campaign-summary", campaignId], queryFn: () => api.getCampaignSummary(campaignId) });
  if (query.isLoading) return <Card className="p-4"><Skeleton className="h-6 w-48" /><Skeleton className="mt-4 h-32 w-full" /></Card>;
  if (query.error || !query.data) return <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Campaign summary unavailable</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{String(query.error ?? "No summary returned")}</span><Button size="sm" variant="outline" onClick={() => void query.refetch()}><RefreshCw className="mr-1.5 h-4 w-4" /> Retry</Button></AlertDescription></Alert>;

  const summary = query.data.summary;
  const progress = summary.progress;
  return <Card className="p-4 sm:p-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div><div className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-600" /><h2 className="font-semibold text-slate-900">Campaign activity summary</h2><Badge variant="outline" className="capitalize">{summary.campaign.currentDay.state}</Badge></div><p className="mt-1 text-xs text-slate-500">{summary.campaign.currentDay.dayNumber ? `Day ${summary.campaign.currentDay.dayNumber} of ${summary.campaign.currentDay.totalDays}` : summary.campaign.currentDay.state === "upcoming" ? "Campaign has not started" : "Campaign window has ended"} · {summary.campaign.currentDay.daysRemaining} days remaining</p></div><p className="text-xs text-slate-500">Book rate denominator: {progress.bookRateDenominator}</p></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Doors" value={`${progress.doorsVisited} / ${progress.estimatedDoors}`} detail="attributed / estimated" /><Metric label="Visits" value={progress.attributedVisits} /><Metric label="Conversations" value={progress.conversations} /><Metric label="Callbacks" value={progress.callbacks} /><Metric label="Appointments" value={progress.appointmentsBooked} /><Metric label="Book rate" value={`${progress.bookRate}%`} detail="appointments / attributed visits" /><Metric label="Closed won" value={progress.closedWonCount} /><Metric label="Sold value" value={money(progress.soldValueCents)} /></div>
    <div className="mt-5"><SummaryTables summary={summary} /></div>
    <div className="mt-5"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">Explicit product interest</h3><span className="text-xs text-slate-500">{summary.productInterest.capturedVisitCount} visits captured · {summary.productInterest.notCapturedVisitCount} {summary.productInterest.missingDataLabel}</span></div>{summary.byProduct.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-slate-500">No product-interest rows captured. Campaign product selection is not reported as homeowner interest.</p> : <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{summary.byProduct.map((product) => <div key={product.code} className="rounded-lg border border-slate-200 p-3"><div className="flex items-center justify-between gap-2"><span className="font-medium text-slate-900">{product.name}</span><span className="text-xs text-slate-500">{product.visits} visits</span></div><p className="mt-1 text-xs text-slate-500">{product.explicitInterestRows} explicit rows · high {product.high} · medium {product.medium} · low {product.low} · unknown {product.unknown}</p><p className="mt-1 text-xs text-slate-500">{Object.entries(product.results).map(([result, count]) => `${result.replace("_", " ")} ${count}`).join(" · ") || "No result recorded"}</p></div>)}</div>}</div>
    <p className="mt-5 text-xs text-slate-500">Unknown/not captured is preserved as missing data, not converted to zero interest. Closed-won and sold value are shown only for appointments directly linked to attributed visits.</p>
  </Card>;
}
