import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type VisitMedia, type VisitProductInterestInput } from "@/lib/api";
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

// --- Photo Uploader ---
export function PhotoUploader({ visitId }: { visitId: number }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);

  const uploadMutation = useMutation({
    mutationFn: (data: { type: "photo"; base64: string; filename: string; mimeType: string }) =>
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
}: {
  onReady: (recording: PendingConversation) => void;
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
      streamRef.current = stream;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stopTracks();
        const type = recorder.mimeType || mimeType || "audio/webm";
        const extension = type.includes("mp4") ? "m4a" : "webm";
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size < 1000) {
          toast({ title: "Conversation recording was too short", variant: "destructive" });
          return;
        }
        onReady({ blob, filename: `conversation-${Date.now()}.${extension}`, mimeType: type });
        setReady(true);
      };
      recorder.start();
      mediaRef.current = recorder;
      setRecording(true);
      setReady(false);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((value) => value + 1), 1000);
    } catch (error) {
      stopTracks();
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
      mediaRef.current?.stop();
      stopTracks();
    };
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant={recording ? "destructive" : "outline"}
        size="sm"
        onClick={recording ? stopRecording : startRecording}
      >
        {recording ? <MicOff className="mr-1.5 h-4 w-4" /> : <Mic className="mr-1.5 h-4 w-4" />}
        {recording
          ? `Stop (${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")})`
          : ready
            ? "Record Again"
            : "Record Conversation"}
      </Button>
      {ready && <span className="text-xs font-medium text-emerald-700">Ready — will save with this visit</span>}
    </div>
  );
}

