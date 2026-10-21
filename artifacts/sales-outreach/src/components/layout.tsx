import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  MapPin,
  Map as MapIcon,
  ClipboardList,
  BarChart3,
  GraduationCap,
  LogOut,
  CalendarDays,
  Lightbulb,
  Briefcase,
  Shapes,
  Target,
  Users,
  Mic,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/lib/use-session";
import { useAppointmentAttention, appointmentAttentionBadge } from '@/hooks/use-calendar';
import { CoachingFeed } from "@/components/coaching-feed";
import { marketConfig } from "@workspace/market-config";
import { api } from "@/lib/api";

type NavItem = {
  path: string;
  label: string;
  icon: typeof MapIcon;
  disabled?: boolean;
  badge?: string;
  /** Manager-only nav entry (hidden for reps). */
  managerOnly?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { path: "/territory", label: "Field", icon: MapIcon },
  { path: "/territory?zones=1", label: "Zones", icon: Shapes, managerOnly: true },
  { path: "/board", label: "Visits", icon: ClipboardList },
  { path: "/calendar", label: "Calendar", icon: CalendarDays },
  { path: "/jobs", label: "Jobs", icon: Briefcase },
  { path: "/coaching", label: "Coaching", icon: Lightbulb },
  { path: "/training", label: "Training", icon: GraduationCap },
  { path: "/knowledge-captures", label: "Knowledge", icon: Mic, managerOnly: true },
  { path: "/campaigns", label: "Campaigns", icon: Target, managerOnly: true },
  { path: "/team", label: "Team", icon: Users, managerOnly: true },
  { path: "/manager", label: "Manager", icon: BarChart3, managerOnly: true },
];

function CampaignContextSelector() {
  const [location, setLocation] = useLocation();
  const { data: activeData } = useQuery({ queryKey: ["active-campaign"], queryFn: api.getActiveCampaign });
  const { data: campaignData } = useQuery({ queryKey: ["campaigns"], queryFn: api.getCampaigns });
  const campaigns = campaignData?.campaigns ?? [];
  const activeId = activeData?.campaign?.id ?? null;
  const queryCampaignId = new URLSearchParams(location.split("?")[1] ?? "").get("campaignId");
  const configuredDefaultId = marketConfig.app.defaultCampaignId;
  const selectedId = queryCampaignId && /^\d+$/.test(queryCampaignId)
    ? Number(queryCampaignId)
    : configuredDefaultId && campaigns.some((campaign) => campaign.id === configuredDefaultId)
      ? configuredDefaultId
      : activeId;
  if (activeData === undefined && campaignData === undefined) return null;
  if (campaigns.length === 0 && !activeId && !selectedId) return null;
  const options = [...campaigns];
  if (activeData?.campaign && !options.some((campaign) => campaign.id === activeData.campaign!.id)) options.unshift(activeData.campaign);
  return (
    <label className="hidden items-center gap-2 border-l border-slate-200 pl-3 text-xs text-slate-500 lg:flex">
      <span className="whitespace-nowrap">Campaign</span>
      <select
        aria-label="Active campaign context"
        value={selectedId ?? ""}
        onChange={(event) => {
          if (!event.target.value) return;
          const path = location.split("?")[0];
          const opensCampaignDetail = path === "/campaigns" || path.startsWith("/campaigns/");
          setLocation(opensCampaignDetail ? `/campaigns/${event.target.value}` : `${path}?campaignId=${event.target.value}`);
        }}
        className="max-w-44 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
      >
        {!selectedId && <option value="">No campaign selected</option>}
        {options.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.status === "active" ? "● " : ""}{campaign.name}</option>)}
      </select>
    </label>
  );
}

