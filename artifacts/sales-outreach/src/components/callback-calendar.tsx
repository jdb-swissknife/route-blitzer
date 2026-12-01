import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, fetchAPI } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format, addDays, startOfWeek } from "date-fns";
import { calendarDateKey } from "@/lib/calendar-display";

type Callback = {
  visitId: number | null;
  appointmentId: number | null;
  scheduledAt: string;
  timezone: string;
  contactName: string | null;
  locationAddress: string | null;
  notes: string | null;
  status: string;
};
export function CallbackCalendar() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"calendar" | "list">("calendar");
  const [day, setDay] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<number | null>(null);
  const callbacks = useQuery({
    queryKey: ["callbacks"],
    queryFn: () => fetchAPI<Callback[]>("/callbacks"),
  });
  const closers = useQuery({ queryKey: ["closers"], queryFn: api.getClosers });
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dateKey = (iso: string, zone = timezone) => calendarDateKey(iso, zone);
  const week = startOfWeek(new Date(day + "T12:00:00"));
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
    (row) => mode === "list" || dateKey(row.scheduledAt, row.timezone) === day,
  );
  return (
    <section className="space-y-3" aria-label="My callbacks">
      <h2 className="font-semibold">My callbacks</h2>
      <p className="text-xs text-muted-foreground">
        Only your callbacks. Times and dates use each row's labeled timezone.
        Booking input uses {timezone}. Reminders go to the setter, not a closer
        or manager.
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
              (r) => dateKey(r.scheduledAt, r.timezone) === key,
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
            {new Date(row.scheduledAt).toLocaleString(undefined, {
              timeZone: row.timezone,
              timeZoneName: "short",
            })}{" "}
            · {row.timezone}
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
                        scheduledAt: new Date(
                          String(data.get("scheduledAt")),
                        ).toISOString(),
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
                Booked time ({timezone})
                <Input
                  name="scheduledAt"
                  type="datetime-local"
                  required
                  defaultValue={format(
                    new Date(row.scheduledAt),
                    "yyyy-MM-dd'T'HH:mm",
                  )}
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
