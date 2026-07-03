import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Neighborhood } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Flame, DollarSign, Calendar, ChevronRight, MapPin } from "lucide-react";

const TIER_LABEL: Record<string, { label: string; color: string }> = {
  priority: { label: "Priority", color: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  strong: { label: "Strong", color: "text-green-700 bg-green-50 border-green-200" },
  backup: { label: "Backup", color: "text-amber-700 bg-amber-50 border-amber-200" },
  skip: { label: "Skip", color: "text-slate-700 bg-slate-50 border-slate-200" },
};

const TIER_MARKER_COLOR: Record<string, string> = {
  priority: "#10b981", // emerald-500
  strong: "#eab308", // yellow-500
  backup: "#f97316", // orange-500
  skip: "#94a3b8", // slate-400
};

type TerritoryPointFeature = {
  type: "Feature";
  properties: {
    id: number;
    name: string;
    score: number;
    tier: string;
  };
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
};

type TerritoryFeatureCollection = {
  type: "FeatureCollection";
  features: TerritoryPointFeature[];
};

const ATLANTA_ZIPS = ["30039", "30087", "30047", "30084", "30021", "30071"];

function NeighborhoodMap({ neighborhoods }: { neighborhoods: Neighborhood[] }) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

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
      center: [-84.15, 33.85], // Atlanta metro centroid
      zoom: 10,
    });

    mapRef.current = map;

    map.on("load", () => {
      // Build GeoJSON point data
      const geojson: TerritoryFeatureCollection = {
        type: "FeatureCollection",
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
      };

      map.addSource("neighborhoods", {
        type: "geojson",
        data: geojson,
      });

      // Circle markers colored by tier
      map.addLayer({
        id: "neighborhood-circles",
        type: "circle",
        source: "neighborhoods",
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["get", "score"],
            70, 5,
            80, 6,
            90, 8,
            95, 9,
          ],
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
          "circle-opacity": 0.85,
        },
      });

      // Labels
      map.addLayer({
        id: "neighborhood-labels",
        type: "symbol",
        source: "neighborhoods",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 10,
          "text-offset": [0, 1.2],
          "text-anchor": "top",
        },
        paint: {
          "text-color": "#1e293b",
          "text-halo-color": "#ffffff",
          "text-halo-width": 2,
        },
      });

      // Popup on click
      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: true });
      map.on("click", "neighborhood-circles", (e) => {
        const feature = e.features?.[0];
        if (!feature) return;
        const props = feature.properties as { name: string; score: number; tier: string };
        const coords = feature.geometry as TerritoryPointFeature["geometry"];
        popup
          .setHTML(
            `<div style="font-weight:600;font-size:14px;">${props.name}</div>` +
            `<div style="font-size:12px;color:#64748b;margin-top:2px;">Score: ${props.score} - ${props.tier}</div>`,
          )
          .setLngLat(coords.coordinates as [number, number])
          .addTo(map);
      });

      map.on("mouseenter", "neighborhood-circles", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "neighborhood-circles", () => {
        map.getCanvas().style.cursor = "";
      });
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [neighborhoods]);

  return <div ref={mapContainer} className="h-80 sm:h-96 w-full rounded-xl overflow-hidden border border-slate-200" />;
}

export default function Territory() {
  const [zipFilter, setZipFilter] = useState<string>("");
  const [tierFilter, setTierFilter] = useState<string>("");

  const { data: neighborhoods, isLoading } = useQuery({
    queryKey: ["neighborhoods", zipFilter, tierFilter],
    queryFn: () => {
      const params: { zip?: string; tier?: string } = {};
      if (zipFilter) params.zip = zipFilter;
      if (tierFilter) params.tier = tierFilter;
      return api.getNeighborhoods(params);
    },
  });

  const grouped = (neighborhoods || []).reduce(
    (acc, nb) => {
      if (!acc[nb.zip]) acc[nb.zip] = [];
      acc[nb.zip].push(nb);
      return acc;
    },
    {} as Record<string, NonNullable<typeof neighborhoods>>,
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Territory</h1>
        <p className="text-sm text-slate-500 mt-1">All scored neighborhoods in Erica's Atlanta area</p>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span className="font-medium text-slate-600">Legend:</span>
        {Object.entries(TIER_MARKER_COLOR).map(([tier, color]) => (
          <span key={tier} className="flex items-center gap-1.5 capitalize text-slate-600">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
            {tier}
          </span>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <select
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          value={zipFilter}
          onChange={(e) => setZipFilter(e.target.value)}
        >
          <option value="">All Zips</option>
          {ATLANTA_ZIPS.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
        <select
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
        >
          <option value="">All Tiers</option>
          <option value="priority">Priority</option>
          <option value="strong">Strong</option>
          <option value="backup">Backup</option>
          <option value="skip">Skip</option>
        </select>
        {(zipFilter || tierFilter) && (
          <Button variant="ghost" size="sm" onClick={() => { setZipFilter(""); setTierFilter(""); }}>
            Clear
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : !neighborhoods || neighborhoods.length === 0 ? (
        <Card className="p-8 text-center border-dashed">
          <MapPin className="mx-auto h-10 w-10 text-slate-300 mb-2" />
          <p className="text-slate-500">No neighborhoods found with the current filters.</p>
          <p className="text-xs text-slate-400 mt-1">Run the seed script to populate neighborhood data.</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Map */}
          <NeighborhoodMap neighborhoods={neighborhoods} />

          {/* List grouped by zip */}
          {Object.entries(grouped)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([zip, nbhds]) => (
              <div key={zip}>
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="font-semibold text-slate-700">Zip {zip}</h2>
                  <Badge variant="secondary">{nbhds!.length} neighborhoods</Badge>
                </div>
                <div className="space-y-2">
                  {nbhds!.sort((a, b) => b.knockScore - a.knockScore).map((nb) => {
                    const tier = TIER_LABEL[nb.scoreTier] || TIER_LABEL.skip;
                    return (
                      <Link key={nb.id} href={`/neighborhoods/${nb.id}`}>
                        <Card className="p-3 flex items-center gap-3 hover:shadow-md transition-shadow cursor-pointer">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white font-bold">
                            {nb.knockScore}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="font-medium text-slate-900 truncate">{nb.name}</p>
                              <Badge variant="outline" className={`shrink-0 ${tier.color}`}>{tier.label}</Badge>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-slate-500">
                              {nb.yearBuiltAvg && (
                                <span className="flex items-center gap-0.5">
                                  <Calendar className="h-3 w-3" /> {nb.yearBuiltAvg}
                                </span>
                              )}
                              {nb.isGas && (
                                <span className="flex items-center gap-0.5 text-orange-600">
                                  <Flame className="h-3 w-3" /> Gas
                                </span>
                              )}
                              {nb.medianIncome && (
                                <span className="flex items-center gap-0.5">
                                  <DollarSign className="h-3 w-3" /> ${(nb.medianIncome / 1000).toFixed(0)}K
                                </span>
                              )}
                              <span>{nb.doorsKnocked} knocked</span>
                            </div>
                          </div>
                          <ChevronRight className="h-5 w-5 text-slate-300 shrink-0" />
                        </Card>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
