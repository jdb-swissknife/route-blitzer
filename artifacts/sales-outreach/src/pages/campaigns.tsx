import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, ClipboardCheck, ExternalLink, MapPin, Pause, Play, RefreshCw, Route as RouteIcon, Save, Target, Users } from "lucide-react";
import { api, type BlitzCampaign, type BlitzCampaignDetail, type CampaignPreview, type CampaignProductRole, type CampaignTargetingMode, type CampaignWritePayload, type CanonicalTeamMember, type TeamMembershipStatus, type TerritoryVisibilityMode } from "@/lib/api";
import { useSession } from "@/lib/use-session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { CampaignSummaryPanel } from "@/components/campaign-summary";

const steps = ["Basics", "Region", "Product mix", "Team & capacity", "Review"] as const;
type Step = 0 | 1 | 2 | 3 | 4;

const statusClasses: Record<BlitzCampaign["status"], string> = {
  draft: "border-slate-300 bg-slate-100 text-slate-700",
  data_review: "border-amber-200 bg-amber-50 text-amber-800",
  ready: "border-sky-200 bg-sky-50 text-sky-700",
  active: "border-emerald-200 bg-emerald-50 text-emerald-700",
  paused: "border-orange-200 bg-orange-50 text-orange-800",
  completed: "border-violet-200 bg-violet-50 text-violet-700",
  archived: "border-slate-300 bg-slate-100 text-slate-500",
};

