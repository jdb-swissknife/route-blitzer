import { useEffect, useMemo, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  User,
  AlertTriangle,
  X,
  CalendarDays,
  Plus,
  FileText,
  Target,
  ShieldAlert,
  Lightbulb,
  Trophy,
  XCircle,
  RotateCw,
} from "lucide-react";
import { addDays, format, startOfWeek, isSameDay } from "date-fns";
import {
  api,
  type Appointment,
  type AppointmentAttribution,
  type HandoffBrief,
  type TeamUser,
} from "@/lib/api";
import { Link, useLocation } from "wouter";
import { useSession } from "@/lib/use-session";
import {
  useAppointments,
  useAvailability,
  useUnavailability,
  useCreateAppointment,
  useUpdateAppointment,
  useCancelAppointment,
  useSaveAvailability,
  useAddUnavailability,
  useRemoveUnavailability,
} from "@/hooks/use-calendar";
import { useToast } from "@/hooks/use-toast";
import { AppointmentAlerts } from "@/components/appointment-alerts";
import { CallbackCalendar } from "@/components/callback-calendar";
import {
  calendarDateLabel,
  calendarDateTimeLabel,
  calendarHour,
  calendarTimeLabel,
  dateFromKey,
  fieldDateTimeLocalToIso,
  fieldDayAppointments,
  fieldDayCounts,
  fieldDayStartIso,
  fieldInputToIso,
  fieldTodayKey,
  FIELD_CALENDAR_TIMEZONE_LABEL,
  FIELD_CALENDAR_TIMEZONE_NOTICE,
} from "@/lib/calendar-display";

// Hours shown in the day timeline: 8 AM to 8 PM
const START_HOUR = 8;
const END_HOUR = 20;
const HOUR_HEIGHT = 56; // px per hour row

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// --- Helpers ---

function closerDisplay(appt: Appointment): string {
  const f = appt.closerFirstName?.trim();
  const l = appt.closerLastName?.trim();
  if (f && l) return `${f} ${l[0]}.`;
  if (f) return f;
  if (appt.closerName) return appt.closerName;
  return "Unassigned";
}

function homeownerLast(contactName: string | null): string {
  if (!contactName?.trim()) return "—";
  const parts = contactName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return parts[parts.length - 1];
}

function homeownerFull(contactName: string | null): string {
  return contactName?.trim() || "Unknown";
}

// --- Per-rep color system --------------------------------------------------
// Managers stay green (emerald) per John's direction. Reps get a deterministic
// color from a fixed palette indexed by closerUserId so the same rep is always
// the same color across sessions and views. Used on the calendar so team
// members are visually distinguishable at a glance.

interface RepColor {
  /** Solid background for the appointment card (replaces status color). */
  bg: string;
  /** Left border stripe color (4px) for a subtle always-visible marker. */
  border: string;
  /** Small dot indicator (used in detail header + lists). */
  dot: string;
  /** Human-readable name for legends. */
  name: string;
}

const REP_PALETTE: RepColor[] = [
  {
    bg: "bg-sky-500 text-white",
    border: "border-l-sky-400",
    dot: "bg-sky-400",
    name: "Sky",
  },
  {
    bg: "bg-violet-500 text-white",
    border: "border-l-violet-400",
    dot: "bg-violet-400",
    name: "Violet",
  },
  {
    bg: "bg-amber-500 text-white",
    border: "border-l-amber-400",
    dot: "bg-amber-400",
    name: "Amber",
  },
  {
    bg: "bg-rose-500 text-white",
    border: "border-l-rose-400",
    dot: "bg-rose-400",
    name: "Rose",
  },
  {
    bg: "bg-cyan-500 text-white",
    border: "border-l-cyan-400",
    dot: "bg-cyan-400",
    name: "Cyan",
  },
  {
    bg: "bg-indigo-500 text-white",
    border: "border-l-indigo-400",
    dot: "bg-indigo-400",
    name: "Indigo",
  },
  {
    bg: "bg-pink-500 text-white",
    border: "border-l-pink-400",
    dot: "bg-pink-400",
    name: "Pink",
  },
  {
    bg: "bg-teal-500 text-white",
    border: "border-l-teal-400",
    dot: "bg-teal-400",
    name: "Teal",
  },
  {
    bg: "bg-orange-500 text-white",
    border: "border-l-orange-400",
    dot: "bg-orange-400",
    name: "Orange",
  },
  {
    bg: "bg-fuchsia-500 text-white",
    border: "border-l-fuchsia-400",
    dot: "bg-fuchsia-400",
    name: "Fuchsia",
  },
  {
    bg: "bg-lime-600 text-white",
    border: "border-l-lime-400",
    dot: "bg-lime-400",
    name: "Lime",
  },
  {
    bg: "bg-purple-500 text-white",
    border: "border-l-purple-400",
    dot: "bg-purple-400",
    name: "Purple",
  },
];

/** Managers always use emerald (green) to stay visually distinct. */
const MANAGER_COLOR: RepColor = {
  bg: "bg-emerald-500 text-white",
  border: "border-l-emerald-400",
  dot: "bg-emerald-400",
  name: "Emerald",
};

/** Unassigned appointments use slate. */
const UNASSIGNED_COLOR: RepColor = {
  bg: "bg-slate-400 text-white",
  border: "border-l-slate-300",
  dot: "bg-slate-300",
  name: "Slate",
};

/**
 * Resolve a rep color for a given appointment's closer.
 * - Manager closer -> emerald (green, John's direction)
 * - Rep closer -> deterministic palette color by userId
 * - Unassigned -> slate
 *
 * `managerIds` is a Set of user IDs with role "manager" (built from teamUsers).
 */
function repColorFor(
  closerUserId: number | null,
  managerIds: Set<number>,
): RepColor {
  if (!closerUserId) return UNASSIGNED_COLOR;
  if (managerIds.has(closerUserId)) return MANAGER_COLOR;
  return REP_PALETTE[closerUserId % REP_PALETTE.length];
}

