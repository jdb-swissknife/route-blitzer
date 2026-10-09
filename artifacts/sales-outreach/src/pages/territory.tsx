import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { POSITRON_STYLE_URL, positronAttributionControl } from "@/lib/basemap";
import {
  api,
  type CampaignTerritoryNeighborhood,
  type CampaignZone,
  type HomeRecord,
  type ManagerTerritoryNeighborhood,
  type ManagerZone,
  type Neighborhood,
  type RepZoneTint,
  type RoutePlan,
  type TerritoryCoverage,
  type TerritoryVisibilityMode,
} from "@/lib/api";
import { useSession } from "@/lib/use-session";
import { ZoneBoundaryEditor } from "@/components/zone-planner/zone-boundary-editor";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Crosshair,
  DollarSign,
  Flame,
  Loader2,
  MapPin,
  Users,
} from "lucide-react";
import { marketConfig } from "@workspace/market-config";
import { describeLocationError, findNearestNeighborhood } from "@/lib/geolocation";
import {requestLocationFromGesture} from '@/lib/location-cache';

const TIER_LABEL: Record<string, { label: string; color: string }> = {
  priority: { label: "Priority", color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  strong: { label: "Strong", color: "text-green-700 bg-green-50 border-green-200" },
  backup: { label: "Backup", color: "text-amber-700 bg-amber-50 border-amber-200" },
  skip: { label: "Skip", color: "text-slate-700 bg-slate-50 border-slate-200" },
};

const TIER_MARKER_COLOR: Record<string, string> = {
  priority: "#10b981",
  strong: "#eab308",
  backup: "#f97316",
  skip: "#94a3b8",
};

const OWNER_COLORS = [
  "#0f766e",
  "#2563eb",
  "#7c3aed",
  "#ea580c",
  "#be123c",
  "#0891b2",
  "#65a30d",
  "#4f46e5",
];

const COVERAGE_STATUS_META: Record<TerritoryCoverage["effectiveStatus"], { label: string; className: string }> = {
  not_started: { label: "Not started", className: "border-slate-200 bg-slate-100 text-slate-700" },
  active: { label: "Active", className: "border-sky-200 bg-sky-100 text-sky-800" },
  paused: { label: "Paused", className: "border-amber-200 bg-amber-100 text-amber-800" },
  completed: { label: "Completed", className: "border-emerald-200 bg-emerald-100 text-emerald-800" },
  needs_revisit: { label: "Needs revisit", className: "border-rose-200 bg-rose-100 text-rose-800" },
};

const MARKET_ZIPS = marketConfig.geography.targetZipCodes;

type ManagerPointFeature = {
  type: "Feature";
  properties: {
    id: number;
    name: string;
    ownerName: string;
    ownerInitials: string;
    ownerColor: string;
    statusLabel: string;
    coveragePct: number;
    pendingRequestCount: number;
  };
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
};

type ManagerFeatureCollection = {
  type: "FeatureCollection";
  features: ManagerPointFeature[];
};

type ZonePointFeature = {
  type: "Feature";
  properties: {
    id: number;
    name: string;
    zoneName: string;
    zoneColor: string;
    ownerName: string;
    estimatedKnocks: number;
    knockScore: number | null;
  };
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
};

type ZoneFeatureCollection = {
  type: "FeatureCollection";
  features: ZonePointFeature[];
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Never";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getOwnerColor(ownerUserId: number | null | undefined): string {
  if (!ownerUserId) return "#94a3b8";
  return OWNER_COLORS[Math.abs(ownerUserId) % OWNER_COLORS.length] ?? OWNER_COLORS[0];
}

function TerritoryProgressBar({ pct }: { pct: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div
        className="h-full rounded-full bg-emerald-500 transition-all"
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  );
}

function formatCount(value: number): string {
  return value.toLocaleString();
}

/**
 * Data-first map center (rollout-ready): prefer the first real coordinate
 * from the data a map is about to render — saved boundaries, then
 * neighborhood centroids, then home pins — falling back to the compile-time
 * market default only when there is no data at all.
 */
function dataFirstCenter(...coordinateGroups: number[][][]): [number, number] {
  for (const group of coordinateGroups) {
    const first = group[0];
    if (first && Number.isFinite(first[0]) && Number.isFinite(first[1])) {
      return [first[0], first[1]];
    }
  }
  return [-84.15, 33.85];
}

function ManagerZonesMap({
  zones,
  planMode = false,
  focusZoneId,
  onMapReady,
  homePoints,
  zoneTint,
}: {
  zones: ManagerZone[];
  planMode?: boolean;
  /** Zone whose boundary/neighborhoods the camera should frame when the planner opens. */
  focusZoneId?: number | null;
  onMapReady?: (map: maplibregl.Map) => void;
  /** Optional campaign home dots [lng, lat][] — the draw planner's carving reference. */
  homePoints?: number[][];
  /** S68: rep-owned zone tint — homes colored per owned zone (rep My Territory map). */
  zoneTint?: RepZoneTint | null;
}) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const hasFitRef = useRef(false);
  const planModeRef = useRef(planMode);
  planModeRef.current = planMode;

  const geojson = useMemo<ZoneFeatureCollection>(() => ({
    type: "FeatureCollection",
    features: zones.flatMap((zone) => zone.neighborhoods
      .filter((nb) => nb.latitude != null && nb.longitude != null)
      .map((nb) => ({
        type: "Feature" as const,
        properties: {
          id: nb.id,
          name: nb.name,
          zoneName: zone.name,
          zoneColor: zone.color,
          ownerName: zone.ownerRep?.name ?? "Unassigned",
          estimatedKnocks: nb.estimatedKnocks,
          knockScore: nb.knockScore,
        },
        geometry: {
          type: "Point" as const,
          coordinates: [nb.longitude!, nb.latitude!],
        },
      }))),
  }), [zones]);

  const zoneHullGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: zones
      .filter((z) => z.hullPolygon && z.hullPolygon.length >= 3)
      .map((z) => ({
        type: "Feature" as const,
        properties: { zoneName: z.name, zoneColor: z.color },
        geometry: {
          type: "Polygon" as const,
          coordinates: [[...z.hullPolygon!, z.hullPolygon![0]]],
        },
      })),
  }), [zones]);

  const nbHullGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: zones.flatMap((z) =>
      z.neighborhoods
        .filter((nb) => nb.hull && nb.hull.length >= 3)
        .map((nb) => ({
          type: "Feature" as const,
          properties: {
            id: nb.id,
            name: nb.name,
            zoneName: z.name,
            zoneColor: z.color,
          },
          geometry: {
            type: "Polygon" as const,
            coordinates: [[...nb.hull!, nb.hull![0]]],
          },
        })),
    ),
  }), [zones]);

  // Saved drawn boundaries (Slice 2b): solid outline + light fill, drawn wins.
  const boundaryGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: zones
      .filter((z) => z.boundary && z.boundary.length >= 3)
      .map((z) => ({
        type: "Feature" as const,
        properties: { zoneName: z.name, zoneColor: z.color },
        geometry: {
          type: "Polygon" as const,
          coordinates: [[...z.boundary!, z.boundary![0]]],
        },
      })),
  }), [zones]);

  // Campaign home dots (S67): the planner's carving reference — imported
  // homes are what a drawn zone slices, not neighborhood centroids.
  const homeDotsGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: (homePoints ?? []).map((point) => ({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Point" as const,
        coordinates: [point[0], point[1]],
      },
    })),
  }), [homePoints]);

  // S68 rep zone tint: owned-zone homes colored per zone + unsliced gray.
  // Rendered on the rep's My Territory map so "my zone" reads as a shaded
  // cluster at market zoom, before drilling into the street-level field map.
  const zoneTintGeoJson = useMemo(() => ({
    owned: {
      type: "FeatureCollection" as const,
      features: (zoneTint?.zones ?? []).flatMap((zone) =>
        zone.points.map((point) => ({
          type: "Feature" as const,
          properties: { zoneColor: zone.color, zoneName: zone.name },
          geometry: {
            type: "Point" as const,
            coordinates: [point[0], point[1]] as [number, number],
          },
        })),
      ),
    },
    unsliced: {
      type: "FeatureCollection" as const,
      features: (zoneTint?.unslicedPoints ?? []).map((point) => ({
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "Point" as const,
          coordinates: [point[0], point[1]] as [number, number],
        },
      })),
    },
  }), [zoneTint]);

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: POSITRON_STYLE_URL,
      attributionControl: positronAttributionControl,
      // Data-first center (rollout-ready): first real boundary/neighborhood
      // coordinate beats the compile-time market default.
      center: dataFirstCenter(
        zones.flatMap((z) => z.boundary ?? []),
        homePoints ?? [],
        zones.flatMap((z) => z.neighborhoods.filter((nb) => nb.longitude != null).map((nb) => [nb.longitude!, nb.latitude!])),
      ),
      zoom: homePoints && homePoints.length > 0 ? 12 : 10,
    });

    mapRef.current = map;
    popupRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: true });

    map.on("load", () => {
      onMapReady?.(map);
      // Campaign home dots (S67): drawn UNDER everything — the carving
      // reference the planner traces zones around.
      map.addSource("campaign-homes", {
        type: "geojson",
        data: homeDotsGeoJson,
      });
      map.addLayer({
        id: "campaign-home-dots",
        type: "circle",
        source: "campaign-homes",
        paint: {
          "circle-radius": 2,
          "circle-color": "#334155",
          "circle-opacity": 0.55,
        },
      });
      // S68 rep zone tint: owned homes halo (blur) + core dots in the zone
      // color, plus neutral gray unsliced dots — above the neutral home dots,
      // below the zone hulls.
      map.addSource("zone-tint-owned", { type: "geojson", data: zoneTintGeoJson.owned });
      map.addLayer({
        id: "zone-tint-owned-halo",
        type: "circle",
        source: "zone-tint-owned",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 13, 6, 16, 10],
          "circle-color": ["get", "zoneColor"],
          "circle-blur": 1,
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.35, 15, 0.15],
        },
      });
      map.addLayer({
        id: "zone-tint-owned-dots",
        type: "circle",
        source: "zone-tint-owned",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 2.2, 13, 3, 16, 4.2],
          "circle-color": ["get", "zoneColor"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 0.8,
          "circle-opacity": 0.9,
        },
      });
      map.addSource("zone-tint-unsliced", { type: "geojson", data: zoneTintGeoJson.unsliced });
      map.addLayer({
        id: "zone-tint-unsliced-dots",
        type: "circle",
        source: "zone-tint-unsliced",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 1.6, 14, 2.4],
          "circle-color": "#94a3b8",
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 14, 0.3, 15.5, 0],
        },
      });
      // Zone-level hull (from centroid outline)
      map.addSource("zone-hulls", {
        type: "geojson",
        data: zoneHullGeoJson,
      });

      map.addLayer({
        id: "zone-hull-fill",
        type: "fill",
        source: "zone-hulls",
        paint: {
          "fill-color": ["get", "zoneColor"],
          "fill-opacity": 0.1,
        },
      });

      map.addLayer({
        id: "zone-hull-outline",
        type: "line",
        source: "zone-hulls",
        paint: {
          "line-color": ["get", "zoneColor"],
          "line-width": 1.5,
          "line-opacity": 0.4,
          "line-dasharray": [3, 2],
        },
      });

      // Per-neighborhood parcel hulls (detailed, parcel-level)
      map.addSource("nb-hulls", {
        type: "geojson",
        data: nbHullGeoJson,
      });

      map.addLayer({
        id: "nb-hull-fill",
        type: "fill",
        source: "nb-hulls",
        paint: {
          "fill-color": ["get", "zoneColor"],
          "fill-opacity": 0.2,
        },
      });

      map.addLayer({
        id: "nb-hull-outline",
        type: "line",
        source: "nb-hulls",
        paint: {
          "line-color": ["get", "zoneColor"],
          "line-width": 1.5,
          "line-opacity": 0.7,
        },
      });

      map.addSource("manager-zones", {
        type: "geojson",
        data: geojson,
      });

      // Drawn zone boundaries (Slice 2b)
      map.addSource("zone-boundaries", {
        type: "geojson",
        data: boundaryGeoJson,
      });

      map.addLayer({
        id: "zone-boundary-fill",
        type: "fill",
        source: "zone-boundaries",
        paint: {
          "fill-color": ["get", "zoneColor"],
          "fill-opacity": 0.08,
        },
      });

      map.addLayer({
        id: "zone-boundary-outline",
        type: "line",
        source: "zone-boundaries",
        paint: {
          "line-color": ["get", "zoneColor"],
          "line-width": 2.5,
          "line-opacity": 0.9,
        },
      });

      map.addLayer({
        id: "zone-neighborhood-circles",
        type: "circle",
        source: "manager-zones",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "estimatedKnocks"], 0, 8, 80, 18],
          "circle-color": ["get", "zoneColor"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-opacity": 0.9,
        },
      });

      map.addLayer({
        id: "zone-neighborhood-score",
        type: "symbol",
        source: "manager-zones",
        layout: {
          "text-field": ["to-string", ["coalesce", ["get", "knockScore"], ""]],
          "text-size": 10,
          "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
        },
        paint: {
          "text-color": "#ffffff",
        },
      });

      map.on("mouseenter", "zone-neighborhood-circles", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "zone-neighborhood-circles", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "zone-neighborhood-circles", (event) => {
        const feature = event.features?.[0] as maplibregl.MapGeoJSONFeature | undefined;
        if (!feature) return;
        const props = feature.properties as unknown as ZonePointFeature["properties"];
        const coords = feature.geometry as ZonePointFeature["geometry"];

        popupRef.current
          ?.setLngLat(coords.coordinates)
          .setHTML(
            `<div style="font-weight:600;font-size:14px;">${props.name}</div>` +
              `<div style="font-size:12px;color:#475569;margin-top:4px;">Zone: ${props.zoneName}</div>` +
              `<div style="font-size:12px;color:#475569;">Owner: ${props.ownerName}</div>` +
              `<div style="font-size:12px;color:#475569;">Estimated knocks: ${props.estimatedKnocks}</div>`,
          )
          .addTo(map);
      });
    });

    return () => {
      popupRef.current?.remove();
      popupRef.current = null;
      map.remove();
      mapRef.current = null;
      hasFitRef.current = false;
    };
  }, [geojson, zoneHullGeoJson, nbHullGeoJson, boundaryGeoJson, homeDotsGeoJson, zoneTintGeoJson, onMapReady, planMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource("manager-zones") as maplibregl.GeoJSONSource | undefined;
    if (!source) return;
    source.setData(geojson);

    const hullSource = map.getSource("zone-hulls") as maplibregl.GeoJSONSource | undefined;
    hullSource?.setData(zoneHullGeoJson);

    const nbHullSource = map.getSource("nb-hulls") as maplibregl.GeoJSONSource | undefined;
    nbHullSource?.setData(nbHullGeoJson);

    const boundarySource = map.getSource("zone-boundaries") as maplibregl.GeoJSONSource | undefined;
    boundarySource?.setData(boundaryGeoJson);

    const homeDotsSource = map.getSource("campaign-homes") as maplibregl.GeoJSONSource | undefined;
    homeDotsSource?.setData(homeDotsGeoJson);

    const tintOwnedSource = map.getSource("zone-tint-owned") as maplibregl.GeoJSONSource | undefined;
    tintOwnedSource?.setData(zoneTintGeoJson.owned);
    const tintUnslicedSource = map.getSource("zone-tint-unsliced") as maplibregl.GeoJSONSource | undefined;
    tintUnslicedSource?.setData(zoneTintGeoJson.unsliced);

    if (!hasFitRef.current) {
      const allCoords: [number, number][] = [
        ...geojson.features.map((feature) => feature.geometry.coordinates as [number, number]),
        ...boundaryGeoJson.features.flatMap((feature) => (feature.geometry.coordinates[0] ?? []) as [number, number][]),
        ...((homePoints ?? []) as [number, number][]),
      ];
      if (allCoords.length > 0) {
        const initial = allCoords[0]!;
        const bounds = allCoords.reduce((acc, coord) => {
          acc.extend(coord);
          return acc;
        }, new maplibregl.LngLatBounds(initial, initial));
        map.fitBounds(bounds, { padding: 52, maxZoom: 12, duration: 0 });
        hasFitRef.current = true;
      }
    }
  }, [geojson, zoneHullGeoJson, nbHullGeoJson, boundaryGeoJson, homeDotsGeoJson, zoneTintGeoJson, homePoints]);

  // Keep double-click zoom off exactly while the planner is open (TerraDraw
  // owns double-tap/double-click for finishing polygons), and resize the
  // canvas when the container swaps between inline and fullscreen layout.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (planMode) map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
    // Wait a frame for the className change to paint before resizing.
    requestAnimationFrame(() => mapRef.current?.resize());
  }, [planMode]);

  // Frame the zone being planned whenever the planner opens on a different zone.
  useEffect(() => {
    if (focusZoneId == null) return;
    const map = mapRef.current;
    if (!map) return;
    const zone = zones.find((z) => z.id === focusZoneId);
    if (!zone) return;

    const coords: [number, number][] = [
      ...((zone.boundary ?? []) as [number, number][]),
      ...zone.neighborhoods
        .filter((nb) => nb.latitude != null && nb.longitude != null)
        .map((nb) => [nb.longitude!, nb.latitude!] as [number, number]),
    ];
    if (coords.length === 0) return;

    const bounds = coords.reduce((acc, coord) => {
      acc.extend(coord);
      return acc;
    }, new maplibregl.LngLatBounds(coords[0]!, coords[0]!));
    map.fitBounds(bounds, { padding: 52, maxZoom: 15, duration: 600 });
  }, [focusZoneId, zones]);

  return (
    <div
      ref={mapContainer}
      className={
        planMode
          ? "h-[100dvh] w-full overflow-hidden bg-white"
          : "h-80 w-full overflow-hidden rounded-xl border border-slate-200 sm:h-[28rem]"
      }
    />
  );
}

