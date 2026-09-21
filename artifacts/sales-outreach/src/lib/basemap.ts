/**
 * Shared basemap configuration for every maplibre map in the app.
 *
 * OpenFreeMap Positron vector style: free, no API key, crisp at any DPR.
 * (Replaces the legacy CARTO raster tiles whose keyless endpoint now serves
 * a watermarked "API key needed" tile.) The style URL's openmaptiles source
 * declares maxzoom 14; MapLibre overzooms beyond that, so street-level
 * views still render.
 */
export const REHEARSAL_MODE = import.meta.env.VITE_PULSIA_REHEARSAL === "1" && import.meta.env.VITE_PULSIA_STANDING !== "1";
export const POSITRON_STYLE_URL = REHEARSAL_MODE ? "/api/rehearsal-basemap-unavailable" : "https://tiles.openfreemap.org/styles/positron";

/** Required attribution string for OpenFreeMap's Positron/OpenMapTiles data. */
export const POSITRON_ATTRIBUTION = "© OpenStreetMap contributors © OpenMapTiles";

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
        REHEARSAL_MODE ? "/api/rehearsal-basemap-unavailable" : "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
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
