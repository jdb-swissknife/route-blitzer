import { useMemo, useState, useCallback } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
import { Calendar as CalIcon, ChevronLeft, ChevronRight, Clock, MapPin, User, AlertTriangle, X } from "lucide-react";
import {
  addDays,
  format,
  startOfWeek,
  isSameDay,
  parseISO,
  startOfMonth,
} from "date-fns";
import { api, type Appointment, type TeamUser } from "@/lib/api";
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
import { useEffect } from "react";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WINDOWS: { key: "morning" | "afternoon" | "evening"; label: string; hours: string; color: string }[] = [
  { key: "morning", label: "AM", hours: "8-12", color: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400" },
  { key: "afternoon", label: "PM", hours: "12-5", color: "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400" },
  { key: "evening", label: "EVE", hours: "5-8", color: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400" },
];

function windowForHour(hour: number): "morning" | "afternoon" | "evening" | null {
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 20) return "evening";
  return null;
}

function AppointmentCard({
  appt,
  onClick,
}: {
  appt: Appointment;
  onClick: () => void;
}) {
  const time = format(parseISO(appt.scheduledAt), "h:mm a");
  const isPast = parseISO(appt.scheduledAt) < new Date() && appt.status === "scheduled";
  const statusColors: Record<string, string> = {
    scheduled: isPast ? "bg-red-100 text-red-700 border-red-300 dark:bg-red-950/40 dark:text-red-400" : "bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-400",
    completed: "bg-slate-100 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400",
    cancelled: "bg-slate-100 text-slate-400 border-slate-200 dark:bg-slate-800/50 dark:text-slate-500 line-through",
    no_show: "bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-950/40 dark:text-orange-400",
    rescheduled: "bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-400",
  };

  return (
    <button
      onClick={onClick}
      className={`w-full text-left rounded-md border px-2 py-1.5 text-xs transition-colors hover:shadow-sm ${statusColors[appt.status] ?? statusColors.scheduled}`}
    >
      <div className="flex items-center gap-1 font-medium">
        <Clock className="h-3 w-3 shrink-0" />
        {time}
      </div>
      <div className="mt-0.5 truncate text-[11px] opacity-90">
        {appt.locationAddress || "No address"}
      </div>
      {appt.closerName && (
        <div className="mt-0.5 flex items-center gap-1 text-[10px] opacity-75">
          <User className="h-2.5 w-2.5" />
          {appt.closerName}
        </div>
      )}
    </button>
  );
}

export default function CalendarPage() {
  const { session } = useSession();
  const { toast } = useToast();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 0 }));
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editAvailability, setEditAvailability] = useState(false);

  const weekEnd = addDays(weekStart, 7);
  const fromISO = weekStart.toISOString();
  const toISO = weekEnd.toISOString();

  const { appointments, isLoading: apptsLoading, refetch: refetchAppts } = useAppointments({
    from: fromISO,
    to: toISO,
  });

  // Availability for the current user (for editing own defaults).
  const { slots: mySlots, refetch: refetchMyAvail } = useAvailability();
  const { blocks: myBlocks, refetch: refetchMyUnavail } = useUnavailability();

  // Team users for the rep filter and closer assignment.
  const [teamUsers, setTeamUsers] = useState<TeamUser[]>([]);
  useEffect(() => {
    void api
      .getTeamData()
      .then((d) => setTeamUsers(d.users.filter((u) => !u.deactivatedAt)))
      .catch(() => {});
  }, []);

  const activeReps = useMemo(
    () => teamUsers.filter((u) => u.role === "rep" || u.role === "manager"),
    [teamUsers],
  );

  const createAppt = useCreateAppointment(() => {
    void refetchAppts();
    setShowCreate(false);
  });
  const updateAppt = useUpdateAppointment(() => {
    void refetchAppts();
    setSelectedAppt(null);
  });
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

  // Group appointments by closerUserId. Unassigned -> null key.
  const apptsByCloser = useMemo(() => {
    const map = new Map<number | null, Appointment[]>();
    for (const a of appointments) {
      if (a.status === "cancelled") continue;
      const key = a.closerUserId ?? null;
      const arr = map.get(key);
      if (arr) arr.push(a);
      else map.set(key, [a]);
    }
    return map;
  }, [appointments]);

  const unassignedAppts = apptsByCloser.get(null) ?? [];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Team Calendar</h1>
          <Badge variant="outline" className="text-xs">
            {format(weekStart, "MMM d")} - {format(addDays(weekStart, 6), "MMM d")}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditAvailability(true)}
          >
            <CalIcon className="h-3.5 w-3.5 mr-1" />
            My Availability
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 0 }))}
          >
            Today
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Unassigned banner */}
      {unassignedAppts.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-sm text-amber-800 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="font-medium">{unassignedAppts.length} unassigned appointment{unassignedAppts.length !== 1 ? "s" : ""}</span>
              <span className="text-amber-600 dark:text-amber-500">need a closer assigned</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {unassignedAppts.map((a) => (
                <Button
                  key={a.id}
                  size="sm"
                  variant="outline"
                  className="h-auto py-1.5 text-xs border-amber-300 bg-white dark:bg-slate-900"
                  onClick={() => setSelectedAppt(a)}
                >
                  <Clock className="h-3 w-3 mr-1" />
                  {format(parseISO(a.scheduledAt), "EEE h:mm a")}
                  <span className="ml-1 truncate max-w-[120px]">{a.locationAddress || "No addr"}</span>
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Week grid: rows = reps, columns = days */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b">
                <th className="sticky left-0 z-10 w-32 min-w-[8rem] bg-white p-2 text-left dark:bg-slate-900">
                  <span className="text-xs font-semibold text-muted-foreground">Rep</span>
                </th>
                {weekDays.map((day) => {
                  const isToday = isSameDay(day, new Date());
                  return (
                    <th key={day.toISOString()} className="p-2 text-left align-top">
                      <div className="flex flex-col">
                        <span className={`text-xs font-medium ${isToday ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                          {format(day, "EEE")}
                        </span>
                        <span className={`text-lg font-bold ${isToday ? "text-emerald-600 dark:text-emerald-400" : "text-slate-700 dark:text-slate-200"}`}>
                          {format(day, "d")}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {format(day, "MMM")}
                        </span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {activeReps.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-sm text-muted-foreground">
                    {apptsLoading ? "Loading team..." : "No active reps. Add team members to see the calendar."}
                  </td>
                </tr>
              )}
              {activeReps.map((rep) => {
                const repAppts = apptsByCloser.get(rep.id) ?? [];
                const repAvailSlots = rep.id === session?.userId ? mySlots : [];
                const repUnavailBlocks = rep.id === session?.userId ? myBlocks : [];
                return (
                  <tr key={rep.id} className="border-b hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="sticky left-0 z-10 w-32 bg-white p-2 dark:bg-slate-900">
                      <div className="flex items-center gap-1.5">
                        <div className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ${rep.id === session?.userId ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}`}>
                          {(rep.firstName?.[0] ?? "") + (rep.lastName?.[0] ?? "")}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                            {rep.firstName} {rep.lastName}
                          </div>
                          {rep.role === "manager" && (
                            <div className="text-[9px] uppercase text-muted-foreground">Manager</div>
                          )}
                        </div>
                      </div>
                    </td>
                    {weekDays.map((day) => {
                      const dayAppts = repAppts.filter((a) => isSameDay(parseISO(a.scheduledAt), day));
                      const dow = day.getDay();
                      const availWindows = repAvailSlots
                        .filter((s) => s.dayOfWeek === dow)
                        .map((s) => s.window);
                      const unavailForDay = repUnavailBlocks.filter((b) => {
                        const bStart = parseISO(b.startAt);
                        const bEnd = parseISO(b.endAt);
                        return bStart <= day && bEnd >= startOfWeek(day, { weekStartsOn: 0 });
                      });

                      return (
                        <td key={day.toISOString()} className="border-l p-1.5 align-top">
                          <div className="min-h-[80px] space-y-1">
                            {/* Availability bars */}
                            {availWindows.length > 0 && (
                              <div className="flex gap-0.5">
                                {WINDOWS.map((w) => (
                                  <div
                                    key={w.key}
                                    className={`flex-1 rounded px-1 py-0.5 text-center text-[9px] font-medium ${availWindows.includes(w.key) ? w.color : "opacity-20 bg-slate-100 dark:bg-slate-800"}`}
                                    title={`${w.label} ${w.hours}`}
                                  >
                                    {w.label}
                                  </div>
                                ))}
                              </div>
                            )}
                            {/* Unavailability overlay */}
                            {unavailForDay.length > 0 && (
                              <div className="rounded bg-red-50 px-1 py-0.5 text-[9px] text-red-600 dark:bg-red-950/30 dark:text-red-400">
                                {unavailForDay[0].reason || "Unavailable"}
                              </div>
                            )}
                            {/* Appointment cards */}
                            {dayAppts.map((a) => (
                              <AppointmentCard key={a.id} appt={a} onClick={() => setSelectedAppt(a)} />
                            ))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Appointment detail */}
      <AppointmentDetail
        appt={selectedAppt}
        onClose={() => setSelectedAppt(null)}
        onUpdate={updateAppt}
        onCancel={cancelAppt}
        teamUsers={activeReps}
        isManager={session?.role === "manager"}
        currentUserId={session?.userId}
      />

      {/* Create appointment */}
      <CreateAppointmentDialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreate={createAppt}
        teamUsers={activeReps}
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

// --- Appointment Detail Sheet ------------------------------------------------

function AppointmentDetail({
  appt,
  onClose,
  onUpdate,
  onCancel,
  teamUsers,
  isManager,
  currentUserId,
}: {
  appt: Appointment | null;
  onClose: () => void;
  onUpdate: ReturnType<typeof useUpdateAppointment>;
  onCancel: ReturnType<typeof useCancelAppointment>;
  teamUsers: TeamUser[];
  isManager: boolean;
  currentUserId?: number;
}) {
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<Appointment["status"]>("scheduled");
  const [closerId, setCloserId] = useState<string>("");
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (appt) {
      setNotes(appt.notes ?? "");
      setStatus(appt.status);
      setCloserId(appt.closerUserId ? String(appt.closerUserId) : "unassigned");
      setConflictMsg(null);
    }
  }, [appt]);

  if (!appt) return null;

  const canEdit = isManager || appt.closerUserId === currentUserId || appt.createdByUserId === currentUserId;

  const handleSave = async () => {
    setSaving(true);
    setConflictMsg(null);
    const updates: Parameters<typeof onUpdate>[1] = {};
    if (notes !== (appt.notes ?? "")) updates.notes = notes;
    if (status !== appt.status) updates.status = status;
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

  return (
    <Sheet open={!!appt} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader className="pb-4 border-b">
          <SheetTitle className="flex items-center gap-2">
            <CalIcon className="h-4 w-4 text-emerald-600" />
            Appointment Details
          </SheetTitle>
        </SheetHeader>

        <div className="space-y-4 pt-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">{format(parseISO(appt.scheduledAt), "EEEE, MMM d")}</span>
              <span className="text-muted-foreground">{format(parseISO(appt.scheduledAt), "h:mm a")}</span>
              <span className="text-xs text-muted-foreground">({appt.durationMinutes}min)</span>
            </div>
            {appt.locationAddress && (
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <span>{appt.locationAddress}</span>
              </div>
            )}
            {appt.closerName && (
              <div className="flex items-center gap-2 text-sm">
                <User className="h-4 w-4 text-muted-foreground" />
                <span>Closer: <strong>{appt.closerName}</strong></span>
              </div>
            )}
          </div>

          {conflictMsg && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-400">
              <AlertTriangle className="inline h-3 w-3 mr-1" />
              {conflictMsg}
            </div>
          )}

          {canEdit ? (
            <>
              <div className="space-y-2">
                <Label className="text-xs">Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as Appointment["status"])}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="scheduled">Scheduled</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="no_show">No Show</SelectItem>
                    <SelectItem value="rescheduled">Rescheduled</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {isManager && (
                <div className="space-y-2">
                  <Label className="text-xs">Assigned Closer</Label>
                  <Select value={closerId} onValueChange={setCloserId}>
                    <SelectTrigger className="h-8 text-sm">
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

              <div className="space-y-2">
                <Label className="text-xs">Notes</Label>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add notes about this appointment..."
                  className="text-sm"
                  rows={4}
                />
              </div>

              <div className="flex gap-2 pt-2">
                <Button size="sm" onClick={handleSave} disabled={saving}>
                  {saving ? "Saving..." : "Save Changes"}
                </Button>
                <Button size="sm" variant="outline" onClick={handleCancel} disabled={saving}>
                  Cancel Appointment
                </Button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              {appt.notes && (
                <div className="rounded-md border p-3 text-sm">
                  <div className="text-xs font-semibold text-muted-foreground mb-1">Notes</div>
                  {appt.notes}
                </div>
              )}
              <p className="text-xs text-muted-foreground">You can view but not edit this appointment.</p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// --- Create Appointment Dialog ----------------------------------------------

function CreateAppointmentDialog({
  open,
  onClose,
  onCreate,
  teamUsers,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: ReturnType<typeof useCreateAppointment>;
  teamUsers: TeamUser[];
}) {
  const [homeVisitId, setHomeVisitId] = useState("");
  const [closerId, setCloserId] = useState("");
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [time, setTime] = useState("10:00");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    const visitId = Number(homeVisitId);
    if (!visitId || visitId <= 0) return;
    setSaving(true);
    setConflictMsg(null);
    const scheduledAt = new Date(`${date}T${time}`).toISOString();
    const res = await onCreate({
      homeVisitId: visitId,
      closerUserId: closerId && closerId !== "unassigned" ? Number(closerId) : undefined,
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
      <DialogContent>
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
              placeholder="Enter the visit ID from the board"
              className="text-sm"
            />
            <p className="text-[10px] text-muted-foreground">Find this on the Board page or visit detail.</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Time</Label>
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="text-sm" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Assign Closer (optional)</Label>
            <Select value={closerId || "unassigned"} onValueChange={setCloserId}>
              <SelectTrigger className="h-8 text-sm">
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
              placeholder="Optional notes for the closer..."
              className="text-sm"
              rows={3}
            />
          </div>

          {conflictMsg && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-400">
              <AlertTriangle className="inline h-3 w-3 mr-1" />
              {conflictMsg}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving || !homeVisitId}>
            {saving ? "Creating..." : "Create Appointment"}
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
  slots: { id: number; dayOfWeek: number; window: "morning" | "afternoon" | "evening" }[];
  blocks: { id: number; startAt: string; endAt: string; reason: string | null }[];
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

  const toggle = (dayOfWeek: number, window: "morning" | "afternoon" | "evening") => {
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
      return { dayOfWeek: Number(d), window: w as "morning" | "afternoon" | "evening" };
    });
    await onSave(slotArr);
    setSaving(false);
  };

  const handleAddBlock = async () => {
    if (!blockStart || !blockEnd) return;
    setSaving(true);
    await onAddBlock({
      startAt: new Date(blockStart).toISOString(),
      endAt: new Date(blockEnd).toISOString(),
      reason: blockReason || undefined,
    });
    setBlockStart("");
    setBlockEnd("");
    setBlockReason("");
    setSaving(false);
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader className="pb-4 border-b">
          <SheetTitle>My Availability</SheetTitle>
        </SheetHeader>

        <div className="space-y-4 pt-4">
          <div>
            <h3 className="mb-2 text-sm font-semibold">Weekly Defaults</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              Click the windows you're typically available. AM = 8-12, PM = 12-5, EVE = 5-8.
            </p>
            <div className="space-y-1">
              <div className="grid grid-cols-[60px_repeat(3,1fr)] gap-1 text-[10px] font-medium text-muted-foreground">
                <div></div>
                {WINDOWS.map((w) => (
                  <div key={w.key} className="text-center">{w.label}</div>
                ))}
              </div>
              {DAYS.map((day, dow) => (
                <div key={day} className="grid grid-cols-[60px_repeat(3,1fr)] gap-1">
                  <div className="flex items-center text-xs font-medium text-slate-600 dark:text-slate-300">{day}</div>
                  {WINDOWS.map((w) => {
                    const key = `${dow}-${w.key}`;
                    const active = draft.has(key);
                    return (
                      <button
                        key={w.key}
                        onClick={() => toggle(dow, w.key)}
                        className={`h-8 rounded text-[10px] font-medium transition-colors ${
                          active
                            ? w.color + " ring-2 ring-offset-1 ring-emerald-400"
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
            <Button size="sm" className="mt-3" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save Weekly Defaults"}
            </Button>
          </div>

          <div className="border-t pt-4">
            <h3 className="mb-2 text-sm font-semibold">Time Off / Unavailable Blocks</h3>
            {blocks.length > 0 && (
              <div className="mb-3 space-y-1">
                {blocks.map((b) => (
                  <div key={b.id} className="flex items-center justify-between rounded border bg-red-50 p-2 text-xs dark:bg-red-950/20 dark:border-red-900">
                    <div>
                      <div className="font-medium text-red-800 dark:text-red-400">
                        {format(parseISO(b.startAt), "MMM d, h:mm a")} - {format(parseISO(b.endAt), "h:mm a")}
                      </div>
                      {b.reason && <div className="text-red-600 dark:text-red-500">{b.reason}</div>}
                    </div>
                    <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => onRemoveBlock(b.id)}>
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">From</Label>
                  <Input type="datetime-local" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} className="text-sm h-8" />
                </div>
                <div>
                  <Label className="text-xs">To</Label>
                  <Input type="datetime-local" value={blockEnd} onChange={(e) => setBlockEnd(e.target.value)} className="text-sm h-8" />
                </div>
              </div>
              <div>
                <Label className="text-xs">Reason (optional)</Label>
                <Input value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Vacation, sick, personal..." className="text-sm h-8" />
              </div>
              <Button size="sm" variant="outline" onClick={handleAddBlock} disabled={saving || !blockStart || !blockEnd}>
                Add Block
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