function UserBadge() {
  const { session, logout } = useSession();

  return (
    <div className="ml-2 flex items-center gap-2 border-l border-slate-200 pl-2">
      {session && (
        <span className="hidden text-sm font-medium text-slate-600 sm:inline">
          {session.repName}
          <span className="ml-1 text-xs font-normal text-slate-400">
            ({session.role})
          </span>
        </span>
      )}
      <button
        onClick={() => void logout().then(() => location.assign("/login"))}
        disabled={!!session?.readOnlyPreview}
        title="Sign out"
        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * S68: persistent "assign closer" flag for managers. The owner missed the
 * one-shot booking alert entirely — an unassigned booked visit must be
 * visible from EVERY page until a closer is assigned. Polls a cheap count
 * (30s + window focus); the Calendar page is where assignment happens.
 */
export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { session } = useSession();
  const { data: activeCampaignData } = useQuery({ queryKey: ["active-campaign"], queryFn: api.getActiveCampaign });
  const isManager = session?.role === "manager";


  const queryCampaignId = new URLSearchParams(location.split("?")[1] ?? "").get("campaignId");
  const pathCampaignMatch = location.match(/^\/campaigns\/(\d+)/);
  const contextCampaignId = queryCampaignId && /^\d+$/.test(queryCampaignId)
    ? Number(queryCampaignId)
    : pathCampaignMatch
      ? Number(pathCampaignMatch[1])
      : marketConfig.app.defaultCampaignId ?? activeCampaignData?.campaign?.id ?? null;
  const attention = useAppointmentAttention(contextCampaignId ?? undefined,isManager ? 'team' : 'mine',!!session);
  const attentionText = attention.isError ? 'Alerts unavailable' : appointmentAttentionBadge(attention.data,isManager);
  const territoryHref = session?.pilotMode ? "/my-zone" : marketConfig.app.defaultCampaignId
    ? "/toledo-territory"
    : contextCampaignId
      ? `/territory?campaignId=${contextCampaignId}`
      : "/territory";

  return (
    <div className={`min-h-screen bg-slate-50 dark:bg-slate-950 ${session?.readOnlyPreview ? "rep-preview-shell" : ""}`}>
      {session?.readOnlyPreview && <section aria-label="Read-only rep preview" className="sticky top-0 z-[100] border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2"><div><strong>Viewing {session.readOnlyPreview.targetName}'s rep portal · Read-only</strong><p className="mt-1 text-xs">Signed in as {session.readOnlyPreview.actorUsername}. No visits, notes, appointments, assignments or account changes can be saved here.</p></div><a href="/team" className="rounded-md border border-amber-400 bg-white px-3 py-2 font-semibold">Exit preview · Return to Team</a></div></section>}
      {import.meta.env.VITE_PULSIA_REHEARSAL === "1" && <p className="border-b border-amber-300 bg-amber-50 p-2 text-center text-xs text-amber-950">{import.meta.env.VITE_PULSIA_STANDING === "1" ? "Pulsia private staging — fictional homes only. Public basemap imagery is context, not customer or installer data. No customer messages." : "Pulsia connected rehearsal — fictional homes only. Basemap/provider data unavailable; use the approved home list. No live installer authorization."}</p>}
      <header className={`${session?.readOnlyPreview ? "relative" : "sticky top-0"} z-30 overflow-x-hidden border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80`}>
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-2 py-2 sm:px-4 sm:py-3">
          <Link href={territoryHref} className="shrink-0">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-emerald-600" />
              <span className="hidden text-lg font-bold text-slate-900 sm:inline dark:text-white">
                {marketConfig.app.productName}
              </span>
              <Badge variant="outline" className="hidden border-emerald-200 bg-emerald-50 text-[10px] font-semibold text-emerald-800 sm:inline-flex">
                {marketConfig.app.releaseName}
              </Badge>
            </div>
          </Link>
          <nav className="flex min-w-0 flex-1 items-center justify-start gap-0 overflow-x-auto sm:gap-1">
            {NAV_ITEMS.filter(
              (item) =>
                (item.path !== "/manager" || session?.role === "manager") &&
                (!item.managerOnly || session?.role === "manager"),
            ).map((item) => {
              const itemPath = item.path === "/territory" && (session?.pilotMode || session?.role === "rep") ? "/my-zone" : item.path;
              const itemBasePath = itemPath.split("?")[0];
              const isActive = location.split("?")[0] === itemBasePath
                && (itemBasePath !== "/territory"
                  || (item.path.includes("zones=1") ? new URLSearchParams(location.split("?")[1] ?? "").get("zones") === "1" : new URLSearchParams(location.split("?")[1] ?? "").get("zones") !== "1"));
              // Entries that carry their own query string (e.g. the zone
              // planner) must not have a campaignId appended — their params
              // are the route.
              const href = itemPath.includes("?") ? itemPath : contextCampaignId ? `${itemPath}?campaignId=${contextCampaignId}` : itemPath;
              const Icon = item.icon;
              const badgeText = item.path === "/calendar" && attentionText
                ? attentionText
                : item.badge;
              const content = (
                <div
                  aria-disabled={item.disabled ? "true" : undefined}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    item.disabled
                      ? "cursor-not-allowed text-slate-400 opacity-70"
                      : isActive
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  }`}
                  title={item.path === '/calendar' && badgeText ? `Appointment alerts: ${badgeText} — open Calendar to review` : undefined}
                >
                  <Icon className="h-4 w-4" />
                  <span className={item.path === "/territory" ? "inline" : "hidden sm:inline"}>{item.label}</span>
                  {badgeText && (
                    <Badge
                      variant="outline"
                      className={item.path === '/calendar' ? 'inline-flex border-rose-300 bg-rose-50 text-[10px] font-semibold text-rose-800' : 'hidden border-amber-300 bg-amber-100 text-[10px] font-semibold text-amber-800 sm:inline-flex'}
                    >
                      {badgeText}
                    </Badge>
                  )}
                </div>
              );

              if (item.disabled) {
                return <div key={item.path}>{content}</div>;
              }

              return (
                <Link key={item.path} href={href}>
                  {content}
                </Link>
              );
            })}
            <CampaignContextSelector />
            <CoachingFeed />
            <UserBadge />
          </nav>
        </div>
      </header>
      <main className="mx-auto min-w-0 max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