const membershipClasses: Record<TeamMembershipStatus, string> = {
  active: "border-emerald-200 bg-emerald-50 text-emerald-700",
  paused: "border-amber-200 bg-amber-50 text-amber-800",
  deactivated: "border-slate-300 bg-slate-100 text-slate-600",
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function plusDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(`${/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value}`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function displayName(member: CanonicalTeamMember): string {
  return [member.firstName, member.lastName].filter(Boolean).join(" ") || member.username;
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Campaign data unavailable</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{message}</span><Button size="sm" variant="outline" onClick={onRetry}><RefreshCw className="mr-1.5 h-4 w-4" /> Retry</Button></AlertDescription></Alert>;
}

function StatusBadge({ status }: { status: BlitzCampaign["status"] }) {
  return <Badge variant="outline" className={statusClasses[status]}>{status.replace("_", " ")}</Badge>;
}

function campaignPayload(state: BuilderState): CampaignWritePayload {
  return {
    name: state.name.trim(),
    objective: state.objective.trim() || null,
    startDate: state.startDate,
    endDate: state.endDate,
    timezone: state.timezone,
    regions: state.zips.map((value) => ({ type: "zip", value, stateCode: state.stateCode.trim().toUpperCase() || null, countryCode: "US" })),
    products: state.products.map((product) => ({ code: product.code, role: product.role, weight: product.role === "offer_only" ? 0 : product.weight })),
    teamMembershipIds: state.teamMembershipIds,
    targetDoorsPerRepDay: state.targetDoorsPerRepDay ? Number(state.targetDoorsPerRepDay) : null,
    qualificationProfile: state.qualificationProfile,
    targetingMode: state.targetingMode,
  };
}

interface BuilderProduct {
  code: "hvac" | "solar" | "battery";
  name: string;
  role: CampaignProductRole;
  weight: number;
}

interface BuilderState {
  name: string;
  objective: string;
  startDate: string;
  endDate: string;
  timezone: string;
  zips: string[];
  zipInput: string;
  stateCode: string;
  products: BuilderProduct[];
  teamMembershipIds: number[];
  targetDoorsPerRepDay: string;
  qualificationProfile: "all_residential" | "detached_residential";
  targetingMode: CampaignTargetingMode;
}

function defaultState(): BuilderState {
  const start = today();
  return {
    name: "",
    objective: "",
    startDate: start,
    endDate: plusDays(start, 9),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York",
    zips: [],
    zipInput: "",
    stateCode: "",
    products: [{ code: "solar", name: "Solar", role: "targeting", weight: 100 }, { code: "hvac", name: "HVAC", role: "offer_only", weight: 0 }],
    teamMembershipIds: [],
    targetDoorsPerRepDay: "",
    qualificationProfile: "all_residential",
    targetingMode: "unscored_neutral",
  };
}

function stateFromDetail(detail: BlitzCampaignDetail, members: CanonicalTeamMember[]): BuilderState {
  const campaign = detail.campaign;
  return {
    name: campaign.name,
    objective: campaign.objective ?? "",
    startDate: campaign.startDate,
    endDate: campaign.endDate,
    timezone: campaign.timezone,
    zips: detail.regions.map((region) => region.regionValue),
    zipInput: "",
    stateCode: detail.regions[0]?.stateCode ?? "",
    products: detail.products.map((product) => ({ code: product.code, name: product.name, role: product.role, weight: product.weight })),
    teamMembershipIds: detail.members.filter((member) => member.participationStatus === "selected" && members.some((candidate) => candidate.id === member.teamMembershipId && candidate.status === "active")).map((member) => member.teamMembershipId),
    targetDoorsPerRepDay: campaign.targetDoorsPerRepDay ? String(campaign.targetDoorsPerRepDay) : "",
    qualificationProfile: campaign.settings?.qualificationProfile === "detached_residential" ? "detached_residential" : "all_residential",
    targetingMode: campaign.settings?.targetingMode === "unscored_neutral" ? "unscored_neutral" : "scored",
  };
}

function BuilderAccessDenied() {
  return <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Manager access required</AlertTitle><AlertDescription>Campaign creation and roster selection are manager-only operations.</AlertDescription></Alert>;
}

/**
 * This is deliberately shown on Campaigns as well as the territory planner.
 * Managers decide the campaign's rep-assignment policy from the campaign they
 * are operating, not by hunting for a setting on a separate map page.
 */
function CampaignAssignmentTypeControl({ campaign }: { campaign: BlitzCampaign }) {
  const queryClient = useQueryClient();
  const territoryModeQuery = useQuery({
    queryKey: ["campaign-territory-mode", campaign.id],
    queryFn: () => api.getCampaignTerritoryMode(campaign.id),
  });
  const territoryModeMutation = useMutation({
    mutationFn: (mode: TerritoryVisibilityMode) => api.updateCampaignTerritoryMode(campaign.id, mode),
    onSuccess: (result) => {
      queryClient.setQueryData(["campaign-territory-mode", campaign.id], result);
      void queryClient.invalidateQueries({ queryKey: ["campaign", campaign.id] });
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      void queryClient.invalidateQueries({ queryKey: ["active-campaign"] });
      toast.success(`Rep assignment type saved: ${result.territoryVisibilityMode === "exclusive_zones" ? "Exclusive Zones" : "Shared Pool"}`);
    },
    onError: (error: Error) => toast.error(error.message || "Rep assignment type could not be saved"),
  });
  const mode = territoryModeQuery.data?.territoryVisibilityMode ?? "shared_pool";
  const impact = territoryModeQuery.data?.impact;
  const readOnly = ["completed", "archived"].includes(campaign.status);

  return (
    <Card className="border-emerald-200 bg-emerald-50/40 p-4" data-testid="campaign-assignment-type-control">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-900">Rep assignment type</p>
          <p className="mt-1 text-sm text-slate-600">
            {mode === "exclusive_zones"
              ? "Exclusive Zones: reps can work only homes inside zones assigned to them."
              : "Shared Pool: reps can work their assigned zones plus campaign homes not yet zoned."}
          </p>
        </div>
        <select
          aria-label="Rep assignment type"
          className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          value={mode}
          disabled={territoryModeQuery.isLoading || territoryModeMutation.isPending || readOnly}
          onChange={(event) => {
            const nextMode = event.target.value as TerritoryVisibilityMode;
            if (nextMode === "exclusive_zones" && !window.confirm(
              `Switch to Exclusive Zones? ${impact?.unzonedHomes ?? 0} unzoned home${impact?.unzonedHomes === 1 ? "" : "s"} and ${impact?.ownerlessZones ?? 0} ownerless zone${impact?.ownerlessZones === 1 ? "" : "s"} will not be rep-operational until assigned.`,
            )) return;
            territoryModeMutation.mutate(nextMode);
          }}
        >
          <option value="shared_pool">Shared Pool</option>
          <option value="exclusive_zones">Exclusive Zones</option>
        </select>
      </div>
      {territoryModeQuery.error && <p className="mt-3 text-sm text-red-600">Unable to load rep assignment type: {territoryModeQuery.error instanceof Error ? territoryModeQuery.error.message : String(territoryModeQuery.error)}</p>}
      {readOnly && <p className="mt-3 text-sm text-slate-500">Completed and archived campaigns are read-only.</p>}
      <Link href={`/territory?zones=1&campaignId=${campaign.id}`} className="mt-3 inline-flex text-sm font-medium text-emerald-700 underline underline-offset-2">Open Zone Planner</Link>
    </Card>
  );
}

export default function CampaignsPage() {
  const { session } = useSession();
  const isManager = session?.role === "manager";
  const query = useQuery({ queryKey: ["campaigns"], queryFn: api.getCampaigns, enabled: session !== null });
  const [, setLocation] = useLocation();

  if (query.isLoading) return <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (query.error) return <ErrorState message={String(query.error)} onRetry={() => void query.refetch()} />;

  const campaigns = query.data?.campaigns ?? [];
  const active = campaigns.find((campaign) => campaign.status === "active");
  const drafts = campaigns.filter((campaign) => ["draft", "data_review", "ready", "paused"].includes(campaign.status));
  const history = campaigns.filter((campaign) => ["completed", "archived"].includes(campaign.status));
  const CampaignRow = ({ campaign }: { campaign: BlitzCampaign }) => <button type="button" onClick={() => setLocation(isManager && ["draft", "data_review", "ready"].includes(campaign.status) ? `/campaigns/${campaign.id}/edit` : `/campaigns/${campaign.id}`)} className="flex w-full flex-col gap-2 border-b border-slate-100 p-4 text-left transition-colors last:border-0 hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-900">{campaign.name}</span><StatusBadge status={campaign.status} />{campaign.status === "active" && <Badge className="bg-emerald-600">Current</Badge>}</div><p className="mt-1 truncate text-sm text-slate-500">{campaign.objective || "No objective recorded"}</p></div><div className="shrink-0 text-left text-xs text-slate-500 sm:text-right"><div>{formatDate(campaign.startDate)} – {formatDate(campaign.endDate)}</div><div>{campaign.timezone} · {campaign.targetDoorsPerRepDay ? `${campaign.targetDoorsPerRepDay} doors/rep/day` : "Capacity not set"}</div></div></button>;

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="flex items-center gap-2 text-sm text-emerald-700"><Target className="h-4 w-4" /> Campaigns</div><h1 className="mt-1 text-2xl font-bold text-slate-900">{isManager ? "Campaign Builder" : "Your Campaigns"}</h1><p className="mt-1 text-sm text-slate-500">{isManager ? "Build time-bound territory work from the authenticated team and workspace." : "Choose the active campaign and open its territory to work the field."}</p></div>{isManager && <Button onClick={() => setLocation("/campaigns/new")}><Target className="mr-1.5 h-4 w-4" /> New campaign</Button>}</div>
    {active && <><Alert><CheckCircle2 className="h-4 w-4 text-emerald-600" /><AlertTitle>Active campaign: {active.name}</AlertTitle><AlertDescription className="flex flex-wrap items-center justify-between gap-3"><span>{formatDate(active.startDate)} – {formatDate(active.endDate)} · historical campaigns stay separate.</span><Link href={`/campaigns/${active.id}`}><Button size="sm" variant="outline">Open active</Button></Link></AlertDescription></Alert>{isManager && <CampaignAssignmentTypeControl campaign={active} />}</>}
    <Card className="overflow-hidden"><div className="border-b border-slate-100 bg-slate-50 px-4 py-3"><h2 className="font-semibold text-slate-900">Drafts and in-progress campaigns</h2><p className="mt-0.5 text-xs text-slate-500">Resume a draft without losing server-persisted configuration.</p></div>{drafts.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">No drafts yet. Start a campaign when the team and territory are ready.</div> : drafts.map((campaign) => <CampaignRow key={campaign.id} campaign={campaign} />)}</Card>
    <Card className="overflow-hidden"><div className="border-b border-slate-100 bg-slate-50 px-4 py-3"><h2 className="font-semibold text-slate-900">Active and historical campaigns</h2><p className="mt-0.5 text-xs text-slate-500">Historical campaign context is read-only and never inferred as active.</p></div>{active && <CampaignRow campaign={active} />}{history.length === 0 && !active ? <div className="p-8 text-center text-sm text-slate-500">No active or historical campaigns.</div> : history.map((campaign) => <CampaignRow key={campaign.id} campaign={campaign} />)}</Card>
  </div>;
}

export function CampaignBuilderPage() {
  const { session } = useSession();
  const params = useParams<{ id?: string }>();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const editingId = params.id ? Number(params.id) : null;
  const [step, setStep] = useState<Step>(0);
  const [state, setState] = useState<BuilderState>(defaultState);
  const [savedId, setSavedId] = useState<number | null>(editingId);
  const [preview, setPreview] = useState<CampaignPreview | null>(null);
  const [acknowledged, setAcknowledged] = useState<string[]>([]);
  const [validation, setValidation] = useState<string[]>([]);
  const defaultsInitialized = useRef(false);

  const teamQuery = useQuery({ queryKey: ["canonical-team"], queryFn: api.getCurrentTeam, enabled: session?.role === "manager" });
  const membersQuery = useQuery({ queryKey: ["canonical-team-members", teamQuery.data?.team.id], queryFn: () => api.getCanonicalTeamMembers(teamQuery.data!.team.id), enabled: session?.role === "manager" && teamQuery.data?.team.id !== undefined });
  const productsQuery = useQuery({ queryKey: ["campaign-products"], queryFn: api.getProducts, enabled: session?.role === "manager" });
  const detailQuery = useQuery({ queryKey: ["campaign", editingId], queryFn: () => api.getCampaign(editingId!), enabled: session?.role === "manager" && editingId !== null });

  useEffect(() => {
    if (detailQuery.data?.campaign && membersQuery.data?.members) setState(stateFromDetail(detailQuery.data.campaign, membersQuery.data.members));
  }, [detailQuery.data, membersQuery.data]);

  const activeMembers = (membersQuery.data?.members ?? []).filter((member) => member.status === "active");
  const solarFirst = editingId !== null
    ? detailQuery.data?.campaign.campaign.settings?.salesOfferingPolicy === "solar_first_v1"
    : teamQuery.data?.campaignDefaults?.solarFirst === true;
  useEffect(() => {
    if (editingId !== null || defaultsInitialized.current || !teamQuery.data) return;
    defaultsInitialized.current = true;
    if (teamQuery.data.campaignDefaults?.solarFirst) setState((current) => ({
      ...current,
      products: [{ code: "solar", name: "Solar", role: "targeting", weight: 100 }, { code: "hvac", name: "HVAC", role: "offer_only", weight: 0 }],
      targetingMode: "unscored_neutral",
    }));
  }, [editingId, teamQuery.data]);
  const allMembers = membersQuery.data?.members ?? [];
  const products = productsQuery.data?.products ?? [];
  const payload = useMemo(() => campaignPayload(state), [state]);
  const targetingWeight = state.products.filter((product) => product.role === "targeting").reduce((sum, product) => sum + product.weight, 0);

  const validate = (forSave = false): string[] => {
    const errors: string[] = [];
    if (!state.name.trim()) errors.push("Campaign name is required.");
    if (!state.startDate || !state.endDate) errors.push("Start and end dates are required.");
    if (state.endDate < state.startDate) errors.push("End date must be on or after start date.");
    if (state.zips.length === 0) errors.push("Add at least one valid 5-digit ZIP code.");
    if (state.products.length === 0) errors.push("Select at least one product.");
    if (!state.products.some((product) => product.role === "targeting")) errors.push("Select at least one targeting product.");
    if (targetingWeight !== 100) errors.push(`Targeting weights must total 100% (currently ${targetingWeight}%).`);
    if (state.teamMembershipIds.length === 0) errors.push("Select at least one active canonical team member.");
    if (state.targetDoorsPerRepDay && (!Number.isInteger(Number(state.targetDoorsPerRepDay)) || Number(state.targetDoorsPerRepDay) <= 0)) errors.push("Doors per rep per day must be a positive whole number.");
    return forSave ? errors : errors;
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const errors = validate(true);
      setValidation(errors);
      if (errors.length > 0) throw new Error(errors[0]);
      return savedId ? api.updateCampaign(savedId, payload) : api.createCampaign(payload);
    },
    onSuccess: (result) => {
      const id = result.campaign.campaign.id;
      setSavedId(id);
      setValidation([]);
      setState((current) => ({ ...current, zipInput: "" }));
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      void queryClient.invalidateQueries({ queryKey: ["campaign", id] });
      if (!savedId) setLocation(`/campaigns/${id}/edit`);
      toast.success("Campaign draft saved");
    },
    onError: (error: Error) => toast.error(error.message || "Campaign could not be saved"),
  });

  const previewMutation = useMutation({
    mutationFn: (campaignId?: number) => {
      const id = campaignId ?? savedId;
      if (!id) throw new Error("Save the draft before previewing readiness");
      return api.previewCampaign(id);
    },
    onSuccess: (result) => { setPreview(result.preview); setAcknowledged([]); setStep(4); },
    onError: (error: Error) => toast.error(error.message || "Readiness preview failed"),
  });
  const buildMutation = useMutation({
    mutationFn: () => { if (!savedId) throw new Error("Save the campaign first"); return api.buildCampaignTargets(savedId); },
    onSuccess: (result) => { toast.success(`${result.result.builtTargetCount} campaign targets built`); void previewMutation.mutateAsync(savedId ?? undefined); },
    onError: (error: Error) => toast.error(error.message || "Target build failed"),
  });
  const activateMutation = useMutation({
    mutationFn: () => { if (!savedId) throw new Error("Save the campaign first"); return api.activateCampaign(savedId, acknowledged); },
    onSuccess: (result) => { toast.success(`${result.campaign.name} is active`); void queryClient.invalidateQueries({ queryKey: ["campaigns"] }); setLocation(`/campaigns/${result.campaign.id}`); },
    onError: (error: Error) => toast.error(error.message || "Activation failed"),
  });

  if (session?.role !== "manager") return <BuilderAccessDenied />;
  if (teamQuery.isLoading || membersQuery.isLoading || productsQuery.isLoading || detailQuery.isLoading) return <div className="space-y-4"><Skeleton className="h-20 w-full" /><Skeleton className="h-96 w-full" /></div>;
  if (teamQuery.error || membersQuery.error || productsQuery.error || detailQuery.error) return <ErrorState message={String(teamQuery.error ?? membersQuery.error ?? productsQuery.error ?? detailQuery.error)} onRetry={() => { void teamQuery.refetch(); void membersQuery.refetch(); void productsQuery.refetch(); void detailQuery.refetch(); }} />;
  if (editingId && detailQuery.data?.campaign.campaign.status && ["active", "completed", "archived"].includes(detailQuery.data.campaign.campaign.status)) return <Alert><CheckCircle2 className="h-4 w-4" /><AlertTitle>This campaign is read-only</AlertTitle><AlertDescription>Active and historical campaigns cannot be edited through the draft builder. <Link href={`/campaigns/${editingId}`} className="font-medium text-emerald-700 underline">Open campaign detail</Link>.</AlertDescription></Alert>;

  const update = (changes: Partial<BuilderState>) => setState((current) => ({ ...current, ...changes }));
  const addZip = () => {
    const candidate = state.zipInput.trim();
    if (!/^\d{5}$/.test(candidate)) { setValidation(["ZIP codes must be exactly five digits."]); return; }
    update({ zips: [...new Set([...state.zips, candidate])], zipInput: "" });
    setValidation([]);
  };
  const removeZip = (zip: string) => update({ zips: state.zips.filter((value) => value !== zip) });
  const toggleProduct = (code: BuilderProduct["code"], name: string) => {
    if (solarFirst && code === "solar") return;
    if (state.products.some((product) => product.code === code)) update({ products: state.products.filter((product) => product.code !== code) });
    else update({ products: [...state.products, { code, name, role: "offer_only", weight: 0 }] });
  };
  const changeProduct = (code: BuilderProduct["code"], changes: Partial<BuilderProduct>) => update({ products: state.products.map((product) => product.code === code ? { ...product, ...changes, weight: changes.role === "offer_only" ? 0 : changes.weight ?? product.weight } : product) });
  const pending = saveMutation.isPending || previewMutation.isPending || buildMutation.isPending || activateMutation.isPending;
  const next = () => { const errors = validate(); if (step === 0 && errors.some((error) => error.includes("name") || error.includes("date"))) { setValidation(errors); return; } if (step === 1 && errors.some((error) => error.includes("ZIP"))) { setValidation(errors); return; } if (step === 2 && errors.some((error) => error.includes("product") || error.includes("weight"))) { setValidation(errors); return; } if (step === 3 && errors.some((error) => error.includes("member"))) { setValidation(errors); return; } setValidation([]); setStep((current) => Math.min(4, current + 1) as Step); };
  const saveAndPreview = async () => { const errors = validate(true); setValidation(errors); if (errors.length > 0) { setStep(errors.some((error) => error.includes("ZIP")) ? 1 : errors.some((error) => error.includes("product") || error.includes("weight")) ? 2 : errors.some((error) => error.includes("member")) ? 3 : 0); return; } try { const result = await saveMutation.mutateAsync(); await previewMutation.mutateAsync(result.campaign.campaign.id); } catch { /* mutation displays the server error */ } };

  return <div className="mx-auto max-w-5xl space-y-6">
    <div className="flex items-start gap-3"><Link href="/campaigns"><Button variant="ghost" size="icon" aria-label="Back to campaigns"><ArrowLeft className="h-4 w-4" /></Button></Link><div><p className="text-sm text-emerald-700">{savedId ? "Resume draft" : "New Blitz Campaign"}</p><h1 className="text-2xl font-bold text-slate-900">{state.name || "Configure campaign"}</h1><p className="mt-1 text-sm text-slate-500">Draft data is saved to the authenticated workspace and canonical team.</p></div></div>
    <div className="grid grid-cols-5 gap-1" aria-label="Campaign setup steps">{steps.map((label, index) => <button key={label} type="button" onClick={() => index <= step && setStep(index as Step)} className={`border-b-2 px-1 py-2 text-xs font-medium sm:text-sm ${index === step ? "border-emerald-600 text-emerald-700" : index < step ? "border-emerald-200 text-slate-600" : "border-slate-200 text-slate-400"}`}><span className="mr-1 hidden sm:inline">{index + 1}.</span>{label}</button>)}</div>
    {validation.length > 0 && <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Check this draft</AlertTitle><AlertDescription><ul className="list-disc space-y-1 pl-4">{validation.map((message) => <li key={message}>{message}</li>)}</ul></AlertDescription></Alert>}
    <Card className="p-4 sm:p-6">
      {step === 0 && <div className="space-y-5"><div><h2 className="text-lg font-semibold text-slate-900">Campaign basics</h2><p className="text-sm text-slate-500">Name the initiative and set its operating window.</p></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="campaign-name">Campaign name</Label><Input id="campaign-name" value={state.name} onChange={(event) => update({ name: event.target.value })} maxLength={160} placeholder="Atlanta HVAC + Solar — August Blitz" /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="campaign-objective">Objective <span className="font-normal text-slate-400">(optional)</span></Label><Textarea id="campaign-objective" value={state.objective} onChange={(event) => update({ objective: event.target.value })} maxLength={500} placeholder="Fill the summer HVAC replacement pipeline in priority neighborhoods." /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="campaign-qualification">Property qualification</Label><select id="campaign-qualification" value={state.qualificationProfile} onChange={(event) => update({ qualificationProfile: event.target.value as BuilderState["qualificationProfile"] })} className="min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"><option value="all_residential">All residential</option><option value="detached_residential">Detached residential only</option></select><p className="text-xs text-slate-400">This is a qualification filter, not a neighborhood score. Reps still confirm the property type at the door.</p></div><div className="space-y-1.5"><Label htmlFor="campaign-start">Start date</Label><Input id="campaign-start" type="date" value={state.startDate} onChange={(event) => update({ startDate: event.target.value, endDate: state.endDate < event.target.value ? event.target.value : state.endDate })} /></div><div className="space-y-1.5"><Label htmlFor="campaign-end">End date</Label><Input id="campaign-end" type="date" min={state.startDate} value={state.endDate} onChange={(event) => update({ endDate: event.target.value })} /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="campaign-timezone">Timezone</Label><Input id="campaign-timezone" value={state.timezone} onChange={(event) => update({ timezone: event.target.value })} placeholder="America/New_York" /><p className="text-xs text-slate-400">The backend defaults new campaigns to a 10-day window when no end date is supplied; this wizard makes the dates explicit.</p></div></div></div>}
      {step === 1 && <div className="space-y-5"><div><h2 className="text-lg font-semibold text-slate-900">Region</h2><p className="text-sm text-slate-500">ZIPs are normalized here and validated again by the backend.</p></div><div className="grid gap-4 sm:grid-cols-[1fr_180px_auto]"><div className="space-y-1.5"><Label htmlFor="campaign-zip">US ZIP code</Label><Input id="campaign-zip" inputMode="numeric" value={state.zipInput} onChange={(event) => update({ zipInput: event.target.value.replace(/\D/g, "").slice(0, 5) })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addZip(); } }} placeholder="30084" /></div><div className="space-y-1.5"><Label htmlFor="campaign-state">State <span className="font-normal text-slate-400">(optional)</span></Label><Input id="campaign-state" value={state.stateCode} onChange={(event) => update({ stateCode: event.target.value.slice(0, 2) })} placeholder="GA" /></div><div className="flex items-end"><Button type="button" variant="outline" onClick={addZip}>Add ZIP</Button></div></div><div className="flex flex-wrap gap-2">{state.zips.length === 0 ? <span className="text-sm text-slate-400">No ZIPs added yet.</span> : state.zips.map((zip) => <Badge key={zip} variant="secondary" className="gap-1 px-3 py-1.5">{zip}<button type="button" aria-label={`Remove ${zip}`} onClick={() => removeZip(zip)} className="ml-1 text-slate-500 hover:text-rose-600">×</button></Badge>)}</div><Alert><MapPin className="h-4 w-4 text-sky-600" /><AlertTitle>Data readiness is previewed after saving</AlertTitle><AlertDescription>ZIPs without seeded neighborhoods are allowed in a draft and will appear as missing data before activation.</AlertDescription></Alert></div>}
      {step === 2 && <div className="space-y-5"><div><h2 className="text-lg font-semibold text-slate-900">Product mix</h2><p className="text-sm text-slate-500">Sales offerings are separate from the score basis. Targeting products drive territory scores; offer-only products receive no fabricated score. Availability is not homeowner interest or installer authorization.</p></div><div className="max-w-xl space-y-1.5"><Label htmlFor="campaign-targeting-mode">Targeting mode</Label><select id="campaign-targeting-mode" value={state.targetingMode} onChange={(event) => update({ targetingMode: event.target.value as CampaignTargetingMode })} className="min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"><option value="scored">Scored targeting (approved model required)</option><option value="unscored_neutral">Unscored neutral (manual Solar pilot; no score or score tier)</option></select><p className="text-xs text-slate-400">Unscored neutral keeps Solar eligible without inventing a score; the backend hides scores and uses neutral route ordering.</p></div><div className="space-y-3">{products.map((product) => { const selected = state.products.find((item) => item.code === product.code); return <div key={product.code} className={`rounded-lg border p-4 ${selected ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200"}`}><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><label className="flex items-center gap-3"><input type="checkbox" checked={!!selected} disabled={solarFirst && product.code === "solar"} onChange={() => toggleProduct(product.code, product.name)} className="h-4 w-4 accent-emerald-600" /><span><span className="font-medium text-slate-900">{product.name}{solarFirst && product.code === "solar" ? " — standard sales offering" : ""}</span><span className="ml-2 text-xs uppercase tracking-wide text-slate-400">{product.code}</span></span></label>{selected && <div className="flex flex-wrap items-center gap-2"><select aria-label={`${product.name} role`} value={selected.role} onChange={(event) => changeProduct(product.code, { role: event.target.value as CampaignProductRole })} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"><option value="targeting">Targeting</option><option value="offer_only">Offer only</option></select>{selected.role === "targeting" && <label className="flex items-center gap-1 text-sm text-slate-600"><Input aria-label={`${product.name} weight`} type="number" min={0} max={100} value={selected.weight} onChange={(event) => changeProduct(product.code, { weight: Number(event.target.value) || 0 })} className="w-20" /> %</label>}</div>}</div>{selected?.role === "offer_only" && <p className="mt-2 text-xs text-slate-500">Offer-only: included in the rep offer, weight fixed at 0%, and excluded from targeting scores.</p>}{product.code !== "hvac" && selected?.role === "targeting" && state.targetingMode === "scored" && <p className="mt-2 text-xs text-amber-700">No verified {product.name.toLowerCase()} targeting model is connected. The API will report this as unavailable and activation requires acknowledgement.</p>}</div>; })}</div><div className={`rounded-lg border p-3 text-sm ${targetingWeight === 100 ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>Targeting weight total: <strong>{targetingWeight}%</strong> {targetingWeight === 100 ? "— ready" : "— must equal 100%"}</div></div>}
      {step === 3 && <div className="space-y-5"><div><h2 className="text-lg font-semibold text-slate-900">Team and capacity</h2><p className="text-sm text-slate-500">Participants come from the canonical roster. Only active memberships can be selected.</p></div><div className="space-y-2">{allMembers.map((member) => { const eligible = member.status === "active"; const checked = state.teamMembershipIds.includes(member.id); return <label key={member.id} className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${eligible ? "border-slate-200" : "border-slate-100 bg-slate-50"}`}><span className="flex min-w-0 items-center gap-3"><input type="checkbox" checked={checked} disabled={!eligible} onChange={() => update({ teamMembershipIds: checked ? state.teamMembershipIds.filter((id) => id !== member.id) : [...state.teamMembershipIds, member.id] })} className="h-4 w-4 accent-emerald-600" /><span className="min-w-0"><span className={`block font-medium ${eligible ? "text-slate-900" : "text-slate-500"}`}>{displayName(member)}</span><span className="text-xs text-slate-500">{member.role} · @{member.username}</span></span></span><Badge variant="outline" className={eligible ? membershipClasses.active : member.status === "paused" ? membershipClasses.paused : membershipClasses.deactivated}>{member.status}</Badge></label>; })}</div>{allMembers.length === 0 && <div className="rounded-lg border border-dashed p-6 text-center text-sm text-slate-500">No canonical roster members found. <Link href="/team" className="font-medium text-emerald-700 underline">Open Team/Roster</Link>.</div>}<div className="max-w-sm space-y-1.5"><Label htmlFor="campaign-capacity">Doors per rep per day <span className="font-normal text-slate-400">(optional)</span></Label><Input id="campaign-capacity" type="number" min={1} max={1000} value={state.targetDoorsPerRepDay} onChange={(event) => update({ targetDoorsPerRepDay: event.target.value })} placeholder="40" /><p className="text-xs text-slate-400">Used for estimated rep-days; the API remains authoritative.</p></div><div className="text-sm text-slate-500">Selected active participants: <strong className="text-slate-800">{state.teamMembershipIds.length}</strong> · {activeMembers.length} active roster members available</div></div>}
      {step === 4 && <ReviewPanel state={state} preview={preview} acknowledged={acknowledged} setAcknowledged={setAcknowledged} />}
    </Card>
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between"><Button variant="ghost" onClick={() => step === 0 ? setLocation("/campaigns") : setStep((current) => (current - 1) as Step)} disabled={pending}><ArrowLeft className="mr-1.5 h-4 w-4" /> Back</Button><div className="flex flex-col gap-2 sm:flex-row"><Button variant="outline" onClick={() => void saveMutation.mutate()} disabled={pending}><Save className="mr-1.5 h-4 w-4" /> {saveMutation.isPending ? "Saving…" : "Save draft"}</Button>{step < 4 ? <Button onClick={next} disabled={pending}>Next <ArrowRight className="ml-1.5 h-4 w-4" /></Button> : <><Button variant="outline" onClick={saveAndPreview} disabled={pending}>{previewMutation.isPending ? "Refreshing…" : "Refresh readiness"}</Button><Button onClick={saveAndPreview} disabled={pending || !savedId}>{savedId ? "Save & preview" : "Save before preview"}<ClipboardCheck className="ml-1.5 h-4 w-4" /></Button></>}</div></div>
    {step === 4 && <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => void buildMutation.mutate()} disabled={pending || !savedId || !!preview?.blockers.length}>{buildMutation.isPending ? "Building targets…" : "Build targets"}</Button><Button onClick={() => void activateMutation.mutate()} disabled={pending || !savedId || !preview || !!preview.blockers.length || preview.warnings.some((warning) => warning.acknowledgementRequired && !acknowledged.includes(warning.key))}>{activateMutation.isPending ? "Activating…" : "Activate campaign"}<Play className="ml-1.5 h-4 w-4" /></Button></div>}
  </div>;
}

function ReviewPanel({ state, preview, acknowledged, setAcknowledged }: { state: BuilderState; preview: CampaignPreview | null; acknowledged: string[]; setAcknowledged: (keys: string[]) => void }) {
  const warnings = preview?.warnings ?? [];
  const toggleWarning = (key: string) => setAcknowledged(acknowledged.includes(key) ? acknowledged.filter((item) => item !== key) : [...acknowledged, key]);
  return <div className="space-y-5"><div><h2 className="text-lg font-semibold text-slate-900">Readiness review</h2><p className="text-sm text-slate-500">Save the draft, then ask the backend for matched data and readiness. No score is shown for unavailable products.</p></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Summary label="Dates" value={`${formatDate(state.startDate)} – ${formatDate(state.endDate)}`} /><Summary label="ZIPs" value={state.zips.join(", ") || "None"} /><Summary label="Sales offerings" value={state.products.map((product) => product.name).join(", ") || "None"} /><Summary label="Targeting / score basis" value={`${state.products.filter((product) => product.role === "targeting").map((product) => product.name).join(", ")} · ${state.targetingMode.replaceAll("_", " ")}`} /><Summary label="Participants" value={`${state.teamMembershipIds.length} selected`} /></div>{!preview ? <Alert><ClipboardCheck className="h-4 w-4 text-sky-600" /><AlertTitle>Readiness preview not run</AlertTitle><AlertDescription>Save the draft, then use Save &amp; preview to load matched neighborhoods, estimated doors, rep-days, warnings, and blockers.</AlertDescription></Alert> : <><Alert><MapPin className="h-4 w-4 text-sky-600" /><AlertTitle>Territory: {preview.territorySourceState.replaceAll("_", "-")}</AlertTitle><AlertDescription>{preview.scoresHidden ? "Scores are hidden and route order is neutral for this campaign." : "Campaign targeting scores are visible."}</AlertDescription></Alert><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Summary label="Matched ZIPs" value={`${preview.matchedZips.length} / ${state.zips.length}`} /><Summary label="Neighborhoods" value={preview.matchedNeighborhoodCount} /><Summary label="Estimated doors" value={preview.estimatedDoors} /><Summary label="Estimated rep-days" value={preview.estimatedRepDays ?? "—"} /></div>{preview.missingZips.length > 0 && <Alert><MapPin className="h-4 w-4 text-amber-600" /><AlertTitle>Missing territory data</AlertTitle><AlertDescription>These ZIPs have no verified or explicitly synthetic neighborhoods: {preview.missingZips.join(", ")}.</AlertDescription></Alert>}{preview.blockers.length > 0 && <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Activation blockers</AlertTitle><AlertDescription><ul className="list-disc pl-4">{preview.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></AlertDescription></Alert>}{warnings.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold text-slate-800">Warnings and acknowledgements</h3>{warnings.map((warning) => <label key={warning.key} className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3"><input type="checkbox" checked={acknowledged.includes(warning.key)} disabled={!warning.acknowledgementRequired} onChange={() => toggleWarning(warning.key)} className="mt-1 h-4 w-4 accent-amber-600" /><span><span className="block text-sm font-medium text-amber-900">{warning.message}</span><span className="text-xs text-amber-700">{warning.acknowledgementRequired ? "Acknowledgement required before activation." : "Informational readiness note."}</span></span></label>)}</div>}<div className="grid gap-3 lg:grid-cols-3">{preview.perProductReadiness.map((product) => <Card key={product.productCode} className="p-3"><div className="flex items-center justify-between"><span className="font-semibold uppercase text-slate-800">{product.productCode}</span><Badge variant="outline">{product.status}</Badge></div><dl className="mt-3 space-y-1 text-xs text-slate-600"><div className="flex justify-between"><dt>Model</dt><dd>{product.modelVersion}</dd></div><div className="flex justify-between"><dt>Coverage</dt><dd>{Math.round(product.coverage * 100)}%</dd></div><div className="flex justify-between"><dt>Scored neighborhoods</dt><dd>{product.scoredNeighborhoodCount}/{product.matchedNeighborhoodCount}</dd></div><div className="flex justify-between"><dt>Source veracity</dt><dd className="text-right">{product.sourceVeracity.join(", ")}</dd></div></dl>{!product.approvedForTargeting && <p className="mt-2 text-xs text-rose-600">Not approved for targeting; no fabricated score is shown.</p>}</Card>)}</div></>}</div>;
}

function Summary({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-xs uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 break-words text-sm font-semibold text-slate-800">{value}</p></div>;
}

export function CampaignDetailPage() {
  const { session } = useSession();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const queryClient = useQueryClient();
  const detailQuery = useQuery({ queryKey: ["campaign", id], queryFn: () => api.getCampaign(id), enabled: session !== null && Number.isInteger(id) });
  const [, setLocation] = useLocation();
  const previewQuery = useQuery({ queryKey: ["campaign-preview", id], queryFn: () => api.previewCampaign(id), enabled: session?.role === "manager" && Number.isInteger(id) });
  const territoryQuery = useQuery({ queryKey: ["campaign-territory", id], queryFn: () => api.getCampaignTerritory(id), enabled: session?.role === "manager" && Number.isInteger(id) });
  const zonesQuery = useQuery({ queryKey: ["campaign-zones", id], queryFn: () => api.getCampaignZones(id), enabled: session?.role === "manager" && Number.isInteger(id) });
  const routesQuery = useQuery({ queryKey: ["campaign-routes", id], queryFn: () => api.getCampaignRoutes(id), enabled: session?.role === "manager" && Number.isInteger(id) });
  const pauseMutation = useMutation({ mutationFn: () => api.pauseCampaign(id), onSuccess: () => { toast.success("Campaign paused"); void queryClient.invalidateQueries({ queryKey: ["campaign", id] }); void queryClient.invalidateQueries({ queryKey: ["campaigns"] }); }, onError: (error: Error) => toast.error(error.message) });
  const completeMutation = useMutation({ mutationFn: () => api.completeCampaign(id), onSuccess: () => { toast.success("Campaign completed"); void queryClient.invalidateQueries({ queryKey: ["campaign", id] }); void queryClient.invalidateQueries({ queryKey: ["campaigns"] }); }, onError: (error: Error) => toast.error(error.message) });
  const releasePilotMutation = useMutation({ mutationFn: (reason: string) => api.releasePilotCampaign(id, reason), onSuccess: () => { toast.success("Pilot released to readiness"); void queryClient.invalidateQueries({ queryKey: ["campaign", id] }); void queryClient.invalidateQueries({ queryKey: ["campaigns"] }); void previewQuery.refetch(); }, onError: (error: Error) => toast.error(error.message) });
  // Resume (paused -> active) reuses the activation endpoint, which already
  // enforces targets/members/readiness on every transition. If acknowledgements
  // are required (e.g. unscored targeting products), fall back to the builder's
  // Review step so the manager acknowledges them explicitly instead of a bare
  // confirm() that would 409.
  const resumeMutation = useMutation({
    mutationFn: async () => {
      const previewResult = await api.previewCampaign(id);
      const required = (previewResult.preview?.warnings ?? []).filter((warning) => warning.acknowledgementRequired).map((warning) => warning.key);
      return api.activateCampaign(id, required);
    },
    onSuccess: (result) => { toast.success(`${result.campaign.name} is active`); void queryClient.invalidateQueries({ queryKey: ["campaign", id] }); void queryClient.invalidateQueries({ queryKey: ["campaigns"] }); },
    onError: (error: Error) => {
      const message = error.message || "Activation failed";
      if (/acknowledge/i.test(message) || /CAMPAIGN_WARNING_ACK_REQUIRED/.test(message)) {
        toast.info("This campaign needs targeting acknowledgements — opening the builder Review step.");
        setLocation(`/campaigns/${id}/edit`);
      } else {
        toast.error(message);
      }
    },
  });

  if (detailQuery.isLoading) return <Skeleton className="h-96 w-full" />;
  if (detailQuery.error || !detailQuery.data) return <ErrorState message={String(detailQuery.error ?? "Campaign not found")} onRetry={() => void detailQuery.refetch()} />;
  const detail = detailQuery.data.campaign;
  const campaign = detail.campaign;
  const preview = previewQuery.data?.preview;
  const isManager = session?.role === "manager";
  return <div className="space-y-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div><Link href="/campaigns" className="inline-flex items-center gap-1 text-sm text-emerald-700 hover:underline"><ArrowLeft className="h-4 w-4" /> All campaigns</Link><div className="mt-3 flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold text-slate-900">{campaign.name}</h1><StatusBadge status={campaign.status} />{campaign.status === "active" && <Badge className="bg-emerald-600">Current active</Badge>}</div><p className="mt-1 text-sm text-slate-500">{campaign.objective || "No objective recorded"}</p></div><div className="flex flex-wrap gap-2"><Link href={`/territory?campaignId=${id}`}><Button><MapPin className="mr-1.5 h-4 w-4" /> Open territory</Button></Link>{isManager && campaign.settings?.pilotMode === true && ["draft", "data_review"].includes(campaign.status) && <Button variant="outline" onClick={() => { const reason = window.prompt("Reason for the auditable pilot release (minimum 10 characters):", "Manager reviewed technical and territory readiness; owner authorization remains separate."); if (reason) void releasePilotMutation.mutate(reason); }} disabled={releasePilotMutation.isPending}><CheckCircle2 className="mr-1.5 h-4 w-4" /> Release pilot</Button>}{isManager && ["draft", "data_review", "ready", "paused"].includes(campaign.status) && <Link href={`/campaigns/${id}/edit`}><Button variant="outline"><Save className="mr-1.5 h-4 w-4" /> {campaign.status === "paused" ? "Edit" : "Edit draft"}</Button></Link>}{isManager && campaign.status === "paused" && <Button onClick={() => void resumeMutation.mutate()} disabled={resumeMutation.isPending}><Play className="mr-1.5 h-4 w-4" /> {resumeMutation.isPending ? "Resuming…" : "Resume"}</Button>}{isManager && campaign.status === "active" && <Button variant="outline" onClick={() => void pauseMutation.mutate()} disabled={pauseMutation.isPending}><Pause className="mr-1.5 h-4 w-4" /> Pause</Button>}{isManager && ["active", "paused"].includes(campaign.status) && <Button onClick={() => void completeMutation.mutate()} disabled={completeMutation.isPending}>Complete</Button>}</div></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Summary label="Dates" value={`${formatDate(campaign.startDate)} – ${formatDate(campaign.endDate)}`} /><Summary label="Timezone" value={campaign.timezone} /><Summary label="Sales offerings" value={detail.products.map((product) => product.name).join(", ") || "None"} /><Summary label="Targeting / score basis" value={`${detail.products.filter((product) => product.role === "targeting").map((product) => product.name).join(", ")} · ${String(campaign.settings?.targetingMode ?? "not recorded").replaceAll("_", " ")}`} /><Summary label="ZIPs" value={detail.regions.map((region) => region.regionValue).join(", ") || "None"} /><Summary label="Participants" value={`${detail.members.filter((member) => member.participationStatus === "selected").length} selected`} /></div>{isManager && <CampaignAssignmentTypeControl campaign={campaign} />}<CampaignSummaryPanel campaignId={id} /><Card className="p-4"><div className="mb-3 flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-sky-600" /><h2 className="font-semibold text-slate-900">Readiness and target build</h2></div>{previewQuery.isLoading ? <Skeleton className="h-24 w-full" /> : previewQuery.error ? <p className="text-sm text-slate-500">Readiness preview is unavailable for this campaign: {String(previewQuery.error)}</p> : preview && <><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><Summary label="Matched neighborhoods" value={preview.matchedNeighborhoodCount} /><Summary label="Estimated doors" value={preview.estimatedDoors} /><Summary label="Estimated rep-days" value={preview.estimatedRepDays ?? "—"} /><Summary label="Warnings" value={preview.warnings.length} /><Summary label="Blockers" value={preview.blockers.length} /></div>{preview.blockers.length > 0 && <Alert variant="destructive" className="mt-4"><AlertTriangle className="h-4 w-4" /><AlertTitle>Activation blockers</AlertTitle><AlertDescription><ul className="list-disc pl-4">{preview.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></AlertDescription></Alert>}{preview.warnings.length > 0 && <div className="mt-4 space-y-2">{preview.warnings.map((warning) => <div key={warning.key} className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{warning.message}</div>)}</div>}</>}</Card><div className="grid gap-4 lg:grid-cols-2"><Card className="p-4"><div className="mb-3 flex items-center gap-2"><Target className="h-4 w-4 text-emerald-600" /><h2 className="font-semibold text-slate-900">Product mix</h2></div><div className="space-y-2">{detail.products.map((product) => <div key={product.id} className="flex items-center justify-between rounded border border-slate-100 p-2 text-sm"><span className="font-medium capitalize">{product.name}</span><span className="text-slate-500">{product.role === "offer_only" ? "Offer only · no score" : `Targeting · ${product.weight}%`}</span></div>)}</div></Card><Card className="p-4"><div className="mb-3 flex items-center gap-2"><Users className="h-4 w-4 text-sky-600" /><h2 className="font-semibold text-slate-900">Participants</h2></div><div className="space-y-2 text-sm">{detail.members.filter((member) => member.participationStatus === "selected").map((member) => <div key={member.id} className="flex items-center justify-between rounded border border-slate-100 p-2"><span>Membership #{member.teamMembershipId}</span><Badge variant="outline" className={member.membershipStatus === "active" ? statusClasses.active : statusClasses.paused}>{member.membershipStatus}</Badge></div>)}</div></Card></div><Card className="p-4"><div className="mb-3 flex items-center gap-2"><MapPin className="h-4 w-4 text-rose-600" /><h2 className="font-semibold text-slate-900">Campaign-scoped operations</h2></div><div className="grid gap-3 sm:grid-cols-3"><Summary label="Territory targets" value={territoryQuery.isLoading ? "Loading…" : territoryQuery.data?.territory.neighborhoods.length ?? 0} /><Summary label="Zones" value={zonesQuery.isLoading ? "Loading…" : zonesQuery.data?.zones.length ?? 0} /><Summary label="Route plans" value={routesQuery.isLoading ? "Loading…" : routesQuery.data?.routes.length ?? 0} /></div><p className="mt-3 text-xs text-slate-500">These counts come from campaign-scoped APIs. Legacy or historical territory is not mixed into this context.</p><div className="mt-4 flex flex-wrap gap-2"><Link href={`/territory?campaignId=${id}`}><Button variant="outline" size="sm">Open territory <ExternalLink className="ml-1.5 h-3.5 w-3.5" /></Button></Link><span className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-500"><RouteIcon className="h-3.5 w-3.5" /> Routes remain campaign-scoped</span></div></Card></div>;
}