function ZonePlanningBuckets({
  zones,
  isLoading,
  reps,
  onOwnerChange,
  onBoundarySaved,
}: {
  zones: ManagerZone[];
  isLoading: boolean;
  reps: { id: number; name: string }[];
  onOwnerChange: (zoneId: number, repUserId: number | null) => void;
  onBoundarySaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const [plannerZoneId, setPlannerZoneId] = useState<number | null>(null);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);
  const plannerZone = zones.find((z) => z.id === plannerZoneId) ?? null;

  // Auto-scroll the map into view when the planner opens (the Draw boundary
  // button lives on a card below the map).
  useEffect(() => {
    if (plannerZoneId == null) return;
    mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [plannerZoneId]);

  const plannerOpen = plannerZoneId != null;

  // Lock page scroll while the planner is fullscreen.
  useEffect(() => {
    if (!plannerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [plannerOpen]);

  const handleBoundarySaved = async () => {
    setPlannerZoneId(null);
    await queryClient.invalidateQueries({ queryKey: ["manager-zones"] });
    onBoundarySaved?.();
  };

  const sortedZones = useMemo(() => [...zones].sort((a, b) => a.sortOrder - b.sortOrder), [zones]);
  const summary = useMemo(() => ({
    zones: sortedZones.length,
    assigned: sortedZones.filter((zone) => zone.ownerRep).length,
    neighborhoods: sortedZones.reduce((sum, zone) => sum + zone.neighborhoodCount, 0),
    estimatedKnocks: sortedZones.reduce((sum, zone) => sum + zone.estimatedKnocks, 0),
  }), [sortedZones]);

  if (isLoading) {
    return <Skeleton className="h-[28rem] w-full" />;
  }

  if (sortedZones.length === 0) {
    return (
      <Card className="border-dashed p-8 text-center text-slate-400">
        <MapPin className="mx-auto mb-3 h-10 w-10 text-slate-300" />
        <p className="font-medium text-slate-500">No planning zones yet</p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <MapPin className="h-4 w-4" /> Planning zones
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.zones}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Users className="h-4 w-4" /> Assigned owners
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.assigned}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <ClipboardList className="h-4 w-4" /> Neighborhoods
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.neighborhoods}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Flame className="h-4 w-4" /> Estimated knocks
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{formatCount(summary.estimatedKnocks)}</p>
        </Card>
      </div>

      <div ref={mapSectionRef} className={plannerOpen ? "fixed inset-0 z-40 bg-white" : "relative"}>
        <ManagerZonesMap
          zones={sortedZones}
          planMode={plannerOpen}
          focusZoneId={plannerZoneId}
          onMapReady={setMapInstance}
        />
        {plannerOpen && mapInstance && plannerZone && (
          <ZoneBoundaryEditor
            map={mapInstance}
            zoneId={plannerZone.id}
            zoneName={plannerZone.name}
            initialBoundary={plannerZone.boundary}
            onCancel={() => setPlannerZoneId(null)}
            onSaved={handleBoundarySaved}
          />
        )}
      </div>

      <Card className="border-sky-200 bg-sky-50/60 p-4 text-sm text-sky-900">
        Zones are manager planning buckets. Neighborhoods stay underneath for routing, access rules, and door logging.
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {sortedZones.map((zone) => (
          <Card key={zone.id} className="overflow-hidden border-slate-200">
            <div className="h-2" style={{ backgroundColor: zone.color }} />
            <div className="space-y-4 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: zone.color }} />
                    <h2 className="text-lg font-semibold text-slate-900">{zone.name}</h2>
                    <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700">
                      {zone.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">Scope: {zone.planningScopeKey}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Zone owner</p>
                  <Select
                    value={zone.ownerRep ? String(zone.ownerRep.userId) : "__unassigned__"}
                    onValueChange={(val) => {
                      if (val === "__unassigned__") {
                        onOwnerChange(zone.id, null);
                      } else {
                        onOwnerChange(zone.id, Number(val));
                      }
                    }}
                  >
                    <SelectTrigger className="mt-0.5 h-8 w-44 border-slate-200 bg-white px-2 text-sm font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__unassigned__" className="text-slate-400">Unassigned</SelectItem>
                      {reps.map((rep) => (
                        <SelectItem key={rep.id} value={String(rep.id)}>
                          {rep.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Neighborhoods</p>
                  <p className="mt-1 text-lg font-semibold text-slate-900">{zone.neighborhoodCount}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Estimated knocks</p>
                  <p className="mt-1 text-lg font-semibold text-slate-900">{formatCount(zone.estimatedKnocks)}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlannerZoneId(zone.id === plannerZoneId ? null : zone.id)}
                  className={
                    zone.id === plannerZoneId
                      ? "rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
                      : "rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  }
                >
                  {zone.id === plannerZoneId ? "Close planner" : zone.boundary ? "Edit boundary" : "Draw boundary"}
                </button>
                {zone.boundary && (
                  <span className="text-xs text-slate-400">boundary: {zone.boundary.length} points</span>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Neighborhood detail</p>
                {zone.neighborhoods.map((nb) => {
                  const tier = TIER_LABEL[nb.scoreTier] || TIER_LABEL.skip;
                  return (
                    <Link key={nb.id} href={`/neighborhoods/${nb.id}`}>
                      <div className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-shadow hover:shadow-sm">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ backgroundColor: zone.color }}>
                          {nb.knockScore ?? "--"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-medium text-slate-900">{nb.name}</p>
                            <Badge variant="outline" className={`shrink-0 ${tier.color}`}>{tier.label}</Badge>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            Zip {nb.zip} • {formatCount(nb.estimatedKnocks)} estimated knocks
                          </p>
                        </div>
                        <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function ManagerTerritoryMap({ neighborhoods }: { neighborhoods: ManagerTerritoryNeighborhood[] }) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const hasFitRef = useRef(false);

  const geojson = useMemo<ManagerFeatureCollection>(() => ({
    type: "FeatureCollection",
    features: neighborhoods
      .filter((nb) => nb.latitude != null && nb.longitude != null)
      .map((nb) => ({
        type: "Feature" as const,
        properties: {
          id: nb.id,
          name: nb.name,
          ownerName: nb.ownerRep?.name ?? "Unassigned",
          ownerInitials: nb.ownerRep?.initials ?? "?",
          ownerColor: getOwnerColor(nb.ownerRep?.userId),
          statusLabel: COVERAGE_STATUS_META[nb.coverage.effectiveStatus].label,
          coveragePct: nb.coverage.coveragePct,
          pendingRequestCount: nb.pendingRequestCount,
        },
        geometry: {
          type: "Point" as const,
          coordinates: [nb.longitude!, nb.latitude!],
        },
      })),
  }), [neighborhoods]);

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: POSITRON_STYLE_URL,
      attributionControl: positronAttributionControl,
      center: dataFirstCenter(geojson.features.map((f) => f.geometry.coordinates)),
      zoom: 10,
    });

    mapRef.current = map;
    popupRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: true });

    map.on("load", () => {
      map.addSource("manager-territory", {
        type: "geojson",
        data: geojson,
      });

      map.addLayer({
        id: "territory-circles",
        type: "circle",
        source: "manager-territory",
        paint: {
          "circle-radius": 18,
          "circle-color": ["get", "ownerColor"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 3,
          "circle-opacity": 0.92,
        },
      });

      map.addLayer({
        id: "territory-initials",
        type: "symbol",
        source: "manager-territory",
        layout: {
          "text-field": ["get", "ownerInitials"],
          "text-size": 11,
          "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
        },
        paint: {
          "text-color": "#ffffff",
        },
      });

      map.on("mouseenter", "territory-circles", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "territory-circles", () => {
        map.getCanvas().style.cursor = "";
      });

      map.on("click", "territory-circles", (event) => {
        const feature = event.features?.[0] as maplibregl.MapGeoJSONFeature | undefined;
        if (!feature) return;
        const props = feature.properties as unknown as ManagerPointFeature["properties"];
        const coords = feature.geometry as ManagerPointFeature["geometry"];

        popupRef.current
          ?.setLngLat(coords.coordinates)
          .setHTML(
            `<div style="font-weight:600;font-size:14px;">${props.name}</div>` +
              `<div style="font-size:12px;color:#475569;margin-top:4px;">Owner: ${props.ownerName}</div>` +
              `<div style="font-size:12px;color:#475569;">${props.statusLabel} • ${props.coveragePct}% covered</div>` +
              `<div style="font-size:12px;color:#475569;">Pending requests: ${props.pendingRequestCount}</div>`,
          )
          .addTo(map);

        window.location.assign(`/neighborhoods/${props.id}`);
      });
    });

    return () => {
      popupRef.current?.remove();
      popupRef.current = null;
      map.remove();
      mapRef.current = null;
      hasFitRef.current = false;
    };
  }, [geojson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource("manager-territory") as maplibregl.GeoJSONSource | undefined;
    if (!source) return;
    source.setData(geojson);

    if (!hasFitRef.current && geojson.features.length > 1) {
      const bounds = geojson.features.reduce((acc, feature) => {
        acc.extend(feature.geometry.coordinates);
        return acc;
      }, new maplibregl.LngLatBounds(geojson.features[0]!.geometry.coordinates, geojson.features[0]!.geometry.coordinates));
      map.fitBounds(bounds, { padding: 48, maxZoom: 11.5, duration: 0 });
      hasFitRef.current = true;
    }
  }, [geojson]);

  return <div ref={mapContainer} className="h-80 w-full overflow-hidden rounded-xl border border-slate-200 sm:h-[28rem]" />;
}

function CoverageOverrideSelect({
  neighborhood,
  onChange,
  disabled,
}: {
  neighborhood: ManagerTerritoryNeighborhood;
  onChange: (status: TerritoryCoverage["overrideStatus"]) => void;
  disabled: boolean;
}) {
  return (
    <select
      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
      value={neighborhood.coverage.overrideStatus ?? ""}
      onChange={(event) => onChange((event.target.value || null) as TerritoryCoverage["overrideStatus"])}
      disabled={disabled}
    >
      <option value="">Use computed suggestion</option>
      <option value="not_started">Override: Not started</option>
      <option value="active">Override: Active</option>
      <option value="paused">Override: Paused</option>
      <option value="completed">Override: Completed</option>
      <option value="needs_revisit">Override: Needs revisit</option>
    </select>
  );
}

const ZONE_COLORS = ["#2563eb", "#16a34a", "#dc2626", "#7c3aed", "#ea580c", "#0891b2", "#be185d", "#65a30d"];

function CampaignZonePlanner({
  campaignId,
  campaigns,
  selectedCampaignId,
  onSelectCampaign,
  zones,
  isLoading,
  reps,
  onOwnerChange,
}: {
  campaignId: number;
  campaigns: Array<{ id: number; name: string; status: string }>;
  selectedCampaignId: number;
  onSelectCampaign: (id: number) => void;
  zones: CampaignZone[];
  isLoading: boolean;
  reps: { id: number; name: string }[];
  onOwnerChange: (zoneId: number, repUserId: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const [plannerZoneId, setPlannerZoneId] = useState<number | "new" | null>(null);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const [newZoneName, setNewZoneName] = useState("");
  const [newZoneOwner, setNewZoneOwner] = useState<string>("__unassigned__");
  const [createError, setCreateError] = useState<string | null>(null);
  const [modeSaveNotice, setModeSaveNotice] = useState<string | null>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);

  const territoryModeQuery = useQuery({
    queryKey: ["campaign-territory-mode", campaignId],
    queryFn: () => api.getCampaignTerritoryMode(campaignId),
  });
  const territoryModeMutation = useMutation({
    mutationFn: (mode: TerritoryVisibilityMode) => api.updateCampaignTerritoryMode(campaignId, mode),
    onSuccess: async (result) => {
      setModeSaveNotice(`Saved ${result.territoryVisibilityMode === "exclusive_zones" ? "Exclusive Zones" : "Shared Pool"}.`);
      queryClient.setQueryData(["campaign-territory-mode", campaignId], result);
      await queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      await queryClient.invalidateQueries({ queryKey: ["active-campaign"] });
    },
    onError: (error: Error) => setModeSaveNotice(error.message),
  });
  const territoryVisibilityMode = territoryModeQuery.data?.territoryVisibilityMode ?? "shared_pool";
  const territoryModeError = territoryModeQuery.error instanceof Error ? territoryModeQuery.error.message : null;
  const territoryImpact = territoryModeQuery.data?.impact ?? {
    totalHomes: 0,
    zonedHomes: 0,
    unzonedHomes: 0,
    ownerlessZones: 0,
    ownerlessZoneHomes: 0,
  };
  const selectedCampaign = campaigns.find((campaign) => campaign.id === campaignId);
  const territoryModeEditable = !["completed", "archived"].includes(selectedCampaign?.status ?? "");

  // Home dots: a single giant neighborhood renders as one centroid circle, so
  // the planner fetches compact home coordinates to draw real home dots to
  // carve around (S67 fix for the "map looks empty" report).
  const { data: homePointsData } = useQuery({
    queryKey: ["campaign-home-points", campaignId],
    queryFn: () => api.getCampaignHomePoints(campaignId),
    staleTime: 5 * 60 * 1000,
  });
  const homePoints = homePointsData?.points ?? [];

  const plannerZone = plannerZoneId != null && plannerZoneId !== "new"
    ? zones.find((z) => z.id === plannerZoneId) ?? null
    : null;
  const isCreateMode = plannerZoneId === "new";
  const plannerOpen = plannerZoneId != null;

  useEffect(() => {
    if (plannerZoneId == null) return;
    mapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [plannerZoneId]);

  useEffect(() => {
    if (!plannerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [plannerOpen]);

  const handleSaved = async () => {
    setPlannerZoneId(null);
    setNewZoneName("");
    setNewZoneOwner("__unassigned__");
    setCreateError(null);
    await queryClient.invalidateQueries({ queryKey: ["campaign-zones"] });
    await queryClient.invalidateQueries({ queryKey: ["manager-zones"] });
  };

  // S69: delete a campaign zone (confirm first — hard delete cascades the
  // sliced homes back to unassigned; boundary drawing removed with the zone).
  const [deletingZoneId, setDeletingZoneId] = useState<number | null>(null);
  const deleteZoneMutation = useMutation({
    mutationFn: (zoneId: number) => api.deleteCampaignZone(campaignId, zoneId),
    onSuccess: async () => {
      setDeletingZoneId(null);
      if (plannerZoneId === deletingZoneId) setPlannerZoneId(null);
      await queryClient.invalidateQueries({ queryKey: ["campaign-zones"] });
      await queryClient.invalidateQueries({ queryKey: ["manager-zones"] });
      await queryClient.invalidateQueries({ queryKey: ["my-zones"] });
    },
    onError: () => setDeletingZoneId(null),
  });
  const handleDeleteZone = (zone: CampaignZone) => {
    const message = zone.homeCount > 0
      ? `Delete "${zone.name}"? Its ${zone.homeCount} sliced homes revert to unassigned and the boundary drawing is removed. This cannot be undone.`
      : `Delete "${zone.name}"? This cannot be undone.`;
    if (!window.confirm(message)) return;
    setDeletingZoneId(zone.id);
    deleteZoneMutation.mutate(zone.id);
  };

  const handleSaveCreate = async (boundary: number[][]) => {
    const name = newZoneName.trim();
    if (!name) {
      throw new Error("Enter a zone name below before saving.");
    }
    const nextSortOrder = zones.reduce((max, z) => Math.max(max, z.sortOrder), 0) + 1;
    const color = ZONE_COLORS[zones.length % ZONE_COLORS.length]!;
    try {
      await api.createCampaignZone(campaignId, {
        name,
        color,
        sortOrder: nextSortOrder,
        ownerRepUserId: newZoneOwner === "__unassigned__" ? null : Number(newZoneOwner),
        neighborhoodIds: [],
        boundary,
      });
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Create failed");
      throw error;
    }
  };

  const sortedZones = useMemo(() => [...zones].sort((a, b) => a.sortOrder - b.sortOrder), [zones]);
  const summary = useMemo(() => ({
    zones: sortedZones.length,
    assigned: sortedZones.filter((z) => z.ownerRep).length,
    ownerless: sortedZones.filter((z) => !z.ownerRep).length,
    slicedHomes: sortedZones.reduce((sum, z) => sum + z.homeCount, 0),
    unzonedHomes: Math.max(0, homePoints.length - sortedZones.reduce((sum, z) => sum + z.homeCount, 0)),
  }), [sortedZones, homePoints]);

  return (
    <div className="space-y-5" data-testid="campaign-zone-planner">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-700">Campaign</span>
          <select
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800"
            value={String(selectedCampaignId)}
            onChange={(event) => onSelectCampaign(Number(event.target.value))}
            aria-label="Campaign selector"
          >
            {campaigns.map((campaign) => (
              <option key={campaign.id} value={campaign.id}>
                {campaign.name} ({campaign.status.replace(/_/g, " ")})
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => { setPlannerZoneId("new"); setCreateError(null); }}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          data-testid="new-zone-button"
        >
          New zone — draw on map
        </button>
      </div>

      <Card className="border-slate-200 p-4" data-testid="territory-mode-control">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-900">Rep assignment type</p>
            <p className="mt-1 text-sm text-slate-600">
              {territoryVisibilityMode === "exclusive_zones"
                ? "Reps see only homes inside zones assigned to them."
                : "Reps see homes in their assigned zones plus homes that have not yet been placed into a zone."}
            </p>
          </div>
          <select
            aria-label="Rep assignment type"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            value={territoryVisibilityMode}
            disabled={territoryModeQuery.isLoading || territoryModeMutation.isPending || !territoryModeEditable}
            onChange={(event) => {
              const nextMode = event.target.value as TerritoryVisibilityMode;
              if (nextMode === "exclusive_zones" && !window.confirm(
                `Switch to Exclusive Zones? ${territoryImpact.unzonedHomes} unzoned home${territoryImpact.unzonedHomes === 1 ? "" : "s"} and ${territoryImpact.ownerlessZones} ownerless zone${territoryImpact.ownerlessZones === 1 ? "" : "s"} will not be rep-operational until assigned.`,
              )) return;
              setModeSaveNotice(null);
              territoryModeMutation.mutate(nextMode);
            }}
          >
            <option value="shared_pool">Shared Pool</option>
            <option value="exclusive_zones">Exclusive Zones</option>
          </select>
        </div>
        {territoryVisibilityMode === "exclusive_zones" && (
          <>
            <p className="mt-3 text-sm text-slate-500">
              Configuration saved. Exclusive rep visibility enforcement is active for campaign home lists and map tint.
            </p>
            {(territoryImpact.unzonedHomes > 0 || territoryImpact.ownerlessZones > 0) && (
              <p className="mt-2 text-sm text-amber-700">
                Exclusive Zones needs attention: {territoryImpact.unzonedHomes} unzoned home{territoryImpact.unzonedHomes === 1 ? "" : "s"} and {territoryImpact.ownerlessZones} ownerless zone{territoryImpact.ownerlessZones === 1 ? "" : "s"} are manager/unassigned work until placed and assigned.
              </p>
            )}
          </>
        )}
        {territoryModeMutation.isPending && <p className="mt-3 text-sm text-slate-500">Saving territory mode…</p>}
        {!territoryModeMutation.isPending && modeSaveNotice && (
          <p className={`mt-3 text-sm ${territoryModeMutation.isError ? "text-red-600" : "text-emerald-700"}`}>{modeSaveNotice}</p>
        )}
        {territoryModeError && <p className="mt-3 text-sm text-red-600">Unable to load territory mode: {territoryModeError}</p>}
        {!territoryModeEditable && <p className="mt-3 text-sm text-slate-500">Completed and archived campaigns are read-only.</p>}
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <MapPin className="h-4 w-4" /> Campaign zones
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.zones}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Users className="h-4 w-4" /> Assigned owners
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.assigned}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <ClipboardList className="h-4 w-4" /> Homes in zones
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{formatCount(summary.slicedHomes)}</p>
        </Card>
      </div>

      <div ref={mapSectionRef} className={plannerOpen ? "fixed inset-0 z-40 bg-white" : "relative"}>
        <ManagerZonesMap
          zones={sortedZones}
          planMode={plannerOpen}
          focusZoneId={plannerZoneId != null && plannerZoneId !== "new" ? plannerZoneId : null}
          onMapReady={setMapInstance}
          homePoints={homePoints}
        />
        {plannerOpen && mapInstance && (plannerZone || isCreateMode) && (
          <>
            <ZoneBoundaryEditor
              map={mapInstance}
              zoneId={plannerZone ? plannerZone.id : null}
              zoneName={plannerZone ? plannerZone.name : newZoneName || "New campaign zone"}
              initialBoundary={plannerZone ? plannerZone.boundary : null}
              onCancel={() => { setPlannerZoneId(null); setCreateError(null); }}
              onSaved={handleSaved}
              campaignId={campaignId}
              onSaveCreate={isCreateMode ? handleSaveCreate : undefined}
            />
            {isCreateMode && (
              <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
                <label className="text-sm font-medium text-slate-700" htmlFor="new-zone-name">Zone name</label>
                <input
                  id="new-zone-name"
                  className="w-64 rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  value={newZoneName}
                  onChange={(event) => setNewZoneName(event.target.value)}
                  placeholder="e.g. Tampa 33647 — North"
                />
                <select
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                  value={newZoneOwner}
                  onChange={(event) => setNewZoneOwner(event.target.value)}
                  aria-label="Zone owner"
                >
                  <option value="__unassigned__">Unassigned</option>
                  {reps.map((rep) => (
                    <option key={rep.id} value={String(rep.id)}>{rep.name}</option>
                  ))}
                </select>
                {createError && <p className="text-sm text-red-600">{createError}</p>}
              </div>
            )}
          </>
        )}
      </div>

      <Card className="border-sky-200 bg-sky-50/60 p-4 text-sm text-sky-900">
        Draw a zone over imported home pins to slice the campaign into rep-sized territories. A home belongs to one active zone at a time; reps see and knock only their own zone's homes.
      </Card>

      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : sortedZones.length === 0 ? (
        <Card className="border-dashed p-8 text-center text-slate-400">
          <MapPin className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="font-medium text-slate-500">No campaign zones yet — draw the first one</p>
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {sortedZones.map((zone) => (
            <Card key={zone.id} className="overflow-hidden border-slate-200">
              <div className="h-2" style={{ backgroundColor: zone.color }} />
              <div className="space-y-4 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: zone.color }} />
                      <h2 className="text-lg font-semibold text-slate-900">{zone.name}</h2>
                      <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700">{zone.status}</Badge>
                      {zone.homeCount > 0 && (
                        <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-800">
                          sliced · {formatCount(zone.homeCount)} homes
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      {zone.neighborhoodCount > 0
                        ? `${zone.neighborhoodCount} neighborhood${zone.neighborhoodCount === 1 ? "" : "s"} · ~${formatCount(zone.estimatedKnocks)} estimated knocks`
                        : "Drawn zone (home-sliced)"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Zone owner</p>
                    <Select
                      value={zone.ownerRep ? String(zone.ownerRep.userId) : "__unassigned__"}
                      onValueChange={(val) => {
                        if (val === "__unassigned__") onOwnerChange(zone.id, null);
                        else onOwnerChange(zone.id, Number(val));
                      }}
                    >
                      <SelectTrigger className="mt-0.5 h-8 w-44 border-slate-200 bg-white px-2 text-sm font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__unassigned__" className="text-slate-400">Unassigned</SelectItem>
                        {reps.map((rep) => (
                          <SelectItem key={rep.id} value={String(rep.id)}>
                            {rep.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPlannerZoneId(zone.id === plannerZoneId ? null : zone.id)}
                    className={
                      zone.id === plannerZoneId
                        ? "rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
                        : "rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    }
                  >
                    {zone.id === plannerZoneId ? "Close planner" : zone.boundary ? "Edit boundary" : "Draw boundary"}
                  </button>
                  <button
                    type="button"
                    data-zone-delete={zone.id}
                    onClick={() => handleDeleteZone(zone)}
                    disabled={deleteZoneMutation.isPending && deletingZoneId === zone.id}
                    className="rounded-lg border border-rose-200 px-3 py-1.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deleteZoneMutation.isPending && deletingZoneId === zone.id ? "Deleting…" : "Delete"}
                  </button>
                  {zone.boundary && (
                    <span className="text-xs text-slate-400">boundary: {zone.boundary.length} points</span>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ManagerTerritoryControl({ initialCampaignId = null }: { initialCampaignId?: number | null }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["manager-territory"],
    queryFn: () => api.getManagerTerritory(),
  });
  const { data: zonesData, isLoading: zonesLoading } = useQuery({
    queryKey: ["manager-zones"],
    queryFn: () => api.getManagerZones(),
  });
  const { data: teamData } = useQuery({
    queryKey: ["team-data"],
    queryFn: () => api.getTeamData(),
  });
  const { data: activeCampaignData } = useQuery({
    queryKey: ["active-campaign"],
    queryFn: api.getActiveCampaign,
  });
  const { data: campaignsData } = useQuery({
    queryKey: ["campaigns"],
    queryFn: api.getCampaigns,
  });

  // S67: the zone planner is campaign-scoped. Default to the team's ACTIVE
  // campaign; the manager can switch among the team's campaigns.
  const campaigns = campaignsData?.campaigns ?? [];
  const activeCampaignId = activeCampaignData?.campaign?.id ?? null;
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(initialCampaignId);
  const campaignId = selectedCampaignId ?? activeCampaignId ?? campaigns[0]?.id ?? null;

  const { data: campaignZonesData, isLoading: campaignZonesLoading } = useQuery({
    queryKey: ["campaign-zones", campaignId],
    queryFn: () => api.getCampaignZones(campaignId!),
    enabled: campaignId != null,
  });
  const { data: campaignTerritoryData } = useQuery({
    queryKey: ["campaign-territory", campaignId],
    queryFn: () => api.getCampaignTerritory(campaignId!),
    enabled: campaignId != null,
  });

  const selectedCampaign = campaigns.find((c) => c.id === campaignId) ?? activeCampaignData?.campaign ?? null;

  // Market identity from the SELECTED campaign only (fixes the S66
  // "Tampa • 55331" mashup where city came from the active campaign but ZIPs
  // leaked from legacy zones).
  const marketLabel = useMemo(() => {
    const settings = (selectedCampaign?.settings ?? {}) as { marketCity?: string | null; marketStateCode?: string | null };
    if (settings.marketCity && settings.marketStateCode) return `${settings.marketCity}, ${settings.marketStateCode}`;
    if (settings.marketStateCode) return settings.marketStateCode;
    return `${marketConfig.geography.city}, ${marketConfig.geography.state}`;
  }, [selectedCampaign]);

  const marketZips = useMemo(() => {
    const zips = new Set<string>();
    for (const nb of campaignTerritoryData?.territory?.neighborhoods ?? []) {
      if (nb.zip) zips.add(nb.zip);
    }
    return zips.size > 0 ? [...zips].sort() : [];
  }, [campaignTerritoryData]);

  const zoneOwnerMutation = useMutation({
    mutationFn: ({ zoneId, repUserId }: { zoneId: number; repUserId: number | null }) =>
      campaignId != null
        ? api.setCampaignZoneOwner(campaignId, zoneId, repUserId)
        : api.setZoneOwner(zoneId, repUserId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["campaign-zones"] });
      await queryClient.invalidateQueries({ queryKey: ["manager-zones"] });
    },
  });

  const reps = useMemo(() => {
    const all = teamData?.users ?? [];
    return all
      .filter((u) => u.role === "rep" && !u.deactivatedAt)
      .map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`.trim() }));
  }, [teamData]);

  const handleOwnerChange = (zoneId: number, repUserId: number | null) => {
    zoneOwnerMutation.mutate({ zoneId, repUserId });
  };

  const overrideMutation = useMutation({
    mutationFn: ({ neighborhoodId, status }: { neighborhoodId: number; status: TerritoryCoverage["overrideStatus"] }) =>
      api.setNeighborhoodCoverageOverride(neighborhoodId, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["manager-territory"] });
    },
  });

  const neighborhoods = data?.neighborhoods ?? [];
  const legacyZones = (zonesData?.zones ?? []).filter((z) => z.blitzCampaignId == null);

  const summary = useMemo(() => ({
    total: neighborhoods.length,
    owned: neighborhoods.filter((nb) => !!nb.ownerRep).length,
    unassigned: neighborhoods.filter((nb) => !nb.ownerRep).length,
    completed: neighborhoods.filter((nb) => nb.coverage.effectiveStatus === "completed").length,
  }), [neighborhoods]);

  const ownerLegend = useMemo(() => {
    const seen = new Set<number>();
    return neighborhoods
      .filter((nb) => nb.ownerRep)
      .map((nb) => nb.ownerRep!)
      .filter((owner) => {
        if (seen.has(owner.userId)) return false;
        seen.add(owner.userId);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [neighborhoods]);

  const orderedNeighborhoods = useMemo(() => [...neighborhoods].sort((a, b) => {
    const aUnassigned = a.ownerRep ? 1 : 0;
    const bUnassigned = b.ownerRep ? 1 : 0;
    if (aUnassigned !== bUnassigned) return aUnassigned - bUnassigned;
    if (b.pendingRequestCount !== a.pendingRequestCount) return b.pendingRequestCount - a.pendingRequestCount;
    return a.name.localeCompare(b.name);
  }), [neighborhoods]);

  const updatingId = overrideMutation.isPending ? overrideMutation.variables?.neighborhoodId ?? null : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Team Territory Map</h1>
        <p className="mt-1 text-sm text-slate-500">
          {marketLabel}{marketZips.length > 0 ? ` • ${marketZips.join(", ")}` : ""} • Draw rep-sized zones on the campaign map, then assign owners.
        </p>
      </div>

      {campaignId != null && (
        <CampaignZonePlanner
          campaignId={campaignId}
          campaigns={campaigns}
          selectedCampaignId={campaignId}
          onSelectCampaign={setSelectedCampaignId}
          zones={campaignZonesData?.zones ?? []}
          isLoading={campaignZonesLoading}
          reps={reps}
          onOwnerChange={handleOwnerChange}
        />
      )}

      {legacyZones.length > 0 && (
        <div className="space-y-4 border-t border-slate-200 pt-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Legacy planning zones</h2>
            <p className="mt-1 text-sm text-slate-500">
              Whole-neighborhood zones from before campaign scoping. Kept for backward compatibility — plan new zones on the campaign map above.
            </p>
          </div>
          <ZonePlanningBuckets
            zones={legacyZones}
            isLoading={zonesLoading}
            reps={reps}
            onOwnerChange={handleOwnerChange}
          />
        </div>
      )}

      <div>
        <h2 className="text-lg font-semibold text-slate-900">Neighborhood controls</h2>
        <p className="mt-1 text-sm text-slate-500">
          Use this layer for manager coverage overrides and neighborhood drill-downs.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <MapPin className="h-4 w-4" /> Neighborhoods
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.total}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Users className="h-4 w-4" /> Owned neighborhoods
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.owned}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <AlertTriangle className="h-4 w-4" /> Unassigned
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.unassigned}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <CheckCircle2 className="h-4 w-4" /> Completed
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{summary.completed}</p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="font-medium">Owner legend</span>
          {ownerLegend.map((owner) => (
            <span key={owner.userId} className="flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: getOwnerColor(owner.userId) }} />
              {owner.name}
            </span>
          ))}
          <span className="flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: getOwnerColor(null) }} />
            Unassigned
          </span>
        </div>
      </Card>

      {isLoading ? (
        <Skeleton className="h-[28rem] w-full" />
      ) : neighborhoods.length === 0 ? (
        <Card className="border-dashed p-8 text-center text-slate-400">
          <MapPin className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="font-medium text-slate-500">No neighborhoods yet</p>
        </Card>
      ) : (
        <>
          <ManagerTerritoryMap neighborhoods={neighborhoods} />

          <Card className="border-sky-200 bg-sky-50/60 p-4 text-sm text-sky-900">
            Coverage suggestion uses homes with at least one logged visit. Manager override is the authoritative field status.
          </Card>

          <div className="space-y-3">
            {orderedNeighborhoods.map((nb) => {
              const tier = TIER_LABEL[nb.scoreTier] || TIER_LABEL.skip;
              const statusMeta = COVERAGE_STATUS_META[nb.coverage.effectiveStatus];
              return (
                <Card key={nb.id} className="p-4">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-lg font-semibold text-slate-900">{nb.name}</p>
                        <Badge variant="outline" className={tier.color}>{tier.label}</Badge>
                        <Badge variant="outline" className={statusMeta.className}>{statusMeta.label}</Badge>
                        {nb.pendingRequestCount > 0 && (
                          <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
                            {nb.pendingRequestCount} pending request{nb.pendingRequestCount === 1 ? "" : "s"}
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
                        <span>{nb.city}, {nb.zip}</span>
                        <span>Knock score {nb.knockScore ?? 0}</span>
                        <span>{nb.doorsKnocked} doors knocked</span>
                        <span>Last activity {formatDateTime(nb.coverage.lastVisitAt ?? nb.lastKnockedAt)}</span>
                      </div>

                      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium text-slate-700">Coverage</span>
                            <span className="text-slate-500">
                              {nb.coverage.visitedHomes}/{nb.coverage.totalHomes} homes • {nb.coverage.coveragePct}%
                            </span>
                          </div>
                          <TerritoryProgressBar pct={nb.coverage.coveragePct} />
                          <div className="text-xs text-slate-500">
                            Suggested: {COVERAGE_STATUS_META[nb.coverage.suggestedStatus].label}
                            {nb.coverage.overrideStatus && (
                              <>
                                {" "}• Override by {nb.coverage.overrideUpdatedByName ?? "manager"} at {formatDateTime(nb.coverage.overrideUpdatedAt)}
                              </>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Zone owner</p>
                            <p className="mt-1 text-sm font-medium text-slate-900">
                              {nb.ownerRep?.name ?? "Unassigned"}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Approved to knock</p>
                            <p className="mt-1 text-sm text-slate-700">
                              {nb.approvedReps.length > 0 ? nb.approvedReps.map((rep) => rep.name).join(", ") : "No additional reps approved"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex w-full flex-col gap-2 xl:w-[280px]">
                      <CoverageOverrideSelect
                        neighborhood={nb}
                        disabled={updatingId === nb.id}
                        onChange={(status) => overrideMutation.mutate({ neighborhoodId: nb.id, status })}
                      />
                      <Link href={`/neighborhoods/${nb.id}`}>
                        <Button className="w-full bg-slate-900 text-white hover:bg-slate-800">
                          Open neighborhood <ChevronRight className="ml-1 h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function RepTerritoryMap({ neighborhoods }: { neighborhoods: Neighborhood[] }) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const geojson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: neighborhoods
      .filter((nb) => nb.latitude && nb.longitude)
      .map((nb) => ({
        type: "Feature" as const,
        properties: {
          id: nb.id,
          name: nb.name,
          score: nb.knockScore,
          tier: nb.scoreTier,
        },
        geometry: {
          type: "Point" as const,
          coordinates: [nb.longitude!, nb.latitude!],
        },
      })),
  }), [neighborhoods]);

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: POSITRON_STYLE_URL,
      attributionControl: positronAttributionControl,
      center: dataFirstCenter(geojson.features.map((f) => f.geometry.coordinates)),
      zoom: 10,
    });

    mapRef.current = map;

    map.on("load", () => {
      map.addSource("rep-territory", { type: "geojson", data: geojson });
      map.addLayer({
        id: "rep-neighborhood-circles",
        type: "circle",
        source: "rep-territory",
        paint: {
          "circle-radius": 7,
          "circle-color": [
            "match",
            ["get", "tier"],
            "priority", TIER_MARKER_COLOR.priority,
            "strong", TIER_MARKER_COLOR.strong,
            "backup", TIER_MARKER_COLOR.backup,
            TIER_MARKER_COLOR.skip,
          ],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [geojson]);

  useEffect(() => {
    const source = mapRef.current?.getSource("rep-territory") as maplibregl.GeoJSONSource | undefined;
    source?.setData(geojson);
  }, [geojson]);

  return <div ref={mapContainer} className="h-80 w-full overflow-hidden rounded-xl border border-slate-200 sm:h-96" />;
}

function RepZoneView({ zones, zoneTint }: { zones: ManagerZone[]; zoneTint?: RepZoneTint | null }) {
  const sortedZones = useMemo(() => [...zones].sort((a, b) => a.sortOrder - b.sortOrder), [zones]);
  const tintZones = zoneTint?.zones.filter((zone) => zone.homeIds.length > 0) ?? [];

  return (
    <div className="space-y-5">
      <ManagerZonesMap zones={sortedZones} zoneTint={zoneTint} />

      {tintZones.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {tintZones.map((zone) => (
            <span
              key={zone.zoneId}
              data-zone-tint-legend={zone.zoneId}
              className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-sm"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: zone.color }} />
              Your zone — {zone.name}
              <span className="text-slate-400">({zone.homeIds.length.toLocaleString()} doors)</span>
            </span>
          ))}
          {(zoneTint?.unslicedPoints.length ?? 0) > 0 && (
            <span className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-500 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-slate-400" />
              Other doors in your area ({zoneTint!.unslicedPoints.length.toLocaleString()})
            </span>
          )}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {sortedZones.map((zone) => (
          <Card key={zone.id} className="overflow-hidden border-slate-200">
            <div className="h-2" style={{ backgroundColor: zone.color }} />
            <div className="space-y-4 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: zone.color }} />
                    <h2 className="text-lg font-semibold text-slate-900">{zone.name}</h2>
                    <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700">
                      {zone.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{zone.neighborhoodCount} neighborhoods</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Estimated knocks</p>
                  <p className="text-lg font-semibold text-slate-900">{formatCount(zone.estimatedKnocks)}</p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Neighborhood detail</p>
                {zone.neighborhoods.map((nb) => {
                  const tier = TIER_LABEL[nb.scoreTier] || TIER_LABEL.skip;
                  return (
                    <Link key={nb.id} href={`/neighborhoods/${nb.id}`}>
                      <div className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-shadow hover:shadow-sm">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ backgroundColor: zone.color }}>
                          {nb.knockScore ?? "--"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-medium text-slate-900">{nb.name}</p>
                            <Badge variant="outline" className={`shrink-0 ${tier.color}`}>{tier.label}</Badge>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            Zip {nb.zip} - {formatCount(nb.estimatedKnocks)} estimated knocks
                          </p>
                        </div>
                        <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function RepTerritoryExplorer() {
  const { data: zonesData, isLoading } = useQuery({
    queryKey: ["my-zones"],
    queryFn: () => api.getMyZones(),
  });

  const zones = zonesData?.zones ?? [];

  // S68 zone tint: the rep's owned zones carry sliced home coordinates.
  // Single campaign world for now — tint the campaign of the first owned
  // zone (my-zones returns CampaignZone rows with blitzCampaignId).
  const tintCampaignId = zones.find((zone) => zone.blitzCampaignId != null)?.blitzCampaignId ?? null;
  const { data: zoneTint } = useQuery({
    queryKey: ["my-zone-homes", tintCampaignId],
    queryFn: () => api.getMyZoneHomes(tintCampaignId!),
    enabled: tintCampaignId != null,
    staleTime: 60_000,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Territory</h1>
        <p className="mt-1 text-sm text-slate-500">
          Your assigned zones and neighborhoods. Click a neighborhood to start knocking.
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-[28rem] w-full" />
      ) : zones.length === 0 ? (
        <Card className="p-8 text-center border-dashed">
          <MapPin className="mx-auto mb-2 h-10 w-10 text-slate-300" />
          <p className="text-slate-500">No zones assigned to you yet. Ask your manager to assign a zone.</p>
        </Card>
      ) : (
        <RepZoneView zones={zones} zoneTint={zoneTint ?? null} />
      )}
    </div>
  );
}

function CampaignNeighborhoodMap({ campaignId, neighborhoods }: { campaignId: number; neighborhoods: CampaignTerritoryNeighborhood[] }) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches);

  const geojson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: neighborhoods
      .filter((neighborhood) => neighborhood.latitude != null && neighborhood.longitude != null)
      .map((neighborhood) => ({
        type: "Feature" as const,
        properties: {
          id: neighborhood.id,
          name: neighborhood.name,
          city: neighborhood.city,
          zip: neighborhood.zip,
          status: neighborhood.targetStatus,
          estimatedKnocks: neighborhood.estimatedKnocks,
        },
        geometry: {
          type: "Point" as const,
          coordinates: [neighborhood.longitude!, neighborhood.latitude!] as [number, number],
        },
      })),
  }), [neighborhoods]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    try {
      const firstCoordinate = geojson.features[0]?.geometry.coordinates;
      const configuredCenter = marketConfig.geography.defaultMapCenter;
      const map = new maplibregl.Map({
        container: mapContainer.current,
        style: POSITRON_STYLE_URL,
        attributionControl: positronAttributionControl,
        center: firstCoordinate ?? [configuredCenter.longitude, configuredCenter.latitude],
        zoom: firstCoordinate ? 14 : configuredCenter.zoom,
      });

      mapRef.current = map;
      map.on("error", () => setMapError("Basemap data could not be loaded. Use the approved campaign-area list."));
      map.on("load", () => {
        try {
          map.addSource("campaign-neighborhoods", { type: "geojson", data: geojson });
          map.addLayer({
            id: "campaign-neighborhood-circles",
            type: "circle",
            source: "campaign-neighborhoods",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["get", "estimatedKnocks"], 0, 8, 80, 18],
              "circle-color": "#0f766e",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2,
              "circle-opacity": 0.9,
            },
          });
          map.on("click", "campaign-neighborhood-circles", (event) => {
            const feature = event.features?.[0];
            if (!feature || feature.geometry.type !== "Point") return;
            const props = feature.properties as { name: string; city: string; zip: string; estimatedKnocks: number };
            new maplibregl.Popup({ closeButton: true })
              .setLngLat(feature.geometry.coordinates as [number, number])
              .setHTML(
                `<strong>${props.name}</strong><br />${props.city}, ${props.zip}<br />Estimated knocks: ${props.estimatedKnocks}`,
              )
              .addTo(map);
            const neighborhoodId = Number((feature.properties as { id?: string | number }).id);
            if (Number.isInteger(neighborhoodId) && neighborhoodId > 0) {
              window.location.assign(`/neighborhoods/${neighborhoodId}?campaignId=${campaignId}`);
            }
          });
          map.on("mouseenter", "campaign-neighborhood-circles", () => {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", "campaign-neighborhood-circles", () => {
            map.getCanvas().style.cursor = "";
          });

          if (geojson.features.length > 1) {
            const bounds = geojson.features.reduce(
              (acc, feature) => acc.extend(feature.geometry.coordinates),
              new maplibregl.LngLatBounds(
                geojson.features[0]!.geometry.coordinates as [number, number],
                geojson.features[0]!.geometry.coordinates as [number, number],
              ),
            );
            map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 });
          } else if (firstCoordinate) {
            map.setCenter(firstCoordinate);
            map.setZoom(14);
          }
        } catch (error) {
          setMapError(error instanceof Error ? error.message : "Map layer initialization failed");
        }
      });

      return () => {
        map.remove();
        mapRef.current = null;
      };
    } catch (error) {
      setMapError(error instanceof Error ? error.message : "Map initialization failed");
      return undefined;
    }
  }, [geojson, isMobile]);

  useEffect(() => {
    try {
      const source = mapRef.current?.getSource("campaign-neighborhoods") as maplibregl.GeoJSONSource | undefined;
      source?.setData(geojson);
    } catch (error) {
      setMapError(error instanceof Error ? error.message : "Map data update failed");
    }
  }, [geojson, isMobile]);

  if (mapError) {
    return (
      <div className="m-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">Map view unavailable on this device</p>
        <p className="mt-1">The campaign territory and route data are still available below.</p>
        <p className="mt-2 text-xs text-amber-800">Map detail: {mapError}</p>
      </div>
    );
  }

  return <div ref={mapContainer} className="h-80 w-full overflow-hidden rounded-xl border border-slate-200 sm:h-[28rem]" />;
}

function CampaignRouteCards({ campaignId, routes, isLoading }: { campaignId: number; routes: RoutePlan[]; isLoading: boolean }) {
  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (routes.length === 0) return null;

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <ClipboardList className="h-5 w-5 text-emerald-700" />
        <div>
          <h2 className="font-semibold text-slate-900">Rep route plans</h2>
          <p className="text-sm text-slate-500">Campaign-scoped routes for this authenticated team.</p>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {routes.map((route) => (
          <div key={route.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-slate-900">{route.repName}</p>
                <p className="text-xs text-slate-500">{route.routeDate} · {route.stops.length} stop{route.stops.length === 1 ? "" : "s"}</p>
              </div>
              <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">{route.status}</Badge>
            </div>
            {route.stops.length > 0 && (
              <div className="mt-3 space-y-1 text-sm text-slate-600">
                {route.stops.map((stop) => (
                  <Link key={`${route.id}-${stop.stopOrder}`} href={`/neighborhoods/${stop.neighborhood.id}?campaignId=${campaignId}`}>
                    <div className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50">
                      <span className="font-medium text-slate-400">{stop.stopOrder}.</span>
                      <span>{stop.neighborhood.name} · {stop.neighborhood.city}, {stop.neighborhood.zip}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

function CampaignTerritoryExplorer({ campaignId }: { campaignId: number }) {
  const { data: detailData, isLoading: detailLoading, error: detailError } = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: () => api.getCampaign(campaignId),
  });
  const { data: territoryData, isLoading: territoryLoading, error: territoryError } = useQuery({
    queryKey: ["campaign-territory", campaignId],
    queryFn: () => api.getCampaignTerritory(campaignId),
  });
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  if (detailLoading || territoryLoading) return <Skeleton className="h-96 w-full" />;
  if (detailError || territoryError || !detailData || !territoryData) {
    return <Card className="border-red-200 bg-red-50 p-6 text-red-800">Campaign territory is unavailable for this authenticated campaign context.</Card>;
  }

  const campaign = detailData.campaign.campaign;
  const territory = territoryData.territory;
  const regions = detailData.campaign.regions.map((region) => `${region.regionValue}${region.stateCode ? `, ${region.stateCode}` : ""}`).join(" · ");
  const settings = campaign.settings ?? {};
  const market = [settings.marketCity, settings.marketStateCode]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join(", ");
  const qualificationLabel = settings.qualificationProfile === "detached_residential"
    ? "Detached residential"
    : "All residential";

  const handleLocateAndStart = async () => {
    // Georgia's field navigator owns GPS/fallback, not nearest-neighborhood matching.
    if(settings.fieldCaptureMode==='georgia_gps_v1'){
      window.location.assign(`/my-zone?campaignId=${campaignId}`);
      return;
    }
    setIsLocating(true);
    setLocationError(null);

    try {
      const {fix}=await requestLocationFromGesture();
      const position={coords:fix};
      const location = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      const nearestNeighborhood = findNearestNeighborhood(territory.neighborhoods, location);
      let destinationNeighborhood = nearestNeighborhood;

      // Some campaign/ZIP setups have neighborhood rows without centroids,
      // while their imported campaign homes still have parcel coordinates.
      // Use the nearest visible campaign home as a reliable fallback.
      if (!destinationNeighborhood) {
        const homes = await api.getHomes({ campaignId });
        const nearestHome = findNearestNeighborhood<HomeRecord>(homes, location);
        destinationNeighborhood = nearestHome
          ? territory.neighborhoods.find((neighborhood) => neighborhood.id === nearestHome.neighborhoodId) ?? null
          : null;
      }

      if (!destinationNeighborhood) {
        throw new Error("This campaign has no mapped neighborhood or home coordinates to match your location yet.");
      }

      const query = new URLSearchParams({
        campaignId: String(campaignId),
        lat: String(location.latitude),
        lng: String(location.longitude),
        accuracy: String(Math.round(position.coords.accuracy)),
      });
      window.location.assign(`/neighborhoods/${destinationNeighborhood.id}?${query.toString()}`);
    } catch (error) {
      setLocationError(describeLocationError(error));
      setIsLocating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-900">{campaign.name} Territory</h1>
          <Badge variant="outline" className="border-slate-300 bg-slate-100 text-slate-700">{campaign.status}</Badge>
          <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">{territory.territorySourceState.replace(/_/g, " ")}</Badge>
          <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-800">{qualificationLabel}</Badge>
        </div>
        <p className="mt-1 text-sm text-slate-500">{market || "Campaign market not specified"} · {regions || "No ZIP region configured"}</p>
      </div>

      {territory.neighborhoods.length === 0 ? (
        <Card className="border-dashed border-amber-300 bg-amber-50/60 p-8 text-center">
          <MapPin className="mx-auto mb-3 h-10 w-10 text-amber-500" />
          <h2 className="font-semibold text-slate-900">No campaign neighborhoods loaded</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
            {regions || "The configured ZIP region"} has no verified or explicitly synthetic neighborhoods loaded yet. Legacy territory is intentionally hidden in this campaign context.
          </p>
          <p className="mt-3 text-xs font-medium uppercase tracking-wide text-amber-800">Readiness: {territory.readiness.replace(/_/g, " ")}</p>
        </Card>
      ) : (
        <>
          <Card className="border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Crosshair className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="font-semibold text-emerald-950">Start from where you are</h2>
                  <p className="mt-1 text-sm text-emerald-800">
                    Use GPS to open the closest campaign area. Then choose the specific home manually on the field map.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                onClick={handleLocateAndStart}
                disabled={isLocating}
                className="shrink-0 bg-emerald-700 text-white hover:bg-emerald-800"
              >
                {isLocating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Crosshair className="mr-2 h-4 w-4" />}
                {isLocating ? "Finding you…" : "Locate me and start logging"}
              </Button>
            </div>
            {locationError && (
              <div className="mt-3 space-y-1" role="alert">
                <p className="text-sm text-red-700">{locationError}</p>
                <p className="text-xs text-slate-500">
                  Or skip GPS: pick a campaign area manually from the map or the list below.
                </p>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden p-4">
            <h2 className="font-semibold text-slate-900">Campaign territory map</h2>
            <p className="mt-1 text-sm text-slate-500">Campaign-scoped territory. Click a ZIP marker or neighborhood below to open its field map and log visits.</p>
            <p className="mt-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              Qualification: <strong>{qualificationLabel}</strong>. ZIP markers are area navigation; the selected field map contains the imported parcel boundaries and home pins for this campaign.
            </p>
            <div className="mt-4">
              <CampaignNeighborhoodMap campaignId={campaignId} neighborhoods={territory.neighborhoods} />
            </div>
          </Card>
          <Card className="p-4">
            <h2 className="font-semibold text-slate-900">Campaign neighborhoods</h2>
            <p className="mt-1 text-sm text-slate-500">Open a neighborhood to begin the visit workflow.</p>
            <div className="mt-4 space-y-2">
              {territory.neighborhoods.map((neighborhood) => (
                <Link key={neighborhood.id} href={`/neighborhoods/${neighborhood.id}?campaignId=${campaignId}`}>
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                    <div><p className="font-medium text-slate-900">{neighborhood.name}</p><p className="text-sm text-slate-500">{neighborhood.city}, {neighborhood.zip}</p></div>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </div>
                </Link>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function CampaignSelectionRequired() {
  const { data, isLoading } = useQuery({
    queryKey: ["campaigns"],
    queryFn: api.getCampaigns,
  });
  const campaigns = data?.campaigns ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Select a campaign territory</h1>
        <p className="mt-1 text-sm text-slate-500">Choose the campaign you want to inspect. Territory data will never fall back to another market.</p>
      </div>
      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : campaigns.length === 0 ? (
        <Card className="border-dashed p-8 text-center text-slate-500">No campaigns are available for this team.</Card>
      ) : (
        <div className="space-y-3">
          {campaigns.map((campaign) => (
            <Link key={campaign.id} href={`/territory?campaignId=${campaign.id}`}>
              <Card className="flex items-center justify-between p-4 transition-colors hover:bg-slate-50">
                <div><p className="font-semibold text-slate-900">{campaign.name}</p><p className="mt-1 text-sm text-slate-500">{campaign.status.replace(/_/g, " ")}</p></div>
                <ChevronRight className="h-5 w-5 text-slate-400" />
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Territory({ forcedCampaignId }: { forcedCampaignId?: number } = {}) {
  const [location, setLocation] = useLocation();
  const { session } = useSession();
  const queryCampaignId = new URLSearchParams(
    typeof window !== "undefined" ? window.location.search : location.split("?")[1] ?? "",
  ).get("campaignId");
  const configuredDefaultId = marketConfig.app.defaultCampaignId;
  const parsedCampaignId = queryCampaignId && /^\d+$/.test(queryCampaignId) ? Number(queryCampaignId) : null;
  const campaignId = forcedCampaignId ?? parsedCampaignId;
  // Rollout-ready default-campaign resolution: the team's ACTIVE campaign in
  // the DB wins; the compile-time config is only consulted when the team has
  // no active campaign (fresh installs keep their configured default).
  const activeCampaignQuery = useQuery({
    queryKey: ["default-campaign-context", "active"],
    queryFn: api.getActiveCampaign,
    enabled: Boolean(session && !campaignId),
  });
  const activeCampaign = activeCampaignQuery.data?.campaign ?? null;
  const resolvedDefaultId = activeCampaign?.id ?? configuredDefaultId;

  useEffect(() => {
    if (!campaignId && resolvedDefaultId && !activeCampaignQuery.isLoading && (activeCampaign || configuredDefaultId)) {
      setLocation(`/territory?campaignId=${resolvedDefaultId}`);
    }
  }, [campaignId, resolvedDefaultId, activeCampaign, configuredDefaultId, activeCampaignQuery.isLoading, setLocation]);

  // Zone planner entry must win over the default-campaign redirect: managers
  // navigating to /territory?zones=1 expect the Team Territory Map.
  const wantsZonePlannerEarly =
    session?.role === "manager" &&
    new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : location.split("?")[1] ?? "",
    ).get("zones") === "1";
  if (wantsZonePlannerEarly) return <ManagerTerritoryControl />;

  if (session?.role === "manager") return <ManagerTerritoryControl initialCampaignId={campaignId} />;

  if (!campaignId && resolvedDefaultId && (activeCampaignQuery.isLoading || activeCampaign)) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (campaignId) return <CampaignTerritoryExplorer campaignId={campaignId} />;

  return <RepTerritoryExplorer />;
}