function UnassignedAppointmentsPanel({
  appointments,
  teamUsers,
  onOpen,
  onAssign,
}: {
  appointments: Appointment[];
  teamUsers: TeamUser[];
  onOpen: (appointment: Appointment) => void;
  onAssign: (appointmentId: number, closerUserId: number) => Promise<boolean>;
}) {
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);

  useEffect(() => {
    setDrafts((current) => {
      const next = { ...current };
      for (const appointment of appointments) {
        if (!(appointment.id in next)) next[appointment.id] = "";
      }
      return next;
    });
  }, [appointments]);

  if (appointments.length === 0) return null;

  const handleAssign = async (appointment: Appointment) => {
    const closerUserId = Number(drafts[appointment.id]);
    if (!Number.isInteger(closerUserId) || closerUserId <= 0) return;
    setSavingId(appointment.id);
    const saved = await onAssign(appointment.id, closerUserId);
    setSavingId(null);
    if (saved) setDrafts((current) => ({ ...current, [appointment.id]: "" }));
  };

  return (
    <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/20">
      <CardContent className="space-y-3 p-3 sm:p-4">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-300">
              Unassigned appointments ({appointments.length})
            </h2>
            <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-400">
              Assign a closer here, or open the appointment for the full handoff
              and closing workflow.
            </p>
          </div>
        </div>
        {teamUsers.length === 0 ? (
          <p className="text-xs text-amber-800 dark:text-amber-400">
            No active team members are available to assign.
          </p>
        ) : (
          <div className="space-y-2">
            {appointments.map((appointment) => (
              <div
                key={appointment.id}
                className="grid gap-2 rounded-lg border border-amber-200 bg-white p-2.5 dark:border-amber-900 dark:bg-slate-900/40 sm:grid-cols-[1fr_auto_auto] sm:items-center"
              >
                <button
                  type="button"
                  onClick={() => onOpen(appointment)}
                  className="min-w-0 text-left"
                >
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {calendarDateTimeLabel(appointment.scheduledAt)}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {appointment.locationAddress ?? "Address unavailable"}
                  </p>
                </button>
                <Select
                  value={drafts[appointment.id] ?? ""}
                  onValueChange={(value) =>
                    setDrafts((current) => ({
                      ...current,
                      [appointment.id]: value,
                    }))
                  }
                >
                  <SelectTrigger className="h-9 min-w-44 text-xs">
                    <SelectValue placeholder="Choose closer" />
                  </SelectTrigger>
                  <SelectContent>
                    {teamUsers.map((user) => (
                      <SelectItem key={user.id} value={String(user.id)}>
                        {user.firstName} {user.lastName}{" "}
                        {user.role === "manager" ? "(Manager)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleAssign(appointment)}
                  disabled={
                    savingId === appointment.id || !drafts[appointment.id]
                  }
                >
                  {savingId === appointment.id ? "Assigning..." : "Assign"}
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Which availability window does an hour fall into?
function windowForHour(
  hour: number,
): "morning" | "afternoon" | "evening" | null {
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 20) return "evening";
  return null;
}

const STATUS_STYLES: Record<string, string> = {
  scheduled: "bg-emerald-500 text-white",
  completed: "bg-slate-400 text-white",
  cancelled: "bg-slate-300 text-slate-500 line-through",
  no_show: "bg-orange-500 text-white",
  rescheduled: "bg-blue-500 text-white",
  closed_won: "bg-green-600 text-white",
  lost: "bg-red-500 text-white",
};

const STATUS_LABELS: Record<string, string> = {
  scheduled: "Scheduled",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No Show",
  rescheduled: "Rescheduled",
  closed_won: "Closed Won",
  lost: "Lost",
};

// --- Main Page ---

export default function CalendarPage() {
  const [view, setView] = useState<"appointments" | "callbacks">(
    "appointments",
  );
  return (
    <div className="space-y-3">
      <nav aria-label="Calendar type" className="flex gap-2">
        <Button
          variant={view === "appointments" ? "default" : "outline"}
          onClick={() => setView("appointments")}
        >
          Appointments
        </Button>
        <Button
          variant={view === "callbacks" ? "default" : "outline"}
          onClick={() => setView("callbacks")}
        >
          My callbacks
        </Button>
      </nav>
      {view === "callbacks" ? (
        <CallbackCalendar />
      ) : (
        <AppointmentCalendarPage />
      )}
    </div>
  );
}

function AppointmentCalendarPage() {
  const { session } = useSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [location] = useLocation();
  const activeCampaignQuery = useQuery({
    queryKey: ["active-campaign"],
    queryFn: api.getActiveCampaign,
    enabled: session !== null,
  });
  const queryCampaignId = new URLSearchParams(location.split("?")[1] ?? "").get(
    "campaignId",
  );
  const campaignId =
    queryCampaignId && /^\d+$/.test(queryCampaignId)
      ? Number(queryCampaignId)
      : (activeCampaignQuery.data?.campaign?.id ?? undefined);
  const campaignContextReady = Boolean(
    (queryCampaignId && /^\d+$/.test(queryCampaignId)) ||
    activeCampaignQuery.isSuccess,
  );

  // Selected day (the day whose hourly timeline is shown). Day values are ET
  // calendar-day carriers (see dateFromKey); the Field calendar is fixed to ET.
  const [selectedDay, setSelectedDay] = useState(() =>
    dateFromKey(fieldTodayKey()),
  );
  // Week navigation moves the week strip
  const [weekStart, setWeekStart] = useState(() =>
    startOfWeek(dateFromKey(fieldTodayKey()), { weekStartsOn: 0 }),
  );

  // Scope: "mine" = only my appointments, "team" = all appointments.
  // Managers default to team; reps default to mine (but can switch).
  const isManager = session?.role === "manager";
  const [scope, setScope] = useState<"mine" | "team">("mine");
  const [scopeInitialized, setScopeInitialized] = useState(false);
  // Apply role-based default once the session is known
  useEffect(() => {
    if (session && !scopeInitialized) {
      setScope(session.role === "manager" ? "team" : "mine");
      setScopeInitialized(true);
    }
  }, [session, scopeInitialized]);

  const weekEnd = addDays(weekStart, 7);
  const {
    appointments,
    isLoading,
    refetch: refetchAppts,
  } = useAppointments({
    from: fieldDayStartIso(format(weekStart, "yyyy-MM-dd")),
    to: fieldDayStartIso(format(weekEnd, "yyyy-MM-dd")),
    scope,
    campaignId,
    enabled: campaignContextReady,
  });
  const {
    appointments: assignmentQueue,
    refetch: refetchAssignmentQueue,
    isError: alertsError,
  } = useAppointments({
    status: "scheduled",
    scope,
    campaignId,
    enabled: campaignContextReady,
  });

  const { slots: mySlots, refetch: refetchMyAvail } = useAvailability();
  const { blocks: myBlocks, refetch: refetchMyUnavail } = useUnavailability();

  const [teamUsers, setTeamUsers] = useState<TeamUser[]>([]);
  const [managerIdSet, setManagerIdSet] = useState<Set<number>>(new Set());
  useEffect(() => {
    // Managers can use the full /manager/users endpoint. Reps get 403, so fall
    // back to the lightweight /auth/team-roles endpoint which returns just enough
    // to resolve manager IDs for calendar coloring (managers stay green).
    void api
      .getTeamData()
      .then((d) => {
        setTeamUsers(d.users.filter((u) => !u.deactivatedAt));
        setManagerIdSet(
          new Set(d.users.filter((u) => u.role === "manager").map((u) => u.id)),
        );
      })
      .catch(() =>
        api
          .getTeamRoles()
          .then(({ users }) => {
            setManagerIdSet(
              new Set(
                users.filter((u) => u.role === "manager").map((u) => u.id),
              ),
            );
          })
          .catch(() => {}),
      );
  }, []);

  const activeReps = useMemo(
    () => teamUsers.filter((u) => u.role === "rep" || u.role === "manager"),
    [teamUsers],
  );

  // Set of manager user IDs -- used to keep managers in the green hue while
  // rep closers get per-rep palette colors. Resolved via the fallback above so
  // reps (who can't access /manager/users) still see managers in green.
  const managerIds = managerIdSet;

  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createHour, setCreateHour] = useState<number | null>(null);
  const [editAvailability, setEditAvailability] = useState(false);

  const createAppt = useCreateAppointment(() => {
    void refetchAppts();
    setShowCreate(false);
    setCreateHour(null);
  });
  const updateAppt = useUpdateAppointment(() => {
    void refetchAppts();
    setSelectedAppt(null);
  });
  const assignUnassigned = useCallback(
    async (appointmentId: number, closerUserId: number) => {
      const result = await updateAppt(appointmentId, { closerUserId });
      void refetchAssignmentQueue();
      // S68: drop the persistent nav flag the moment a closer is assigned.
      void queryClient.invalidateQueries({
        queryKey: ["unassigned-appointments-count"],
      });
      if (result)
        toast({
          title: "Closer assigned",
          description: "The appointment is now on the closer's calendar.",
        });
      else
        toast({
          title: "Assignment failed",
          description: "The appointment could not be assigned.",
          variant: "destructive",
        });
      return result !== null;
    },
    [queryClient, refetchAssignmentQueue, toast, updateAppt],
  );
  const cancelAppt = useCancelAppointment(() => {
    void refetchAppts();
    setSelectedAppt(null);
  });
  const saveAvail = useSaveAvailability(() => {
    void refetchMyAvail();
    toast({ title: "Availability saved" });
  });
  const addBlock = useAddUnavailability(() => {
    void refetchMyUnavail();
    toast({ title: "Block added" });
  });
  const removeBlock = useRemoveUnavailability(() => {
    void refetchMyUnavail();
  });

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  // Active (non-cancelled) appointments for the selected day
  const dayAppts = useMemo(
    () =>
      fieldDayAppointments(appointments, format(selectedDay, "yyyy-MM-dd")),
    [appointments, selectedDay],
  );
  // Keep the normal working-day view, but never hide an authorized appointment
  // merely because its saved local time falls outside those default hours.
  const scheduledHours = dayAppts.map((appointment) =>
    calendarHour(appointment.scheduledAt),
  );
  const timelineStartHour = Math.min(START_HOUR, ...scheduledHours);
  const timelineEndHour = Math.max(
    END_HOUR,
    ...scheduledHours.map((hour) => hour + 1),
  );

  // Count per day for the week strip badges
  const countByDay = useMemo(() => fieldDayCounts(appointments), [appointments]);

  const unassignedCount = useMemo(
    () =>
      appointments.filter((a) => !a.closerUserId && a.status === "scheduled")
        .length,
    [appointments],
  );
  const unassignedAppointments = useMemo(
    () =>
      assignmentQueue.filter(
        (appointment) =>
          !appointment.closerUserId && appointment.status === "scheduled",
      ),
    [assignmentQueue],
  );

  // Reps available on selected day (by window) for the sidebar
  const availableRepsByWindow = useMemo(() => {
    const dow = selectedDay.getDay();
    const morning: string[] = [];
    const afternoon: string[] = [];
    const evening: string[] = [];
    // Only have detailed availability data for the current user.
    // For team members we'd need a batch endpoint -- for now show current user.
    for (const s of mySlots) {
      if (s.dayOfWeek !== dow) continue;
      const name = session ? `${session.repName?.split(" ")[0] ?? ""}` : "You";
      if (s.window === "morning") morning.push(name);
      if (s.window === "afternoon") afternoon.push(name);
      if (s.window === "evening") evening.push(name);
    }
    return { morning, afternoon, evening };
  }, [mySlots, selectedDay, session]);

  return (
    <div className="flex flex-col gap-3 pb-20 md:pb-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white sm:text-xl">
            Calendar
          </h1>
          {unassignedCount > 0 && (
            <Badge
              variant="outline"
              className="border-amber-300 bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800"
            >
              {unassignedCount} unassigned
            </Badge>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setEditAvailability(true)}
          className="shrink-0"
        >
          <CalendarDays className="h-3.5 w-3.5 sm:mr-1" />
          <span className="hidden sm:inline">My Availability</span>
        </Button>
      </div>

      {/* Scope toggle: My Appointments | Team View */}
      <div className="inline-flex w-full max-w-xs rounded-lg border bg-slate-100 p-0.5 dark:bg-slate-800 dark:border-slate-700">
        <button
          onClick={() => setScope("mine")}
          className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
            scope === "mine"
              ? "bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-emerald-400"
              : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          My Appointments
        </button>
        <button
          onClick={() => setScope("team")}
          className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
            scope === "team"
              ? "bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-emerald-400"
              : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          Team View
        </button>
      </div>

      <AppointmentAlerts
        appointments={assignmentQueue}
        onOpen={setSelectedAppt}
        isError={alertsError}
      />
      {isManager && (
        <UnassignedAppointmentsPanel
          appointments={unassignedAppointments}
          teamUsers={activeReps}
          onOpen={setSelectedAppt}
          onAssign={assignUnassigned}
        />
      )}

      {/* Week strip */}
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          className="h-8 w-8 shrink-0 p-0"
          onClick={() => setWeekStart(addDays(weekStart, -7))}
          aria-label="Previous week"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {weekDays.map((day) => {
            const isSelected = isSameDay(day, selectedDay);
            const today = format(day, "yyyy-MM-dd") === fieldTodayKey();
            const count = countByDay.get(format(day, "yyyy-MM-dd")) ?? 0;
            return (
              <button
                key={day.toISOString()}
                onClick={() => setSelectedDay(day)}
                className={`flex flex-col items-center rounded-lg py-1.5 transition-colors sm:py-2 ${
                  isSelected
                    ? "bg-emerald-600 text-white"
                    : today
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                <span className="text-[10px] font-medium uppercase sm:text-xs">
                  {format(day, "EEE")}
                </span>
                <span className="text-base font-bold leading-tight sm:text-lg">
                  {format(day, "d")}
                </span>
                <span
                  className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                    count > 0
                      ? isSelected
                        ? "bg-white"
                        : "bg-emerald-500"
                      : "bg-transparent"
                  }`}
                />
              </button>
            );
          })}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-8 w-8 shrink-0 p-0"
          onClick={() => setWeekStart(addDays(weekStart, 7))}
          aria-label="Next week"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {/* "Today" + month label */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => {
            const today = dateFromKey(fieldTodayKey());
            setWeekStart(startOfWeek(today, { weekStartsOn: 0 }));
            setSelectedDay(today);
          }}
          className="text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
        >
          ← Today
        </button>
        <span className="text-sm font-medium text-muted-foreground">
          {format(selectedDay, "EEEE, MMMM d")}
        </span>
      </div>

      {/* Day timeline */}
      <p className="text-xs text-muted-foreground">
        {FIELD_CALENDAR_TIMEZONE_NOTICE}. Dates, hours and booking times all use
        Eastern Time, wherever you are.
      </p>
      <Card>
        <div className="relative">
          {Array.from(
            { length: timelineEndHour - timelineStartHour },
            (_, i) => {
              const hour = timelineStartHour + i;
              const window = windowForHour(hour);
              const apptsAtHour = dayAppts.filter((a) => {
                const h = calendarHour(a.scheduledAt);
                return h === hour;
              });
              const isAvailable =
                window && availableRepsByWindow[window].length > 0;

              return (
                <div
                  key={hour}
                  className="flex border-b last:border-b-0 dark:border-slate-800"
                  style={{ minHeight: `${HOUR_HEIGHT}px` }}
                >
                  {/* Hour label */}
                  <div className="w-14 shrink-0 border-r py-1 pr-2 text-right sm:w-16 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {hour === 0
                        ? "12 AM"
                        : hour === 12
                          ? "12 PM"
                          : hour > 12
                            ? `${hour - 12} PM`
                            : `${hour} AM`}
                    </div>
                    {window && (
                      <div
                        className={`mt-0.5 text-[9px] font-medium uppercase ${
                          window === "morning"
                            ? "text-amber-500"
                            : window === "afternoon"
                              ? "text-sky-500"
                              : "text-indigo-500"
                        }`}
                      >
                        {window === "morning"
                          ? "AM"
                          : window === "afternoon"
                            ? "PM"
                            : "EVE"}
                      </div>
                    )}
                  </div>

                  {/* Slot content */}
                  <div className="min-w-0 flex-1 py-1 pl-2">
                    {apptsAtHour.length > 0 ? (
                      <div className="space-y-1">
                        {scope === "team" ? (
                          <div
                            className="flex gap-2 overflow-x-auto"
                            aria-label="Closer lanes"
                          >
                            {[
                              ...new Set(dayAppts.map((a) => a.closerUserId)),
                            ].map((closerId) => (
                              <section
                                key={closerId ?? "unassigned"}
                                className="min-w-48 flex-1 space-y-1"
                                aria-label={closerDisplay(
                                  dayAppts.find(
                                    (a) => a.closerUserId === closerId,
                                  )!,
                                )}
                              >
                                <h3 className="text-xs font-semibold">
                                  {closerDisplay(
                                    dayAppts.find(
                                      (a) => a.closerUserId === closerId,
                                    )!,
                                  )}
                                </h3>
                                {apptsAtHour
                                  .filter((a) => a.closerUserId === closerId)
                                  .map((a) => (
                                    <AppointmentSlot
                                      key={a.id}
                                      appt={a}
                                      managerIds={managerIds}
                                      onClick={() => setSelectedAppt(a)}
                                    />
                                  ))}
                              </section>
                            ))}
                          </div>
                        ) : (
                          apptsAtHour.map((a) => (
                            <AppointmentSlot
                              key={a.id}
                              appt={a}
                              managerIds={managerIds}
                              onClick={() => setSelectedAppt(a)}
                            />
                          ))
                        )}
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setCreateHour(hour);
                          setShowCreate(true);
                        }}
                        className="flex h-full min-h-[32px] w-full items-center justify-center rounded text-xs text-slate-300 transition-colors hover:bg-emerald-50 hover:text-emerald-500 dark:text-slate-700 dark:hover:bg-emerald-950/20"
                      >
                        <Plus className="h-3 w-3 opacity-0 group-hover:opacity-100" />
                      </button>
                    )}
                  </div>
                </div>
              );
            },
          )}
        </div>
      </Card>

      {/* Availability summary for selected day */}
      <Card className="bg-slate-50 dark:bg-slate-900/50">
        <CardContent className="py-3">
          <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
            Available Reps — {format(selectedDay, "EEE")}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {(["morning", "afternoon", "evening"] as const).map((w) => {
              const reps = availableRepsByWindow[w];
              const label =
                w === "morning"
                  ? "AM (8-12)"
                  : w === "afternoon"
                    ? "PM (12-5)"
                    : "EVE (5-8)";
              return (
                <div
                  key={w}
                  className={`rounded-md border px-2 py-1 ${
                    reps.length > 0
                      ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30"
                      : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
                  }`}
                >
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {label}:
                  </span>{" "}
                  {reps.length > 0 ? (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {reps.join(", ")}
                    </span>
                  ) : (
                    <span className="text-slate-400">No one</span>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">
            Set your availability to appear here. Team availability view coming
            soon.
          </p>
        </CardContent>
      </Card>

      {/* Detail sheet */}
      <AppointmentDetail
        appt={selectedAppt}
        onClose={() => setSelectedAppt(null)}
        onUpdate={updateAppt}
        onCancel={cancelAppt}
        teamUsers={activeReps}
        managerIds={managerIds}
        isManager={session?.role === "manager"}
        currentUserId={session?.userId}
      />

      {/* Create dialog */}
      <CreateAppointmentDialog
        open={showCreate}
        onClose={() => {
          setShowCreate(false);
          setCreateHour(null);
        }}
        onCreate={createAppt}
        teamUsers={activeReps}
        defaultDate={selectedDay}
        defaultHour={createHour}
      />

      {/* Availability editor */}
      <AvailabilityEditor
        open={editAvailability}
        onClose={() => setEditAvailability(false)}
        slots={mySlots}
        blocks={myBlocks}
        onSave={saveAvail}
        onAddBlock={addBlock}
        onRemoveBlock={removeBlock}
      />
    </div>
  );
}

// --- Appointment Slot Card (inside the timeline) ---------------------------

function AppointmentSlot({
  appt,
  managerIds,
  onClick,
}: {
  appt: Appointment;
  /** Set of manager user IDs (managers stay green). */
  managerIds: Set<number>;
  onClick: () => void;
}) {
  const time = calendarTimeLabel(appt.scheduledAt);
  const color = repColorFor(appt.closerUserId, managerIds);
  const isUnassigned = !appt.closerUserId;
  const late =
    appt.attention?.state === "overdue" || appt.attention?.state === "late";

  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-md border-l-4 ${color.bg} ${color.border} px-2 py-1.5 text-left text-xs transition-opacity hover:opacity-90 ${
        late
          ? "ring-2 ring-rose-600 ring-offset-1"
          : isUnassigned
            ? "ring-2 ring-amber-400 ring-offset-1"
            : ""
      }`}
    >
      <div className="shrink-0 font-semibold">{time}</div>
      {appt.selfGen && <span className="text-[10px] font-semibold">Self-gen · 100% · no split</span>}
      {late && (
        <span className="rounded bg-rose-700 px-1 py-0.5 text-[10px] font-bold text-white">
          {appt.attention?.state === "overdue" ? "Overdue" : "Late"}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {closerDisplay(appt)} → {homeownerLast(appt.contactName)}
        </div>
        {appt.locationAddress && (
          <div className="truncate text-[10px] opacity-80">
            {appt.locationAddress}
          </div>
        )}
      </div>
      {isUnassigned && (
        <AlertTriangle className="h-3 w-3 shrink-0 text-amber-300" />
      )}
    </button>
  );
}

// --- Appointment Detail Sheet ------------------------------------------------

function AppointmentDetail({
  appt,
  onClose,
  onUpdate,
  onCancel,
  teamUsers,
  managerIds,
  isManager,
  currentUserId,
}: {
  appt: Appointment | null;
  onClose: () => void;
  onUpdate: ReturnType<typeof useUpdateAppointment>;
  onCancel: ReturnType<typeof useCancelAppointment>;
  teamUsers: TeamUser[];
  managerIds: Set<number>;
  isManager: boolean;
  currentUserId?: number;
}) {
  const [notes, setNotes] = useState("");
  const [closerId, setCloserId] = useState<string>("");
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [handoff, setHandoff] = useState<HandoffBrief | null>(null);
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [attribution, setAttribution] = useState<AppointmentAttribution | null>(
    null,
  );
  const [attributionLoading, setAttributionLoading] = useState(false);

  // managerIds is passed from parent (resolved via /auth/team-roles fallback)
  // so reps without /manager/users access still see managers in green.

  // --- Closer outcome flow ---
  // When a closer clicks an outcome button, we set pendingOutcome and reveal
  // the appropriate form (notes for closed_won/lost/no_show, date+time+notes
  // for rescheduled). Confirm sends the PATCH.
  type PendingOutcome =
    | "closed_won"
    | "lost"
    | "rescheduled"
    | "no_show"
    | null;
  const [pendingOutcome, setPendingOutcome] = useState<PendingOutcome>(null);
  const [outcomeNotes, setOutcomeNotes] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("10:00");
  const [dealValue, setDealValue] = useState("");
  const [outcomeResult, setOutcomeResult] = useState<string | null>(null);

  useEffect(() => {
    if (appt) {
      setNotes(appt.notes ?? "");
      setCloserId(appt.closerUserId ? String(appt.closerUserId) : "unassigned");
      setConflictMsg(null);
      setPendingOutcome(null);
      setOutcomeNotes(appt.outcomeNotes ?? "");
      setOutcomeResult(null);
      // Default deal value = existing (in dollars) or empty.
      setDealValue(
        appt.dealValueCents ? (appt.dealValueCents / 100).toString() : "",
      );
      // Default reschedule date = 3 days from now, 10:00 AM
      const def = addDays(dateFromKey(fieldTodayKey()), 3);
      setRescheduleDate(format(def, "yyyy-MM-dd"));
      setRescheduleTime("10:00");
    }
  }, [appt]);

  // Fetch the closer handoff brief when an appointment is opened.
  // Only fetch if the appointment has a linked visit (homeVisitId).
  useEffect(() => {
    if (!appt?.homeVisitId) {
      setHandoff(null);
      return;
    }
    let cancelled = false;
    setHandoffLoading(true);
    setHandoff(null);
    api
      .getHandoffBrief(appt.id)
      .then((data) => {
        if (!cancelled) setHandoff(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHandoffLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appt?.id, appt?.homeVisitId]);

  useEffect(() => {
    if (!appt?.id) {
      setAttribution(null);
      return;
    }
    let cancelled = false;
    setAttributionLoading(true);
    api
      .getAppointmentAttribution(appt.id)
      .then((data) => {
        if (!cancelled) setAttribution(data);
      })
      .catch(() => setAttribution(null))
      .finally(() => {
        if (!cancelled) setAttributionLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appt?.id]);

  if (!appt) return null;

  const canEdit =
    isManager ||
    appt.closerUserId === currentUserId ||
    appt.createdByUserId === currentUserId;
  const canRunReturnVisit = isManager || appt.closerUserId === currentUserId;

  const handleSave = async () => {
    setSaving(true);
    setConflictMsg(null);
    const updates: Parameters<typeof onUpdate>[1] = {};
    if (notes !== (appt.notes ?? "")) updates.notes = notes;
    if (isManager) {
      const newCloser = closerId === "unassigned" ? null : Number(closerId);
      if (newCloser !== appt.closerUserId) updates.closerUserId = newCloser;
    }
    const res = await onUpdate(appt.id, updates);
    setSaving(false);
    if (res?.conflict && !res.conflict.available) {
      setConflictMsg(res.conflict.reasons.join("; "));
    }
  };

  const handleCancel = async () => {
    setSaving(true);
    await onCancel(appt.id);
    setSaving(false);
  };

  // Submit a closer outcome (closed_won / lost / rescheduled / no_show).
  // Sends status + outcomeNotes (and rescheduleTo for rescheduled).
  const handleSubmitOutcome = async () => {
    if (!pendingOutcome) return;
    setSaving(true);
    setConflictMsg(null);
    setOutcomeResult(null);
    const updates: Parameters<typeof onUpdate>[1] = {
      status: pendingOutcome,
      outcomeNotes: outcomeNotes.trim() || null,
    };
    if (pendingOutcome === "rescheduled" && rescheduleDate) {
      try {
        updates.rescheduleTo = fieldInputToIso(rescheduleDate, rescheduleTime);
      } catch (err) {
        setSaving(false);
        setConflictMsg(
          err instanceof Error ? err.message : "Choose a valid time.",
        );
        return;
      }
    }
    if (pendingOutcome === "closed_won") {
      const dollars = parseFloat(dealValue);
      if (Number.isFinite(dollars) && dollars >= 0) {
        updates.dealValueCents = Math.round(dollars * 100);
      }
    }
    const res = await onUpdate(appt.id, updates);
    setSaving(false);
    if (!res) {
      setConflictMsg("Failed to save outcome. Please try again.");
      return;
    }
    if (
      res?.conflict &&
      !res.conflict.available &&
      pendingOutcome === "rescheduled"
    ) {
      setConflictMsg(res.conflict.reasons.join("; "));
      return; // keep form open so the user can adjust the time
    }
    // Success message per outcome
    if (pendingOutcome === "closed_won") {
      setOutcomeResult("Deal closed. Site survey will be scheduled.");
    } else if (pendingOutcome === "lost") {
      setOutcomeResult("Marked as lost. Outcome notes saved.");
    } else if (pendingOutcome === "rescheduled" && res.rescheduledTo) {
      const when = calendarDateTimeLabel(res.rescheduledTo.scheduledAt);
      setOutcomeResult(`Rescheduled to ${when}.`);
    } else if (pendingOutcome === "no_show") {
      setOutcomeResult("Marked as no-show.");
    }
    setPendingOutcome(null);
  };

  return (
    <Sheet open={!!appt} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b pb-4">
          <SheetTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-600" />
            {calendarDateLabel(appt.scheduledAt)}
          </SheetTitle>
          <p className="text-sm text-muted-foreground">
            {calendarTimeLabel(appt.scheduledAt)} ({appt.durationMinutes} min)
          </p>
        </SheetHeader>

        <div className="space-y-4 pt-4">
          {/* Quick info */}
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="text-muted-foreground">Homeowner:</span>
              <span className="font-medium">
                {homeownerFull(appt.contactName)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="text-muted-foreground">Closer:</span>
              <span
                className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${repColorFor(appt.closerUserId, managerIds).dot}`}
                title={repColorFor(appt.closerUserId, managerIds).name}
              />
              <span className="font-medium">{closerDisplay(appt)}</span>
            </div>
            {appt.locationAddress && (
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span>{appt.locationAddress}</span>
              </div>
            )}
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900/50">
            <div className="mb-1 font-semibold text-slate-600 dark:text-slate-300">
              Deal attribution
            </div>
            {attributionLoading ? (
              <div className="text-slate-500">
                Loading setter/closer tracking…
              </div>
            ) : (
              <div className="space-y-1 text-slate-700 dark:text-slate-200">
                <div>
                  <span className="text-slate-500">Setter:</span>{" "}
                  {attribution?.setter
                    ? `${attribution.setter.firstName} ${attribution.setter.lastName}`
                    : "Not captured"}
                </div>
                <div>
                  <span className="text-slate-500">Assigned closer:</span>{" "}
                  {closerDisplay(appt)}
                </div>
                {attribution?.deal && (
                  <div>
                    <span className="text-slate-500">Deal tracking:</span> #
                    {attribution.deal.id} ·{" "}
                    {attribution.deal.status.replaceAll("_", " ")}
                  </div>
                )}
                {attribution && attribution.assignmentEvents.length > 0 && (
                  <div>
                    <span className="text-slate-500">Assignment history:</span>{" "}
                    {attribution.assignmentEvents.map((event, index) => (
                      <span key={event.id}>
                        {index > 0 ? " · " : ""}
                        {event.toCloser
                          ? `${event.toCloser.firstName} ${event.toCloser.lastName}`
                          : "Unassigned"}
                        {event.reason && index > 0
                          ? ` (${event.reason.replaceAll("_", " ")})`
                          : ""}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Handoff Brief */}
          {(handoffLoading || handoff) && (
            <HandoffBriefSection brief={handoff} loading={handoffLoading} />
          )}

          {canRunReturnVisit && appt.status === "scheduled" && (
            <Link href={`/appointments/${appt.id}/return`}>
              <Button className="w-full bg-emerald-600 hover:bg-emerald-700">
                Start return visit brief
              </Button>
            </Link>
          )}

          {conflictMsg && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400">
              <AlertTriangle className="mr-1 inline h-3 w-3" />
              {conflictMsg}
            </div>
          )}

          {canEdit ? (
            <>
              {/* Current status badge */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">
                  Current status:
                </span>
                <Badge
                  className={
                    STATUS_STYLES[appt.status] ?? STATUS_STYLES.scheduled
                  }
                >
                  {STATUS_LABELS[appt.status] ?? appt.status}
                </Badge>
                {appt.attention && appt.attention.state !== "upcoming" && (
                  <Badge className="bg-rose-100 text-rose-800">
                    {appt.attention.label}
                  </Badge>
                )}
              </div>

              {/* Outcome result banner (shows after a successful outcome submit) */}
              {outcomeResult && (
                <div className="rounded-md border border-emerald-300 bg-emerald-50 p-2.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400">
                  <Trophy className="mr-1 inline h-3.5 w-3.5" />
                  {outcomeResult}
                </div>
              )}

              {/* Outcome buttons -- only show when no pending outcome and appt
                  is still in an actionable state (scheduled). */}
              {!pendingOutcome && appt.status === "scheduled" && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Mark outcome</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      className="bg-green-600 hover:bg-green-700"
                      onClick={() => {
                        setPendingOutcome("closed_won");
                        setOutcomeResult(null);
                      }}
                      disabled={saving}
                    >
                      <Trophy className="mr-1 h-4 w-4" />
                      Closed Won
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/30"
                      onClick={() => {
                        setPendingOutcome("lost");
                        setOutcomeResult(null);
                      }}
                      disabled={saving}
                    >
                      <XCircle className="mr-1 h-4 w-4" />
                      Lost
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setPendingOutcome("rescheduled");
                        setOutcomeResult(null);
                      }}
                      disabled={saving}
                    >
                      <RotateCw className="mr-1 h-4 w-4" />
                      Reschedule
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setPendingOutcome("no_show");
                        setOutcomeResult(null);
                      }}
                      disabled={saving}
                    >
                      No Show
                    </Button>
                  </div>
                </div>
              )}

              {/* Pending outcome form */}
              {pendingOutcome && (
                <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/50">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold capitalize">
                      {pendingOutcome === "closed_won"
                        ? "Close Won"
                        : pendingOutcome === "no_show"
                          ? "No Show"
                          : pendingOutcome}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => setPendingOutcome(null)}
                      disabled={saving}
                    >
                      Cancel
                    </Button>
                  </div>

                  {pendingOutcome === "rescheduled" && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs">
                          New date ({FIELD_CALENDAR_TIMEZONE_LABEL})
                        </Label>
                        <Input
                          type="date"
                          value={rescheduleDate}
                          onChange={(e) => setRescheduleDate(e.target.value)}
                          className="text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">
                          New time ({FIELD_CALENDAR_TIMEZONE_LABEL})
                        </Label>
                        <Input
                          type="time"
                          value={rescheduleTime}
                          onChange={(e) => setRescheduleTime(e.target.value)}
                          className="text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {pendingOutcome === "closed_won" && (
                    <div className="space-y-1">
                      <Label className="text-xs">Deal value ($)</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={dealValue}
                        onChange={(e) => setDealValue(e.target.value)}
                        placeholder="e.g. 12500"
                        className="text-sm"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label className="text-xs">
                      {pendingOutcome === "closed_won"
                        ? "Close details (terms, system, value)"
                        : pendingOutcome === "lost"
                          ? "Why lost?"
                          : pendingOutcome === "rescheduled"
                            ? "Why rescheduled?"
                            : "Notes"}
                    </Label>
                    <Textarea
                      value={outcomeNotes}
                      onChange={(e) => setOutcomeNotes(e.target.value)}
                      placeholder={
                        pendingOutcome === "closed_won"
                          ? "Financing terms, system size, next steps..."
                          : pendingOutcome === "lost"
                            ? "Price too high, went with competitor, timing..."
                            : "Optional..."
                      }
                      className="text-sm"
                      rows={3}
                    />
                  </div>

                  <Button
                    size="sm"
                    className="w-full"
                    onClick={handleSubmitOutcome}
                    disabled={
                      saving ||
                      (pendingOutcome === "rescheduled" && !rescheduleDate)
                    }
                  >
                    {saving
                      ? "Saving..."
                      : pendingOutcome === "closed_won"
                        ? "Confirm Close Won"
                        : pendingOutcome === "no_show"
                          ? "Confirm No Show"
                          : `Confirm ${pendingOutcome}`}
                  </Button>
                </div>
              )}

              {/* Manager-only: closer reassignment */}
              {isManager && (
                <div className="space-y-2">
                  <Label className="text-xs">Assigned Closer</Label>
                  <Select value={closerId} onValueChange={setCloserId}>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {teamUsers.map((u) => (
                        <SelectItem key={u.id} value={String(u.id)}>
                          {u.firstName} {u.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Notes (general closer notes, separate from outcome notes) */}
              <div className="space-y-2">
                <Label className="text-xs">Notes</Label>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add notes for the closer..."
                  className="text-sm"
                  rows={4}
                />
              </div>

              {/* Show saved outcome notes if present (from a prior outcome) */}
              {appt.outcomeNotes && !pendingOutcome && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900/50">
                  <div className="mb-0.5 font-semibold text-muted-foreground">
                    Outcome notes
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">
                    {appt.outcomeNotes}
                  </div>
                  {appt.status === "closed_won" && appt.dealValueCents > 0 && (
                    <div className="mt-1.5 font-semibold text-emerald-700">
                      Deal value: $
                      {(appt.dealValueCents / 100).toLocaleString(undefined, {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <Button size="sm" onClick={handleSave} disabled={saving}>
                  {saving ? "Saving..." : "Save Notes"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleCancel}
                  disabled={saving}
                >
                  Cancel Appt
                </Button>
              </div>
            </>
          ) : (
            appt.notes && (
              <div className="rounded-md border p-3 text-sm">
                <div className="mb-1 text-xs font-semibold text-muted-foreground">
                  Notes
                </div>
                {appt.notes}
              </div>
            )
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// --- Handoff Brief Section (inside appointment detail) -----------------------

function HandoffBriefSection({
  brief,
  loading,
}: {
  brief: HandoffBrief | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-cyan-200 bg-cyan-50 p-2 text-xs text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/30 dark:text-cyan-400">
        <FileText className="h-3.5 w-3.5 animate-pulse" />
        Loading handoff brief...
      </div>
    );
  }

  if (!brief) return null;

  const hasStructuredDetails =
    brief.systemSummary ||
    brief.homeownerPriorities.length > 0 ||
    brief.objections.length > 0 ||
    brief.recommendedApproach;
  const hasDetails = Boolean(hasStructuredDetails || brief.body);

  return (
    <div className="rounded-md border border-cyan-200 bg-cyan-50 dark:border-cyan-800 dark:bg-cyan-950/30">
      <div className="flex w-full items-center gap-2 p-2 text-left">
        <FileText className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">
            Closer Handoff Brief
          </div>
          {brief.systemSummary && (
            <div className="truncate text-xs text-cyan-600 dark:text-cyan-500">
              {brief.systemSummary}
            </div>
          )}
        </div>
      </div>

      {hasDetails && (
        <div className="space-y-2.5 border-t border-cyan-200 p-2.5 dark:border-cyan-800">
          {brief.body && (
            <div className="whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-200">
              {brief.body}
            </div>
          )}

          {brief.systemSummary && (
            <div className="text-xs">
              <div className="mb-0.5 font-semibold text-slate-600 dark:text-slate-300">
                System
              </div>
              <div className="text-slate-700 dark:text-slate-200">
                {brief.systemSummary}
              </div>
            </div>
          )}

          {brief.homeownerPriorities.length > 0 && (
            <div className="text-xs">
              <div className="mb-0.5 flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                <Target className="h-3 w-3" />
                Homeowner Priorities
              </div>
              <ul className="ml-4 list-disc space-y-0.5 text-slate-700 dark:text-slate-200">
                {brief.homeownerPriorities.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          {brief.objections.length > 0 && (
            <div className="text-xs">
              <div className="mb-0.5 flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                <ShieldAlert className="h-3 w-3" />
                Objections
              </div>
              <ul className="ml-4 list-disc space-y-0.5 text-slate-700 dark:text-slate-200">
                {brief.objections.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            </div>
          )}

          {brief.recommendedApproach && (
            <div className="text-xs">
              <div className="mb-0.5 flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                <Lightbulb className="h-3 w-3" />
                Recommended Approach
              </div>
              <div className="text-slate-700 dark:text-slate-200">
                {brief.recommendedApproach}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// --- Create Appointment Dialog ----------------------------------------------

function CreateAppointmentDialog({
  open,
  onClose,
  onCreate,
  teamUsers,
  defaultDate,
  defaultHour,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: ReturnType<typeof useCreateAppointment>;
  teamUsers: TeamUser[];
  defaultDate: Date;
  defaultHour: number | null;
}) {
  const [homeVisitId, setHomeVisitId] = useState("");
  const [closerId, setCloserId] = useState("");
  const [date, setDate] = useState(format(defaultDate, "yyyy-MM-dd"));
  const [time, setTime] = useState(
    `${String(defaultHour ?? 10).padStart(2, "0")}:00`,
  );
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDate(format(defaultDate, "yyyy-MM-dd"));
      if (defaultHour !== null) {
        setTime(`${String(defaultHour).padStart(2, "0")}:00`);
      }
    }
  }, [open, defaultDate, defaultHour]);

  const handleSubmit = async () => {
    const visitId = Number(homeVisitId);
    if (!visitId || visitId <= 0) return;
    setSaving(true);
    setConflictMsg(null);
    let scheduledAt: string;
    try {
      scheduledAt = fieldInputToIso(date, time);
    } catch (err) {
      setSaving(false);
      setConflictMsg(err instanceof Error ? err.message : "Choose a valid time.");
      return;
    }
    const res = await onCreate({
      homeVisitId: visitId,
      closerUserId:
        closerId && closerId !== "unassigned" ? Number(closerId) : undefined,
      scheduledAt,
      notes: notes || undefined,
    });
    setSaving(false);
    if (res?.conflict && !res.conflict.available) {
      setConflictMsg(res.conflict.reasons.join("; "));
    } else if (res) {
      setHomeVisitId("");
      setNotes("");
      setConflictMsg(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New Appointment</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Home Visit ID</Label>
            <Input
              type="number"
              value={homeVisitId}
              onChange={(e) => setHomeVisitId(e.target.value)}
              placeholder="Visit ID from the Board"
              className="text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">
                Date ({FIELD_CALENDAR_TIMEZONE_LABEL})
              </Label>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Time ({FIELD_CALENDAR_TIMEZONE_LABEL})
              </Label>
              <Input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Closer (optional)</Label>
            <Select
              value={closerId || "unassigned"}
              onValueChange={setCloserId}
            >
              <SelectTrigger className="h-9 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned">Leave unassigned</SelectItem>
                {teamUsers.map((u) => (
                  <SelectItem key={u.id} value={String(u.id)}>
                    {u.firstName} {u.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional..."
              className="text-sm"
              rows={2}
            />
          </div>

          {conflictMsg && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400">
              <AlertTriangle className="mr-1 inline h-3 w-3" />
              {conflictMsg}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={saving || !homeVisitId}>
            {saving ? "Creating..." : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Availability Editor Sheet ----------------------------------------------

function AvailabilityEditor({
  open,
  onClose,
  slots,
  blocks,
  onSave,
  onAddBlock,
  onRemoveBlock,
}: {
  open: boolean;
  onClose: () => void;
  slots: {
    id: number;
    dayOfWeek: number;
    window: "morning" | "afternoon" | "evening";
  }[];
  blocks: {
    id: number;
    startAt: string;
    endAt: string;
    reason: string | null;
  }[];
  onSave: ReturnType<typeof useSaveAvailability>;
  onAddBlock: ReturnType<typeof useAddUnavailability>;
  onRemoveBlock: ReturnType<typeof useRemoveUnavailability>;
}) {
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(new Set(slots.map((s) => `${s.dayOfWeek}-${s.window}`)));
    }
  }, [open, slots]);

  const toggle = (
    dayOfWeek: number,
    window: "morning" | "afternoon" | "evening",
  ) => {
    const key = `${dayOfWeek}-${window}`;
    const next = new Set(draft);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setDraft(next);
  };

  const handleSave = async () => {
    setSaving(true);
    const slotArr = Array.from(draft).map((k) => {
      const [d, w] = k.split("-");
      return {
        dayOfWeek: Number(d),
        window: w as "morning" | "afternoon" | "evening",
      };
    });
    await onSave(slotArr);
    setSaving(false);
  };

  const handleAddBlock = async () => {
    if (!blockStart || !blockEnd) return;
    let startAt: string, endAt: string;
    try {
      startAt = fieldDateTimeLocalToIso(blockStart);
      endAt = fieldDateTimeLocalToIso(blockEnd);
    } catch {
      return;
    }
    setSaving(true);
    await onAddBlock({
      startAt,
      endAt,
      reason: blockReason || undefined,
    });
    setBlockStart("");
    setBlockEnd("");
    setBlockReason("");
    setSaving(false);
  };

  const WINDOWS = [
    {
      key: "morning" as const,
      label: "AM",
      hours: "8-12",
      color:
        "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
    },
    {
      key: "afternoon" as const,
      label: "PM",
      hours: "12-5",
      color: "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400",
    },
    {
      key: "evening" as const,
      label: "EVE",
      hours: "5-8",
      color:
        "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400",
    },
  ];

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b pb-4">
          <SheetTitle>My Availability</SheetTitle>
        </SheetHeader>

        <div className="space-y-4 pt-4">
          <div>
            <h3 className="mb-1 text-sm font-semibold">Weekly Defaults</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              Tap windows you're available. AM 8-12, PM 12-5, EVE 5-8.
            </p>
            <div className="space-y-1">
              <div className="grid grid-cols-[48px_repeat(3,1fr)] gap-1 text-[10px] font-medium text-muted-foreground sm:grid-cols-[64px_repeat(3,1fr)]">
                <div></div>
                {WINDOWS.map((w) => (
                  <div key={w.key} className="text-center">
                    {w.label}
                    <div className="hidden text-[8px] font-normal opacity-60 sm:block">
                      {w.hours}
                    </div>
                  </div>
                ))}
              </div>
              {DAY_LABELS.map((day, dow) => (
                <div
                  key={day}
                  className="grid grid-cols-[48px_repeat(3,1fr)] gap-1 sm:grid-cols-[64px_repeat(3,1fr)]"
                >
                  <div className="flex items-center text-xs font-medium text-slate-600 dark:text-slate-300">
                    {day}
                  </div>
                  {WINDOWS.map((w) => {
                    const key = `${dow}-${w.key}`;
                    const active = draft.has(key);
                    return (
                      <button
                        key={w.key}
                        onClick={() => toggle(dow, w.key)}
                        className={`flex h-8 items-center justify-center rounded text-xs font-medium transition-colors ${
                          active
                            ? `${w.color} ring-2 ring-emerald-400 ring-offset-1`
                            : "bg-slate-100 text-slate-400 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                        }`}
                      >
                        {active ? "✓" : ""}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <Button
              size="sm"
              className="mt-3"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Defaults"}
            </Button>
          </div>

          <div className="border-t pt-4">
            <h3 className="mb-2 text-sm font-semibold">Time Off</h3>
            {blocks.length > 0 && (
              <div className="mb-3 space-y-1">
                {blocks.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded border bg-red-50 p-2 text-xs dark:bg-red-950/20 dark:border-red-900"
                  >
                    <div>
                      <div className="font-medium text-red-800 dark:text-red-400">
                        {calendarDateLabel(b.startAt, {
                          month: "short",
                          day: "numeric",
                        })}
                        , {calendarTimeLabel(b.startAt)} -{" "}
                        {calendarTimeLabel(b.endAt)}
                      </div>
                      {b.reason && (
                        <div className="text-red-600 dark:text-red-500">
                          {b.reason}
                        </div>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 w-6 p-0"
                      onClick={() => onRemoveBlock(b.id)}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">
                    From ({FIELD_CALENDAR_TIMEZONE_LABEL})
                  </Label>
                  <Input
                    type="datetime-local"
                    value={blockStart}
                    onChange={(e) => setBlockStart(e.target.value)}
                    className="h-8 text-sm"
                  />
                </div>
                <div>
                  <Label className="text-xs">
                    To ({FIELD_CALENDAR_TIMEZONE_LABEL})
                  </Label>
                  <Input
                    type="datetime-local"
                    value={blockEnd}
                    onChange={(e) => setBlockEnd(e.target.value)}
                    className="h-8 text-sm"
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs">Reason</Label>
                <Input
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="Vacation, sick..."
                  className="h-8 text-sm"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={handleAddBlock}
                disabled={saving || !blockStart || !blockEnd}
              >
                Add Block
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
