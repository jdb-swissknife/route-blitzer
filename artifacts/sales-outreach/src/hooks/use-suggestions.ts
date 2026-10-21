import { useEffect, useState, useCallback } from "react";
import { fetchAPI } from "@/lib/api";
import { isRepPreview } from "@/lib/rep-preview";

export type SuggestionStatus = "unread" | "read" | "acted" | "dismissed";
export type SuggestionType =
  | "callback_reminder"
  | "nearby_prospect"
  | "coaching"
  | "debrief"
  | "closer_handoff"
  | "calendar_alert"
  | "calendar_reminder"
  | "stage_reminder"
  | "stage_overdue"
  | "other";

export interface Suggestion {
  id: number;
  type: SuggestionType;
  title: string;
  body: string;
  repName: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  priorityScore: number | null;
  status: SuggestionStatus;
  actionLabel: string | null;
  actionUrl: string | null;
  createdAt: string;
  expiresAt: string | null;
  data: Record<string, unknown> | null;
}

function upsertSuggestion(current: Suggestion[] | undefined, incoming: Suggestion): Suggestion[] {
  const existing = current ?? [];
  const idx = existing.findIndex((s) => s.id === incoming.id);
  if (idx === -1) return [incoming, ...existing].slice(0, 50);
  const next = [...existing];
  next[idx] = { ...next[idx], ...incoming };
  return next;
}

export function useSuggestions() {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchSuggestions = useCallback(async () => {
    try {
      const data = await fetchAPI<Suggestion[]>("/suggestions");
      setSuggestions(data);
    } catch (err) {
      console.warn("Failed to fetch suggestions:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSuggestions();
    const interval = setInterval(fetchSuggestions, 30_000);
    return () => clearInterval(interval);
  }, [fetchSuggestions]);

  return { suggestions, isLoading, refetch: fetchSuggestions };
}

export function useSuggestionStream(onIncoming?: (s: Suggestion) => void) {
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    // Use the scoped polling read in preview, never the manager's SSE stream.
    if (isRepPreview()) return;
    const stream = new EventSource("/api/suggestions/stream");

    stream.onopen = () => setIsConnected(true);
    stream.onerror = () => setIsConnected(false);

    const onSuggestion = (event: Event) => {
      const msg = event as MessageEvent<string>;
      try {
        const suggestion = JSON.parse(msg.data) as Suggestion;
        onIncoming?.(suggestion);
      } catch {
        // Ignore malformed stream payloads
      }
    };

    stream.addEventListener("suggestion", onSuggestion);

    return () => {
      stream.removeEventListener("suggestion", onSuggestion);
      stream.close();
    };
  }, [onIncoming]);
}

export function useUpdateSuggestionStatus(
  onSuccess: () => void,
): (id: number, status: SuggestionStatus) => Promise<void> {
  return useCallback(
    async (id: number, status: SuggestionStatus) => {
      try {
        await fetchAPI<Suggestion>(`/suggestions/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
        onSuccess();
      } catch (err) {
        console.warn("Failed to update suggestion status:", err);
      }
    },
    [onSuccess],
  );
}
