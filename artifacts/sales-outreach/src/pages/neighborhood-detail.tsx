import { useState, useRef, useEffect, useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Neighborhood, type HomeRecord, type TeamUser } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/lib/use-session";
import { VisitLogForm } from "@/components/visit-form";
import { STATUS_META, formatDateTime } from "@/pages/rep-board";
import {
  Flame,
  DollarSign,
  Home,
  Calendar,
  Zap,
  Sun,
  Navigation,
  MapPin,
  Crosshair,
  Clock,
  Users,
  Key,
  Wrench,
  X,
  Loader2,
} from "lucide-react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// ---- Street-level map with tap-to-geocode and home status pins ----
function NeighborhoodDetailMap({
  centerLng,
  centerLat,
  nb,
  homes,
  hull,
  zoneColor,
  onMapClick,
}: {
  centerLng: number;
  centerLat: number;
  nb: Neighborhood;
  homes: HomeRecord[];
  hull: number[][] | null;
  zoneColor: string | null;
  onMapClick?: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const clickMarkerRef = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "&copy; OpenStreetMap contributors",
          },
        },
        layers: [
          {
            id: "osm-tiles",
            type: "raster",
            source: "osm",
            minzoom: 0,
            maxzoom: 19,
          },
        ],
      },
      center: [centerLng, centerLat],
      zoom: 16.5,
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;

    // Build hull GeoJSON source data
    const hullFeature = hull && hull.length >= 3
      ? {
          type: "FeatureCollection" as const,
          features: [
            {
              type: "Feature" as const,
              properties: { zoneColor: zoneColor ?? "#3b82f6" },
              geometry: {
                type: "Polygon" as const,
                coordinates: [[...hull, hull[0]]],
              },
            },
          ],
        }
      : null;

    map.on("load", () => {
      // Hull fill + outline (under everything)
      if (hullFeature) {
        map.addSource("nb-hull", {
          type: "geojson",
          data: hullFeature,
        });

        map.addLayer({
          id: "nb-hull-fill",
          type: "fill",
          source: "nb-hull",
          paint: {
            "fill-color": ["get", "zoneColor"],
            "fill-opacity": 0.2,
          },
        });

        map.addLayer({
          id: "nb-hull-outline",
          type: "line",
          source: "nb-hull",
          paint: {
            "line-color": ["get", "zoneColor"],
            "line-width": 2,
            "line-opacity": 0.8,
          },
        });
      }

      // Marker at neighborhood center
      const el = document.createElement("div");
      el.style.cssText = `
        width: 24px;
        height: 24px;
        border-radius: 50%;
        background: #0f172a;
        border: 3px solid white;
        box-shadow: 0 2px 6px rgba(0,0,0,0.4);
      `;

      const popup = new maplibregl.Popup({ offset: 25 }).setHTML(
        `<div style="font-weight:600;font-size:14px;">${nb.name}</div>` +
          `<div style="font-size:12px;color:#64748b;margin-top:2px;">${nb.startAddress || nb.city + ", " + nb.zip}</div>`,
      );

      new maplibregl.Marker({ element: el })
        .setLngLat([nb.longitude || centerLng, nb.latitude || centerLat])
        .setPopup(popup)
        .addTo(map);

      // Home status markers
      const PIN_COLORS: Record<string, string> = {
        callback_due: "#f59e0b",
        booked: "#10b981",
        retry_not_home: "#94a3b8",
        to_knock: "#0ea5e9",
        not_interested: "#ef4444",
      };

      for (const home of homes) {
        if (home.latitude == null || home.longitude == null) continue;
        const color = PIN_COLORS[home.currentStatus] ?? "#64748b";

        const pinEl = document.createElement("div");
        pinEl.style.cssText = `
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: ${color};
          border: 3px solid white;
          box-shadow: 0 2px 6px rgba(0,0,0,0.4);
          cursor: pointer;
        `;

        const statusLabel = home.currentStatus.replace(/_/g, " ");
        const addrShort =
          home.displayAddress.split(",")[0] ?? home.displayAddress;
        const appt = home.bookedForAt
          ? `<div style="font-size:11px;color:#10b981;margin-top:2px;font-weight:600;">Appt: ${new Date(home.bookedForAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>`
          : "";

        const homePopup = new maplibregl.Popup({
          offset: 20,
          closeButton: false,
        }).setHTML(
          `<div style="font-weight:600;font-size:13px;">${addrShort}</div>` +
            `<div style="font-size:11px;color:#64748b;text-transform:capitalize;margin-top:1px;">${statusLabel}</div>` +
            (home.contactName
              ? `<div style="font-size:11px;color:#64748b;margin-top:1px;">${home.contactName}</div>`
              : "") +
            appt,
        );

        new maplibregl.Marker({ element: pinEl })
          .setLngLat([home.longitude, home.latitude])
          .setPopup(homePopup)
          .addTo(map);
      }
    });

    // Tap handler for reverse geocoding
    map.on("click", (e) => {
      const { lat, lng } = e.lngLat;

      // Place a temporary marker at the tapped spot
      if (clickMarkerRef.current) {
        clickMarkerRef.current.remove();
      }
      const tapEl = document.createElement("div");
      tapEl.style.cssText = `
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: #10b981;
        border: 3px solid white;
        box-shadow: 0 2px 6px rgba(0,0,0,0.4);
      `;
      clickMarkerRef.current = new maplibregl.Marker({ element: tapEl })
        .setLngLat([lng, lat])
        .addTo(map);

      onMapClick?.(lat, lng);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      clickMarkerRef.current = null;
    };
  }, [centerLat, centerLng, nb, homes, hull, zoneColor, onMapClick]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full rounded-xl overflow-hidden border border-slate-200"
      style={{ minHeight: "288px" }}
    />
  );
}

