import { useCallback, useEffect, useState } from "react";
import {
  api,
  type Job,
  type JobDetail,
  type JobStageDetail,
  type JobStageStatus,
  type InstallationOutcome,
} from "@/lib/api";

// --- Jobs list ---

export function useJobs(params?: {
  status?: "open" | "completed" | "all";
  stage?: "site_survey" | "installation";
  closerUserId?: number;
  campaignId?: number;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const key = JSON.stringify(params ?? {});

  const refetch = useCallback(async () => {
    try {
      const data = await api.getJobs(params);
      setJobs(data.jobs);
    } catch (err) {
      console.warn("Failed to fetch jobs:", err);
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { jobs, isLoading, refetch };
}

// --- Single job detail ---

export function useJob(appointmentId: number | null) {
  const [appointment, setAppointment] = useState<JobDetail | null>(null);
  const [stages, setStages] = useState<JobStageDetail[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const refetch = useCallback(async () => {
    if (appointmentId == null) {
      setAppointment(null);
      setStages([]);
      return;
    }
    setIsLoading(true);
    try {
      const data = await api.getJob(appointmentId);
      setAppointment(data.appointment);
      setStages(data.stages);
    } catch (err) {
      console.warn("Failed to fetch job:", err);
      setAppointment(null);
      setStages([]);
    } finally {
      setIsLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { appointment, stages, isLoading, refetch };
}

// --- Update a stage ---

export function useUpdateJobStage(onDone: () => void) {
  return useCallback(
    async (
      id: number,
      data: {
        status?: JobStageStatus;
        scheduledAt?: string;
        notes?: string | null;
        outcome?: InstallationOutcome | null;
      },
    ): Promise<boolean> => {
      try {
        await api.updateJobStage(id, data);
        onDone();
        return true;
      } catch (err) {
        console.warn("Failed to update job stage:", err);
        return false;
      }
    },
    [onDone],
  );
}
