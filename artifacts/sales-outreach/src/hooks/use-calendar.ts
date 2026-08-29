import { useCallback, useEffect, useState } from "react";
import {
  api,
  type Appointment,
  type AppointmentConflict,
  type AvailabilitySlot,
  type AvailabilityWindow,
  type UnavailabilityBlock,
} from "@/lib/api";

// --- Appointments -----------------------------------------------------------

export function useAppointments(params?: {
  closerUserId?: number;
  status?: Appointment["status"];
  from?: string;
  to?: string;
  scope?: "mine" | "team";
  campaignId?: number;
  enabled?: boolean;
}) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const key = JSON.stringify(params ?? {});
  const enabled = params?.enabled ?? true;
  const requestParams = params ? { ...params, enabled: undefined } : undefined;

  const refetch = useCallback(async () => {
    if (!enabled) {
      setAppointments([]);
      setIsLoading(true);
      return;
    }
    try {
      const data = await api.getAppointments(requestParams);
      setAppointments(data);
    } catch (err) {
      console.warn("Failed to fetch appointments:", err);
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { appointments, isLoading, refetch };
}

export function useCreateAppointment(onDone: () => void) {
  return useCallback(
    async (data: {
      homeVisitId: number;
      closerUserId?: number;
      scheduledAt: string;
      durationMinutes?: number;
      notes?: string;
    }): Promise<{ appointment: Appointment; conflict: AppointmentConflict | null } | null> => {
      try {
        const res = await api.createAppointment(data);
        onDone();
        return res;
      } catch (err) {
        console.warn("Failed to create appointment:", err);
        return null;
      }
    },
    [onDone],
  );
}

export function useUpdateAppointment(onDone: () => void) {
  return useCallback(
    async (
      id: number,
      data: {
        closerUserId?: number | null;
        scheduledAt?: string;
        durationMinutes?: number;
        status?: Appointment["status"];
        notes?: string | null;
        outcomeNotes?: string | null;
        dealValueCents?: number;
        rescheduleTo?: string;
      },
    ): Promise<{
      appointment: Appointment;
      conflict: AppointmentConflict | null;
      rescheduledTo?: { id: number; scheduledAt: string } | null;
    } | null> => {
      try {
        const res = await api.updateAppointment(id, data);
        onDone();
        return res;
      } catch (err) {
        console.warn("Failed to update appointment:", err);
        return null;
      }
    },
    [onDone],
  );
}

export function useCancelAppointment(onDone: () => void) {
  return useCallback(
    async (id: number): Promise<boolean> => {
      try {
        await api.cancelAppointment(id);
        onDone();
        return true;
      } catch (err) {
        console.warn("Failed to cancel appointment:", err);
        return false;
      }
    },
    [onDone],
  );
}

// --- Availability (weekly defaults) -----------------------------------------

export function useAvailability(userId?: number) {
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refetch = useCallback(async () => {
    try {
      const data = await api.getAvailability(userId);
      setSlots(data);
    } catch (err) {
      console.warn("Failed to fetch availability:", err);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { slots, isLoading, refetch };
}

export function useSaveAvailability(onDone: () => void) {
  return useCallback(
    async (slots: { dayOfWeek: number; window: AvailabilityWindow }[]): Promise<boolean> => {
      try {
        await api.updateAvailability(slots);
        onDone();
        return true;
      } catch (err) {
        console.warn("Failed to save availability:", err);
        return false;
      }
    },
    [onDone],
  );
}

// --- Unavailability (specific blocks) ---------------------------------------

export function useUnavailability(userId?: number) {
  const [blocks, setBlocks] = useState<UnavailabilityBlock[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refetch = useCallback(async () => {
    try {
      const data = await api.getUnavailability(userId);
      setBlocks(data);
    } catch (err) {
      console.warn("Failed to fetch unavailability blocks:", err);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { blocks, isLoading, refetch };
}

export function useAddUnavailability(onDone: () => void) {
  return useCallback(
    async (data: { startAt: string; endAt: string; reason?: string }): Promise<boolean> => {
      try {
        await api.addUnavailability(data);
        onDone();
        return true;
      } catch (err) {
        console.warn("Failed to add unavailability block:", err);
        return false;
      }
    },
    [onDone],
  );
}

export function useRemoveUnavailability(onDone: () => void) {
  return useCallback(
    async (id: number): Promise<boolean> => {
      try {
        await api.removeUnavailability(id);
        onDone();
        return true;
      } catch (err) {
        console.warn("Failed to remove unavailability block:", err);
        return false;
      }
    },
    [onDone],
  );
}