// ---- Bottom sheet modal ----
function VisitSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

type ScoreBreakdownRow = {
  label: string;
  value: number;
  max: number;
  icon: typeof Home;
  source: string | undefined;
  sourceLabel: string | undefined;
  detail: string | undefined;
};

function summarizeProvenance(note: string | null | undefined): string | null {
  if (!note) return null;

  const cleaned = note
    .replace(/County source:\s*https?:\/\/\S+\.?/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  const sentences =
    cleaned
      .match(/[^.!?]+[.!?]?/g)
      ?.map((part) => part.trim())
      .filter(Boolean) ?? [];
  return sentences.slice(0, 2).join(" ").trim() || null;
}

function ScoreRow({
  label,
  value,
  max,
  icon: Icon,
  source,
  sourceLabel,
  detail,
}: ScoreBreakdownRow) {
  const pct = Math.min((value / max) * 100, 100);
  const sourceColor =
    source === "parcel"
      ? "text-emerald-600 bg-emerald-50"
      : source === "tract"
        ? "text-blue-600 bg-blue-50"
        : source === "door"
          ? "text-purple-600 bg-purple-50"
          : "text-slate-400";
  return (
    <div>
      <div className="flex items-center gap-3">
        <Icon className="h-4 w-4 text-slate-400 shrink-0" />
        <div className="flex-1">
          <div className="flex justify-between text-sm">
            <span className="text-slate-600">{label}</span>
            <span className="font-medium text-slate-900">
              {value}/{max}
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
      {sourceLabel && (
        <div className="ml-7 mt-0.5 flex items-center gap-1.5">
          <span
            className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${sourceColor}`}
          >
            {sourceLabel}
          </span>
          {detail && (
            <span className="text-[10px] text-slate-400">{detail}</span>
          )}
        </div>
      )}
    </div>
  );
}

type GpsState = "idle" | "locating" | "success" | "failed";

// ---- Home status row for neighborhood detail ----
function NeighborhoodHomeRow({ home }: { home: HomeRecord }) {
  const meta = STATUS_META[home.currentStatus] ?? STATUS_META.to_knock;
  return (
    <Card className="p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
            <p className="font-medium text-slate-900 text-sm truncate">
              {home.displayAddress}
            </p>
          </div>
          <div className="mt-1 space-y-0.5 text-xs text-slate-500">
            {home.lastVisitedAt && (
              <p>
                Last: {home.lastOutcome?.replace(/_/g, " ") || "visit"} on{" "}
                {formatDateTime(home.lastVisitedAt)}
              </p>
            )}
            {home.bookedForAt && (
              <p className="font-medium text-emerald-700">
                Appointment: {formatDateTime(home.bookedForAt)}
              </p>
            )}
            {home.openTask && (
              <p>
                {home.openTask.title}
                {home.openTask.dueAt
                  ? ` - ${formatDateTime(home.openTask.dueAt)}`
                  : ""}
              </p>
            )}
            {home.contactName && <p>Contact: {home.contactName}</p>}
          </div>
        </div>
        <Badge className={`shrink-0 ${meta.color}`}>{meta.label}</Badge>
      </div>
    </Card>
  );
}

function AssignmentChip({ label, tone = "slate" }: { label: string; tone?: "emerald" | "blue" | "amber" | "slate" }) {
  const toneClass =
    tone === "emerald"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : tone === "blue"
        ? "bg-blue-50 text-blue-700 border-blue-200"
        : tone === "amber"
          ? "bg-amber-50 text-amber-700 border-amber-200"
          : "bg-slate-50 text-slate-700 border-slate-200";

  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${toneClass}`}>
      {label}
    </span>
  );
}

export default function NeighborhoodDetail({
  params,
}: {
  params: { id: string };
}) {
  const id = parseInt(params.id);
  const { toast } = useToast();
  const { session } = useSession();
  const queryClient = useQueryClient();
  const [selectedRepId, setSelectedRepId] = useState<string>("");

  const { data, isLoading } = useQuery({
    queryKey: ["neighborhood", id],
    queryFn: () => api.getNeighborhood(id),
  });

  const { data: neighborhoodHomes } = useQuery({
    queryKey: ["neighborhood-homes", id],
    queryFn: () => api.getHomes({ neighborhoodId: id }),
  });

  const { data: assignmentSummary } = useQuery({
    queryKey: ["neighborhood-assignments", id],
    queryFn: () => api.getNeighborhoodAssignments(id),
  });

  const { data: teamData } = useQuery({
    queryKey: ["team-data"],
    queryFn: () => api.getTeamData(),
    enabled: session?.role === "manager",
  });

  const activeReps: TeamUser[] =
    teamData?.users.filter((user) => user.role === "rep" && !user.deactivatedAt) ?? [];

  const refetchAssignmentViews = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["neighborhood-assignments", id] }),
      queryClient.invalidateQueries({ queryKey: ["neighborhood", id] }),
      queryClient.invalidateQueries({ queryKey: ["neighborhood-homes", id] }),
    ]);
  };

  const requestAccessMutation = useMutation({
    mutationFn: () => api.requestNeighborhoodAccess(id),
    onSuccess: async () => {
      await refetchAssignmentViews();
      toast({
        title: "Request sent",
        description: "Manager approval is now required before you can knock this neighborhood.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not request access",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const assignRepMutation = useMutation({
    mutationFn: ({ repUserId, assignmentType }: { repUserId: number; assignmentType: "primary" | "shared" }) =>
      api.assignNeighborhoodRep(id, { repUserId, assignmentType }),
    onSuccess: async (_, variables) => {
      await refetchAssignmentViews();
      setSelectedRepId("");
      toast({
        title: variables.assignmentType === "primary" ? "Zone owner assigned" : "Rep approved to knock",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Assignment failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const removeAssignmentMutation = useMutation({
    mutationFn: (assignmentId: number) => api.removeNeighborhoodAssignment(id, assignmentId),
    onSuccess: async () => {
      await refetchAssignmentViews();
      toast({ title: "Assignment removed" });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not remove assignment",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const approveRequestMutation = useMutation({
    mutationFn: (requestId: number) => api.approveNeighborhoodRequest(requestId),
    onSuccess: async () => {
      await refetchAssignmentViews();
      toast({ title: "Request approved" });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not approve request",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const denyRequestMutation = useMutation({
    mutationFn: (requestId: number) => api.denyNeighborhoodRequest(requestId),
    onSuccess: async () => {
      await refetchAssignmentViews();
      toast({ title: "Request denied" });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not deny request",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // GPS + form state
  const [gpsState, setGpsState] = useState<GpsState>("idle");
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [reverseGeocoding, setReverseGeocoding] = useState(false);
  const [prefillAddress, setPrefillAddress] = useState("");
  const [prefillCoords, setPrefillCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [showVisitForm, setShowVisitForm] = useState(false);

  // Geocode startAddress for tighter map center
  const [mapCenter, setMapCenter] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  useEffect(() => {
    if (!data) return;
    if (data.startAddress) {
      api
        .geocode(`${data.startAddress}, ${data.city}, ${data.zip}`)
        .then((coords) =>
          setMapCenter({ lat: coords.latitude, lng: coords.longitude }),
        )
        .catch(() => {
          if (data.latitude && data.longitude) {
            setMapCenter({ lat: data.latitude, lng: data.longitude });
          }
        });
    } else if (data.latitude && data.longitude) {
      setMapCenter({ lat: data.latitude, lng: data.longitude });
    }
  }, [data]);

  // --- GPS "Log This Door" ---
  const handleLogWithGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsState("failed");
      setPrefillAddress("");
      setSourceLabel("GPS unavailable -- enter address manually");
      setShowVisitForm(true);
      return;
    }

    setGpsState("locating");
    setGpsAccuracy(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        const accuracy = pos.coords.accuracy;
        setGpsAccuracy(Math.round(accuracy));
        setGpsState("success");
        setPrefillCoords({ lat: latitude, lng: longitude });
        setReverseGeocoding(true);

        try {
          const result = await api.reverseGeocode(latitude, longitude);
          setPrefillAddress(result.address);
          setSourceLabel(
            `GPS ${Math.round(accuracy)}m accuracy${result.address ? "" : " -- address not found"}`,
          );
        } catch {
          setPrefillAddress("");
          setSourceLabel(
            `GPS ${Math.round(accuracy)}m accuracy -- address lookup failed`,
          );
        } finally {
          setReverseGeocoding(false);
          setShowVisitForm(true);
        }
      },
      (err) => {
        setGpsState("failed");
        setPrefillAddress("");
        setPrefillCoords(null);
        setGpsAccuracy(null);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied -- enter address manually"
            : "GPS unavailable -- enter address manually";
        setSourceLabel(msg);
        setShowVisitForm(true);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  }, []);

  // --- Map tap to reverse geocode ---
  const handleMapClick = useCallback(async (lat: number, lng: number) => {
    setReverseGeocoding(true);
    setSourceLabel("Looking up tapped location...");
    setPrefillAddress("");
    setPrefillCoords({ lat, lng });
    setShowVisitForm(true);

    try {
      const result = await api.reverseGeocode(lat, lng);
      setPrefillAddress(result.address);
      setSourceLabel("Tapped on map");
    } catch {
      setPrefillAddress("");
      setSourceLabel("Address lookup failed -- enter manually");
    } finally {
      setReverseGeocoding(false);
    }
  }, []);

  const closeVisitForm = useCallback(() => {
    setShowVisitForm(false);
    setGpsState("idle");
    setGpsAccuracy(null);
    setPrefillAddress("");
    setPrefillCoords(null);
    setSourceLabel("");
  }, []);

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (!data) {
    return <p className="text-slate-500">Subdivision not found</p>;
  }

  let rawBreakdown: Record<string, unknown> | null = null;
  if (data.scoreBreakdown) {
    try {
      rawBreakdown = JSON.parse(data.scoreBreakdown);
    } catch {
      // ignore
    }
  }

  const scoreRows: ScoreBreakdownRow[] = Array.isArray(rawBreakdown?.rows)
    ? rawBreakdown.rows.reduce<ScoreBreakdownRow[]>((rows, row) => {
        if (!row || typeof row !== "object") return rows;
        const label = typeof row.label === "string" ? row.label : null;
        const value = typeof row.value === "number" ? row.value : null;
        const max = typeof row.max === "number" ? row.max : null;
        const iconName = typeof row.icon === "string" ? row.icon : "home";
        const source = typeof row.source === "string" ? row.source : undefined;
        const sourceLabel =
          typeof row.sourceLabel === "string" ? row.sourceLabel : undefined;
        const detail = typeof row.detail === "string" ? row.detail : undefined;
        const iconMap: Record<string, typeof Home> = {
          home: Home,
          dollar: DollarSign,
          map: MapPin,
          clock: Clock,
          flame: Flame,
          users: Users,
          key: Key,
          wrench: Wrench,
        };
        const icon = iconMap[iconName] ?? Home;
        if (!label || value == null || max == null) return rows;
        rows.push({ label, value, max, icon, source, sourceLabel, detail });
        return rows;
      }, [])
    : [];

  const scoreSourceLabel =
    typeof rawBreakdown?.sourceLabel === "string"
      ? rawBreakdown.sourceLabel
      : "ACS 2020-2024 data";
  const entityLabel =
    typeof rawBreakdown?.entityType === "string"
      ? rawBreakdown.entityType
      : "neighborhood";
  const provenanceNote = summarizeProvenance(data.notes);

  const visits = data.visits || [];

  // Build directions URL
  const destQuery = data.startAddress
    ? encodeURIComponent(`${data.startAddress}, ${data.city}, ${data.zip}`)
    : `${data.latitude},${data.longitude}`;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${destQuery}`;

  const hasCoords = !!(mapCenter || (data.latitude && data.longitude));
  const canLogDoors = assignmentSummary?.currentUserCanLogDoors ?? session?.role === "manager";
  const assignmentLoading = !assignmentSummary;
  const selectedRepNumericId = Number(selectedRepId);
  const canAssignSelectedRep = Number.isInteger(selectedRepNumericId) && selectedRepNumericId > 0;
  const pendingRequests = assignmentSummary?.pendingRequests ?? [];

  const handleBlockedLogAttempt = () => {
    toast({
      title: "Not assigned to this neighborhood",
      description:
        "You are not assigned to this neighborhood. Leave this neighborhood or request manager approval to knock it.",
      variant: "destructive",
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">{data.name}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {data.city}, {data.zip}{" "}
              {data.county ? ` - ${data.county} County` : ""}
            </p>
            {data.startAddress && (
              <p className="text-sm text-slate-400 mt-1 flex items-center gap-1">
                <MapPin className="h-3 w-3" /> Start: {data.startAddress}
              </p>
            )}
          </div>
          <div className="text-right shrink-0 ml-3">
            <div className="text-3xl font-bold text-slate-900">
              {data.knockScore}
            </div>
            <div className="text-xs text-slate-400">Knock Score</div>
          </div>
        </div>
        <div className="mt-2">
          <Badge className="capitalize">{data.scoreTier}</Badge>
          <span className="ml-2 text-sm text-slate-400">
            {data.doorsKnocked} doors knocked
          </span>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Neighborhood coverage</h2>
            <p className="mt-1 text-sm text-slate-500">
              Assign a zone owner, approve extra reps to knock here, and control who can log doors here.
            </p>
          </div>
          <Users className="h-5 w-5 text-slate-400" />
        </div>

        {assignmentLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Primary rep</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {assignmentSummary?.primaryRep ? (
                    <AssignmentChip label={assignmentSummary.primaryRep.name} tone="emerald" />
                  ) : (
                    <AssignmentChip label="Unassigned" tone="amber" />
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Approved to knock</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {assignmentSummary?.sharedReps.length ? (
                    assignmentSummary.sharedReps.map((rep) => (
                      <div key={rep.assignmentId} className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
                        <AssignmentChip label={rep.name} tone="blue" />
                        {session?.role === "manager" && (
                          <button
                            type="button"
                            className="text-xs font-medium text-slate-500 hover:text-red-600"
                            onClick={() => removeAssignmentMutation.mutate(rep.assignmentId)}
                            disabled={removeAssignmentMutation.isPending}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))
                  ) : (
                    <AssignmentChip label="No additional reps approved" />
                  )}
                </div>
              </div>

              {session?.role === "manager" && assignmentSummary?.primaryRep && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-600">Current primary: {assignmentSummary.primaryRep.name}</span>
                    <button
                      type="button"
                      className="text-xs font-medium text-slate-500 hover:text-red-600"
                      onClick={() => removeAssignmentMutation.mutate(assignmentSummary.primaryRep!.assignmentId)}
                      disabled={removeAssignmentMutation.isPending}
                    >
                      Clear primary
                    </button>
                  </div>
                </div>
              )}
            </div>

            {session?.role === "manager" ? (
              <div className="space-y-4 rounded-xl border border-slate-200 p-4">
                <div>
                  <p className="text-sm font-medium text-slate-900">Assign reps</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Choose a rep, then set them as the zone owner or approve them to knock here.
                  </p>
                </div>
                <select
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                  value={selectedRepId}
                  onChange={(event) => setSelectedRepId(event.target.value)}
                >
                  <option value="">Select a rep...</option>
                  {activeReps.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.username}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    onClick={() => assignRepMutation.mutate({ repUserId: selectedRepNumericId, assignmentType: "primary" })}
                    disabled={!canAssignSelectedRep || assignRepMutation.isPending}
                    className="bg-slate-900 text-white hover:bg-slate-800"
                  >
                    Set primary
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => assignRepMutation.mutate({ repUserId: selectedRepNumericId, assignmentType: "shared" })}
                    disabled={!canAssignSelectedRep || assignRepMutation.isPending}
                  >
                    Approve to knock
                  </Button>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium text-slate-900">Pending access requests</p>
                  {pendingRequests.length === 0 ? (
                    <p className="text-sm text-slate-500">No pending requests.</p>
                  ) : (
                    pendingRequests.map((request) => (
                      <div key={request.requestId} className="rounded-lg border border-slate-200 p-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="font-medium text-slate-900">{request.requestedByName}</p>
                            <p className="text-xs text-slate-500">Requested {formatDateTime(request.requestedAt)}</p>
                            {request.note && <p className="mt-1 text-sm text-slate-600">{request.note}</p>}
                          </div>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => approveRequestMutation.mutate(request.requestId)}
                              disabled={approveRequestMutation.isPending}
                              className="bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              Approve
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => denyRequestMutation.mutate(request.requestId)}
                              disabled={denyRequestMutation.isPending}
                            >
                              Deny
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : !assignmentSummary?.currentUserIsAssigned ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-start gap-3">
                  <Key className="mt-0.5 h-5 w-5 text-amber-600" />
                  <div className="space-y-3">
                    <div>
                      <p className="font-medium text-amber-900">You are not assigned to knock here</p>
                      <p className="mt-1 text-sm text-amber-800">
                        Leave this neighborhood or request manager approval before logging doors.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => requestAccessMutation.mutate()}
                      disabled={assignmentSummary?.currentUserHasPendingRequest || requestAccessMutation.isPending}
                      className="bg-amber-600 text-white hover:bg-amber-700"
                    >
                      {assignmentSummary?.currentUserHasPendingRequest ? "Request pending" : "Request access"}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-sm font-medium text-emerald-900">
                  You are cleared to knock in this neighborhood.
                </p>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Map + Actions */}
      {hasCoords && (
        <div className="space-y-3">
          <NeighborhoodDetailMap
            centerLat={mapCenter?.lat ?? data.latitude!}
            centerLng={mapCenter?.lng ?? data.longitude!}
            nb={data}
            homes={neighborhoodHomes ?? []}
            hull={data.hull}
            zoneColor={data.zoneColor}
            onMapClick={handleMapClick}
          />

          {/* Log This Door + Directions */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              size="lg"
              className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
              style={{ minHeight: "52px" }}
              onClick={canLogDoors ? handleLogWithGps : handleBlockedLogAttempt}
              disabled={gpsState === "locating" || assignmentLoading}
            >
              {gpsState === "locating" ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Getting location...
                </>
              ) : (
                <>
                  <Crosshair className="mr-2 h-5 w-5" />
                  Log This Door
                </>
              )}
            </Button>
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block"
            >
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                style={{ minHeight: "52px" }}
              >
                <Navigation className="mr-2 h-5 w-5" />
                Get Directions
              </Button>
            </a>
          </div>

          {/* GPS accuracy indicator */}
          {gpsAccuracy != null && (
            <p className="text-xs text-slate-400 text-center">
              GPS accuracy: ~{gpsAccuracy}m
              {gpsAccuracy > 30 &&
                " (step closer to the door for better accuracy)"}
            </p>
          )}

          {/* Tap hint */}
          <p className="text-center text-xs text-slate-400">
            Tip: tap any spot on the map to log that door
          </p>
        </div>
      )}

      {/* Key Stats Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-3">
          <p className="text-xs text-slate-400">Median Income</p>
          <p className="text-lg font-semibold text-slate-900">
            {data.medianIncome
              ? `$${(data.medianIncome / 1000).toFixed(0)}K`
              : "--"}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-400">Median Home Value</p>
          <p className="text-lg font-semibold text-slate-900">
            {data.medianHomeValue
              ? `$${(data.medianHomeValue / 1000).toFixed(0)}K`
              : "--"}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-400">Year Built Avg</p>
          <p className="text-lg font-semibold text-slate-900">
            {data.yearBuiltAvg || "--"}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-400">Owner Occupied</p>
          <p className="text-lg font-semibold text-slate-900">
            {data.ownerOccupancyPct != null
              ? `${data.ownerOccupancyPct.toFixed(0)}%`
              : "--"}
          </p>
        </Card>
      </div>

      {/* Data Provenance */}
      {provenanceNote && (
        <Card className="border-slate-200 bg-slate-50 p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400">
            Data provenance
          </p>
          <p className="mt-2 text-sm text-slate-600">{provenanceNote}</p>
        </Card>
      )}

      {/* Score Breakdown */}
      {scoreRows.length > 0 && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Score Breakdown</h2>
            <span className="text-xs text-slate-400 text-right">
              {scoreSourceLabel}
            </span>
          </div>
          {scoreRows.map((row) => (
            <ScoreRow
              key={row.label}
              label={row.label}
              value={row.value}
              max={row.max}
              icon={row.icon}
              source={row.source}
              sourceLabel={row.sourceLabel}
              detail={row.detail}
            />
          ))}
        </Card>
      )}

      {/* Home Status */}
      <div>
        <h2 className="font-semibold text-slate-900 mb-3">
          Doors in This Area{" "}
          {neighborhoodHomes && `(${neighborhoodHomes.length})`}
        </h2>
        {!neighborhoodHomes || neighborhoodHomes.length === 0 ? (
          <Card className="p-6 text-center text-slate-400 border-dashed">
            No doors tracked yet. Log a visit to see home status here.
          </Card>
        ) : (
          <div className="space-y-2">
            {neighborhoodHomes.map((home) => (
              <NeighborhoodHomeRow key={home.id} home={home} />
            ))}
          </div>
        )}
      </div>

      {/* Visit Form Bottom Sheet */}
      <VisitSheet
        open={showVisitForm}
        onClose={closeVisitForm}
        title={reverseGeocoding ? "Looking up address..." : "Log Door Knock"}
      >
        {reverseGeocoding ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            <span className="ml-2 text-slate-500">Getting address...</span>
          </div>
        ) : (
          <VisitLogForm
            neighborhoodId={id}
            onDone={closeVisitForm}
            initialAddress={prefillAddress}
            initialLat={prefillCoords?.lat}
            initialLng={prefillCoords?.lng}
            sourceLabel={sourceLabel}
          />
        )}
      </VisitSheet>
    </div>
  );
}
