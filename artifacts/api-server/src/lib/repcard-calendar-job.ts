import { RepCardPoller, type PollProtocol } from "./repcard-polling";
import {
  PostgresCalendarPollStore,
  type FieldIdentity,
} from "./repcard-poll-store";
function positiveInteger(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
}
/**
 * Activation seam, deliberately NOT auto-started: this checkout contains no
 * RepCard intake credential/user mapping implementation or verified API protocol.
 * Bind these three existing mechanisms only after authorized GET verification.
 * Outbound RepCard writes and callback webhooks are intentionally absent.
 */
export function createRepCardAppointmentPolling(adapters: {
  readApiKey: () => Promise<string>;
  resolveUser: (identity: {
    id: number;
    email?: string | null;
  }) => Promise<FieldIdentity | null>;
  mapStatus: (value: unknown) => string;
  protocol: PollProtocol;
}) {
  const env = process.env;
  return new RepCardPoller({
    readApiKey: adapters.readApiKey,
    protocol: adapters.protocol,
    store: new PostgresCalendarPollStore({
      resolveUser: adapters.resolveUser,
      mapStatus: adapters.mapStatus,
      missingAfter: positiveInteger(
        env.FIELD_REPCARD_MISSING_AFTER,
        3,
        1,
        1000,
      ),
    }),
    cadenceMs: positiveInteger(
      env.FIELD_REPCARD_POLL_CADENCE_MS,
      60000,
      60000,
      86400000,
    ),
    maxRequestsPerCycle: positiveInteger(
      env.FIELD_REPCARD_MAX_REQUESTS_PER_CYCLE,
      10,
      1,
      50,
    ),
    fullRescanEvery: positiveInteger(
      env.FIELD_REPCARD_FULL_RESCAN_EVERY,
      24,
      1,
      1000,
    ),
  });
}
