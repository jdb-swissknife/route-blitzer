import { Link, useLocation } from "wouter";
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
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/lib/use-session";
import { CoachingFeed } from "@/components/coaching-feed";
import { buildCoachHref, marketConfig } from "@workspace/market-config";

type NavItem = {
  path: string;
  label: string;
  icon: typeof MapIcon;
  disabled?: boolean;
  badge?: string;
};

const NAV_ITEMS: NavItem[] = [
  { path: "/territory", label: "Territory", icon: MapIcon },
  { path: "/board", label: "Board", icon: ClipboardList },
  { path: "/calendar", label: "Calendar", icon: CalendarDays },
  { path: "/jobs", label: "Jobs", icon: Briefcase },
  { path: "/coaching", label: "Coaching", icon: Lightbulb },
  { path: "/manager", label: "Manager", icon: BarChart3 },
];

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
        title="Sign out"
        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { session } = useSession();
  const coachRepName = session?.repName ?? "";
  const coachHref = buildCoachHref(coachRepName);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <Link href="/territory">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-emerald-600" />
              <span className="text-lg font-bold text-slate-900 dark:text-white">
                {marketConfig.app.productName}
              </span>
            </div>
          </Link>
          <nav className="flex items-center gap-1">
            {NAV_ITEMS.filter(
              (item) => item.path !== "/manager" || session?.role === "manager",
            ).map((item) => {
              const isActive = location === item.path;
              const Icon = item.icon;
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
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{item.label}</span>
                  {item.badge && (
                    <Badge
                      variant="outline"
                      className="hidden border-amber-200 bg-amber-50 text-[10px] text-amber-700 sm:inline-flex"
                    >
                      {item.badge}
                    </Badge>
                  )}
                </div>
              );

              if (item.disabled) {
                return <div key={item.path}>{content}</div>;
              }

              return (
                <Link key={item.path} href={item.path}>
                  {content}
                </Link>
              );
            })}
            <a
              href={coachHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-amber-50 hover:text-amber-700 dark:text-slate-400 dark:hover:bg-amber-950/30 dark:hover:text-amber-400"
              title="Open MindVault Coach training"
            >
              <GraduationCap className="h-4 w-4" />
              <span className="hidden sm:inline">Training</span>
            </a>
            <CoachingFeed />
            <UserBadge />
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
