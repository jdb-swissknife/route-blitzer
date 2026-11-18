/**
 * Shared basemap configuration for every maplibre map in the app.
 *
 * OpenFreeMap Positron vector style: free, no API key, crisp at any DPR.
 * (Replaces the legacy CARTO raster tiles whose keyless endpoint now serves
 * a watermarked "API key needed" tile.) The style URL's openmaptiles source
 * declares maxzoom 14; MapLibre overzooms beyond that, so street-level
 * views still render.
 */
// Explicit local test build only. This is a coordinate canvas, NOT replacement
// provider tiles, an address source, or proof of real map availability.
export const SYNTHETIC_CANVAS = import.meta.env.VITE_PULSIA_SYNTHETIC_CANVAS === "1"
  && typeof window !== "undefined" && window.location.hostname === "127.0.0.1";
export const POSITRON_STYLE_URL = SYNTHETIC_CANVAS
  ? "/synthetic-coordinate-canvas.json"
  : "https://tiles.openfreemap.org/styles/positron";

/** Required attribution string for OpenFreeMap's Positron/OpenMapTiles data. */
export const POSITRON_ATTRIBUTION = SYNTHETIC_CANVAS
  ? "Synthetic coordinate canvas — real basemap unavailable"
  : "© OpenStreetMap contributors © OpenMapTiles";

/** MapLibre attributionControl options matching the shared basemap. */
export const positronAttributionControl = {
  compact: true,
  customAttribution: POSITRON_ATTRIBUTION,
} as const;

/**
 * National satellite/aerial basemap: Esri World Imagery (free tier, no key,
 * maxzoom 19 in most metros; MapLibre overzooms acceptably to ~20).
 * Roof-level detail for the whole US — the competitive D2D view.
 */
export const SATELLITE_STYLE: import("maplibre-gl").StyleSpecification = {
  version: 8,
  sources: {
    "esri-satellite": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Esri, Maxar, Earthstar Geographics",
    },
  },
  layers: [
    { id: "satellite-background", type: "raster", source: "esri-satellite" },
  ],
};

export const SATELLITE_ATTRIBUTION = "Esri, Maxar, Earthstar Geographics";
