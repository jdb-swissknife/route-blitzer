import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchAPI } from "@/lib/api";
import {
  addFieldNote,
  getFieldNotes,
  type FieldNoteVisit,
} from "@/lib/field-notes";
import { useSession } from "@/lib/use-session";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ConversationRecorder, type PendingConversation } from "./visit-form";
import { SavedVisitPhotos } from "./visit-photos";
const outcomeLabel = (s: string) =>
  s === "not_home"
    ? "Not Home"
    : s === "not_interested"
      ? "Not Interested"
      : s === "book"
        ? "Booked"
        : s === "callback"
          ? "Callback"
          : s.replaceAll("_", " ");
export function FieldHomeNotes({
  campaignId,
  homeId,
  visitId,
  onBlocked,
  onDirty,
  registerDiscard,
}: {
  campaignId: number;
  homeId: number;
  visitId?: number;
  onBlocked: (v: boolean) => void;
  onDirty: (v: boolean) => void;
  registerDiscard: (f: (() => void) | null) => void;
}) {
  const history = useQuery({
    queryKey: ["field-home-notes", campaignId, homeId],
    queryFn: () => getFieldNotes(campaignId, homeId),
    refetchOnWindowFocus: false,
  });
  const [target, setTarget] = useState(visitId);
  useEffect(() => {
    if (!target && history.data?.visits[0])
      setTarget(history.data.visits[0].id);
  }, [history.data, target]);
  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-600">
        Observations for the next visit · shared only with authorized campaign
        teammates. No outcome changes and no new visit.
      </p>
      {history.isLoading ? (
        <p role="status">Loading home history…</p>
      ) : history.isError ? (
        <div>
          <p role="alert">
            Home notes could not be verified. Reconnect and try again.
          </p>
          <Button onClick={() => void history.refetch()}>
            Retry home history
          </Button>
        </div>
      ) : target && history.data?.visits.some((v) => v.id === target) ? (
        <MemoForm
          key={target}
          campaignId={campaignId}
          homeId={homeId}
          visit={history.data.visits.find((v) => v.id === target)!}
          onBlocked={onBlocked}
          onDirty={onDirty}
          registerDiscard={registerDiscard}
          onSaved={() => history.refetch()}
        />
      ) : (
        <p role="status">No saved field visit is available for a note.</p>
      )}
      {history.data?.visits.map((v) => (
        <section
          key={v.id}
          aria-label={`History for visit ${v.id}`}
          className="rounded border p-2 text-sm"
        >
          <strong>
            {outcomeLabel(v.outcome)} · {v.repName}
          </strong>
          <small className="ml-2">
            {new Date(v.visitedAt).toLocaleString()}
          </small>
          {v.notes.map((n) => (
            <p
              key={n.id}
              data-field-note-id={n.id}
              className="my-2 whitespace-pre-wrap"
            >
              {n.content}
            </p>
          ))}
          {v.audio.map((a) => (
            <audio
              key={a.id}
              controls
              preload="none"
              src={a.url}
              aria-label="Rep observation voice note"
              className="my-2 max-w-full"
            />
          ))}
          {v.id !== target && <SavedVisitPhotos visitId={v.id} />}
        </section>
      ))}
    </div>
  );
}
function MemoForm({
  campaignId,
  homeId,
  visit,
  onBlocked,
  onDirty,
  onSaved,
  registerDiscard,
}: {
  campaignId: number;
  homeId: number;
  visit: FieldNoteVisit;
  onBlocked: (v: boolean) => void;
  onDirty: (v: boolean) => void;
  onSaved: () => unknown;
  registerDiscard: (f: (() => void) | null) => void;
}) {
  const { session } = useSession();
  const key = `pulsia-field-note:${session?.userId}:${campaignId}:${visit.id}`;
  const recovered = useRef<{
    content?: string;
    requestId?: string;
    pendingAudio?: boolean;
  } | null>(null);
  const initial = useRef(false);
  if (!initial.current) {
    initial.current = true;
    try {
      recovered.current = JSON.parse(localStorage.getItem(key) || "null");
    } catch {}
  }
  const [content, setContent] = useState(
    typeof recovered.current?.content === "string"
      ? recovered.current.content
      : "",
  );
  const request = useRef(recovered.current?.requestId || crypto.randomUUID());
  const [clip, setClip] = useState<PendingConversation | null>(null),
    [recording, setRecording] = useState(false),
    [saving, setSaving] = useState(false),
    [notice, setNotice] = useState(
      recovered.current?.pendingAudio
        ? "Checking the previous voice-note save; unsaved audio does not survive a reload."
        : "",
    );
  const guard = useRef(false),
    payload = useRef<Parameters<typeof addFieldNote>[4] | undefined>(undefined),
    pendingAudio = useRef(!!recovered.current?.pendingAudio);
  const [photoBlocked, setPhotoBlocked] = useState(false), [photoDirty, setPhotoDirty] = useState(false);
  const blocked = recording || saving || photoBlocked;
  const dirty = !!content.trim() || !!clip || recording || photoDirty;
  useEffect(() => {
    registerDiscard(() => {
      try {
        localStorage.removeItem(key);
      } catch {}
    });
    return () => registerDiscard(null);
  }, [key, registerDiscard]);
  useEffect(() => {
    onBlocked(blocked);
    return () => onBlocked(false);
  }, [blocked, onBlocked]);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  useEffect(() => {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          content,
          requestId: request.current,
          pendingAudio: pendingAudio.current,
        }),
      );
    } catch {
      setNotice(
        "Text recovery unavailable. Keep this page open until the note saves.",
      );
    }
  }, [content, clip, saving, key]);
  useEffect(() => {
    if (!clip && !recording) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [clip, recording]);
  function complete() {
    request.current = crypto.randomUUID();
    pendingAudio.current = false;
    payload.current = undefined;
    setContent("");
    setClip(null);
    setNotice("Note saved to this visit.");
    try {
      localStorage.removeItem(key);
    } catch {}
    void onSaved();
  }
  useEffect(() => {
    if (!recovered.current?.pendingAudio) return;
    let alive = true;
    const oldContent = content;
    setSaving(true);
    void fetchAPI<{ noteId: number | null; mediaId: number | null }>(
      `/field-capture/visits/${visit.id}/notes/${request.current}?campaignId=${campaignId}`,
      { signal: AbortSignal.timeout(10000) },
    )
      .then(async (receipt) => {
        const read = await getFieldNotes(campaignId, homeId),
          v = read.visits.find((v) => v.id === visit.id);
        if (
          !v ||
          !receipt.mediaId ||
          !v.audio.some((a) => a.id === receipt.mediaId) ||
          (receipt.noteId &&
            !v.notes.some(
              (n) => n.id === receipt.noteId && n.content === oldContent.trim(),
            ))
        )
          throw new Error("Previous note could not be verified.");
        if (alive) complete();
      })
      .catch((error) => {
        if (alive)
          setNotice(
            String(error).startsWith("Error: 404:")
              ? "Text is recovered. The voice note was not recovered; record your own observation again before saving."
              : "Previous save could not be verified. Reconnect and review home history before retrying.",
          );
      })
      .finally(() => {
        if (alive) setSaving(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  async function save() {
    if (guard.current || recording || photoBlocked || (!content.trim() && !clip)) return;
    guard.current = true;
    onBlocked(true);
    setSaving(true);
    setNotice("");
    try {
      if (pendingAudio.current && !clip && !payload.current)
        throw new Error(
          "The unsaved voice note did not survive reload. Record it again, or explicitly discard this unfinished note.",
        );
      if (clip && !payload.current) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(new Error("Could not read the voice note."));
          r.readAsDataURL(clip.blob);
        });
        payload.current = {
          type: "audio",
          base64,
          mimeType: clip.mimeType,
          recordingPurpose: "rep_memo",
          memoConfirmed: true,
        };
      }
      pendingAudio.current = !!payload.current;
      try {
        localStorage.setItem(
          key,
          JSON.stringify({
            content,
            requestId: request.current,
            pendingAudio: pendingAudio.current,
          }),
        );
      } catch {}
      const saved = await addFieldNote(
        campaignId,
        visit.id,
        request.current,
        content,
        payload.current,
      );
      const read = await getFieldNotes(campaignId, homeId),
        v = read.visits.find((v) => v.id === visit.id);
      if (
        !v ||
        (saved.noteId &&
          !v.notes.some(
            (n) => n.id === saved.noteId && n.content === content.trim(),
          )) ||
        (saved.mediaId && !v.audio.some((a) => a.id === saved.mediaId))
      )
        throw new Error("Save has not been verified yet. Retry safely.");
      complete();
    } catch (error) {
      setNotice(
        `Note not confirmed saved. Your text and recording are kept here. ${error instanceof Error ? error.message : ""}`,
      );
    } finally {
      guard.current = false;
      setSaving(false);
    }
  }
  return (
    <div className="space-y-3" aria-label="Add note to saved visit">
      <p className="text-sm font-medium">
        Add note · {outcomeLabel(visit.outcome)} saved
      </p>
      <Textarea
        aria-label="Note for next visit"
        placeholder="Helpful home or yard observation for the next rep…"
        maxLength={4000}
        value={content}
        disabled={saving || !!payload.current}
        onChange={(e) => setContent(e.target.value)}
      />
      <SavedVisitPhotos visitId={visit.id} editable disabled={saving || recording} onBlocked={setPhotoBlocked} onDirty={setPhotoDirty} />
      <p className="text-xs text-slate-600">
        Record only your own spoken observations—not a homeowner conversation.
        Up to 5 minutes. Stop recording before saving or closing; keep this page
        open until audio saves.
      </p>
      <fieldset disabled={saving || photoBlocked || !!payload.current}>
        <ConversationRecorder
          key={request.current}
          memo
          consentConfirmed
          onReady={setClip}
          onRecordingChange={(active) => {
            if (active) onBlocked(true);
            setRecording(active);
          }}
        />
      </fieldset>
      <Button
        onClick={() => void save()}
        disabled={blocked || (!content.trim() && !clip)}
      >
        {saving ? "Saving note…" : "Save note"}
      </Button>
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <details>
        <summary className="text-xs text-slate-500">More</summary>
        <Button
          variant="ghost"
          size="sm"
          disabled={blocked}
          onClick={() => {
            request.current = crypto.randomUUID();
            pendingAudio.current = false;
            payload.current = undefined;
            setContent("");
            setClip(null);
            setNotice(
              "Unfinished note discarded. Saved visits and notes were not changed.",
            );
            try {
              localStorage.removeItem(key);
            } catch {}
          }}
        >
          Discard unfinished note
        </Button>
      </details>
    </div>
  );
}