// --- Media Gallery ---
export function MediaGallery({ visitId }: { visitId: number }) {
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
  onDone,
  initialAddress = "",
  initialLat,
  initialLng,
  sourceLabel,
}: {
  neighborhoodId: number;
  onDone: () => void;
  initialAddress?: string;
  initialLat?: number;
  initialLng?: number;
  sourceLabel?: string;
}) {
  const [outcome, setOutcome] = useState<string | null>(null);
  const [address, setAddress] = useState(initialAddress);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [hvacAge, setHvacAge] = useState("");
  const [hvacCondition, setHvacCondition] = useState<string>("");
  const [roofCondition, setRoofCondition] = useState<string>("");
  const [hasGas, setHasGas] = useState<string>("");
  const [heareEligible, setHeareEligible] = useState<string>("unknown");
  const [nextActionDate, setNextActionDate] = useState("");
  const [closerChoice, setCloserChoice] = useState<string>("manager"); // self | manager | user:<id>
  const [notes, setNotes] = useState("");
  const [productInterests, setProductInterests] = useState<Record<number, VisitProductInterestInput>>({});
  const [pendingConversation, setPendingConversation] = useState<PendingConversation | null>(null);
  const [createdVisitId, setCreatedVisitId] = useState<number | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { session } = useSession();

  const productsQuery = useQuery({ queryKey: ["visit-products"], queryFn: api.getProducts, enabled: session !== null });
  const activeCampaignQuery = useQuery({ queryKey: ["active-campaign"], queryFn: api.getActiveCampaign, enabled: session !== null });
  const activeCampaignId = activeCampaignQuery.data?.campaign?.id;
  const activeCampaignDetailQuery = useQuery({
    queryKey: ["active-campaign-detail", activeCampaignId],
    queryFn: () => api.getCampaign(activeCampaignId!),
    enabled: activeCampaignId !== undefined,
  });
  const campaignProducts = new Map(
    (activeCampaignDetailQuery.data?.campaign.products ?? []).map((product) => [product.code, product.role]),
  );

  // Fetch available closers (loaded lazily when outcome=book)
  const { data: closersData } = useQuery({
    queryKey: ["closers"],
    queryFn: () => api.getClosers(),
    enabled: outcome === "book",
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      api.createVisit({ ...data, neighborhoodId } as never),
    onSuccess: async (visit) => {
      queryClient.invalidateQueries({ queryKey: ["visits"] });
      queryClient.invalidateQueries({ queryKey: ["homes"] });
      queryClient.invalidateQueries({ queryKey: ["neighborhood", neighborhoodId] });
      queryClient.invalidateQueries({ queryKey: ["neighborhood-homes", neighborhoodId] });

      let conversationSaved = false;
      let conversationError: string | null = null;
      if (pendingConversation) {
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error("Could not read the conversation recording"));
            reader.readAsDataURL(pendingConversation.blob);
          });
          await api.uploadMedia(visit.id, {
            type: "audio",
            base64,
            filename: pendingConversation.filename,
            mimeType: pendingConversation.mimeType,
          });
          conversationSaved = true;
          queryClient.invalidateQueries({ queryKey: ["media", visit.id] });
        } catch (error) {
          conversationError = error instanceof Error ? error.message : "Conversation recording could not be saved";
        }
        setPendingConversation(null);
      }

      // If booking, always create the appointment. closerChoice determines who gets assigned:
      // - "self" => assign to current user
      // - "user:N" => assign to that user
      // - "manager" => no closer (triggers real-time manager alert)
      if (visit.outcome === "book" && visit.nextActionDate) {
        try {
          const closerUserId =
            closerChoice === "self"
              ? closersData?.currentUserId
              : closerChoice.startsWith("user:")
                ? Number(closerChoice.slice(5))
                : undefined; // "manager" => null closer
          await api.createAppointment({
            homeVisitId: visit.id,
            closerUserId,
            scheduledAt: visit.nextActionDate,
          });
          queryClient.invalidateQueries({ queryKey: ["appointments"] });
          const msg =
            closerChoice === "manager"
              ? "Booked - manager will assign closer"
              : "Booked - appointment created";
          toast({
            title: msg,
            description: conversationSaved ? "Conversation recording saved." : conversationError ?? undefined,
            variant: conversationError ? "destructive" : undefined,
          });
        } catch (err) {
          toast({
            title: "Visit logged, appointment failed",
            description: err instanceof Error ? err.message : "Appointment not created",
            variant: "destructive",
          });
        }
      } else {
        toast({
          title: conversationSaved ? "Visit and conversation saved" : "Visit logged - add photos/voice below",
          description: conversationError ?? undefined,
          variant: conversationError ? "destructive" : undefined,
        });
      }
      setCreatedVisitId(visit.id);
    },
    onError: (err: Error) => {
      toast({ title: "Failed to log visit", description: err.message, variant: "destructive" });
    },
  });

  const handleSubmit = () => {
    if (!outcome) {
      toast({ title: "Select an outcome first", variant: "destructive" });
      return;
    }
    if (!address.trim()) {
      toast({ title: "Street address is required", variant: "destructive" });
      return;
    }
    if (outcome === "book" && !nextActionDate) {
      toast({ title: "Book requires an appointment date and time", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      outcome,
      streetAddress: address.trim(),
      contactName: contactName || undefined,
      contactPhone: contactPhone || undefined,
      hvacAge: hvacAge || undefined,
      hvacCondition: hvacCondition || undefined,
      roofCondition: roofCondition || undefined,
      hasGas: hasGas === "yes" ? true : hasGas === "no" ? false : undefined,
      heareEligible,
      latitude: initialLat,
      longitude: initialLng,
      nextActionDate: nextActionDate ? new Date(nextActionDate).toISOString() : undefined,
      notes: notes || undefined,
      productInterests: Object.values(productInterests),
    });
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

        <div className="flex gap-2 flex-wrap">
          <PhotoUploader visitId={createdVisitId} />
          <VoiceRecorder visitId={createdVisitId} />
        </div>

        <MediaGallery visitId={createdVisitId} />

        <div className="flex gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCreatedVisitId(null);
              setAddress("");
              setOutcome(null);
              setNextActionDate("");
              setProductInterests({});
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
      {sourceLabel && (
        <div className="text-xs text-slate-400">{sourceLabel}</div>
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
                onClick={() => setOutcome(o.key)}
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

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">Street Address</Label>
          <Input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="123 Main St"
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-xs">Contact Name</Label>
          <Input
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Homeowner name"
            className="mt-1"
          />
        </div>
      </div>

      {(outcome === "callback" || outcome === "book") && (
        <div>
          <Label className="text-xs">
            {outcome === "book" ? "Appointment date & time" : "Callback date & time (optional)"}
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
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="(555) 123-4567"
            className="mt-1"
          />
        </div>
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
        <div>
          <Label className="text-xs">Roof Condition (at door)</Label>
          <div className="mt-1 flex gap-2 flex-wrap">
            {[
              { v: "needs_replacement", label: "Needs Replacement" },
              { v: "aging", label: "Aging" },
              { v: "good", label: "Good" },
            ].map((opt) => (
              <button
                key={opt.v}
                type="button"
                onClick={() => setRoofCondition(opt.v === roofCondition ? "" : opt.v)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  roofCondition === opt.v ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"
                }`}
                style={{ minHeight: "44px" }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <Label className="text-xs">Notes</Label>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Conversation details, objections, next steps..."
          className="mt-1"
          rows={3}
        />
      </div>

      <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-3">
        <Label className="text-sm font-medium text-slate-800">Record the conversation</Label>
        <p className="mt-0.5 text-xs text-slate-500">Capture the interaction now. The recording will be attached to this visit and analyzed after saving.</p>
        <div className="mt-2">
          <ConversationRecorder onReady={setPendingConversation} />
        </div>
      </div>

      <div className="rounded-lg border border-sky-100 bg-sky-50/60 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <Label className="text-sm font-medium text-slate-800">Products discussed</Label>
            <p className="mt-0.5 text-xs text-slate-500">Select only products explicitly discussed. Campaign availability does not pre-fill homeowner interest.</p>
          </div>
          {activeCampaignQuery.data?.campaign && <span className="text-xs font-medium text-sky-700">Server campaign: {activeCampaignQuery.data.campaign.name}</span>}
        </div>
        {productsQuery.isLoading ? <p className="mt-3 text-xs text-slate-500">Loading product catalog…</p> : productsQuery.error ? <p className="mt-3 text-xs text-amber-700">Product catalog unavailable. Visit can still be saved without product interest.</p> : <div className="mt-3 space-y-2">
          {(productsQuery.data?.products ?? []).map((product) => {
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
          {(productsQuery.data?.products ?? []).length === 0 && <p className="text-xs text-slate-500">No active products are available.</p>}
        </div>}
      </div>

      <div className="flex gap-2">
        <Button
          onClick={handleSubmit}
          disabled={createMutation.isPending || !outcome}
          style={{ minHeight: "44px" }}
          className="flex-1"
        >
          {createMutation.isPending ? "Saving..." : "Log Visit"}
        </Button>
        <Button variant="outline" onClick={onDone} style={{ minHeight: "44px" }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
