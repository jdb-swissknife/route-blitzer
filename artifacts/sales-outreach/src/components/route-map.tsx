import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { RoutePlan } from "@/lib/api";

type RouteLineFeature = {
  type: "Feature";
  geometry: {
    type: "LineString";
    coordinates: number[][];
  };
  properties: Record<string, never>;
};

const TIER_COLORS: Record<string, string> = {
  priority: "#10b981",
  strong: "#22c55e",
  backup: "#f59e0b",
  skip: "#ef4444",
};

function tierColor(score: number): string {
  if (score >= 90) return TIER_COLORS.priority;
  if (score >= 80) return TIER_COLORS.strong;
  if (score >= 70) return TIER_COLORS.backup;
  return TIER_COLORS.skip;
}

export function RouteMap({ stops }: { stops: RoutePlan["stops"] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const coords = stops
      .filter((s) => s.neighborhood.latitude && s.neighborhood.longitude)
      .map((s) => ({
        lat: s.neighborhood.latitude!,
        lng: s.neighborhood.longitude!,
        score: s.neighborhood.knockScore,
        name: s.neighborhood.name,
        order: s.stopOrder,
      }));

    if (coords.length === 0) return;

    // Calculate bounds
    const lats = coords.map((c) => c.lat);
    const lngs = coords.map((c) => c.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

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
      center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2],
      zoom: 12,
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;

    map.on("load", () => {
      // Draw connecting line
      const lineCoords = coords.map((c) => [c.lng, c.lat]);
      map.addSource("route-line", {
        type: "geojson",
        data: {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: lineCoords,
          },
          properties: {},
        } satisfies RouteLineFeature,
      });

      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route-line",
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": "#0f172a",
          "line-width": 3,
          "line-dasharray": [2, 1],
          "line-opacity": 0.6,
        },
      });

      // Add numbered markers
      coords.forEach((c, i) => {
        const color = tierColor(c.score);
        const el = document.createElement("div");
        el.style.cssText = `
          display: flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          background: ${color};
          border: 2px solid white;
          box-shadow: 0 2px 4px rgba(0,0,0,0.3);
          cursor: pointer;
        `;
        const span = document.createElement("span");
        span.style.cssText = "transform: rotate(45deg); color: white; font-weight: bold; font-size: 13px;";
        span.textContent = String(i + 1);
        el.appendChild(span);

        const popup = new maplibregl.Popup({ offset: 25 }).setHTML(
          `<div style="font-weight:600">${i + 1}. ${c.name}</div>`,
        );

        new maplibregl.Marker({ element: el })
          .setLngLat([c.lng, c.lat])
          .setPopup(popup)
          .addTo(map);
      });

      // Fit bounds with padding
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 50, maxZoom: 14 },
      );
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [stops]);

  return (
    <div
      ref={containerRef}
      className="h-64 w-full rounded-xl overflow-hidden border border-slate-200"
      style={{ minHeight: "256px" }}
    />
  );
}
