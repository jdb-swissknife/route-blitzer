import { createHash } from "node:crypto";
import { z } from "zod/v4";
import type { CalendarKind } from "./callback-policy";
export const REPCARD_APPOINTMENTS_URL =
  "https://app.repcard.com/api/appointments";
export const DEFAULT_CALENDARS: Readonly<Record<number, CalendarKind>> =
  Object.freeze({ 38593: "callback", 37398: "appointment" });
const Identity = z
  .object({
    id: z.number().int().positive(),
    email: z.string().nullable().optional(),
  })
  .passthrough();
const Payload = z
  .object({
    id: z.number().int().positive(),
    calendarId: z.number().int().positive(),
    startAt: z.string(),
    endAt: z.string().nullable().optional(),
    startAtTimezone: z.string().nullable().optional(),
    endAtTimezone: z.string().nullable().optional(),
    setter: Identity.nullable().optional(),
    closer: Identity.nullable().optional(),
    userId: z.number().int().positive().nullable().optional(),
    closerId: z.number().int().positive().nullable().optional(),
    durationTime: z.number().positive().nullable().optional(),
    createdAt: z.string().nullable().optional(),
    updatedAt: z.string().nullable().optional(),
    status: z.unknown().optional(),
    outcome: z.unknown().optional(),
  })
  .passthrough();
export function utcWallClock(value: string): string {
  // RepCard's wall-clock strings are UTC irrespective of the timezone label.
  if (!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,3})?Z?$/.test(value))
    throw new Error("Invalid RepCard UTC timestamp");
  const text = value.replace(" ", "T").replace(/Z$/, "");
  const date = new Date(text + "Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 19) !== text.slice(0, 19)
  )
    throw new Error("Invalid RepCard UTC timestamp");
  return date.toISOString();
}
export type ImportedAppointment = ReturnType<
  typeof normalizeRepCardAppointment
