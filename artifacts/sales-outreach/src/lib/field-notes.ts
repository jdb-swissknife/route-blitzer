import { fetchAPI } from "./api";
export interface FieldNoteVisit {
  id: number;
  outcome: string;
  visitedAt: string;
  repName: string | null;
  notes: { id: number; content: string; createdAt: string }[];
  audio: { id: number; url: string; mimeType: string; createdAt: string }[];
}
export const getFieldNotes = (campaignId: number, homeId: number) =>
  fetchAPI<{ homeId: number; visits: FieldNoteVisit[] }>(
    `/field-capture/homes/${homeId}/notes?campaignId=${campaignId}`,
    { cache: "no-store", signal: AbortSignal.timeout(10000) },
  );
export const addFieldNote = (
  campaignId: number,
  visitId: number,
  requestId: string,
  content: string,
  audio?: {
    type: "audio";
    base64: string;
    mimeType: string;
    recordingPurpose: "rep_memo";
    memoConfirmed: true;
  },
) =>
  fetchAPI<{
    requestId: string;
    noteId: number | null;
    mediaId: number | null;
    idempotent: boolean;
  }>(`/field-capture/visits/${visitId}/notes`, {
    method: "POST",
    body: JSON.stringify({
      campaignId,
      requestId,
      ...(content.trim() ? { content: content.trim() } : {}),
      ...(audio ? { audio } : {}),
    }),
    signal: AbortSignal.timeout(30000),
  });
