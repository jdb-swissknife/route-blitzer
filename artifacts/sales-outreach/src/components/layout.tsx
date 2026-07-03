import { useState } from "react";
import { Link, useLocation } from "wouter";
import { MapPin, Route, Map as MapIcon, ClipboardList, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getRepName, setRepName } from "@/lib/api";

type NavItem = {
  path: string;
  label: string;
  icon: typeof Route;
  disabled?: boolean;
  badge?: string;
};

const NAV_ITEMS: NavItem[] = [
  { path: "/", label: "Daily Route", icon: Route, disabled: true, badge: "In development" },
  { path: "/territory", label: "Territory", icon: MapIcon },
  { path: "/door-log", label: "Visits", icon: ClipboardList },
];

function RepNameBadge() {
  const [name, setName] = useState(() => getRepName());
  const [editing, setEditing] = useState(false);

  const save = () => {
    const trimmed = name.trim() || "Erica";
    setName(trimmed);
    setRepName(trimmed);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && save()}
        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-sm text-slate-900 outline-none focus:border-emerald-500"
      />
    );
  }

  return (
    <button
      onClick={() => setEditing(true)}
      className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200 transition-colors"
    >
      <User className="h-4 w-4 text-slate-400" />
      <span>{name}</span>
    </button>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <Link href="/">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-emerald-600" />
              <span className="text-lg font-bold text-slate-900 dark:text-white">
                Route Blitzer
              </span>
            </div>
          </Link>
          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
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
                    <Badge variant="outline" className="hidden border-amber-200 bg-amber-50 text-[10px] text-amber-700 sm:inline-flex">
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
            <div className="ml-2 border-l border-slate-200 pl-2">
              <RepNameBadge />
            </div>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
