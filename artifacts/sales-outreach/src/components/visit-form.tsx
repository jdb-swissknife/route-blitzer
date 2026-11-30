import { useState, useRef, useEffect, useId } from "react";
import { wallClockToIso } from "@/lib/appointment-time";
import { ParcelPrefillPanel, type ParcelSelection } from "./parcel-prefill-panel";
import type { ParcelPrefill, ParcelResult, OwnerContactChoice } from "../../../../lib/parcel-prefill";
import { restoreOwnerContactChoice } from "../../../../lib/parcel-owner-draft";
import { normalizeVisitEmail } from "../../../../lib/visit-email";
import { visitDraftKey } from '@/lib/field-draft';
import { VisitPhotoPicker, SavedVisitPhotos, uploadVisitPhotos, type PendingPhoto } from './visit-photos';
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { api, type HomeVisit, type VisitMedia, type VisitProductInterestInput } from "@/lib/api";
import { addFieldNote } from '@/lib/field-notes';
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/lib/use-session";
import {
  CheckCircle2,
  CalendarClock,
  XCircle,
  Home,
  Camera,
  Mic,
  MicOff,
  User,
  Users,
  Crown,
} from "lucide-react";

export const OUTCOMES = [
  { key: "not_home", label: "Not Home", icon: Home, color: "border-slate-500 data-[selected=true]:bg-slate-500" },
  { key: "callback", label: "Callback", icon: CalendarClock, color: "border-amber-500 data-[selected=true]:bg-amber-500" },
  { key: "book", label: "Book", icon: CheckCircle2, color: "border-green-500 data-[selected=true]:bg-green-500" },
  { key: "not_interested", label: "Not Interested", icon: XCircle, color: "border-red-500 data-[selected=true]:bg-red-500" },
];

type VisitSubmission = {
  payload: Record<string, unknown>;
  closerUserId?: number;
  closerChoice: string;
  audioPending: boolean;
  photosPending?: boolean;
  consentConfirmed: boolean;
};

