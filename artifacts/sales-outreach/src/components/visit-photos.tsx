import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ImagePlus } from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";

export type PendingPhoto = { id: string; base64: string; filename: string; mimeType: string };

// Re-encode on the device: orient, downsize, and omit camera EXIF/GPS metadata.
async function preparePhoto(file: File): Promise<PendingPhoto> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") throw new Error("Choose a photo, not a document.");
  if (file.size > 25_000_000) throw new Error("Choose a photo smaller than 25 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("This photo format cannot be opened. Choose a JPEG, PNG, or WebP photo."); });
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo preparation is unavailable on this device.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { id: crypto.randomUUID(), base64: canvas.toDataURL("image/jpeg", 0.85), filename: "visit-photo.jpg", mimeType: "image/jpeg" };
  } finally { URL.revokeObjectURL(url); }
}

export async function uploadVisitPhotos(visitId: number, photos: PendingPhoto[]) {
  const saved = [];
  for (const photo of photos) saved.push(await api.uploadMedia(visitId, { type: "photo", base64: photo.base64, filename: photo.filename, mimeType: photo.mimeType }));
  const read = await api.getMedia(visitId);
  if (saved.some(photo => !read.some(item => item.id === photo.id && item.type === "photo" && item.url === photo.url))) throw new Error("Photo save could not be verified. Retry safely.");
}

export function VisitPhotoPicker({ photos, onChange, disabled = false, onPreparing }: {
  photos: PendingPhoto[]; onChange: (photos: PendingPhoto[]) => void; disabled?: boolean; onPreparing?: (value: boolean) => void;
}) {
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false), [error, setError] = useState("");
  const lock = useRef(false);
  async function select(files: File[]) {
    if (lock.current || disabled) return;
    lock.current = true; setPreparing(true); onPreparing?.(true); setError("");
    try {
      if (photos.length + files.length > 10) throw new Error("Add up to 10 photos at a time.");
      const next: PendingPhoto[] = [];
      for (const file of files) next.push(await preparePhoto(file));
      onChange([...photos, ...next]);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not prepare photo."); }
    finally { lock.current = false; setPreparing(false); onPreparing?.(false); }
  }
  return <div className="mt-2 space-y-2" aria-label="Visit photo attachments">
    <input ref={camera} type="file" accept="image/*" capture="environment" aria-label="Take visit photo" className="hidden" disabled={disabled || preparing} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void select(files); }} />
    <input ref={gallery} type="file" accept="image/*" multiple aria-label="Choose visit photos" className="hidden" disabled={disabled || preparing} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void select(files); }} />
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={disabled || preparing} onClick={() => camera.current?.click()}><Camera className="mr-1 h-4 w-4" />Take photo</Button>
      <Button type="button" size="sm" variant="outline" disabled={disabled || preparing} onClick={() => gallery.current?.click()}><ImagePlus className="mr-1 h-4 w-4" />Add photos</Button>
    </div>
    {preparing && <p role="status" className="text-xs">Preparing photos…</p>}
    {photos.length > 0 && <><div className="grid grid-cols-3 gap-2">{photos.map((photo, index) => <div key={photo.id} className="rounded border p-1">
      <img src={photo.base64} alt={`Pending visit photo ${index + 1}`} className="h-20 w-full rounded object-cover" />
      <Button type="button" size="sm" variant="ghost" disabled={disabled || preparing} aria-label={`Remove pending photo ${index + 1}`} onClick={() => onChange(photos.filter(item => item.id !== photo.id))}>Remove</Button>
    </div>)}</div><p className="text-xs text-slate-500">Photos upload when you save. Keep this page open until complete.</p></>}
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
  </div>;
}

export function SavedVisitPhotos({ visitId, editable = false, disabled = false, onBlocked, onDirty }: {
  visitId: number; editable?: boolean; disabled?: boolean; onBlocked?: (value: boolean) => void; onDirty?: (value: boolean) => void;
}) {
  const client = useQueryClient();
  const media = useQuery({ queryKey: ["media", visitId], queryFn: () => api.getMedia(visitId), retry: false });
  const [photos, setPhotos] = useState<PendingPhoto[]>([]), [saving, setSaving] = useState(false), [preparing, setPreparing] = useState(false), [notice, setNotice] = useState("");
  const lock = useRef(false);
  useEffect(() => { onBlocked?.(saving || preparing); return () => onBlocked?.(false); }, [saving, preparing, onBlocked]);
  useEffect(() => { onDirty?.(photos.length > 0); return () => onDirty?.(false); }, [photos.length, onDirty]);
  useEffect(() => {
    if (!photos.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [photos.length]);
  async function save() {
    if (lock.current || disabled || preparing || !photos.length) return;
    lock.current = true; setSaving(true); onBlocked?.(true); setNotice("");
    try {
      await uploadVisitPhotos(visitId, photos);
      await client.invalidateQueries({ queryKey: ["media", visitId] });
      setPhotos([]); setNotice("Photos saved to this visit.");
    } catch (err) { setNotice(`Photos not confirmed saved; they are kept here for retry. ${err instanceof Error ? err.message : ""}`); }
    finally { lock.current = false; setSaving(false); }
  }
  return <section aria-label={`Photos for visit ${visitId}`} className="space-y-2">
    {editable && <><VisitPhotoPicker photos={photos} onChange={setPhotos} disabled={disabled || saving} onPreparing={setPreparing} />
      {photos.length > 0 && <Button type="button" size="sm" disabled={disabled || saving || preparing} onClick={() => void save()}>{saving ? "Saving photos…" : "Save photos"}</Button>}</>}
    {media.isError && <p role="alert" className="text-xs">Photos could not be loaded. <button type="button" className="underline" onClick={() => void media.refetch()}>Retry photos</button></p>}
    <div className="grid grid-cols-3 gap-2">{(media.data ?? []).filter(item => item.type === "photo").map(photo => <a key={photo.id} href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt="Saved visit photo" className="h-24 w-full rounded object-cover" /></a>)}</div>
    {notice && <p role="status" className="text-xs">{notice}</p>}
  </section>;
}
