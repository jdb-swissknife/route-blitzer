import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type VisitMedia } from "@/lib/api";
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (blob.size < 1000) return;
        const reader = new FileReader();
        reader.onload = () => {
          uploadMutation.mutate({
            type: "audio",
            base64: reader.result as string,
            filename: `voice-${Date.now()}.webm`,
            mimeType: "audio/webm",
          });
        };
        reader.readAsDataURL(blob);
      };
      recorder.start();
      mediaRef.current = recorder;
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch {
      toast({ title: "Microphone access denied", variant: "destructive" });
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
          : "Record Voice"}
    </Button>
  );
}

// --- Media Gallery ---
export function MediaGallery({ visitId }: { visitId: number }) {
  const { data: media } = useQuery({
    queryKey: ["media", visitId],
    queryFn: () => api.getMedia(visitId),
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
            <div key={m.id} className="flex items-center gap-2">
              <audio controls src={m.url} className="h-8 w-full" />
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
  const [createdVisitId, setCreatedVisitId] = useState<number | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { session } = useSession();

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
          toast({ title: msg });
        } catch (err) {
          toast({
            title: "Visit logged, appointment failed",
            description: err instanceof Error ? err.message : "Appointment not created",
            variant: "destructive",
          });
        }
      } else {
        toast({ title: "Visit logged - add photos/voice below" });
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
    });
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
