import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Neighborhood } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { VisitLogForm } from "@/components/visit-form";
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
  X,
  Loader2,
} from "lucide-react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// ---- Street-level map with tap-to-geocode ----
function NeighborhoodDetailMap({
  centerLng,
  centerLat,
  nb,
  onMapClick,
}: {
  centerLng: number;
  centerLat: number;
  nb: Neighborhood;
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

    map.on("load", () => {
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
  }, [centerLat, centerLng, nb, onMapClick]);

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

function ScoreRow({
  label,
  value,
  max,
  icon: Icon,
}: {
  label: string;
  value: number;
  max: number;
  icon: typeof Flame;
}) {
  const pct = Math.min((value / max) * 100, 100);
  return (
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
  );
}

type GpsState = "idle" | "locating" | "success" | "failed";

export default function NeighborhoodDetail({ params }: { params: { id: string } }) {
  const id = parseInt(params.id);
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["neighborhood", id],
    queryFn: () => api.getNeighborhood(id),
  });

  // GPS + form state
  const [gpsState, setGpsState] = useState<GpsState>("idle");
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [reverseGeocoding, setReverseGeocoding] = useState(false);
  const [prefillAddress, setPrefillAddress] = useState("");
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [showVisitForm, setShowVisitForm] = useState(false);

  // Geocode startAddress for tighter map center
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!data) return;
    if (data.startAddress) {
      api
        .geocode(`${data.startAddress}, ${data.city}, ${data.zip}`)
        .then((coords) => setMapCenter({ lat: coords.latitude, lng: coords.longitude }))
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
        setReverseGeocoding(true);

        try {
          const result = await api.reverseGeocode(latitude, longitude);
          setPrefillAddress(result.address);
          setSourceLabel(
            `GPS ${Math.round(accuracy)}m accuracy${result.address ? "" : " -- address not found"}`,
          );
        } catch {
          setPrefillAddress("");
          setSourceLabel(`GPS ${Math.round(accuracy)}m accuracy -- address lookup failed`);
        } finally {
          setReverseGeocoding(false);
          setShowVisitForm(true);
        }
      },
      (err) => {
        setGpsState("failed");
        setPrefillAddress("");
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
  const handleMapClick = useCallback(
    async (lat: number, lng: number) => {
      setReverseGeocoding(true);
      setSourceLabel("Looking up tapped location...");
      setPrefillAddress("");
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
    },
    [],
  );

  const closeVisitForm = useCallback(() => {
    setShowVisitForm(false);
    setGpsState("idle");
    setGpsAccuracy(null);
    setPrefillAddress("");
    setSourceLabel("");
  }, []);

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (!data) {
    return <p className="text-slate-500">Neighborhood not found</p>;
  }

  let breakdown: Record<string, number> | null = null;
  if (data.scoreBreakdown) {
    try {
      breakdown = JSON.parse(data.scoreBreakdown);
    } catch {
      // ignore
    }
  }

  const visits = data.visits || [];

  // Build directions URL
  const destQuery = data.startAddress
    ? encodeURIComponent(`${data.startAddress}, ${data.city}, ${data.zip}`)
    : `${data.latitude},${data.longitude}`;
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${destQuery}`;

  const hasCoords = !!(mapCenter || (data.latitude && data.longitude));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">{data.name}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {data.city}, {data.zip} {data.county ? ` - ${data.county} County` : ""}
            </p>
            {data.startAddress && (
              <p className="text-sm text-slate-400 mt-1 flex items-center gap-1">
                <MapPin className="h-3 w-3" /> Start: {data.startAddress}
              </p>
            )}
          </div>
          <div className="text-right shrink-0 ml-3">
            <div className="text-3xl font-bold text-slate-900">{data.knockScore}</div>
            <div className="text-xs text-slate-400">Knock Score</div>
          </div>
        </div>
        <div className="mt-2">
          <Badge className="capitalize">{data.scoreTier}</Badge>
          <span className="ml-2 text-sm text-slate-400">{data.doorsKnocked} doors knocked</span>
        </div>
      </div>

      {/* Map + Actions */}
      {hasCoords && (
        <div className="space-y-3">
          <NeighborhoodDetailMap
            centerLat={mapCenter?.lat ?? data.latitude!}
            centerLng={mapCenter?.lng ?? data.longitude!}
            nb={data}
            onMapClick={handleMapClick}
          />

          {/* Log This Door + Directions */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              size="lg"
              className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
              style={{ minHeight: "52px" }}
              onClick={handleLogWithGps}
              disabled={gpsState === "locating"}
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
            <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="block">
              <Button variant="outline" size="lg" className="w-full" style={{ minHeight: "52px" }}>
                <Navigation className="mr-2 h-5 w-5" />
                Get Directions
              </Button>
            </a>
          </div>

          {/* GPS accuracy indicator */}
          {gpsAccuracy != null && (
            <p className="text-xs text-slate-400 text-center">
              GPS accuracy: ~{gpsAccuracy}m
              {gpsAccuracy > 30 && " (step closer to the door for better accuracy)"}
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
            {data.medianIncome ? `$${(data.medianIncome / 1000).toFixed(0)}K` : "--"}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-400">Median Home Value</p>
          <p className="text-lg font-semibold text-slate-900">
            {data.medianHomeValue ? `$${(data.medianHomeValue / 1000).toFixed(0)}K` : "--"}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-400">Year Built Avg</p>
          <p className="text-lg font-semibold text-slate-900">{data.yearBuiltAvg || "--"}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-400">Owner Occupied</p>
          <p className="text-lg font-semibold text-slate-900">
            {data.ownerOccupancyPct != null ? `${data.ownerOccupancyPct.toFixed(0)}%` : "--"}
          </p>
        </Card>
      </div>

      {/* Score Breakdown */}
      {breakdown && (
        <Card className="p-5 space-y-4">
          <h2 className="font-semibold text-slate-900">Score Breakdown</h2>
          <ScoreRow label="Home Age (pre-1990 best)" value={breakdown.yearBuilt || 0} max={20} icon={Calendar} />
          <ScoreRow label="Gas Heat Available" value={breakdown.gas || 0} max={12} icon={Flame} />
          <ScoreRow label="Owner Occupied" value={breakdown.ownerOcc || 0} max={12} icon={Home} />
          <ScoreRow label="Income in HEAR Range" value={breakdown.income || 0} max={15} icon={DollarSign} />
          <ScoreRow label="Home Value Under $300K" value={breakdown.homeValue || 0} max={15} icon={Home} />
          <ScoreRow label="Long-Term Owners (15+ yr)" value={breakdown.ownership || 0} max={10} icon={Calendar} />
          <ScoreRow label="Roof / System Age" value={breakdown.roof || 0} max={10} icon={Sun} />
          <ScoreRow label="English Speaking" value={breakdown.english || 0} max={6} icon={Zap} />
        </Card>
      )}

      {/* Visit History */}
      <div>
        <h2 className="font-semibold text-slate-900 mb-3">Visit History ({visits.length})</h2>
        {visits.length === 0 ? (
          <Card className="p-6 text-center text-slate-400 border-dashed">
            No doors knocked yet in this neighborhood
          </Card>
        ) : (
          <div className="space-y-2">
            {visits.map((v) => (
              <Card key={v.id} className="p-3 flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-900 text-sm">{v.streetAddress || "Unknown address"}</p>
                  <p className="text-xs text-slate-400">
                    {new Date(v.visitedAt).toLocaleDateString()} - {v.outcome}
                    {v.heareEligible === "yes" && " - HEAR eligible"}
                  </p>
                </div>
                <Badge variant="outline" className="capitalize">{v.outcome.replace("_", " ")}</Badge>
              </Card>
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
            sourceLabel={sourceLabel}
          />
        )}
      </VisitSheet>
    </div>
  );
}