>;
export function normalizeRepCardAppointment(
  input: unknown,
  calendars = DEFAULT_CALENDARS,
) {
  const p = Payload.parse(input);
  const startAt = utcWallClock(p.startAt),
    endAt = p.endAt ? utcWallClock(p.endAt) : null;
  if (endAt && endAt <= startAt) throw new Error("RepCard end before start");
  const timezone = p.startAtTimezone ?? "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    throw new Error("Invalid timezone label");
  }
  return {
    id: p.id,
    calendarId: p.calendarId,
    kind: calendars[p.calendarId] ?? ("unmapped" as CalendarKind),
    startAt,
    endAt,
    timezone,
    setter: p.setter ?? (p.userId ? { id: p.userId } : null),
    closer: p.closer ?? (p.closerId ? { id: p.closerId } : null),
    durationMinutes:
      p.durationTime ??
      (endAt ? (Date.parse(endAt) - Date.parse(startAt)) / 60000 : 90),
    // Values are retained, not guessed into lifecycle or contact status.
    status: p.status ?? null,
    outcome: p.outcome ?? null,
    updatedAt: p.updatedAt
      ? utcWallClock(p.updatedAt)
      : p.createdAt
        ? utcWallClock(p.createdAt)
        : null,
    payload: p,
  };
}
export interface PollState {
  /** Durable unfinished scan; cursor/absence only commit after its final page. */
  pending?: {
    page: number;
    full: boolean;
    covering: boolean;
    rows: ImportedAppointment[];
  };
  cursor: string | null;
  cyclesSinceFull: number;
  nextAt: number;
  failures: number;
  authErrors: number;
  stopped: boolean;
}
export const initialPollState = (): PollState => ({
  cursor: null,
  cyclesSinceFull: 0,
  nextAt: 0,
  failures: 0,
  authErrors: 0,
  stopped: false,
});
export interface PollStore {
  exclusive<T>(fn: () => Promise<T>): Promise<T | null>;
  load(): Promise<PollState>;
  save(state: PollState): Promise<void>;
  /** Atomic rows + checkpoint. covering=true means complete, successful ALL-row rescan. */
  commit(
    rows: ImportedAppointment[],
    state: PollState,
    covering: boolean,
  ): Promise<void>;
}
export interface PollProtocol {
  /** Must be based on empirical provider checks, not a successful HTTP status. */
  verified: boolean;
  buildParams(input: {
    page: number;
    cursor: string | null;
    full: boolean;
  }): Record<string, string>;
  decode(json: unknown): {
    rows: unknown[];
    nextPage: number | null;
    complete: boolean;
    covering: boolean;
  };
}
type PollOptions = {
  store: PollStore;
  protocol: PollProtocol;
  readApiKey: () => Promise<string>;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  cadenceMs?: number;
  maxRequestsPerCycle?: number;
  fullRescanEvery?: number;
  calendars?: Readonly<Record<number, CalendarKind>>;
};
export class RepCardPoller {
  constructor(private options: PollOptions) {}
  async cycle(now = Date.now()) {
    const o = this.options;
    if (!o.protocol.verified) return { status: "blocked_protocol" };
    return o.store.exclusive(async () => {
      const state = await o.store.load();
      const checkpoint = {
        cursor: state.cursor,
        cyclesSinceFull: state.cyclesSinceFull,
        pending: state.pending,
      };
      if (state.stopped || now < state.nextAt)
        return { status: state.stopped ? "stopped" : "not_due" };
      const cadence = Math.max(60000, o.cadenceMs ?? 60000),
        cap = Math.max(
          1,
          Math.min(50, Math.floor(o.maxRequestsPerCycle ?? 10)),
        );
      const full =
        state.pending?.full ??
        (!state.cursor ||
          state.cyclesSinceFull >= Math.max(1, o.fullRescanEvery ?? 24) - 1);
      let page = state.pending?.page ?? 1,
        complete = false,
        covering = state.pending?.covering ?? true,
        requests = 0;
      const seenPages = new Set<number>();
      const rows = new Map<number, ImportedAppointment>(
        (state.pending?.rows ?? []).map((r) => [r.id, r]),
      );
      try {
        const key = await o.readApiKey();
        if (!key || /\s/.test(key)) throw new Error("credential_unavailable");
        while (requests < cap) {
          if (seenPages.has(page)) throw new Error("pagination_cycle");
          seenPages.add(page);
          const url = new URL(REPCARD_APPOINTMENTS_URL);
          url.search = new URLSearchParams(
            o.protocol.buildParams({ page, cursor: state.cursor, full }),
          ).toString();
          requests++;
          const response = await (o.fetch ?? fetch)(url.toString(), {
            method: "GET",
            headers: { "x-api-key": key, accept: "application/json" },
            redirect: "error",
            signal: AbortSignal.timeout(20000),
          });
          if (!response.ok) {
            state.failures++;
            state.authErrors =
              response.status === 401 || response.status === 403
                ? state.authErrors + 1
                : 0;
            state.stopped = state.authErrors >= 3;
            const retry = response.headers.get("Retry-After");
            const retryMs = retry
              ? /^\d+$/.test(retry)
                ? Number(retry) * 1000
                : Math.max(0, Date.parse(retry) - now)
              : 0;
            state.nextAt =
              now +
              Math.max(
                cadence,
                Math.min(3600000, 60000 * 2 ** Math.min(state.failures - 1, 6)),
                Number.isFinite(retryMs) ? retryMs : 0,
              );
            await o.store.save(state);
            return {
              status: "http_error",
              httpStatus: response.status,
              requests,
            };
          }
          const decoded = o.protocol.decode(await response.json());
          if (
            !Array.isArray(decoded.rows) ||
            !Number.isSafeInteger(decoded.nextPage ?? 1)
          )
            throw new Error("invalid_page");
          for (const payload of decoded.rows) {
            const row = normalizeRepCardAppointment(
              payload,
              o.calendars ?? DEFAULT_CALENDARS,
            );
            const prior = rows.get(row.id);
            if (
              !prior ||
              !prior.updatedAt ||
              (!!row.updatedAt && row.updatedAt >= prior.updatedAt)
            )
              rows.set(row.id, row);
          }
          covering = covering && decoded.covering;
          if (decoded.complete && decoded.nextPage === null) {
            complete = true;
            break;
          }
          if (decoded.nextPage === null || decoded.nextPage <= page)
            throw new Error("incomplete_page");
          page = decoded.nextPage;
        }
        if (!complete) {
          state.pending = { page, full, covering, rows: [...rows.values()] };
          state.nextAt = now + cadence;
          await o.store.save(state);
          return { status: "request_cap", requests };
        }
        for (const row of rows.values())
          if (row.updatedAt && (!state.cursor || row.updatedAt > state.cursor))
            state.cursor = row.updatedAt;
        state.cyclesSinceFull =
          full && covering ? 0 : state.cyclesSinceFull + 1;
        state.nextAt = now + cadence;
        state.failures = 0;
        state.authErrors = 0;
        delete state.pending;
        await o.store.commit([...rows.values()], state, full && covering);
        return {
          status: "ok",
          requests,
          rows: rows.size,
          covering: full && covering,
          unmappedCalendarIds: [
            ...new Set(
              [...rows.values()]
                .filter((r) => r.kind === "unmapped")
                .map((r) => r.calendarId),
            ),
          ],
        };
      } catch {
        // Never persist exception messages, response bodies, URLs, headers or secrets.
        Object.assign(state, checkpoint);
        state.failures++;
        state.nextAt =
          now +
          Math.max(
            cadence,
            Math.min(3600000, 60000 * 2 ** Math.min(state.failures - 1, 6)),
          );
        await o.store.save(state);
        return { status: "cycle_error", requests };
      }
    });
  }
}

export function fingerprint(value: unknown): string {
  const stable = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(stable)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, x]) => [k, stable(x)]),
          )
        : v;
  return createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex");
}