function formatUsPhone(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function normalizePhone(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  return digits;
}

// --- Photo Uploader ---
export function PhotoUploader({ visitId }: { visitId: number }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [photoCategory, setPhotoCategory] = useState("property_context");

  const uploadMutation = useMutation({
    mutationFn: (data: { type: "photo"; base64: string; filename: string; mimeType: string; caption: string }) =>
      api.uploadMedia(visitId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media", visitId] });
      queryClient.invalidateQueries({ queryKey: ["visits"] });
      toast({ title: "Photo saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const handleFile = (file: File) => {
    if (file.size > 12 * 1024 * 1024) {
      toast({ title: "Photo too large (max 12MB)", variant: "destructive" });
      return;
    }
    setUploading(true);
    const reader = new FileReader();
    reader.onload = () => {
      uploadMutation.mutate({
        type: "photo",
        base64: reader.result as string,
        filename: file.name,
        mimeType: file.type,
        caption: photoCategory,
      });
      setUploading(false);
    };
    reader.onerror = () => {
      toast({ title: "Failed to read file", variant: "destructive" });
      setUploading(false);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={uploading || uploadMutation.isPending}
        onClick={() => fileRef.current?.click()}
      >
        <Camera className="mr-1.5 h-4 w-4" />
        {uploading || uploadMutation.isPending ? "Uploading..." : "Take Photo"}
      </Button>
      <select
        value={photoCategory}
        onChange={(event) => setPhotoCategory(event.target.value)}
        className="ml-2 min-h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
        aria-label="Photo category"
      >
        <option value="property_context">Property context</option>
        <option value="roof">Roof</option>
        <option value="tree_shade">Tree / shade</option>
        <option value="meter_panel">Meter / electrical panel</option>
        <option value="other">Other</option>
      </select>
    </div>
  );
}

// --- Voice Note Recorder ---
export function VoiceRecorder({ visitId }: { visitId: number }) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const uploadMutation = useMutation({
    mutationFn: (data: { type: "audio"; base64: string; filename: string; mimeType: string }) =>
      api.uploadMedia(visitId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media", visitId] });
      queryClient.invalidateQueries({ queryKey: ["visits"] });
      toast({ title: "Voice note saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    },
  });

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error("This browser does not support microphone recording");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) =>
        MediaRecorder.isTypeSupported(type),
      ) ?? "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = recorder.mimeType || mimeType || "audio/webm";
        const extension = type.includes("mp4") ? "m4a" : "webm";
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size < 1000) return;
        const reader = new FileReader();
        reader.onload = () => {
          uploadMutation.mutate({
            type: "audio",
            base64: reader.result as string,
            filename: `voice-${Date.now()}.${extension}`,
            mimeType: type,
          });
        };
        reader.readAsDataURL(blob);
      };
      recorder.start();
      mediaRef.current = recorder;
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch (error) {
      toast({
        title: error instanceof Error && error.message.includes("does not support") ? "Microphone unavailable" : "Microphone access denied",
        description: error instanceof Error && error.message.includes("does not support") ? error.message : "Allow microphone access in the browser and try again.",
        variant: "destructive",
      });
    }
  };

  const stopRecording = () => {
    mediaRef.current?.stop();
    mediaRef.current = null;
    setRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      mediaRef.current?.stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Button
      type="button"
      variant={recording ? "destructive" : "outline"}
      size="sm"
      disabled={uploadMutation.isPending}
      onClick={recording ? stopRecording : startRecording}
    >
      {recording ? <MicOff className="mr-1.5 h-4 w-4" /> : <Mic className="mr-1.5 h-4 w-4" />}
      {recording
        ? `Stop (${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")})`
        : uploadMutation.isPending
          ? "Saving..."
          : "Record Conversation"}
    </Button>
  );
}

export type PendingConversation = {
  blob: Blob;
  filename: string;
  mimeType: string;
};

// Records before the visit exists. The parent uploads the buffered audio after
// the visit is created so the rep can capture the conversation during the
// interaction instead of having to remember to record it afterward.
export function ConversationRecorder({
  onReady,
  consentConfirmed,
  onRecordingChange,
  memo=false,
}: {
  onReady: (recording: PendingConversation) => void;
  consentConfirmed: boolean;
  onRecordingChange?: (recording: boolean) => void;
  memo?:boolean;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [ready, setReady] = useState(false);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { toast } = useToast();

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const starting=useRef(false),mounted=useRef(true),consent=useRef(consentConfirmed);consent.current=consentConfirmed;
  const startRecording = async () => {
    if(starting.current||recording||!consent.current)return;
    starting.current=true;onRecordingChange?.(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("This browser does not support microphone recording");
      const stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(!mounted.current||!consent.current){stream.getTracks().forEach(t=>t.stop());onRecordingChange?.(false);return;}
      streamRef.current=stream;
      const mimeType=["audio/webm;codecs=opus","audio/mp4","audio/webm"].find(t=>MediaRecorder.isTypeSupported(t))??'';
      const recorder=new MediaRecorder(stream,mimeType?{mimeType}:undefined);chunksRef.current=[];
      recorder.ondataavailable=e=>{if(e.data.size>0)chunksRef.current.push(e.data);};
      recorder.onstop=()=>{
        stopTracks();if(!mounted.current)return;setRecording(false);onRecordingChange?.(false);
        const type=recorder.mimeType||mimeType||'audio/webm',extension=type.includes('mp4')?'m4a':'webm',blob=new Blob(chunksRef.current,{type});
        if(blob.size<1000){toast({title:'Recording was too short',variant:'destructive'});return;}
        onReady({blob,filename:`${memo?'observation':'conversation'}-${Date.now()}.${extension}`,mimeType:type});setReady(true);
      };
      recorder.start();mediaRef.current=recorder;setRecording(true);setReady(false);setElapsed(0);timerRef.current=setInterval(()=>setElapsed(v=>v+1),1000);
    }catch(error){stopTracks();onRecordingChange?.(false);toast({title:'Microphone unavailable',description:error instanceof Error?error.message:'Allow microphone access and try again.',variant:'destructive'});}
    finally{starting.current=false;}
  };

  const stopRecording = () => {
    mediaRef.current?.stop();
    mediaRef.current = null;
    setRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  useEffect(() => {
    mounted.current=true;
    return () => {
      mounted.current=false;
      if (timerRef.current) clearInterval(timerRef.current);
      mediaRef.current?.stop();
      stopTracks();
    };
  }, []);

  useEffect(() => {
    if (recording && (!consentConfirmed || elapsed >= 300)) stopRecording();
  }, [consentConfirmed, elapsed, recording]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant={recording ? "destructive" : "outline"}
        size="sm"
        disabled={!recording && !consentConfirmed}
        onClick={recording ? stopRecording : startRecording}
      >
        {recording ? <MicOff className="mr-1.5 h-4 w-4" /> : <Mic className="mr-1.5 h-4 w-4" />}
        {recording
          ? `Stop (${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")})`
          : ready
            ? "Record Again"
            : memo?'Record my voice note':"Record Conversation"}
      </Button>
      {ready && <span className="text-xs font-medium text-emerald-700">{memo?'Voice note ready — press Save note':'Ready — will save with this visit'}</span>}
    </div>
  );
}

// --- Media Gallery ---
function MediaPromotionControl({ media }: { media: VisitMedia }) {
  const [sourceKind, setSourceKind] = useState("field_coaching");
  const [targetCorpus, setTargetCorpus] = useState("field_sales");
  const [excerpt, setExcerpt] = useState(media.transcript ?? "");
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const promotion = useMutation({ mutationFn: () => api.promoteKnowledgeCaptureFromMedia(media.id, { sourceKind, targetCorpus, sanitizedTranscript: excerpt || null, consentState: consent ? "confirmed" : null }), onSuccess: () => setMessage("Selected media was queued as a separate Erica draft. The original visit media and coaching report were not changed."), onError: (error) => setMessage(error instanceof Error ? error.message : "Promotion failed") });
  return <details className="rounded-md border border-sky-100 bg-sky-50/50 p-2"><summary className="cursor-pointer text-xs font-medium text-sky-800">Promote selected audio to Erica knowledge draft</summary><div className="mt-2 space-y-2"><p className="text-xs text-slate-600">Promotion creates a separate source record; it does not approve or copy audio to MindVault.</p><div className="grid gap-2 sm:grid-cols-2"><select className="min-h-9 rounded-md border border-slate-200 bg-white px-2 text-xs" value={sourceKind} onChange={(event) => setSourceKind(event.target.value)}>{["field_coaching", "training_explanation", "company_policy", "customer_conversation", "customer_observation", "unknown"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select><input readOnly className="min-h-9 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs" value={targetCorpus} aria-label="Server-managed target corpus" /></div><textarea className="min-h-20 w-full rounded-md border border-slate-200 bg-white p-2 text-xs" value={excerpt} onChange={(event) => setExcerpt(event.target.value)} placeholder="Optional sanitized excerpt — remove customer details and unverified claims." /><label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-emerald-600" />Consent confirmed where customer conversation content is selected.</label><Button size="sm" variant="outline" disabled={promotion.isPending || (sourceKind === "customer_conversation" && !consent)} onClick={() => promotion.mutate()}>{promotion.isPending ? "Queueing…" : "Queue knowledge draft"}</Button>{message && <p className="text-xs text-slate-600">{message}</p>}</div></details>;
}

export function MediaGallery({ visitId }: { visitId: number }) {
  const { session } = useSession();
  const { data: media } = useQuery({
    queryKey: ["media", visitId],
    queryFn: () => api.getMedia(visitId),
    refetchInterval: (query) =>
      query.state.data?.some((item) => item.transcriptionStatus === "processing") ? 3000 : false,
  });

  if (!media || media.length === 0) return null;

  const photos = media.filter((m) => m.type === "photo");
  const audios = media.filter((m) => m.type === "audio");

  return (
    <div className="space-y-2">
      {photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((m: VisitMedia) => (
            <img
              key={m.id}
              src={m.url}
              alt={m.filename}
              className="h-20 w-20 shrink-0 rounded-lg object-cover border border-slate-200"
            />
          ))}
        </div>
      )}
      {audios.length > 0 && (
        <div className="space-y-1">
          {audios.map((m: VisitMedia) => (
            <div key={m.id} className="space-y-2 rounded-lg border border-slate-200 p-2">
              <div className="flex items-center gap-2">
                <audio controls src={m.url} className="h-8 min-w-0 flex-1" />
                {m.transcriptionStatus === "processing" && <span className="shrink-0 text-xs text-amber-600">Analyzing…</span>}
                {m.transcriptionStatus === "done" && <span className="shrink-0 text-xs text-emerald-600">Analyzed</span>}
                {m.transcriptionStatus === "error" && <span className="shrink-0 text-xs text-red-600">Analysis failed</span>}
              </div>
              {m.transcriptionStatus === "error" && m.transcriptionError && (
                <p className="text-xs text-red-600">{m.transcriptionError}</p>
              )}
              {m.transcriptionStatus === "done" && m.aiStructured && (
                <div className="space-y-2 rounded-md bg-emerald-50 p-3 text-xs text-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-emerald-900">Speko coaching report</strong>
                    {typeof m.aiStructured.score === "number" && <span className="font-semibold text-emerald-700">{m.aiStructured.score}/100</span>}
                  </div>
                  {m.aiStructured.summary && <p>{m.aiStructured.summary}</p>}
                  {m.aiStructured.strengths?.length ? <p><strong>Strength:</strong> {m.aiStructured.strengths[0]}</p> : null}
                  {m.aiStructured.improvements?.length ? <p><strong>Coach next:</strong> {m.aiStructured.improvements[0]}</p> : null}
                  {m.aiStructured.nextStep && <p><strong>Next step:</strong> {m.aiStructured.nextStep}</p>}
                  {m.aiStructured.escalation && <p className="text-amber-700"><strong>Leader judgment:</strong> {m.aiStructured.escalation}</p>}
                  {m.transcript && <details><summary className="cursor-pointer font-medium text-emerald-800">View transcript evidence</summary><p className="mt-1 whitespace-pre-wrap">{m.transcript}</p></details>}
                </div>
              )}
              {!session?.pilotMode && <MediaPromotionControl media={m} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// --- Visit Log Form ---
export function VisitLogForm({
  neighborhoodId,
  homeId,
  campaignId,
  onDone,
  initialAddress = "",
  initialLat,
  initialLng,
  sourceLabel,
  initialOutcome,
  readOnly = false,
  fieldCapture = false,
  parcelAccuracy,
  parcelMode = "tap",
  initialParcelResult,
  requireRoofParcel = false,
  onParcelOutlines,
  onNotThisHouse,
  onCancel,
  onDraftDirtyChange,
  onPauseBlockedChange,
  onVisitSaved,
  onVisitCompleted,
  autoSaveQuick=false,
  operationId,
  beforeSave,
}: {
  neighborhoodId: number;
  homeId?: number;
  campaignId?: number;
  onDone: () => void;
  initialAddress?: string;
  initialLat?: number;
  initialLng?: number;
  sourceLabel?: string;
  initialOutcome?: (typeof OUTCOMES)[number]["key"];
  readOnly?: boolean;
  fieldCapture?: boolean;
  parcelAccuracy?: number;
  parcelMode?: "gps" | "tap";
  initialParcelResult?: ParcelResult;
  requireRoofParcel?: boolean;
  onParcelOutlines?: (candidates: ParcelPrefill[]) => void;
  onNotThisHouse?: () => void;
  onCancel?: () => void;
  onDraftDirtyChange?: (dirty:boolean) => void;
  onPauseBlockedChange?: (blocked:boolean) => void;
  onVisitSaved?: (visitId:number,visit?:HomeVisit) => void;
  autoSaveQuick?:boolean;
  operationId?:string;
  beforeSave?:()=>Promise<void>;
  onVisitCompleted?: () => void;
}) {
  const search = useSearch();
  const queryCampaignId = new URLSearchParams(search).get("campaignId");
  const selectedCampaignId = campaignId ?? (queryCampaignId && /^\d+$/.test(queryCampaignId) ? Number(queryCampaignId) : undefined);
  const [outcome, setOutcome] = useState<string | null>(initialOutcome ?? null);
  const [address, setAddress] = useState(initialAddress);
  const [parcelSelection, setParcelSelection] = useState<ParcelSelection | null>(null);
  const [ownerContactChoice, setOwnerContactChoice] = useState<OwnerContactChoice | null>(null);
  const [parcelBlocked, setParcelBlocked] = useState(requireRoofParcel);
  const [manualParcelEntry, setManualParcelEntry] = useState(false);
  const hasSelectedDoorLocation = typeof initialLat === "number" && Number.isFinite(initialLat) && initialLat >= 30.3 && initialLat <= 35.1 &&
    typeof initialLng === "number" && Number.isFinite(initialLng) && initialLng >= -85.7 && initialLng <= -80.7;
  const [contactFirstName, setContactFirstName] = useState("");
  const [contactLastName, setContactLastName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const contactEmailId = useId();
  const [productContext, setProductContext] = useState("general");
  const [solarDisposition, setSolarDisposition] = useState("");
  const [doorContactObservation, setDoorContactObservation] = useState("");
  const [solarPitchStatus, setSolarPitchStatus] = useState("");
  const [hoaStatus, setHoaStatus] = useState("unknown");
  const [financingReadiness, setFinancingReadiness] = useState("unknown");
  const [shadeConcern, setShadeConcern] = useState("unknown");
  const [propertyType, setPropertyType] = useState("detached_residential");
  const productFocusChosen = useRef(false);
  const [hvacAge, setHvacAge] = useState("");
  const [hvacCondition, setHvacCondition] = useState<string>("");
  const [roofCondition, setRoofCondition] = useState<string>("");
  const [hasGas, setHasGas] = useState<string>("");
  const [heareEligible, setHeareEligible] = useState<string>("unknown");
  const [nextActionDate, setNextActionDate] = useState("");
  const [closerChoice, setCloserChoice] = useState<string>("manager"); // self | manager | user:<id>
  const [notes, setNotes] = useState("");
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [productInterests, setProductInterests] = useState<Record<number, VisitProductInterestInput>>({});
  const [pendingConversation, setPendingConversation] = useState<PendingConversation | null>(null);
  const [recordingConsentConfirmed, setRecordingConsentConfirmed] = useState(false);
  const [conversationRecording, setConversationRecording] = useState(false);
  const [createdVisitId, setCreatedVisitId] = useState<number | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const clientRequestIdRef = useRef<string>(operationId||crypto.randomUUID());
  const submissionRef = useRef<VisitSubmission | null>(null);
  const audioRef = useRef<PendingConversation | null>(null);
  const photosRef = useRef<PendingPhoto[]>([]);
  const [submissionLocked, setSubmissionLocked] = useState(false);
  const submitLock=useRef(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const draftKey = session
    ? visitDraftKey(session.userId,selectedCampaignId,neighborhoodId,homeId,fieldCapture,initialLat,initialLng)
    : null;

  const productsQuery = useQuery({ queryKey: ["visit-products"], queryFn: api.getProducts, enabled: session !== null });
  const activeCampaignQuery = useQuery({ queryKey: ["active-campaign"], queryFn: api.getActiveCampaign, enabled: session !== null });
  const campaignContextId = selectedCampaignId ?? activeCampaignQuery.data?.campaign?.id;
  const campaignContextDetailQuery = useQuery({
    queryKey: ["campaign-context-detail", campaignContextId],
    queryFn: () => api.getCampaign(campaignContextId!),
    enabled: campaignContextId !== undefined,
  });
  const campaignProducts = new Map(
    (campaignContextDetailQuery.data?.campaign.products ?? []).map((product) => [product.code, product.role]),
  );
  const solarFirst = campaignContextDetailQuery.data?.campaign.campaign.settings?.salesOfferingPolicy === "solar_first_v1";
  const simpleVisit = fieldCapture || session?.pilotMode === true;
  const primaryProductCode = [...campaignProducts.entries()].find(([, role]) => role === "targeting")?.[0];
  const visitProducts = [...(productsQuery.data?.products ?? [])].sort((a, b) => {
    if (simpleVisit) return ['solar', 'hvac', 'roof', 'water_filtration'].indexOf(a.code) - ['solar', 'hvac', 'roof', 'water_filtration'].indexOf(b.code);
    if (solarFirst && (a.code === "solar" || b.code === "solar")) return Number(b.code === "solar") - Number(a.code === "solar");
    const aPrimary = campaignProducts.get(a.code) === "targeting";
    const bPrimary = campaignProducts.get(b.code) === "targeting";
    return Number(bPrimary) - Number(aPrimary) || a.name.localeCompare(b.name);
  });

  useEffect(() => {
    // Product focus is workflow context, NOT homeowner interest or qualification.
    // Do not overwrite an explicitly chosen focus or a restored draft.
    if (productFocusChosen.current || !draftLoaded) return;
    if (campaignProducts.has("solar")) setProductContext("solar");
    else if (!solarFirst && primaryProductCode) setProductContext(primaryProductCode);
  }, [solarFirst, primaryProductCode, campaignContextDetailQuery.data, draftLoaded]);

  useEffect(() => {
    if (!draftKey) return;
    // A separate synchronous receipt survives response loss and page reload.
    // Never reconstruct a submitted request from subsequently edited controls.
    submissionRef.current = null;
    try {
      const receipt = window.localStorage.getItem(`${draftKey}:submission`);
      submissionRef.current = receipt ? JSON.parse(receipt) as VisitSubmission : null;
      if (submissionRef.current) {
        const saved = submissionRef.current;
        if (!saved.payload || typeof saved.payload.clientRequestId !== "string" ||
            saved.payload.neighborhoodId !== neighborhoodId || typeof saved.closerChoice !== "string" ||
            typeof saved.audioPending !== "boolean" || typeof saved.consentConfirmed !== "boolean" ||
            (saved.photosPending !== undefined && typeof saved.photosPending !== "boolean")) {
          submissionRef.current = null;
          throw new Error("Invalid retry receipt");
        }
        clientRequestIdRef.current = saved.payload.clientRequestId;
        setCloserChoice(saved.closerChoice);
      }
      setSubmissionLocked(!!receipt);
    } catch {
      setSubmissionLocked(true);
      setHandoffError("The saved retry receipt could not be read. Review Saved Visits before trying again; do not create a replacement visit.");
    }
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as Record<string, unknown>;
        if (typeof draft.clientRequestId === "string") clientRequestIdRef.current = draft.clientRequestId;
        if (typeof draft.outcome === "string") setOutcome(draft.outcome);
        if (!initialAddress && typeof draft.address === "string") setAddress(draft.address);
        const derived = draft.contactNameParcelDerived === true || draft.ownerContactChoice != null;
        const choice = derived && draft.noAdvertisingMail === true ? restoreOwnerContactChoice(draft.ownerContactChoice) : null;
        if (!derived || choice) {
          if (typeof draft.contactFirstName === "string") setContactFirstName(draft.contactFirstName);
          if (typeof draft.contactLastName === "string") setContactLastName(draft.contactLastName);
        }
        if (choice) setOwnerContactChoice(choice);
        else if (derived) setHandoffError("Saved county-name confirmation expired or is unavailable. Confirm the person again; the copied name was not restored as an ordinary contact.");
        if (typeof draft.contactPhone === "string") setContactPhone(draft.contactPhone);
        if (typeof draft.contactEmail === "string") setContactEmail(draft.contactEmail);
        if (typeof draft.productContext === "string") { setProductContext(draft.productContext); productFocusChosen.current = true; }
        if (typeof draft.solarDisposition === "string") setSolarDisposition(draft.solarDisposition);
        if (typeof draft.doorContactObservation === "string") setDoorContactObservation(draft.doorContactObservation);
        if (typeof draft.solarPitchStatus === "string") setSolarPitchStatus(draft.solarPitchStatus);
        if (typeof draft.hoaStatus === "string") setHoaStatus(draft.hoaStatus);
        if (typeof draft.financingReadiness === "string") setFinancingReadiness(draft.financingReadiness);
        if (typeof draft.shadeConcern === "string") setShadeConcern(draft.shadeConcern);
        if (typeof draft.propertyType === "string") setPropertyType(draft.propertyType);
        if (typeof draft.hvacAge === "string") setHvacAge(draft.hvacAge);
        if (typeof draft.hvacCondition === "string") setHvacCondition(draft.hvacCondition);
        if (typeof draft.roofCondition === "string") setRoofCondition(draft.roofCondition);
        if (typeof draft.hasGas === "string") setHasGas(draft.hasGas);
        if (typeof draft.heareEligible === "string") setHeareEligible(draft.heareEligible);
        if (typeof draft.nextActionDate === "string") setNextActionDate(draft.nextActionDate);
        if (typeof draft.closerChoice === "string") setCloserChoice(draft.closerChoice);
        if (draft.productInterests && typeof draft.productInterests === "object") setProductInterests(draft.productInterests as Record<number, VisitProductInterestInput>);
        if (typeof draft.notes === "string") setNotes(draft.notes);
      }
    } catch {
      try { window.localStorage.removeItem(draftKey); } catch { /* In-memory pause remains available. */ }
    }
    setDraftLoaded(true);
  }, [draftKey, initialAddress]);

  useEffect(() => {
    if (!draftKey || !draftLoaded || createdVisitId !== null || submissionLocked) return;
    try { window.localStorage.setItem(draftKey, JSON.stringify({
      clientRequestId: clientRequestIdRef.current,
      outcome,
      address,
      contactFirstName,
      contactLastName,
      ownerContactChoice,
      contactNameParcelDerived: ownerContactChoice !== null,
      noAdvertisingMail: ownerContactChoice !== null || parcelSelection !== null,
      contactPhone,
      contactEmail,
      productContext,
      solarDisposition,
      doorContactObservation,
      solarPitchStatus,
      hoaStatus,
      financingReadiness,
      shadeConcern,
      propertyType,
      hvacAge,
      hvacCondition,
      roofCondition,
      hasGas,
      heareEligible,
      nextActionDate,
      closerChoice,
      productInterests,
      notes,
    })); } catch { setHandoffError('Draft recovery is unavailable on this device. Pausing keeps this card in memory; keep this page open.'); }
  }, [draftLoaded, createdVisitId, submissionLocked, draftKey, outcome, address, contactFirstName, contactLastName, ownerContactChoice, parcelSelection, contactPhone, contactEmail, productContext, solarDisposition, doorContactObservation, solarPitchStatus, hoaStatus, financingReadiness, shadeConcern, propertyType, hvacAge, hvacCondition, roofCondition, hasGas, heareEligible, nextActionDate, closerChoice, productInterests, notes]);

  const draftDirty=!!(outcome||contactFirstName||contactLastName||contactPhone||contactEmail||notes||pendingPhotos.length||nextActionDate||parcelSelection||pendingConversation||hvacAge||hvacCondition||roofCondition||hasGas||solarDisposition||doorContactObservation||solarPitchStatus||Object.keys(productInterests).length||address!==initialAddress||hoaStatus!=='unknown'||financingReadiness!=='unknown'||shadeConcern!=='unknown'||propertyType!=='detached_residential'||heareEligible!=='unknown'||closerChoice!=='manager'||(productFocusChosen.current&&productContext!==(campaignProducts.has('solar')?'solar':primaryProductCode??'general')));
  useEffect(()=>{if(draftLoaded)onDraftDirtyChange?.(draftDirty);},[draftLoaded,draftDirty,onDraftDirtyChange]);
  useEffect(()=>{
    if(!pendingConversation&&!conversationRecording&&!pendingPhotos.length)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
  },[pendingConversation,conversationRecording,pendingPhotos.length]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Fetch available closers (loaded lazily when outcome=book)
  const { data: closersData } = useQuery({
    queryKey: ["closers"],
    queryFn: () => api.getClosers(),
    enabled: outcome === "book",
  });

  const createMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      await beforeSave?.();
      return api.createVisit({ ...data, neighborhoodId: data.neighborhoodId ?? neighborhoodId } as never);
    },
    onSuccess: async (visit) => {
      onVisitSaved?.(visit.id,visit);
      setHandoffError(null);
      queryClient.invalidateQueries({ queryKey: ["visits"] });
      queryClient.invalidateQueries({ queryKey: ["homes"] });
      queryClient.invalidateQueries({ queryKey: ["neighborhood", neighborhoodId] });
      queryClient.invalidateQueries({ queryKey: ["neighborhood-homes", neighborhoodId] });

      const submission = submissionRef.current;
      if (!submission) return; // No handoff without its original submission.
      // Photos belong to the original submission, just like its buffered audio.
      // Persist only their pending status; do not put image data in localStorage.
      if (submission.photosPending) {
        if (!photosRef.current.length) {
          setHandoffError("Visit saved. The original photos are no longer available after closing or reloading. Review Saved Visits before completing the handoff; no replacement photos or appointment were sent.");
          return;
        }
        try {
          await uploadVisitPhotos(visit.id, photosRef.current);
          submission.photosPending = false;
          if (draftKey) window.localStorage.setItem(`${draftKey}:submission`, JSON.stringify(submission));
          photosRef.current = [];
          setPendingPhotos([]);
          await queryClient.invalidateQueries({ queryKey: ["media", visit.id] });
        } catch (error) {
          setHandoffError(`Visit saved, but photos are not confirmed saved. Keep this page open and press Log Visit again to retry safely. ${error instanceof Error ? error.message : ''}`);
          return;
        }
      }
      let conversationSaved = false;
      let conversationError: string | null = null;
      const conversation = audioRef.current;
      if (submission.audioPending && !conversation) {
        setHandoffError("Visit saved. The original recording is no longer available after closing or reloading. Review Saved Visits before completing the handoff; no replacement recording or appointment was sent.");
        return;
      }
      if (submission.audioPending && conversation) {
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error("Could not read the conversation recording"));
            reader.readAsDataURL(conversation.blob);
          });
          await api.uploadMedia(visit.id, {
            type: "audio",
            base64,
            filename: conversation.filename,
            mimeType: conversation.mimeType,
            consentConfirmed: submission.consentConfirmed,
          });
          submission.audioPending = false;
          if (draftKey) window.localStorage.setItem(`${draftKey}:submission`, JSON.stringify(submission));
          conversationSaved = true;
          queryClient.invalidateQueries({ queryKey: ["media", visit.id] });
        } catch (error) {
          conversationError = error instanceof Error ? error.message : "Conversation recording could not be saved";
        }
        if (conversationSaved) setPendingConversation(null);
        else {
          setHandoffError("Visit saved, but recording upload is not complete. Keep this form open and press Log Visit again to retry the recording safely. Audio is not preserved after closing or reloading this form.");
          return;
        }
      }

      if(autoSaveQuick&&selectedCampaignId&&notes.trim()){
        try{await addFieldNote(selectedCampaignId,visit.id,clientRequestIdRef.current,notes);}
        catch(error){setHandoffError(`Visit saved; team note has not finished saving. Retry without changing the form. ${error instanceof Error?error.message:''}`);return;}
      }
      // Scheduled Book and Callback outcomes both create calendar appointments.
      // Callback may remain open-ended; in that case its existing task is enough.
      // closerChoice determines who gets assigned for Book:
      // - "self" => assign to current user
      // - "user:N" => assign to that user
      // - "manager" => no closer (triggers real-time manager alert)
      if ((visit.outcome === "book" || visit.outcome === "callback") && visit.nextActionDate) {
        try {
          await api.createAppointment({
            homeVisitId: visit.id,
            closerUserId: submission.closerUserId,
            scheduledAt: visit.nextActionDate,
          });
          queryClient.invalidateQueries({ queryKey: ["appointments"] });
          const msg =
            visit.outcome === "callback"
              ? "Callback added to calendar"
              : submission.closerChoice === "manager"
                ? "Booked - manager will assign closer"
                : "Booked - appointment created";
          toast({
            title: msg,
            description: conversationSaved ? "Conversation recording saved." : conversationError ?? undefined,
            variant: conversationError ? "destructive" : undefined,
          });
        } catch (err) {
          setHandoffError("Visit saved, but calendar handoff is not complete. Reconnect and press Log Visit again without changing the form; it safely retries the same visit and appointment.");
          toast({
            title: "Visit logged, appointment failed",
            description: err instanceof Error ? err.message : "Appointment not created",
            variant: "destructive",
          });
          return;
        }
      } else {
        toast({
          title: conversationSaved ? "Visit and conversation saved" : autoSaveQuick?'Visit saved':"Visit logged - add photos/voice below",
          description: conversationError ?? undefined,
          variant: conversationError ? "destructive" : undefined,
        });
      }
      if (draftKey) {
        try { window.localStorage.removeItem(draftKey);
        window.localStorage.removeItem(`${draftKey}:submission`); } catch { /* A confirmed save must still complete. */ }
      }
      setCreatedVisitId(visit.id);
      onVisitCompleted?.();
    },
    onError: (err: Error) => {
      toast({ title: "Failed to log visit", description: err.message, variant: "destructive" });
      setHandoffError(`Save not confirmed. Retry sends only the original submission. If there is a conflict, review Saved Visits before making corrections. ${err.message}`);
    },
    onSettled:()=>{submitLock.current=false;onPauseBlockedChange?.(false);},
  });

  useEffect(()=>{onPauseBlockedChange?.(conversationRecording||preparingPhotos||createMutation.isPending);return()=>onPauseBlockedChange?.(false);},[conversationRecording,preparingPhotos,createMutation.isPending,onPauseBlockedChange]);

  const handleOutcomeChange = (nextOutcome: string) => {
    if(submitLock.current||createMutation.isPending||preparingPhotos||submissionLocked)return;
    setOutcome(nextOutcome);
    if (nextOutcome !== "callback" && nextOutcome !== "book") setNextActionDate("");
    if (nextOutcome !== "not_home") setDoorContactObservation("");
    if (nextOutcome !== "not_interested") setSolarPitchStatus("");
    if(autoSaveQuick&&(nextOutcome==='not_home'||nextOutcome==='not_interested'))handleSubmit(nextOutcome);
  };

  const handleSubmit = (selectedOutcome?: string) => {
    if (submitLock.current || createMutation.isPending || !draftLoaded) return;
    if (submissionRef.current) {
      submitLock.current=true;onPauseBlockedChange?.(true);
      createMutation.mutate(submissionRef.current.payload);
      return;
    }
    if (submissionLocked) return;
    const chosenOutcome=selectedOutcome??outcome;
    if (preparingPhotos || conversationRecording || (pendingConversation && !recordingConsentConfirmed)) return;
    if (requireRoofParcel && (!parcelSelection || parcelMode !== 'tap')) { toast({title:'Confirm the parcel/address of the tapped roof first',variant:'destructive'}); return; }
    if (parcelBlocked) { toast({ title: "Confirm the parcel or enter the address manually first", variant: "destructive" }); return; }
    if (ownerContactChoice && (!parcelSelection || !restoreOwnerContactChoice(ownerContactChoice))) {
      toast({ title: "Confirm the source parcel and person again before saving the copied name", description: "County-derived names cannot be saved as unrestricted manual contacts.", variant: "destructive" }); return;
    }
    if (fieldCapture && !hasSelectedDoorLocation) {
      toast({ title: "Select a door pin in Georgia first", variant: "destructive" });
      return;
    }
    if (readOnly) {
      toast({ title: "Booked home", description: "This home is already booked. Review its appointment instead of logging a new setter outcome." });
      return;
    }
    if (!chosenOutcome) {
      toast({ title: "Select an outcome first", variant: "destructive" });
      return;
    }
    if (!address.trim()) {
      toast({ title: "Street address is required", variant: "destructive" });
      return;
    }
    let normalizedEmail: string | null;
    try { normalizedEmail = normalizeVisitEmail(contactEmail); }
    catch { toast({ title: "Check homeowner email", description: "Enter a valid email address, or leave it blank.", variant: "destructive" }); return; }
    if (chosenOutcome === "book" && !nextActionDate) {
      toast({ title: "Book requires an appointment date and time", variant: "destructive" });
      return;
    }
    let scheduledAt: string | undefined;
    try { scheduledAt = (chosenOutcome==='book'||chosenOutcome==='callback')&&nextActionDate ? (fieldCapture ? wallClockToIso(nextActionDate, "America/New_York") : new Date(nextActionDate).toISOString()) : undefined; }
    catch (error) { toast({ title: "Check appointment time", description: error instanceof Error ? error.message : "Invalid time", variant: "destructive" }); return; }
    const payload = {
      neighborhoodId,
      outcome:chosenOutcome,
      clientRequestId: clientRequestIdRef.current,
      streetAddress: address.trim(),
      ...(parcelSelection ? { parcelSelection: { ...parcelSelection, ...(ownerContactChoice ? { ownerContact: ownerContactChoice } : {}) } } : {}),
      contactName: [contactFirstName.trim(), contactLastName.trim()].filter(Boolean).join(" ") || undefined,
      contactPhone: normalizePhone(contactPhone) || undefined,
      contactEmail: normalizedEmail,
      productContext,
      ...(!simpleVisit ? {
        solarDisposition: solarDisposition || (chosenOutcome === "callback" ? "callback" : chosenOutcome === "book" ? "booked" : undefined),
        doorContactObservation: chosenOutcome === "not_home" ? doorContactObservation || undefined : undefined,
        solarPitchStatus: chosenOutcome === "not_interested" ? solarPitchStatus || undefined : undefined,
        hoaStatus, financingReadiness, shadeConcern, propertyType,
      } : {}),
      hvacAge: hvacAge || undefined,
      hvacCondition: hvacCondition || undefined,
      roofCondition: !simpleVisit ? roofCondition || undefined : undefined,
      hasGas: hasGas === "yes" ? true : hasGas === "no" ? false : undefined,
      heareEligible,
      latitude: initialLat,
      longitude: initialLng,
      // Selecting the door and pressing Log Visit confirms this location; no
      // redundant address checkbox. Recording consent is a separate explicit action.
      ...(fieldCapture ? { locationConfirmed: hasSelectedDoorLocation, stateCode: "GA" } : {}),
      homeId,
      nextActionDate: scheduledAt,
      notes: notes || undefined,
      productInterests: Object.values(productInterests).map(product => simpleVisit ? { productId: product.productId } : product),
      campaignId: selectedCampaignId,
    };
    const closerUserId = chosenOutcome === "callback" ? session?.userId
      : closerChoice === "self" ? closersData?.currentUserId
      : closerChoice.startsWith("user:") ? Number(closerChoice.slice(5)) : undefined;
    if (chosenOutcome === "book" && closerChoice === "self" && !closerUserId) {
      toast({ title: "Wait for closer details to load before saving", variant: "destructive" });
      return;
    }
    const submission: VisitSubmission = { payload, closerUserId, closerChoice, audioPending: !!pendingConversation, consentConfirmed: recordingConsentConfirmed, photosPending: pendingPhotos.length > 0 };
    try {
      if (!draftKey) throw new Error("Your session is not ready");
      window.localStorage.setItem(`${draftKey}:submission`, JSON.stringify(submission));
    } catch {
      toast({ title: "Could not preserve the retry receipt. No visit was sent. Check device storage and retry.", variant: "destructive" });
      return;
    }
    submissionRef.current = submission;
    audioRef.current = pendingConversation;
    photosRef.current = pendingPhotos.map(photo => ({ ...photo }));
    setSubmissionLocked(true);
    submitLock.current=true;onPauseBlockedChange?.(true);
    createMutation.mutate(payload);
  };

  const toggleProductInterest = (productId: number) => {
    setProductInterests((current) => {
      if (current[productId]) {
        const next = { ...current };
        delete next[productId];
        return next;
      }
      return { ...current, [productId]: { productId } };
    });
  };

  const updateProductInterest = (productId: number, field: "interestLevel" | "result", value: string) => {
    setProductInterests((current) => ({
      ...current,
      [productId]: { ...(current[productId] ?? { productId }), [field]: value || null },
    }));
  };

  // Post-creation view: show media upload
  if (createdVisitId) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-emerald-700">
          <CheckCircle2 className="h-5 w-5" />
          <span className="font-semibold">Visit logged</span>
        </div>

        {simpleVisit && <SavedVisitPhotos visitId={createdVisitId} editable />}
        {!simpleVisit && <div className="flex gap-2 flex-wrap">
          <PhotoUploader visitId={createdVisitId} />
          <VoiceRecorder visitId={createdVisitId} />
        </div>}

        <MediaGallery visitId={createdVisitId} />

        <div className="flex gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCreatedVisitId(null);
              setAddress("");
              setContactFirstName(""); setContactLastName(""); setContactPhone(""); setContactEmail("");
              setOwnerContactChoice(null); setParcelSelection(null);
              setOutcome(null);
              setNextActionDate("");
              setProductInterests({});
              setRecordingConsentConfirmed(false);
              clientRequestIdRef.current = crypto.randomUUID();
              submissionRef.current = null;
              audioRef.current = null;
              photosRef.current = [];
              setPendingPhotos([]);
              setSubmissionLocked(false);
              onDone();
            }}
          >
            Log Another Door
          </Button>
          <Button variant="ghost" size="sm" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Source label (GPS / tapped / manual) */}
      {handoffError && <p role="alert" className="rounded border border-amber-400 p-3 text-sm">{handoffError}</p>}
      {submissionLocked && <p role="status" className="rounded border p-3 text-sm">Submission locked for safe retry. Log Visit resends the original visit and handoff choices, not edits. Review Saved Visits before making corrections. Keep this form open while recording upload is pending.</p>}
      <fieldset disabled={submissionLocked} inert={submissionLocked} className="space-y-4 min-w-0">
      {sourceLabel && (
        <div className="text-xs text-slate-400">{sourceLabel}</div>
      )}
      {fieldCapture && hasSelectedDoorLocation && selectedCampaignId && !readOnly && <ParcelPrefillPanel
        lat={initialLat!} lon={initialLng!} accuracy={parcelAccuracy} mode={parcelMode} campaignId={selectedCampaignId} initialResult={initialParcelResult} requireParcel={requireRoofParcel}
        manualEntry={manualParcelEntry} onBlocked={setParcelBlocked} onOutlines={onParcelOutlines} onNotThisHouse={onNotThisHouse}
        canUseOwnerName={!contactFirstName.trim() && !contactLastName.trim()}
        onUseOwnerName={(person, choice) => {
          if (!parcelSelection || contactFirstName.trim() || contactLastName.trim()) return;
          setContactFirstName(person.firstName); setContactLastName(person.lastName);
          setOwnerContactChoice(choice); setParcelSelection({ ...parcelSelection, ownerContact: choice });
          setHandoffError(null);
        }}
        onConfirm={(selection, confirmedAddress) => { setParcelSelection({ ...selection, ...(ownerContactChoice ? { ownerContact: ownerContactChoice } : {}) }); setManualParcelEntry(false); if (confirmedAddress !== undefined) setAddress(confirmedAddress); }}
      />}
      {ownerContactChoice && <p role="status" className="text-xs text-slate-600">Name confirmed at the door · county-derived. First and last names are editable; edits retain the no-advertising-mail restriction.</p>}
      {readOnly && (
        <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          This home is already booked. You can review the existing information, but setter status changes are locked.
        </div>
      )}
      {!isOnline && (
        <div role="status" className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          Offline — this visit draft remains on this device. Reconnect and submit again; the retry-safe request ID prevents a duplicate visit if the first response was interrupted.
        </div>
      )}

      <div>
        <Label className="text-sm font-medium">Door knock outcome</Label>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {OUTCOMES.map((o) => {
            const Icon = o.icon;
            const selected = outcome === o.key;
            return (
              <button
                key={o.key}
                type="button"
                data-selected={selected}
                onClick={() => handleOutcomeChange(o.key)}
                disabled={readOnly||preparingPhotos||createMutation.isPending||submitLock.current||(autoSaveQuick&&(o.key==='not_home'||o.key==='not_interested')&&(parcelBlocked||!hasSelectedDoorLocation||!parcelSelection||conversationRecording))}
                className={`flex flex-col items-center gap-1 rounded-lg border-2 p-3 text-xs font-medium transition-all ${o.color} ${
                  selected ? "text-white" : "text-slate-600 hover:border-slate-300"
                }`}
                style={{ minHeight: "44px" }}
              >
                <Icon className="h-5 w-5" />
                {o.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div>
          <Label className="text-xs">Street Address</Label>
          <Input
            value={address}
            onChange={(e) => { setAddress(e.target.value); setManualParcelEntry(true); }}
            placeholder={fieldCapture ? "123 Main St, City, GA 30303" : "123 Main St"}
            className="mt-1"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">{fieldCapture ? "Resident contact first name (entered at door)" : "Homeowner First Name"}</Label>
          <Input
            value={contactFirstName}
            onChange={(e) => setContactFirstName(e.target.value)}
            placeholder="First name"
            autoComplete="given-name"
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-xs">{fieldCapture ? "Resident contact last name (entered at door)" : "Homeowner Last Name"}</Label>
          <Input
            value={contactLastName}
            onChange={(e) => setContactLastName(e.target.value)}
            placeholder="Last name"
            autoComplete="family-name"
            className="mt-1"
          />
        </div>
      </div>

      {(outcome === "callback" || outcome === "book") && (
        <div>
          <Label className="text-xs">
            {outcome === "book" ? "Appointment date & time" : "Callback date & time (optional)"}
            {fieldCapture ? " — Georgia / Eastern time" : ""}
          </Label>
          <Input
            type="datetime-local"
            value={nextActionDate}
            onChange={(e) => setNextActionDate(e.target.value)}
            className="mt-1"
          />
          <p className="mt-1 text-xs text-slate-400">
            {outcome === "book"
              ? "Required for booked appointments."
              : "Leave blank if the callback is open-ended for now."}
          </p>
        </div>
      )}

      {outcome === "book" && (
        <div>
          <Label className="text-xs">Who's running the appointment?</Label>
          <div className="mt-1.5 space-y-1.5">
            {/* Quick choices */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setCloserChoice("self")}
                className={`flex flex-col items-center gap-1 rounded-lg border-2 p-2.5 text-xs font-medium transition-all ${closerChoice === "self" ? "border-green-500 bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                style={{ minHeight: "52px" }}
              >
                <User className="h-4 w-4" />
                Myself
              </button>
              <button
                type="button"
                onClick={() => setCloserChoice("manager")}
                className={`flex flex-col items-center gap-1 rounded-lg border-2 p-2.5 text-xs font-medium transition-all ${closerChoice === "manager" ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                style={{ minHeight: "52px" }}
              >
                <Crown className="h-4 w-4" />
                Manager
              </button>
              <button
                type="button"
                onClick={() => setCloserChoice(closersData?.closers?.find((c) => c.id !== closersData.currentUserId) ? `user:${closersData.closers.find((c) => c.id !== closersData.currentUserId)!.id}` : "manager")}
                className={`flex flex-col items-center gap-1 rounded-lg border-2 p-2.5 text-xs font-medium transition-all ${closerChoice.startsWith("user:") ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                style={{ minHeight: "52px" }}
              >
                <Users className="h-4 w-4" />
                Other
              </button>
            </div>

            {/* Dropdown for picking a specific closer */}
            {closerChoice.startsWith("user:") && closersData && (
              <Select value={closerChoice} onValueChange={setCloserChoice}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select a closer..." />
                </SelectTrigger>
                <SelectContent>
                  {closersData.closers
                    .filter((c) => c.id !== closersData.currentUserId)
                    .map((c) => (
                      <SelectItem key={c.id} value={`user:${c.id}`} className="text-xs">
                        {c.firstName} {c.lastName} {c.role === "manager" ? "(Mgr)" : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            )}

            <p className="text-xs text-slate-400">
              {closerChoice === "self" && "You'll run this appointment yourself."}
              {closerChoice === "manager" && "Manager will assign a closer from the calendar."}
              {closerChoice.startsWith("user:") && "Selected closer will be notified."}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">Contact Phone</Label>
          <Input
            value={contactPhone}
            onChange={(e) => setContactPhone(formatUsPhone(e.target.value))}
            placeholder="555-123-4567"
            inputMode="tel"
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor={contactEmailId} className="text-xs">Homeowner email (optional)</Label>
          <Input
            id={contactEmailId}
            value={contactEmail}
            onChange={(event) => setContactEmail(event.target.value)}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            aria-label="Homeowner email (optional)"
            placeholder="name@example.com"
            className="mt-1"
          />
        </div>
      </div>

      {simpleVisit && <fieldset className="rounded-lg border border-slate-200 p-3" aria-label="Products discussed">
        <legend className="px-1 text-sm font-medium">Products discussed</legend>
        <div className="grid grid-cols-2 gap-2">
          {['solar', 'hvac', 'roof', 'water_filtration'].map(code => {
            const product = visitProducts.find(item => item.code === code);
            const label = ({ solar: 'Solar', hvac: 'HVAC', roof: 'Roof', water_filtration: 'Water Filtration' } as Record<string, string>)[code];
            return <label key={code} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-emerald-600" disabled={!product || createMutation.isPending} checked={!!product && !!productInterests[product.id]} onChange={() => product && toggleProductInterest(product.id)} />{label}
            </label>;
          })}
        </div>
        {productsQuery.isLoading && <p className="text-xs" role="status">Loading products…</p>}
        {(productsQuery.isError || (!productsQuery.isLoading && ['solar', 'hvac', 'roof', 'water_filtration'].some(code => !visitProducts.some(item => item.code === code)))) && <p className="text-xs text-amber-700" role="status">Some products are unavailable. Contact your manager; you can still save the door outcome.</p>}
      </fieldset>}

      {!simpleVisit && campaignProducts.has("solar") && (
        <Card className="border-amber-100 bg-amber-50/50 p-4">
          <div className="mb-3">
          <Label className="text-sm font-semibold text-slate-900">Solar qualification</Label>
          <p className="mt-0.5 text-xs text-slate-600">Record observed indicators only. Property type starts as an editable default, not a verified observation. These do not create a neighborhood score.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(outcome === "callback" || outcome === "book") && (
            <div className="rounded-lg border border-amber-200 bg-white/70 p-3 text-xs text-slate-700">
              <span className="font-semibold">Solar disposition:</span>{" "}
              {outcome === "callback" ? "Callback" : "Booked"} (from door outcome)
            </div>
          )}
          {outcome === "not_home" && (
            <div>
              <Label className="text-xs">Contact observation (optional)</Label>
              <select
                value={doorContactObservation}
                onChange={(event) => setDoorContactObservation(event.target.value)}
                className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
              >
                <option value="">Not recorded</option>
                <option value="no_signs_of_person">No signs of a person</option>
                <option value="signs_but_no_answer">Signs of a person, but no answer</option>
              </select>
            </div>
          )}
          {outcome === "not_interested" && (
            <div>
              <Label className="text-xs">Solar pitch status (optional)</Label>
              <select
                value={solarPitchStatus}
                onChange={(event) => setSolarPitchStatus(event.target.value)}
                className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
              >
                <option value="">Not recorded</option>
                <option value="pitched">Pitched</option>
                <option value="not_pitched">Not pitched — no pitch completed</option>
              </select>
            </div>
          )}

          <div>
            <Label className="text-xs">Roof condition</Label>
            <div className="mt-1 flex flex-wrap gap-2">
              {[{ v: "needs_replacement", label: "Needs repair" }, { v: "aging", label: "Aging" }, { v: "good", label: "Good" }].map((opt) => (
                <button key={opt.v} type="button" onClick={() => setRoofCondition(opt.v === roofCondition ? "" : opt.v)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${roofCondition === opt.v ? "border-amber-700 bg-amber-700 text-white" : "border-slate-200 bg-white text-slate-600"}`} style={{ minHeight: "44px" }}>{opt.label}</button>
              ))}
            </div>
          </div>
          <div>
            <Label className="text-xs">HOA approval may be required</Label>
            <select value={hoaStatus} onChange={(event) => setHoaStatus(event.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
              <option value="unknown">Unknown</option><option value="yes">Yes</option><option value="no">No</option><option value="not_discussed">Not discussed</option>
            </select>
          </div>
          <div>
            <Label className="text-xs">Financing readiness</Label>
            <select value={financingReadiness} onChange={(event) => setFinancingReadiness(event.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
              <option value="unknown">Unknown</option><option value="positive">Positive</option><option value="concern">Concern</option><option value="not_discussed">Not discussed</option>
            </select>
          </div>
          <div>
            <Label className="text-xs">Solar shading concern (optional field observation)</Label>
            <select value={shadeConcern} onChange={(event) => setShadeConcern(event.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
              <option value="unknown">Unknown / not assessed</option><option value="no">No obvious shading</option><option value="yes">Potential shading concern — needs review</option><option value="not_discussed">Not assessed</option>
            </select>
          </div>
          <details className="rounded-lg border border-slate-200 bg-white/70 p-3">
            <summary className="min-h-11 cursor-pointer text-xs font-medium text-slate-700">
              Property type: {({ detached_residential: "Detached residential", attached_residential: "Attached / multifamily", commercial: "Commercial", other: "Other", unknown: "Unknown" } as Record<string, string>)[propertyType] ?? propertyType}
              <span className="ml-2 text-emerald-700">Change</span>
            </summary>
            <p className="mb-2 text-xs text-slate-500">Detached residential is the default. Change it only if different or unknown.</p>
            <select aria-label="Property type" value={propertyType} onChange={(event) => setPropertyType(event.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
              <option value="unknown">Unknown</option><option value="detached_residential">Detached residential</option><option value="attached_residential">Attached / multifamily</option><option value="commercial">Commercial</option><option value="other">Other</option>
            </select>
          </details>
          </div>
        </Card>
      )}

      {campaignProducts.has("hvac") && (
        <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-900">HVAC (secondary — expand only when discussed)</summary>
        <p className="mt-1 text-xs text-slate-500">Capture only when HVAC is discussed at the door.</p>
        <div className="mt-3 space-y-3">

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">HVAC Age (at door)</Label>
          <Input
            value={hvacAge}
            onChange={(e) => setHvacAge(e.target.value)}
            placeholder="~20 years"
            className="mt-1"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">Gas Service?</Label>
          <div className="mt-1 flex gap-2">
            {["yes", "no", ""].map((v) => (
              <button
                key={v || "unknown"}
                type="button"
                onClick={() => setHasGas(v)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  hasGas === v ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"
                }`}
                style={{ minHeight: "44px" }}
              >
                {v === "yes" ? "Gas" : v === "no" ? "Electric" : "Unknown"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label className="text-xs">HEAR Eligible?</Label>
          <div className="mt-1 flex gap-2">
            {["yes", "no", "unknown"].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setHeareEligible(v)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium capitalize ${
                  heareEligible === v ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"
                }`}
                style={{ minHeight: "44px" }}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div>
          <Label className="text-xs">HVAC Condition (at door)</Label>
          <div className="mt-1 flex gap-2 flex-wrap">
            {[
              { v: "old_needs_replacement", label: "Old / Replace" },
              { v: "aging", label: "Aging" },
              { v: "good_recent", label: "Good / Recent" },
            ].map((opt) => (
              <button
                key={opt.v}
                type="button"
                onClick={() => setHvacCondition(opt.v === hvacCondition ? "" : opt.v)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  hvacCondition === opt.v ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"
                }`}
                style={{ minHeight: "44px" }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
        </div>
      </details>
      )}

      <div>
        <Label className="text-xs">Notes</Label>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Conversation details, objections, next steps..."
          className="mt-1"
          rows={3}
        />
        {simpleVisit && <VisitPhotoPicker photos={pendingPhotos} onChange={setPendingPhotos} disabled={submissionLocked || createMutation.isPending || readOnly} onPreparing={value => { if (value) onPauseBlockedChange?.(true); setPreparingPhotos(value); }} />}
      </div>

      <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3">
        <Label className="text-sm font-medium text-slate-800">Record the conversation</Label>
        <p className="mt-0.5 text-xs text-slate-500">Recording stays off unless explicit permission has been confirmed.</p>
        <label className="mt-2 flex min-h-11 items-center gap-2 text-xs font-medium text-slate-700">
          <input type="checkbox" checked={recordingConsentConfirmed} onChange={(event) => setRecordingConsentConfirmed(event.target.checked)} className="h-4 w-4 accent-emerald-600" />
          Occupant explicitly consented to this recording
        </label>
        <div className="mt-2">
          <ConversationRecorder onReady={setPendingConversation} consentConfirmed={recordingConsentConfirmed} onRecordingChange={active=>{if(active)onPauseBlockedChange?.(true);setConversationRecording(active);}} />
        </div>
        {fieldCapture && <p className="mt-2 text-xs text-slate-600">Up to 5 minutes per recording. Stop before saving or closing. Keep this page open until audio uploads; a reload does not recover unsaved audio. Audio is private; automatic transcription is off.</p>}
      </div>

      {!simpleVisit && <div className="rounded-lg border border-sky-100 bg-sky-50/60 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <Label className="text-sm font-medium text-slate-800">Products discussed</Label>
            <p className="mt-0.5 text-xs text-slate-500">Select only products explicitly discussed. Campaign availability does not pre-fill homeowner interest.</p>
          </div>
          {activeCampaignQuery.data?.campaign && <span className="text-xs font-medium text-sky-700">Server campaign: {activeCampaignQuery.data.campaign.name}</span>}
        </div>
        {productsQuery.isLoading ? <p className="mt-3 text-xs text-slate-500">Loading product catalog…</p> : productsQuery.error ? <p className="mt-3 text-xs text-amber-700">Product catalog unavailable. Visit can still be saved without product interest.</p> : <div className="mt-3 space-y-2">
          {visitProducts.map((product) => {
            const selected = productInterests[product.id];
            const campaignRole = campaignProducts.get(product.code);
            return <div key={product.id} className="rounded-md border border-sky-100 bg-white p-2.5">
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-800">
                <input type="checkbox" checked={!!selected} onChange={() => toggleProductInterest(product.id)} className="h-4 w-4 accent-emerald-600" />
                <span>{product.name}</span>
                {campaignRole && <span className="text-[11px] font-normal uppercase tracking-wide text-slate-400">campaign {campaignRole === "offer_only" ? "offer only" : "available"}</span>}
              </label>
              {selected && <div className="grid gap-2 pt-2 sm:grid-cols-2">
                <select aria-label={`${product.name} interest level`} value={selected.interestLevel ?? ""} onChange={(event) => updateProductInterest(product.id, "interestLevel", event.target.value)} className="min-h-10 rounded-md border border-slate-200 bg-white px-2 text-xs">
                  <option value="">Interest level (optional)</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option><option value="unknown">Unknown</option>
                </select>
                <select aria-label={`${product.name} result`} value={selected.result ?? ""} onChange={(event) => updateProductInterest(product.id, "result", event.target.value)} className="min-h-10 rounded-md border border-slate-200 bg-white px-2 text-xs">
                  <option value="">Conversation result (optional)</option><option value="interested">Interested</option><option value="not_interested">Not interested</option><option value="callback">Callback</option><option value="booked">Booked</option>
                </select>
              </div>}
            </div>;
          })}
          {visitProducts.length === 0 && <p className="text-xs text-slate-500">No active products are available.</p>}
        </div>}
      </div>}

      </fieldset>
      <div className="flex gap-2">
        {(submissionLocked||!autoSaveQuick||!(outcome==='not_home'||outcome==='not_interested')||createMutation.isError||!!handoffError)&&<Button
          onClick={()=>handleSubmit()}
          disabled={preparingPhotos || createMutation.isPending || !draftLoaded || (!submissionLocked && (readOnly || !outcome || conversationRecording || (!!pendingConversation && !recordingConsentConfirmed)))}
          style={{ minHeight: "44px" }}
          className="flex-1"
        >
          {createMutation.isPending ? "Saving..." : autoSaveQuick&&(outcome==='not_home'||outcome==='not_interested')?'Retry save':"Log Visit"}
        </Button>}
        {!autoSaveQuick&&<Button variant="outline" onClick={onCancel ?? onDone} disabled={conversationRecording||createMutation.isPending} style={{ minHeight: "44px" }}>Cancel</Button>}
      </div>
    </div>
  );
}
