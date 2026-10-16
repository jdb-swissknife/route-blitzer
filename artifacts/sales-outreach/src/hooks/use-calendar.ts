import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/use-session';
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
  const enabled = params?.enabled ?? true;
  const {session}=useSession();
  const requestParams = params ? { ...params, enabled: undefined } : undefined;
  const query = useQuery({queryKey:['calendar-appointments',session?.userId,requestParams],queryFn:()=>api.getAppointments(requestParams),enabled:enabled&&!!session,
    refetchInterval:30_000,refetchOnWindowFocus:true,staleTime:15_000});
  return { appointments:query.data ?? [], isLoading:!enabled || query.isLoading, isError:query.isError, refetch:query.refetch };
}

export function useAppointmentAttention(campaignId?: number, scope: 'mine' | 'team' = 'mine', enabled = true) {
  const {session}=useSession();
  return useQuery({queryKey:['appointment-attention',session?.userId,campaignId ?? null,scope],queryFn:()=>api.getAppointmentAttentionCount({campaignId,scope}),
    enabled:enabled&&!!session,refetchInterval:30_000,refetchOnWindowFocus:true,staleTime:15_000});
}
export function appointmentAttentionBadge(data: {overdue:number;late:number;dueSoon:number;unassigned:number} | undefined, manager: boolean) {
  if (!data) return '';
  return [data.overdue ? `${data.overdue} overdue` : '',data.late ? `${data.late} late` : '',manager && data.unassigned ? `${data.unassigned} to assign` : '',
    data.dueSoon ? `${data.dueSoon} starting soon` : ''].filter(Boolean).join(' · ');
}

export function useCreateAppointment(onDone: () => void) {
  const queryClient = useQueryClient();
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
        void queryClient.invalidateQueries({queryKey:['calendar-appointments']});
        void queryClient.invalidateQueries({queryKey:['appointment-attention']});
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
  const queryClient = useQueryClient();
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
        void queryClient.invalidateQueries({queryKey:['calendar-appointments']});
        void queryClient.invalidateQueries({queryKey:['appointment-attention']});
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
  const queryClient = useQueryClient();
  return useCallback(
    async (id: number): Promise<boolean> => {
      try {
        await api.cancelAppointment(id);
        void queryClient.invalidateQueries({queryKey:['calendar-appointments']});
        void queryClient.invalidateQueries({queryKey:['appointment-attention']});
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
