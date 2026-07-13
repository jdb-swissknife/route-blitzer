import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  api,
  type ManagerTerritoryNeighborhood,
  type ManagerZone,
  type Neighborhood,
  type TerritoryCoverage,
} from "@/lib/api";
import { useSession } from "@/lib/use-session";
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
  DollarSign,
  Flame,
  MapPin,
  Users,
} from "lucide-react";
import { marketConfig } from "@workspace/market-config";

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

function ManagerZonesMap({ zones }: { zones: ManagerZone[] }) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const hasFitRef = useRef(false);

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

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: {
        version: 8,
        sources: {
          "osm-tiles": {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm-tiles" }],
      },
      center: [-84.15, 33.85],
      zoom: 10,
    });

    mapRef.current = map;
    popupRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: true });

    map.on("load", () => {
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
  }, [geojson, zoneHullGeoJson, nbHullGeoJson]);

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

    if (!hasFitRef.current && geojson.features.length > 1) {
      const bounds = geojson.features.reduce((acc, feature) => {
        acc.extend(feature.geometry.coordinates);
        return acc;
      }, new maplibregl.LngLatBounds(geojson.features[0]!.geometry.coordinates, geojson.features[0]!.geometry.coordinates));
      map.fitBounds(bounds, { padding: 52, maxZoom: 12, duration: 0 });
      hasFitRef.current = true;
    }
  }, [geojson, zoneHullGeoJson, nbHullGeoJson]);

  return <div ref={mapContainer} className="h-80 w-full overflow-hidden rounded-xl border border-slate-200 sm:h-[28rem]" />;
}

function ZonePlanningBuckets({
  zones,
  isLoading,
  reps,
  onOwnerChange,
}: {
  zones: ManagerZone[];
  isLoading: boolean;
  reps: { id: number; name: string }[];
  onOwnerChange: (zoneId: number, repUserId: number | null) => void;
}) {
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

      <ManagerZonesMap zones={sortedZones} />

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
      style: {
        version: 8,
        sources: {
          "osm-tiles": {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [
          {
            id: "osm",
            type: "raster",
            source: "osm-tiles",
          },
        ],
      },
      center: [-84.15, 33.85],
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

function ManagerTerritoryControl() {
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

  const zoneOwnerMutation = useMutation({
    mutationFn: ({ zoneId, repUserId }: { zoneId: number; repUserId: number | null }) =>
      api.setZoneOwner(zoneId, repUserId),
    onSuccess: async () => {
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
  const zones = zonesData?.zones ?? [];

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
          {marketConfig.geography.city}, {marketConfig.geography.state} • {MARKET_ZIPS.join(", ")} • Assign one owner per zone first. Neighborhood controls stay underneath for coverage and access rules.
        </p>
      </div>

      <ZonePlanningBuckets
        zones={zones}
        isLoading={zonesLoading}
        reps={reps}
        onOwnerChange={handleOwnerChange}
      />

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
      style: {
        version: 8,
        sources: {
          "osm-tiles": {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm-tiles" }],
      },
      center: [-84.15, 33.85],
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

function RepZoneView({ zones }: { zones: ManagerZone[] }) {
  const sortedZones = useMemo(() => [...zones].sort((a, b) => a.sortOrder - b.sortOrder), [zones]);

  return (
    <div className="space-y-5">
      <ManagerZonesMap zones={sortedZones} />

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
        <RepZoneView zones={zones} />
      )}
    </div>
  );
}

export default function Territory() {
  const { session } = useSession();

  if (session?.role === "manager") {
    return <ManagerTerritoryControl />;
  }

  return <RepTerritoryExplorer />;
}
