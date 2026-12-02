import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fetchAPI } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format, addDays, startOfWeek } from "date-fns";
import {
  calendarDateKey,
  calendarDateTimeLabel,
  dateFromKey,
  fieldDateTimeLocal,
  fieldDateTimeLocalToIso,
  fieldTodayKey,
  FIELD_CALENDAR_TIMEZONE_LABEL,
  FIELD_CALENDAR_TIMEZONE_NOTICE,
} from "@/lib/calendar-display";

type Callback = {
  visitId: number | null;
  appointmentId: number | null;
  scheduledAt: string;
  /** Provider label for imported rows; null for native rows. Display is always ET. */
  timezone: string | null;
  contactName: string | null;
  locationAddress: string | null;
  notes: string | null;
  status: string;
};
export function CallbackCalendar() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"calendar" | "list">("calendar");
  const [day, setDay] = useState(() => fieldTodayKey());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<number | null>(null);
  const callbacks = useQuery({
    queryKey: ["callbacks"],
    queryFn: () => fetchAPI<Callback[]>("/callbacks"),
  });
  const closers = useQuery({ queryKey: ["closers"], queryFn: api.getClosers });
  // Every row is bucketed on the fixed Field (ET) calendar, never UTC or the
  // browser zone, so a 7pm ET callback stays on its ET day.
  const dateKey = (iso: string) => calendarDateKey(iso);
  const week = startOfWeek(dateFromKey(day));
  const activeRows = (callbacks.data ?? []).filter(
    (row) =>
      ![
        "cancelled",
        "completed",
        "lost",
        "no_show",
        "rescheduled",
        "closed_won",
      ].includes(row.status),
  );
  const rows = activeRows.filter(
    (row) => mode === "list" || dateKey(row.scheduledAt) === day,
  );
  return (
    <section className="space-y-3" aria-label="My callbacks">
      <h2 className="font-semibold">My callbacks</h2>
      <p className="text-xs text-muted-foreground">
        {FIELD_CALENDAR_TIMEZONE_NOTICE}. Only your callbacks. Booking input is
        ET. Reminders go to the setter, not a closer or manager.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={mode === "calendar" ? "default" : "outline"}
          onClick={() => setMode("calendar")}
        >
          Callback calendar
        </Button>
        <Button
          variant={mode === "list" ? "default" : "outline"}
          onClick={() => setMode("list")}
        >
          Callback list
        </Button>
        <Input
          aria-label="Callback date"
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className="w-auto"
        />
      </div>
      {mode === "calendar" && (
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => {
            const key = format(d, "yyyy-MM-dd");
            const count = activeRows.filter(
              (r) => dateKey(r.scheduledAt) === key,
            ).length;
            return (
              <button
                key={key}
                onClick={() => setDay(key)}
                aria-pressed={key === day}
                className="rounded border p-2 text-xs"
              >
                <div>{format(d, "EEE d")}</div>
                <div>{count} callbacks</div>
              </button>
            );
          })}
        </div>
      )}
      {callbacks.isLoading && <p>Loading callbacks…</p>}
      {callbacks.isError && <p role="alert">Callbacks could not be loaded.</p>}
      {error && <p role="alert">{error}</p>}
      {!callbacks.isLoading && !callbacks.isError && rows.length === 0 && (
        <p>No callbacks {mode === "calendar" ? "on this date" : ""}.</p>
      )}
      {rows.map((row) => (
        <article
          key={row.appointmentId ? "a" + row.appointmentId : "v" + row.visitId}
          className="rounded border p-3 space-y-2"
        >
          <div className="font-medium">
            {row.contactName ?? "Contact not captured"}
          </div>
          <time dateTime={row.scheduledAt}>
            {calendarDateTimeLabel(row.scheduledAt)}
          </time>
          <p>{row.locationAddress ?? "Address not captured"}</p>
          <p className="whitespace-pre-wrap text-sm">
            {row.notes ?? "No visit notes"}
          </p>
          <details>
            <summary>Convert to booked appointment</summary>
            <form
              className="space-y-2 mt-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                let scheduledAt: string;
                try {
                  scheduledAt = fieldDateTimeLocalToIso(
                    String(data.get("scheduledAt")),
                  );
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Choose a valid time.",
                  );
                  return;
                }
                setSaving(row.visitId ?? row.appointmentId);
                setError("");
                try {
                  await fetchAPI(
                    row.visitId
                      ? "/callbacks/" + row.visitId + "/book"
                      : "/callbacks/appointment/" + row.appointmentId + "/book",
                    {
                      method: "POST",
                      body: JSON.stringify({
                        closerUserId: Number(data.get("closerUserId")),
                        scheduledAt,
                      }),
                    },
                  );
                  await queryClient.invalidateQueries({
                    queryKey: ["callbacks"],
                  });
                  await queryClient.invalidateQueries({
                    queryKey: ["appointments"],
                  });
                } catch {
                  setError(
                    "Booking failed. Your callback is preserved; retry the same booking.",
                  );
                } finally {
                  setSaving(null);
                }
              }}
            >
              <label className="block text-sm">
                Booked time ({FIELD_CALENDAR_TIMEZONE_LABEL})
                <Input
                  name="scheduledAt"
                  type="datetime-local"
                  required
                  defaultValue={fieldDateTimeLocal(row.scheduledAt)}
                />
              </label>
              <label className="block text-sm">
                Assigned closer
                <select
                  aria-label="Assigned closer"
                  name="closerUserId"
                  required
                  className="block rounded border p-2 bg-background"
                >
                  <option value="">Choose a real closer</option>
                  {closers.data?.closers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                      {c.id === closers.data.currentUserId
                        ? " · Self-gen (100%, no split)"
                        : ""}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs">
                Original setter credit is preserved. Booking never changes
                RepCard contact status.
              </p>
              <Button disabled={saving !== null || closers.isError}>
                {saving === (row.visitId ?? row.appointmentId)
                  ? "Booking…"
                  : "Book appointment"}
              </Button>
            </form>
          </details>
        </article>
      ))}
    </section>
  );
}
