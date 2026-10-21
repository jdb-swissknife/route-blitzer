import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { api, type Neighborhood, type HomeRecord, type RepZoneTint, type TeamUser } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/lib/use-session";
import { OUTCOMES, VisitLogForm } from "@/components/visit-form";
import { STATUS_META, formatDateTime } from "@/pages/rep-board";
import { describeLocationError } from "@/lib/geolocation";
import { cachedLocation, requestLocationFromGesture, locationFixLabel, accuracyRadiusExpression } from '@/lib/location-cache';
import {readMapView,saveMapView} from '@/lib/map-view-cache';
import type { FieldNavigation } from '@/lib/field-navigation';
import { POSITRON_STYLE_URL, positronAttributionControl, SATELLITE_STYLE, SATELLITE_ATTRIBUTION } from "@/lib/basemap";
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
  Maximize2,
} from "lucide-react";
import maplibregl from "maplibre-gl";
import type { ParcelPrefill } from "../../../../lib/parcel-prefill";
import "maplibre-gl/dist/maplibre-gl.css";

function browserSupportsWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export type HomeTarget = {
  homeId: number;
  campaignId: number;
  neighborhoodId: number;
  displayAddress: string;
  latitude: number | null;
  longitude: number | null;
  parcelId: string | null;
  currentStatus: string;
};

function makeHomeTarget(home: HomeRecord, campaignId: number): HomeTarget {
  return Object.freeze({
    homeId: home.id,
    campaignId,
    neighborhoodId: home.neighborhoodId,
    displayAddress: home.fullAddress,
    latitude: home.latitude,
    longitude: home.longitude,
    parcelId: home.parcelId ?? null,
    currentStatus: home.currentStatus,
  });
}

// ---- Street-level map with tap-to-geocode and home status pins ----
type ActiveDoorPin = import('../../../../lib/field-presence').FieldPresence;
type UnifiedFieldPin=import('@/lib/field-pins').FieldPin;
import {renderFieldPins} from '@/lib/field-map-pins';
import {hasOpenVisitFlag} from '@/lib/field-pins';
export function NeighborhoodDetailMap({
  centerLng,
  centerLat,
  nb,
  homes,
  campaignId,
  hull,
  zoneColor,
  zoneTint,
  onMapClick,
  onHomeClick,
  onExpand,
  expanded = false,
  userLocation,
  liveUserLocation,
  focusLocation,
  parcelOutlines,
  fieldNavigation,
  onFieldInteraction,
  onFieldInteractionEnd,
  onFieldRecenter,
  selectionBusy = false,
  onFocusClick,
  focusActive = false,
  focusAction = 'Log visit',
  activeDoors = [],
  unifiedFieldPins,
  onFieldPinToggle,
  onFieldPinAction,
}: {
  centerLng: number;
  centerLat: number;
  nb: Neighborhood;
  homes: HomeRecord[];
  campaignId: number;
  hull: number[][] | null;
  zoneColor: string | null;
  /** S68: rep zone tint — owned zones shade their homes in the zone color. */
  zoneTint?: RepZoneTint | null;
  onMapClick?: (lat: number, lng: number) => void;
  onHomeClick?: (target: HomeTarget) => void;
  onExpand?: () => void;
  expanded?: boolean;
  userLocation?: { lat: number; lng: number; accuracy: number | null };
  liveUserLocation?: { lat: number; lng: number; accuracy: number } | null;
  focusLocation?: { lat: number; lng: number; label: string; key: number } | null;
  parcelOutlines?: ParcelPrefill[];
  fieldNavigation?: FieldNavigation;
  onFieldInteraction?: (active: boolean) => void;
  onFieldInteractionEnd?: () => void;
  onFieldRecenter?: () => void;
  selectionBusy?: boolean;
  onFocusClick?: () => void;
  focusActive?: boolean;
  focusAction?: string;
  activeDoors?: ActiveDoorPin[];
  unifiedFieldPins?:UnifiedFieldPin[];
  onFieldPinToggle?:(pin:UnifiedFieldPin)=>void;
  onFieldPinAction?:(pin:UnifiedFieldPin,intent:'primary'|'secondary'|'cleanup')=>void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const {session:mapSession}=useSession();
  const mapViewKey=mapSession?.pilotMode && !mapSession.readOnlyPreview?`${mapSession.userId}:${campaignId??''}:${nb.id}`:null;
  // Passive two-minute cache restore is not a GPS request or a confirmed door.
  const [locatedPosition, setLocatedPosition] = useState<{ lat: number; lng: number; accuracy: number } | null>(()=>{const f=cachedLocation();return f?{lat:f.latitude,lng:f.longitude,accuracy:f.accuracy}:null;});
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState(()=>{const f=cachedLocation();return f?`${locationFixLabel(f,true)}. No door selected.`:'';});
  const locateGeneration = useRef(0);
  useEffect(() => () => { locateGeneration.current++; }, []);
  const latestLocationRef = useRef<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  latestLocationRef.current = fieldNavigation ? fieldNavigation.location : locatedPosition ?? liveUserLocation ?? userLocation ?? null;
  const fieldRef = useRef(fieldNavigation); fieldRef.current = fieldNavigation;
  // GPS is a map-level orientation tool, never an action beside Open visit.
  // Hide it while that flag is visible; closing the flag restores the control.
  const showLocateControl = !mapSession?.readOnlyPreview && (!fieldNavigation || !hasOpenVisitFlag(unifiedFieldPins));
  const handlersRef = useRef({onMapClick,onHomeClick,onFieldInteraction,onFieldInteractionEnd,onFieldRecenter,selectionBusy});
  handlersRef.current = {onMapClick,onHomeClick,onFieldInteraction,onFieldInteractionEnd,onFieldRecenter,selectionBusy};
  const appliedCamera = useRef<number | null>(null);
  const focusClickRef=useRef(onFocusClick);focusClickRef.current=onFocusClick;
  const doorSignature=JSON.stringify(activeDoors.map(p=>[p.id,p.lat,p.lng,p.address,p.repName]));
  const unifiedSignature=JSON.stringify(unifiedFieldPins);
  const unifiedHandlers=useRef({onFieldPinToggle,onFieldPinAction,selectionBusy});unifiedHandlers.current={onFieldPinToggle,onFieldPinAction,selectionBusy};
  const mapHomesDependency=fieldNavigation?null:homes;
  const gestureUntil=useRef(0);
  // Satellite toggle: switching styles wipes all sources/layers, so the map
  // must be rebuilt. We remember the current basemap and re-create the map
  // in place when it changes (same container, same camera).
  const [basemap, setBasemap] = useState<"street" | "satellite">("satellite");
  const mapRef = useRef<maplibregl.Map | null>(null);
  const ensureUserLocationLayersRef = useRef<
    ((location: { lat: number; lng: number; accuracy: number | null }) => void) | null
  >(null);
  const clickMarkerRef = useRef<maplibregl.Marker | null>(null);
  const focusMarkerRef = useRef<maplibregl.Marker | null>(null);
  const viewStateRef = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [mapUnavailableReason, setMapUnavailableReason] = useState("This browser does not provide WebGL.");

  // All location events originate from an explicit locate/log gesture; no watcher on mount.
  useEffect(()=>{
    const update=(event:Event)=>{
      if (fieldRef.current) return;
      const fix=(event as CustomEvent).detail;
      const location={lat:fix.latitude,lng:fix.longitude,accuracy:fix.accuracy};
      setLocatedPosition(location);latestLocationRef.current=location;
      const map=mapRef.current;if(!map)return;
      if(map.isStyleLoaded())ensureUserLocationLayersRef.current?.(location);
      map.flyTo({center:[location.lng,location.lat],zoom:fix.accuracy>50?14:17,duration:700,essential:true});
    };
    window.addEventListener('pulsia-location-fix',update);
    return()=>window.removeEventListener('pulsia-location-fix',update);
  },[]);

  async function findMyLocation() {
    if (!showLocateControl) return;
    if (fieldRef.current) { handlersRef.current.onFieldRecenter?.(); return; }
    if (locating) return;
    const generation = ++locateGeneration.current;
    setLocating(true); setLocationNotice("Finding your location…");
    try {
      const {fix,reused}=await requestLocationFromGesture();
      if (generation !== locateGeneration.current) return;
      const map = mapRef.current;
      if (!map) return;
      const location = { lat: fix.latitude, lng: fix.longitude, accuracy: fix.accuracy };
      setLocatedPosition(location);
      latestLocationRef.current = location;
      if (map.isStyleLoaded()) ensureUserLocationLayersRef.current?.(location);
      map.flyTo({ center: [location.lng, location.lat], zoom: fix.accuracy > 50 ? 14 : 17, duration: 700, essential: true });
      setLocationNotice(`${locationFixLabel(fix,reused)}. No door selected or visit saved.`);
    } catch (error) {
      if (generation === locateGeneration.current) {
        setLocationNotice(describeLocationError(error));
        if(typeof error==='object'&&error&&'code' in error&&error.code===1){setLocatedPosition(null);latestLocationRef.current=null;const s=mapRef.current?.getSource('user-location') as maplibregl.GeoJSONSource|undefined;s?.setData({type:'FeatureCollection',features:[]});}
      }
    } finally {
      if (generation === locateGeneration.current) setLocating(false);
    }
  }

  // S68 rep zone tint: classification comes from the my-zone-homes payload
  // (index-aligned homeIds), NOT from per-home lookups — everything below is
  // pure GeoJSON data + maplibre paint props, no per-frame JS.
  const tintHomeZoneByHomeId = useMemo(() => {
    const map = new Map<number, string>();
    if (!zoneTint) return map;
    for (const zone of zoneTint.zones) {
      zone.homeIds.forEach((homeId, index) => {
        if (zone.points[index] == null) return;
        map.set(homeId, zone.color);
      });
    }
    return map;
  }, [zoneTint]);
  const hasTint = tintHomeZoneByHomeId.size > 0;

  useEffect(() => {
    if (!containerRef.current) return;
    if (!browserSupportsWebGL()) {
      setMapUnavailable(true);
      return;
    }

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
      container: containerRef.current,
      // Street: OpenFreeMap Positron vector (free, no key). Satellite: Esri
      // World Imagery raster (free tier, no key, roof-level nationally).
      style: basemap === "satellite" ? SATELLITE_STYLE : POSITRON_STYLE_URL,
      attributionControl: basemap === "satellite"
        ? { compact: true, customAttribution: SATELLITE_ATTRIBUTION }
        : positronAttributionControl,
      center: viewStateRef.current?.center ?? (fieldRef.current ? (fieldRef.current.camera ? [fieldRef.current.camera.lng,fieldRef.current.camera.lat] : [centerLng,centerLat]) : (mapViewKey?readMapView(mapViewKey)?.center:undefined) ?? (latestLocationRef.current ? [latestLocationRef.current.lng,latestLocationRef.current.lat] : [centerLng,centerLat])),
      zoom: viewStateRef.current?.zoom ?? (fieldRef.current ? fieldRef.current.camera?.zoom ?? 16 : (mapViewKey?readMapView(mapViewKey)?.zoom:undefined) ?? (latestLocationRef.current ? 17 : 16.5)),
      dragRotate: false,
      pitchWithRotate: false,
    });
    } catch {
      setMapUnavailable(true);
      return;
    }
    mapRef.current = map;
    const pause = (event: {originalEvent?: unknown}) => { if (fieldRef.current && event.originalEvent) { gestureUntil.current=Date.now()+350;handlersRef.current.onFieldInteraction?.(true); } };
    map.on('dragstart', pause);
    map.on('zoomstart', pause);
    map.on('dragend',event=>{if(event.originalEvent)gestureUntil.current=Date.now()+350;});
    if(fieldRef.current)map.doubleClickZoom.disable();
    map.on('moveend', () => handlersRef.current.onFieldInteractionEnd?.());
    const pointerDown = () => { if(fieldRef.current){handlersRef.current.onFieldInteraction?.(true);} };
    const pointerUp = () => handlersRef.current.onFieldInteractionEnd?.();
    map.getCanvas().addEventListener('pointerdown',pointerDown);
    window.addEventListener('pointerup',pointerUp);
    window.addEventListener('pointercancel',pointerUp);
    map.on("error", () => {
      setMapUnavailableReason("Basemap data could not be loaded. No map imagery is being substituted.");
      setMapUnavailable(true);
    });
    // Explicit zoom controls: the collapsed map is short (288px) and pinch/
    // scroll zoom feels fiddly there; +/- buttons give a reliable fallback.
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    // Test/QA hook: isolated browser acceptance scripts reach the map instance
    // through the container element to enumerate layers and synthesize taps.
    const containerWithHook = map.getContainer() as HTMLDivElement & { __rbMap?: unknown; __rbMapInit?: unknown };
    containerWithHook.__rbMap = map;
    containerWithHook.__rbMapInit = {
      center: [centerLng, centerLat],
      userLocation: userLocation == null ? null : { ...userLocation },
      resolvedCenter: userLocation ? [userLocation.lng, userLocation.lat] : [centerLng, centerLat],
    };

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

    const parcelFeature = {
      type: "FeatureCollection" as const,
      features: homes
        .filter((home) => home.parcelBoundary && home.parcelBoundary.length > 0)
        .map((home) => ({
          type: "Feature" as const,
          properties: {
            homeId: home.id,
            address: home.displayAddress,
            tintColor: hasTint ? tintHomeZoneByHomeId.get(home.id) ?? null : null,
          },
          geometry: {
            type: "Polygon" as const,
            coordinates: home.parcelBoundary!,
          },
        })),
    };
    const buildingFeature = {
      type: "FeatureCollection" as const,
      features: homes
        .filter((home) => home.buildingBoundary && home.buildingMatchStatus === "matched")
        .map((home) => ({
          type: "Feature" as const,
          properties: {
            homeId: home.id,
            campaignId,
            neighborhoodId: home.neighborhoodId,
            address: home.displayAddress,
            parcelId: home.parcelId,
          },
          geometry: home.buildingBoundary!,
        })),
    };
    const contextParcelFeature = {
      type: "FeatureCollection" as const,
      features: (nb.parcelContext ?? [])
        .filter((parcel) => parcel.isQualified !== 1 && parcel.boundary.length > 0)
        .map((parcel) => ({
          type: "Feature" as const,
          properties: { parcelId: parcel.parcelId, address: parcel.situsAddress ?? "Residential parcel" },
          geometry: { type: "Polygon" as const, coordinates: parcel.boundary },
        })),
    };

    const homesById = new Map(homes.map((home) => [home.id, home]));

    // Overlay ordering on the Positron vector basemap: overlays sit above
    // basemap fills (buildings, landuse) but below road labels so street names
    // stay readable. Computed INSIDE the load handler: at construction time
    // the style layers do not exist yet and every getLayer() would return
    // undefined, silently appending overlays above all labels. The first
    // label layers of the style, in z-order, are highway-name-major (z12.2),
    // highway-name-minor (z15), highway-name-path (z15.5).
    const firstRoadLabelLayer = (loaded: maplibregl.Map): string | undefined =>
      ["highway-name-path", "highway-name-minor", "highway-name-major", "highway-shield-non-us"]
        .find((layerId) => loaded.getLayer(layerId));
    // Satellite style has no label layers; overlays then append on top,
    // which is correct for imagery (nothing to keep readable underneath).

    // Ensure the user-location dot (+ accuracy circle) layers exist and show
    // the given fix. Safe to call repeatedly: both from the initial map load
    // and from live GPS updates while the map stays open.
    const ensureUserLocationLayers = (
      location: { lat: number; lng: number; accuracy: number | null },
    ) => {
      const map = mapRef.current;
      if (!map) return;
      const accuracyMeters =
        location.accuracy != null && Number.isFinite(location.accuracy)
          ? Math.max(0, location.accuracy)
          : null;
      const featureCollection = {
        type: "FeatureCollection" as const,
        features: [
          {
            type: "Feature" as const,
            properties: {
              accuracyMeters: accuracyMeters ?? 0,
              hasAccuracy: accuracyMeters != null,
            },
            geometry: { type: "Point" as const, coordinates: [location.lng, location.lat] as [number, number] },
          },
        ],
      };
      const existing = map.getSource("user-location");
      if (existing == null) {
        map.addSource("user-location", { type: "geojson", data: featureCollection });
      } else {
        (existing as maplibregl.GeoJSONSource).setData(featureCollection);
      }
      if (accuracyMeters != null && accuracyMeters > 0) {
        if (map.getLayer("user-location-accuracy")) {
          map.setPaintProperty("user-location-accuracy", "circle-radius", accuracyRadiusExpression(location.lat,accuracyMeters));
        } else {
          map.addLayer(
            {
              id: "user-location-accuracy",
              type: "circle",
              source: "user-location",
              paint: {
                "circle-radius": accuracyRadiusExpression(location.lat,accuracyMeters),
                "circle-color": "#2563eb",
                "circle-opacity": 0.12,
                "circle-stroke-color": "#2563eb",
                "circle-stroke-width": 1,
                "circle-stroke-opacity": 0.3,
              },
            },
            firstRoadLabelLayer(map),
          );
        }
      }
      if (!map.getLayer("user-location-dot")) {
        map.addLayer(
          {
            id: "user-location-dot",
            type: "circle",
            source: "user-location",
            paint: {
              "circle-radius": 7,
              "circle-color": "#2563eb",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2.5,
            },
          },
          firstRoadLabelLayer(map),
        );
      }
    };
    ensureUserLocationLayersRef.current = ensureUserLocationLayers;

    map.on("load", () => {
      // Hull fill + outline (under everything)
      if (hullFeature) {
        map.addSource("nb-hull", {
          type: "geojson",
          data: hullFeature,
        });

        map.addLayer(
          {
            id: "nb-hull-fill",
            type: "fill",
            source: "nb-hull",
            paint: {
              "fill-color": ["get", "zoneColor"],
              "fill-opacity": 0.2,
            },
          },
          firstRoadLabelLayer(map),
        );

        map.addLayer(
          {
            id: "nb-hull-outline",
            type: "line",
            source: "nb-hull",
            paint: {
              "line-color": ["get", "zoneColor"],
              "line-width": 2,
              "line-opacity": 0.8,
            },
          },
          firstRoadLabelLayer(map),
        );
      }

      // S68 rep zone tint: "my zone" glow. Two stacked circle layers per point
      // (soft halo + solid core) so clusters read as one shaded mass when
      // zoomed out and individual homes stay crisp at street zoom. All
      // styling is paint props driven by per-feature zoneColor — no per-frame
      // JS, no DOM markers (mobile Safari safe at Tampa scale).
      if (zoneTint && zoneTint.zones.some((zone) => zone.points.length > 0)) {
        const tintFeatures = zoneTint.zones
          .filter((zone) => zone.points.length > 0)
          .flatMap((zone) =>
            zone.points.map((point) => ({
              type: "Feature" as const,
              properties: { zoneColor: zone.color, zoneName: zone.name },
              geometry: { type: "Point" as const, coordinates: point as [number, number] },
            })),
          );
        map.addSource("zone-tint-homes", {
          type: "geojson",
          data: { type: "FeatureCollection", features: tintFeatures },
        });
        map.addLayer(
          {
            id: "zone-tint-halo",
            type: "circle",
            source: "zone-tint-homes",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"],
                10, 4,
                13, 7,
                16, 11,
              ],
              "circle-color": ["get", "zoneColor"],
              "circle-blur": 1,
              "circle-opacity": ["interpolate", ["linear"], ["zoom"],
                10, 0.3,
                15, 0.12,
              ],
            },
          },
          firstRoadLabelLayer(map),
        );
        map.addLayer(
          {
            id: "zone-tint-dots",
            type: "circle",
            source: "zone-tint-homes",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"],
                10, 2.5,
                13, 3.2,
                16, 4.5,
                18, 5.5,
              ],
              "circle-color": ["get", "zoneColor"],
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 1,
              "circle-opacity": 0.9,
            },
          },
          firstRoadLabelLayer(map),
        );
      }

      // Unsliced assigned homes: neutral gray, smaller, no glow. Fades out by
      // street zoom where the (neutral-blue) parcel outlines take over.
      if (zoneTint && zoneTint.unslicedPoints.length > 0) {
        map.addSource("zone-tint-unsliced", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: zoneTint.unslicedPoints.map((point) => ({
              type: "Feature" as const,
              properties: {},
              geometry: { type: "Point" as const, coordinates: point as [number, number] },
            })),
          },
        });
        map.addLayer(
          {
            id: "zone-tint-unsliced-dots",
            type: "circle",
            source: "zone-tint-unsliced",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"],
                10, 1.8,
                14, 2.6,
              ],
              "circle-color": "#94a3b8",
              "circle-opacity": ["interpolate", ["linear"], ["zoom"],
                10, 0.55,
                14, 0.35,
                15.5, 0,
              ],
            },
          },
          firstRoadLabelLayer(map),
        );
      }

      // Drawn zone boundary ring: subtle outline in the zone color under the
      // home dots (mirrors the manager planner's zone-boundary-outline).
      if (zoneTint) {
        const boundaryFeatures = zoneTint.zones
          .filter((zone) => zone.boundary && zone.boundary.length >= 3)
          .map((zone) => ({
            type: "Feature" as const,
            properties: { zoneColor: zone.color, zoneName: zone.name },
            geometry: {
              type: "LineString" as const,
              coordinates: [...zone.boundary!, zone.boundary![0]] as [number, number][],
            },
          }));
        if (boundaryFeatures.length > 0) {
          map.addSource("zone-tint-boundary", {
            type: "geojson",
            data: { type: "FeatureCollection", features: boundaryFeatures },
          });
          map.addLayer(
            {
              id: "zone-tint-boundary-outline",
              type: "line",
              source: "zone-tint-boundary",
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": ["get", "zoneColor"],
                "line-width": 2,
                "line-opacity": 0.8,
              },
            },
            firstRoadLabelLayer(map),
          );
        }
      }

      if (parcelFeature.features.length > 0) {
        map.addSource("parcel-boundaries", {
          type: "geojson",
          data: parcelFeature,
        });
        map.addLayer(
          {
            id: "parcel-boundary-outline",
            type: "line",
            source: "parcel-boundaries",
            paint: {
              // Visible lot outline so homes are identifiable and obviously
              // clickable even without building footprints (e.g. MN import).
              // S68: when the rep owns sliced zones, homes inside their zone
              // take the zone color; the rest keep the neutral blue.
              "line-color": ["coalesce", ["get", "tintColor"], "#2563eb"],
              "line-width": ["interpolate", ["linear"], ["zoom"],
                13, 0.6,
                16, 1.4,
                18, 2.2,
              ],
              "line-opacity": 0.55,
            },
          },
          firstRoadLabelLayer(map),
        );
        map.addLayer(
          {
            id: "parcel-boundary-fill",
            type: "fill",
            source: "parcel-boundaries",
            paint: {
              "fill-color": ["coalesce", ["get", "tintColor"], "#2563eb"],
              // Keep the official parcel geometry as an invisible click target.
              // Do not paint the entire lot as if it were the house footprint.
              "fill-opacity": ["interpolate", ["linear"], ["zoom"],
                14, 0.001,
                16.5, 0.001,
                17.5, 0.08,
                19, 0.14,
              ],
            },
          },
          firstRoadLabelLayer(map),
        );
      }

      if (buildingFeature.features.length > 0) {
        map.addSource("building-footprints", { type: "geojson", data: buildingFeature as unknown as GeoJSON.FeatureCollection });
        map.addLayer(
          {
            id: "building-footprint-fill",
            type: "fill",
            source: "building-footprints",
            paint: {
              "fill-color": "#f8fafc",
              "fill-opacity": 0.86,
            },
          },
          firstRoadLabelLayer(map),
        );
        map.addLayer(
          {
            id: "building-footprint-outline",
            type: "line",
            source: "building-footprints",
            paint: {
              "line-color": "#334155",
              "line-width": 1.4,
              "line-opacity": 0.95,
            },
          },
          firstRoadLabelLayer(map),
        );
      }

      if (contextParcelFeature.features.length > 0) {
        map.addSource("context-parcel-boundaries", {
          type: "geojson",
          data: contextParcelFeature,
        });
        map.addLayer(
          {
            id: "context-parcel-fill",
            type: "fill",
            source: "context-parcel-boundaries",
            paint: {
              "fill-color": "#64748b",
              "fill-opacity": 0.04,
            },
          },
          firstRoadLabelLayer(map),
        );
        map.addLayer(
          {
            id: "context-parcel-outline",
            type: "line",
            source: "context-parcel-boundaries",
            paint: {
              "line-color": "#64748b",
              "line-width": 0.8,
              "line-opacity": 0.45,
            },
          },
          firstRoadLabelLayer(map),
        );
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

      if (!fieldRef.current) new maplibregl.Marker({ element: el })
        .setLngLat([nb.longitude || centerLng, nb.latitude || centerLat])
        .setPopup(popup)
        .addTo(map);

      if (latestLocationRef.current) {
        // User dot + accuracy circle as map layers (not a DOM marker) so the
        // circle radius follows the reported accuracy in meters and the dot
        // can move live while the map is open.
        ensureUserLocationLayers(latestLocationRef.current);
      }

      // Target home points use a GeoJSON source/layer instead of one DOM marker
      // per home. This keeps a full ZIP map usable at thousands of homes.
      const PIN_COLORS: Record<string, string> = {
        callback_due: "#f59e0b",
        booked: "#10b981",
        retry_not_home: "#94a3b8",
        unreviewed: "#64748b",
        to_knock: "#0ea5e9",
        not_interested: "#ef4444",
      };
      const homePointFeature = {
        type: "FeatureCollection" as const,
        features: homes
          // Imported campaign homes are parcel targets, not status pins.
          // A pin exists only after a rep has logged an actual visit.
          .filter((home) =>
            !unifiedFieldPins && home.lastVisitedAt != null
            && ["callback_due", "booked", "retry_not_home", "not_interested"].includes(home.currentStatus)
            && home.latitude != null
            && home.longitude != null,
          )
          .map((home) => ({
            type: "Feature" as const,
            properties: {
              homeId: home.id,
              address: home.displayAddress,
              statusLabel: (STATUS_META[home.currentStatus] ?? STATUS_META.unreviewed).label,
              pinColor: PIN_COLORS[home.currentStatus] ?? PIN_COLORS.unreviewed,
            },
            geometry: { type: "Point" as const, coordinates: [home.longitude!, home.latitude!] as [number, number] },
          })),
      };
      if (homePointFeature.features.length > 0) {
        map.addSource("target-home-points", { type: "geojson", data: homePointFeature });
        map.addLayer(
          {
            id: "target-home-points",
            type: "circle",
            source: "target-home-points",
            paint: {
              "circle-radius": 6,
              "circle-color": ["get", "pinColor"],
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 1.5,
              "circle-opacity": 0.95,
            },
          },
          firstRoadLabelLayer(map),
        );
        // Invisible enlarged hit target over each pin: a 6px pin is far below
        // the 24px WCAG 2.5.8 minimum touch size. circle-opacity 0.01 keeps
        // the layer rendered (a fully transparent layer is skipped by
        // queryRenderedFeatures) while staying invisible to the user.
        map.addLayer(
          {
            id: "target-home-points-hit",
            type: "circle",
            source: "target-home-points",
            paint: {
              "circle-radius": 12,
              "circle-color": "#000000",
              "circle-opacity": 0.01,
            },
          },
          firstRoadLabelLayer(map),
        );
        map.on("mouseenter", "target-home-points", () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "target-home-points", () => { map.getCanvas().style.cursor = ""; });
        // Parcels are clickable (invisible fill layer) — show the pointer there too.
        map.on("mouseenter", "parcel-boundary-fill", () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "parcel-boundary-fill", () => { map.getCanvas().style.cursor = ""; });
      }


      const homeCoordinates = homes
        .filter((home) => home.latitude != null && home.longitude != null)
        .map((home) => [home.longitude!, home.latitude!] as [number, number]);
      if (!fieldRef.current && !userLocation && homeCoordinates.length > 0) {
        const bounds = homeCoordinates.reduce(
          (acc, coordinate) => acc.extend(coordinate),
          new maplibregl.LngLatBounds(homeCoordinates[0], homeCoordinates[0]),
        );
        // Whole-territory fitBounds lands at ZIP scale (z≈9-10) on large
        // imports; a field map should open near street scale and let the
        // user pan, not pinch 7 zoom levels. fitBounds supports maxZoom but
        // NOT minZoom — clamp manually after fitting.
        map.fitBounds(bounds, { padding: 48, maxZoom: 17, duration: 0 });
        if (map.getZoom() < 14) {
          map.jumpTo({ center: map.getCenter(), zoom: 14 });
        }
      }
    });

    // Single delegated click handler. Explicit priority —
    // target-home-points > building-footprint-fill > parcel-boundary-fill —
    // so exactly one home selection happens per tap; only when NO home layer
    // matched does the tap fall through to the reverse-geocode marker path.
    // This replaces the three per-layer handlers that could stack
    // onHomeClick calls for a single tap.
    const homeHitLayers = ["target-home-points-hit", "building-footprint-fill", "parcel-boundary-fill"];

    const selectHomeFromFeature = (feature: maplibregl.MapGeoJSONFeature | undefined): boolean => {
      if (!feature) return false;
      const homeId = feature.properties?.homeId == null ? null : Number(feature.properties.homeId);
      const home = homeId == null ? null : homesById.get(homeId);
      if (!home) return false;
      map.getCanvas().dataset.homeId = String(home.id);
      map.getCanvas().dataset.campaignId = String(campaignId);
      handlersRef.current.onHomeClick?.(makeHomeTarget(home, campaignId));
      if (feature.source === "target-home-points") {
        const properties = feature.properties as { address?: string; statusLabel?: string };
        if (feature.geometry.type === "Point") {
          new maplibregl.Popup({ offset: 12, closeButton: false })
            .setLngLat(feature.geometry.coordinates as [number, number])
            .setHTML(
              `<div style="font-weight:600;font-size:12px;">${properties.address ?? home.displayAddress}</div>` +
                `<div style="font-size:11px;color:#64748b;margin-top:2px;">${properties.statusLabel ?? "Unreviewed"}</div>`,
            )
            .addTo(map);
        }
      }
      return true;
    };

    map.on("click", (e) => {
      if(fieldRef.current){
        if((e.originalEvent?.target as Element|null)?.closest?.('.maplibregl-marker'))return;
        if(Date.now()<gestureUntil.current)return;
        handlersRef.current.onFieldInteraction?.(false);
        if(!handlersRef.current.selectionBusy) handlersRef.current.onMapClick?.(e.lngLat.lat,e.lngLat.lng);
        return;
      }
      const activeLayers = homeHitLayers.filter((layer) => map.getLayer(layer));
      for (const layer of activeLayers) {
        const features = map.queryRenderedFeatures(e.point, { layers: [layer] });
        if (selectHomeFromFeature(features[0])) return;
      }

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

      handlersRef.current.onMapClick?.(lat, lng);
    });

    const saveCamera=()=>{if(mapViewKey)saveMapView(mapViewKey,{center:[map.getCenter().lng,map.getCenter().lat],zoom:map.getZoom()});};
    map.on('moveend',saveCamera);
    return () => {
      map.getCanvas().removeEventListener('pointerdown',pointerDown);
      window.removeEventListener('pointerup',pointerUp);
      window.removeEventListener('pointercancel',pointerUp);
      map.off('moveend',saveCamera);
      viewStateRef.current = { center: [map.getCenter().lng, map.getCenter().lat], zoom: map.getZoom() };
      map.remove();
      mapRef.current = null;
      ensureUserLocationLayersRef.current = null;
      clickMarkerRef.current = null;
      focusMarkerRef.current = null;
    };
  }, [centerLat, centerLng, nb, mapHomesDependency, hull, zoneColor, zoneTint, campaignId, basemap, mapViewKey]);

  useEffect(() => {
    const map = mapRef.current; if (!map || !parcelOutlines) return;
    const apply = () => {
      const data: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: parcelOutlines.flatMap(p => p.geometry ? [{
        type: "Feature" as const, properties: { address: p.completeAddress, countyId: p.countyId, source: p.source },
        geometry: { type: "MultiLineString" as const, coordinates: p.geometry.rings },
      }] : []) };
      const existing = map.getSource("pilot-parcel-outlines") as maplibregl.GeoJSONSource | undefined;
      if (existing) existing.setData(data);
      else {
        map.addSource("pilot-parcel-outlines", { type: "geojson", data });
        map.addLayer({ id: "pilot-parcel-outlines", source: "pilot-parcel-outlines", type: "line", paint: { "line-color": "#f59e0b", "line-width": 3 } });
      }
    };
    if (map.isStyleLoaded()) apply(); else map.once("load", apply);
    return () => { map.off("load", apply); };
  }, [parcelOutlines, basemap, centerLat, centerLng, nb, homes, hull, zoneColor, zoneTint, campaignId]);
  // NOTE: userLocation is intentionally NOT a dependency of map init. The
  // parent passes `userLocation ?? liveLocation`, and liveLocation changes
  // identity on every GPS fix — depending on it here recreated the whole map
  // (recentred + zoom 17) every few seconds, discarding the user's pan/zoom.
  // The initial centering still uses the URL-param userLocation via the
  // latestLocationRef read below; live fixes move only the dot.

  useEffect(() => {
    mapRef.current?.resize();
  }, [expanded]);

  // Push live GPS fixes into the user-location source without recreating the
  // map. If the map was opened without a URL-param location, this also creates
  // the dot + accuracy circle on the first fix.
  useEffect(() => {
    const map = mapRef.current;
    const ensure = ensureUserLocationLayersRef.current;
    const location = fieldNavigation?.location ?? liveUserLocation;
    if (!map || !ensure || !location) return;
    const apply = () => ensure(location);
    if (map.isStyleLoaded()) {
      apply();
      return;
    }
    // The style (and with it the user-location source) may not be loaded yet
    // when the first fix arrives; wait for the map to settle, then apply.
    map.once("idle", apply);
    return () => {
      map.off("idle", apply);
    };
  }, [liveUserLocation, fieldNavigation?.location, basemap, homes]);

  useEffect(() => {
    const map=mapRef.current, camera=fieldNavigation?.camera;
    if(!map || !camera || appliedCamera.current===camera.key)return;
    appliedCamera.current=camera.key;
    map.easeTo({center:[camera.lng,camera.lat],zoom:camera.zoom,duration:350});
  }, [fieldNavigation?.camera, basemap, homes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (unifiedFieldPins||!focusLocation) { focusMarkerRef.current?.remove(); focusMarkerRef.current = null; return; }

    if (!fieldRef.current) map.flyTo({
      center: [focusLocation.lng, focusLocation.lat],
      zoom: 17.5,
      duration: 700,
      essential: true,
    });

    focusMarkerRef.current?.remove();
    clickMarkerRef.current?.remove();
    const focusEl = document.createElement("div");
    focusEl.style.cssText = `
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #f97316;
      border: 3px solid white;
      box-shadow: 0 0 0 5px rgba(249, 115, 22, 0.2), 0 2px 6px rgba(0,0,0,0.35);
    `;
    focusMarkerRef.current = new maplibregl.Marker({ element: focusEl })
      .setLngLat([focusLocation.lng, focusLocation.lat])
      .setPopup(new maplibregl.Popup({ offset: 18 }).setText(focusLocation.label))
      .addTo(map);
    if (fieldRef.current) {
      focusEl.setAttribute('aria-label',focusLocation.label);
      focusEl.dataset.provisionalPin='true';
      focusEl.style.background=focusActive?'#dc2626':'#64748b';
      focusEl.style.boxShadow='0 2px 6px #0005';
      if(focusActive){const ring=document.createElement('span');ring.className='field-presence-pulse';ring.setAttribute('aria-hidden','true');focusEl.appendChild(ring);focusEl.dataset.activeDoor='true';}
      const label=document.createElement(onFocusClick&&!selectionBusy?'button':'span');label.textContent=focusLocation.label;
      label.setAttribute('role','status');
      label.style.cssText='position:absolute;bottom:28px;left:50%;transform:translateX(-50%);white-space:nowrap;background:white;color:#1e293b;padding:6px 10px;border-radius:6px;box-shadow:0 2px 8px #0005;font:600 12px sans-serif;';
      if(label instanceof HTMLButtonElement){
        label.type='button';label.removeAttribute('role');label.setAttribute('aria-label',`${focusAction} at ${focusLocation.label}`);label.style.minHeight='44px';
        const action=document.createElement('small');action.textContent=focusAction;action.style.cssText='display:block;font-weight:400;font-size:11px';label.appendChild(action);
        label.addEventListener('click',event=>{event.stopPropagation();focusClickRef.current?.();});
        focusEl.addEventListener('click',event=>{event.stopPropagation();focusClickRef.current?.();});
      }
      focusEl.appendChild(label);
    }
  }, [focusLocation, basemap, homes,focusActive,focusAction,!!onFocusClick,selectionBusy]);

  useEffect(()=>{
    const map=mapRef.current;if(!map||!fieldRef.current||unifiedFieldPins)return;
    const markers=activeDoors.map(p=>{
      const el=document.createElement('button');el.type='button';el.dataset.presenceId=p.id;
      el.setAttribute('aria-label',`At door · ${p.repName} · ${p.address}`);
      el.style.cssText='width:24px;height:24px;border-radius:50%;background:#dc2626;border:3px solid white;position:relative;box-shadow:0 2px 6px #0005;';
      const ring=document.createElement('span');ring.className='field-presence-pulse';ring.setAttribute('aria-hidden','true');el.appendChild(ring);
      const marker=new maplibregl.Marker({element:el}).setLngLat([p.lng,p.lat]).setPopup(new maplibregl.Popup({offset:18}).setText(`${p.address} — At door · ${p.repName}`)).addTo(map);
      el.addEventListener('click',e=>{e.stopPropagation();marker.togglePopup();});return marker;
    });
    return()=>markers.forEach(m=>m.remove());
  },[doorSignature,basemap,homes]);
  useEffect(()=>{
    const map=mapRef.current;if(!map||!unifiedFieldPins)return;
    const markers=renderFieldPins(map,unifiedFieldPins,p=>unifiedHandlers.current.onFieldPinToggle?.(p),(p,intent)=>unifiedHandlers.current.onFieldPinAction?.(p,intent),selectionBusy);
    return()=>markers.forEach(m=>m.remove());
  },[unifiedSignature,basemap,centerLat,centerLng,nb,mapHomesDependency,hull,zoneColor,zoneTint,campaignId,selectionBusy]);

  if (mapUnavailable) {
    return (
      <div className={expanded
        ? "min-h-0 flex-1 w-full overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3"
        : "min-h-72 w-full rounded-xl overflow-y-auto border border-amber-200 bg-amber-50 p-3"}>
        <p className="font-semibold text-amber-900">Interactive map unavailable on this device</p>
        <p className="mt-1 text-xs text-amber-800">
          {mapUnavailableReason} Every campaign target home remains available below; surrounding parcels are context-only.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {homes.map((home) => {
            const statusMeta = STATUS_META[home.currentStatus] ?? STATUS_META.unreviewed;
            return (
              <button
                key={home.id}
                type="button"
                data-home-id={home.id}
                data-campaign-id={campaignId}
                onClick={() => onHomeClick?.(makeHomeTarget(home, campaignId))}
                className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-left shadow-sm hover:border-blue-400 hover:bg-blue-50"
              >
                <span className="block truncate text-sm font-medium text-slate-900">{home.fullAddress}</span>
                <span className="mt-1 block text-xs text-slate-500">
                  {home.lastVisitedAt ? statusMeta.label : "Target home · parcel location available"}
                </span>
              </button>
            );
          })}
        </div>
        {(nb.parcelContext?.length ?? 0) > 0 && (
          <p className="mt-3 text-xs text-slate-600">
            {nb.parcelContext?.length} surrounding residential parcels shown as non-clickable context in the normal map.
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={expanded
        ? "min-h-0 flex-1 w-full overflow-hidden relative"
        : "w-full rounded-xl overflow-hidden border border-slate-200 relative"}
      style={expanded ? undefined : { height: "420px", minHeight: "420px" }}
    >
      {/* MapLibre owns the container element (replaces className, forces
          position:relative). Give it an explicit box via a sizing wrapper. */}
      <div style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}>
        <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      </div>
      {/* S68 zone tint legend: "Your zone — <name>" chip(s) over the map. */}
      {zoneTint && zoneTint.slicedZoneIds.length > 0 && (
        <div className="absolute right-2 top-2 z-10 flex max-w-[70%] flex-col items-end gap-1.5">
          {zoneTint.zones
            .filter((zone) => zone.homeIds.length > 0)
            .map((zone) => (
              <span
                key={zone.zoneId}
                data-zone-tint-legend={zone.zoneId}
                className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white/95 px-2.5 py-1 text-xs font-medium text-slate-800 shadow-sm"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: zone.color }}
                />
                Your zone — {zone.name}
              </span>
            ))}
          {zoneTint.unslicedPoints.length > 0 && (
            <span className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] text-slate-500 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-slate-400" />
              Other doors in your area
            </span>
          )}
        </div>
      )}
      {/* Map-level GPS remains available when no Open visit flag is open. */}
      {showLocateControl && <button
        type="button"
        aria-label={fieldNavigation ? 'Recenter and follow GPS' : 'Find my location'}
        title={fieldNavigation ? 'Recenter and follow GPS' : 'Find my location'}
        onClick={findMyLocation}
        disabled={locating}
        aria-busy={locating}
        className="absolute right-2 top-2 z-20 flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white/95 text-slate-700 shadow-sm transition-colors hover:bg-white hover:text-slate-900"
        style={{ transform: "translateY(96px)" }}
      >
        {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
      </button>}
      {!fieldNavigation && locationNotice && <p role="status" aria-live="polite" className="absolute left-2 right-14 top-2 z-20 rounded bg-white/95 p-2 text-xs text-slate-800 shadow-sm">{locationNotice}</p>}
      {/* Basemap toggle: street ↔ satellite (roof-level aerial) */}
      <div className="absolute left-2 bottom-6 z-10 flex rounded-lg overflow-hidden border border-slate-300 bg-white/95 shadow-sm text-xs font-medium">
        <button
          type="button"
          onClick={() => setBasemap("street")}
          className={`px-2.5 py-1.5 ${basemap === "street" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          Street
        </button>
        <button
          type="button"
          onClick={() => setBasemap("satellite")}
          className={`px-2.5 py-1.5 ${basemap === "satellite" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          Satellite
        </button>
      </div>
      {/* Expand control: collapsed map → full-screen field map. Sits opposite
          the +/- navigation control (top-right) so nothing overlaps. */}
      {!expanded && onExpand && (
        <button
          type="button"
          aria-label="Expand to full-screen field map"
          title="Open full-screen field map"
          onClick={onExpand}
          className="absolute left-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white/95 text-slate-700 shadow-sm transition-colors hover:bg-white hover:text-slate-900"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

// ---- Bottom sheet modal ----
export function VisitSheet({
  open,
  onClose,
  title,
  directionsUrl,
  children,
  keepMounted = false,
  closeDisabled = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  directionsUrl?: string;
  children: React.ReactNode;
  keepMounted?: boolean;
  closeDisabled?: boolean;
}) {
  useEffect(()=>{if(!open)return;const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!closeDisabled)onClose();};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[open,closeDisabled,onClose]);
  if (!open&&!keepMounted) return null;
  return (
    <div role="dialog" aria-label={title} aria-modal={open||undefined} aria-hidden={!open} style={{display:open?undefined:'none'}} className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div data-visit-backdrop className="absolute inset-0 bg-black/40" onClick={()=>{if(!closeDisabled)onClose();}} />
      <div className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          <div className="flex items-center gap-1">
            {directionsUrl && (
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg px-2 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
              >
                Directions
              </a>
            )}
            <button
              onClick={onClose}
              aria-label="Close visit form"
              disabled={closeDisabled}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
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
type DoorOutcome = (typeof OUTCOMES)[number]["key"];

const OUTCOME_STATUS: Record<DoorOutcome, string> = {
  not_home: "retry_not_home",
  callback: "callback_due",
  book: "booked",
  not_interested: "not_interested",
};

function outcomeForHomeStatus(status: string): DoorOutcome | undefined {
  const entry = Object.entries(OUTCOME_STATUS).find(([, value]) => value === status);
  return entry?.[0] as DoorOutcome | undefined;
}

function NeighborhoodHomeRow({
  home,
  onSelectOutcome,
}: {
  home: HomeRecord;
  onSelectOutcome: (home: HomeRecord, outcome?: DoorOutcome) => void;
}) {
  const hasLoggedVisit = home.lastVisitedAt != null;
  const meta = hasLoggedVisit ? STATUS_META[home.currentStatus] ?? STATUS_META.unreviewed : null;
  return (
    <Card className="p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Door outcome
        </p>
        <div className="flex flex-wrap gap-1.5">
          {OUTCOMES.map((option) => {
            const statusMeta = STATUS_META[OUTCOME_STATUS[option.key]] ?? STATUS_META.unreviewed;
            const selected = OUTCOME_STATUS[option.key] === home.currentStatus;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => onSelectOutcome(home, option.key)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  selected
                    ? `${statusMeta.color} ring-1 ring-current`
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"
                }`}
                aria-label={`Start visit as ${option.label}`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {meta && <div className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />}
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
        {meta && <Badge className={`shrink-0 ${meta.color}`}>{meta.label}</Badge>}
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
  // wouter v3's useLocation() returns ONLY the pathname (no query string).
  // The query string comes from useSearch(); parsing it out of `location`
  // silently yields undefined params — which previously produced a phantom
  // {0,0} GPS fix and an undefined campaignId on this page.
  const [location] = useLocation();
  const searchString = useSearch();
  const queryParams = useMemo(
    () => new URLSearchParams(searchString.startsWith("?") ? searchString.slice(1) : searchString),
    [searchString],
  );
  const queryCampaignId = queryParams.get("campaignId");
  const campaignId = queryCampaignId && /^\d+$/.test(queryCampaignId) ? Number(queryCampaignId) : undefined;
  // Deep-link control for the field map workspace: `map=full` opens straight
  // into the full-screen map for any role/device; `map=detail` pins the
  // summary-first layout. Absent param → role+viewport default (reps on
  // phones auto-open the map, like mainstream field-sales apps).
  const mapMode = queryParams.get("map");
  // Guard by param presence, not Number.isFinite alone: Number(null) === 0,
  // so a missing lat/lng would otherwise produce a phantom {0,0} fix and
  // center the map at null island.
  const gpsLatParam = queryParams.get("lat");
  const gpsLngParam = queryParams.get("lng");
  const gpsLat = gpsLatParam == null ? Number.NaN : Number(gpsLatParam);
  const gpsLng = gpsLngParam == null ? Number.NaN : Number(gpsLngParam);
  const gpsAccuracyValue = Number(queryParams.get("accuracy"));
  const userLocation = useMemo(() => {
    if (!Number.isFinite(gpsLat) || !Number.isFinite(gpsLng)) return undefined;
    return {
      lat: gpsLat,
      lng: gpsLng,
      accuracy: Number.isFinite(gpsAccuracyValue) ? gpsAccuracyValue : null,
    };
  }, [gpsAccuracyValue, gpsLat, gpsLng]);
  const { toast } = useToast();
  const { session } = useSession();
  const queryClient = useQueryClient();
  const [selectedRepId, setSelectedRepId] = useState<string>("");

  const { data, isLoading } = useQuery({
    queryKey: ["neighborhood", id, campaignId],
    queryFn: () => api.getNeighborhood(id, campaignId),
  });

  const { data: neighborhoodHomes } = useQuery({
    queryKey: ["neighborhood-homes", id, campaignId],
    queryFn: () => api.getHomes({ neighborhoodId: id, campaignId }),
  });

  // S68 zone tint: fetch the rep's owned zones + sliced homes for the field
  // map. Runs only once the effective campaign is known (home rows carry
  // blitzCampaignId even without a ?campaignId= param). Managers get their
  // own (usually empty) owned-zone payload — hasTint stays false, zero
  // visual change for manager/legacy views.
  const tintCampaignId = campaignId ?? neighborhoodHomes?.find((home) => home.blitzCampaignId != null)?.blitzCampaignId ?? null;
  const { data: zoneTintData } = useQuery({
    queryKey: ["my-zone-homes", tintCampaignId],
    queryFn: () => api.getMyZoneHomes(tintCampaignId!),
    enabled: tintCampaignId != null,
    staleTime: 60_000,
  });
  const zoneTint = zoneTintData ?? null;

  const { data: activeCampaignData } = useQuery({
    queryKey: ["active-campaign"],
    queryFn: api.getActiveCampaign,
    enabled: session !== null,
  });
  const scoresHidden = activeCampaignData?.campaign?.settings?.hideScores === true;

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
  const [initialOutcome, setInitialOutcome] = useState<DoorOutcome | undefined>(undefined);
  // Geocode startAddress for tighter map center (declared early so the
  // full-screen map flags below can depend on it).
  const [mapCenter, setMapCenter] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [selectedHomeTarget, setSelectedHomeTarget] = useState<HomeTarget | null>(null);
  // Full-screen field map opens via the effect below: `?map=full` deep link,
  // or automatically for reps on phones (map-first, like mainstream
  // field-sales apps). An effect — not a useState initializer — because it
  // must wait for the neighborhood record and its coordinates.
  const [fieldMapOpen, setFieldMapOpen] = useState(false);
  // No automatic GPS watch when opening a house/map. Locate Me owns requests.
  const [liveLocation] = useState<ReturnType<typeof cachedLocation>>(cachedLocation);

  useEffect(() => {
    if (!fieldMapOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [fieldMapOpen]);

  // Map-first default for field reps on phones: auto-open the full-screen
  // map once the session AND the neighborhood record resolve, unless the URL
  // explicitly pins the layout (`map=detail` forces the summary-first view).
  // Gated on hasCoords because the whole map section is coordinate-gated; a
  // full-screen shell with no map would trap the user. Session and data both
  // resolve asynchronously, so this can't be a useState initializer.
  const autoOpenHandled = useRef(false);
  useEffect(() => {
    if (autoOpenHandled.current) return;
    if (mapMode === "detail") {
      autoOpenHandled.current = true;
      return;
    }
    if (!data || !session) return;

    if (!mapCenter && !(data.latitude && data.longitude)) return;
    // Explicit ?map=full is honored on any viewport; the automatic map-first
    // default applies only to phones.
    if (mapMode !== "full" && (typeof window === "undefined" || !window.matchMedia("(max-width: 1024px), (pointer: coarse)").matches)) return;
    autoOpenHandled.current = true;
    setFieldMapOpen(true);
  }, [data, session, mapMode, mapCenter]);

  // Esc closes the full-screen map, matching every other overlay in the app.
  useEffect(() => {
    if (!fieldMapOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFieldMapOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fieldMapOpen]);

  const [addressQuery, setAddressQuery] = useState("");
  const [addressSearchOpen, setAddressSearchOpen] = useState(false);
  const [addressLookupState, setAddressLookupState] = useState<"idle" | "looking" | "failed">("idle");
  const [focusLocation, setFocusLocation] = useState<{
    lat: number;
    lng: number;
    label: string;
    key: number;
  } | null>(null);

  const addressMatches = useMemo(() => {
    const query = addressQuery.trim().toLowerCase();
    if (!query) return [];
    return (neighborhoodHomes ?? [])
      .filter((home) => home.displayAddress.toLowerCase().includes(query))
      .slice(0, 8);
  }, [addressQuery, neighborhoodHomes]);

  useEffect(() => {
    if (!data) return;
    if (userLocation) {
      setMapCenter({ lat: userLocation.lat, lng: userLocation.lng });
    } else if (data.startAddress) {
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
  }, [data, userLocation]);

  // --- GPS "Log This Door" ---
  // Explicit GPS-log gesture shares Locate Me's short cache; an approximate or
  // reused fix centers the map only, never chooses the next door.
  const handleLogWithGps = useCallback(async () => {
    setSelectedHomeTarget(null);
    setInitialOutcome(undefined);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsState("failed");
      setPrefillAddress("");
      setSourceLabel("GPS unavailable -- enter address manually");
      setShowVisitForm(true);
      return;
    }

    setGpsState("locating");
    setGpsAccuracy(null);

    try {
      const {fix,reused}=await requestLocationFromGesture();
      const accuracy = Math.round(fix.accuracy);
      setGpsAccuracy(accuracy);
      setGpsState("success");
      if(reused||fix.accuracy>20){setPrefillCoords(null);setPrefillAddress('');setSourceLabel(`${locationFixLabel(fix,reused)}. Tap the actual roof.`);setFieldMapOpen(true);return;}
      setPrefillCoords({ lat: fix.latitude, lng: fix.longitude });
      setReverseGeocoding(true);
      // Warn (never silently use) a poor fix per the accuracy gate.
      const accuracyWarning = accuracy > 75 ? " -- ±" + accuracy + "m, verify the door" : "";

      try {
        const result = await api.reverseGeocode(fix.latitude, fix.longitude);
        setPrefillAddress(result.address);
        setSourceLabel(
          `GPS ${accuracy}m accuracy${accuracyWarning}${result.address ? "" : " -- address not found"}`,
        );
      } catch {
        setPrefillAddress("");
        setSourceLabel(
          `GPS ${accuracy}m accuracy${accuracyWarning} -- address lookup failed`,
        );
      } finally {
        setReverseGeocoding(false);
        setShowVisitForm(true);
      }
    } catch (err) {
      setGpsState("failed");
      setPrefillAddress("");
      setPrefillCoords(null);
      setGpsAccuracy(null);
      const code = (err as GeolocationPositionError | null)?.code;
      const msg =
        code === 1
          ? "Location permission denied -- enter address manually"
          : "GPS unavailable -- enter address manually";
      setSourceLabel(msg);
      setShowVisitForm(true);
    }
  }, []);

  // --- Map tap to reverse geocode ---
  const handleMapClick = useCallback(async (lat: number, lng: number) => {
    setSelectedHomeTarget(null);
    setInitialOutcome(undefined);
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

  const focusAddress = useCallback(async (address: string, home?: HomeRecord) => {
    const label = home?.displayAddress ?? address.trim();
    if (!label) return;

    setAddressQuery(label);
    setAddressSearchOpen(false);
    setAddressLookupState("looking");

    if (home?.latitude != null && home.longitude != null) {
      setFocusLocation({ lat: home.latitude, lng: home.longitude, label, key: Date.now() });
      setAddressLookupState("idle");
      return;
    }

    try {
      const result = await api.geocode(label);
      setFocusLocation({ lat: result.latitude, lng: result.longitude, label, key: Date.now() });
      setAddressLookupState("idle");
    } catch {
      setAddressLookupState("failed");
      toast({
        title: "Address not found",
        description: "Try a full street address or choose one of the campaign homes.",
        variant: "destructive",
      });
    }
  }, [toast]);

  const effectiveCampaignId = campaignId ?? neighborhoodHomes?.find((home) => home.blitzCampaignId != null)?.blitzCampaignId ?? 0;

  const openHomeTarget = useCallback((target: HomeTarget, outcome?: DoorOutcome) => {
    setPrefillAddress(target.displayAddress);
    setPrefillCoords(
      target.latitude != null && target.longitude != null
        ? { lat: target.latitude, lng: target.longitude }
        : null,
    );
    setSourceLabel("Existing home record");
    setInitialOutcome(outcome);
    setSelectedHomeTarget(target);
    setShowVisitForm(true);
  }, []);

  const handleHomeOutcome = useCallback((home: HomeRecord, outcome?: DoorOutcome) => {
    openHomeTarget(makeHomeTarget(home, effectiveCampaignId), outcome);
  }, [effectiveCampaignId, openHomeTarget]);

  const handleHomePinClick = useCallback((target: HomeTarget) => {
    openHomeTarget(target, outcomeForHomeStatus(target.currentStatus));
  }, [openHomeTarget]);

  const closeVisitForm = useCallback(() => {
    setShowVisitForm(false);
    setGpsState("idle");
    setGpsAccuracy(null);
    setPrefillAddress("");
    setPrefillCoords(null);
    setSourceLabel("");
    setInitialOutcome(undefined);
    setSelectedHomeTarget(null);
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
  const selectedDestination = selectedHomeTarget?.latitude != null && selectedHomeTarget.longitude != null
    ? `${selectedHomeTarget.latitude},${selectedHomeTarget.longitude}`
    : selectedHomeTarget?.displayAddress;
  const destQuery = selectedDestination
    ? encodeURIComponent(selectedDestination)
    : data.startAddress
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
          {!scoresHidden && (
            <div className="text-right shrink-0 ml-3">
              <div className="text-3xl font-bold text-slate-900">
                {data.knockScore}
              </div>
              <div className="text-xs text-slate-400">Knock Score</div>
            </div>
          )}
        </div>
        <div className="mt-2">
          {!scoresHidden && <Badge className="capitalize">{data.scoreTier}</Badge>}
          {scoresHidden && <Badge variant="outline" className="border-slate-200 text-slate-500">Scores hidden for this blitz</Badge>}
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
        <div className={fieldMapOpen
          ? "fixed inset-0 z-40 flex min-h-0 flex-col gap-2 bg-white p-2 sm:p-4"
          : "space-y-3"}>
          {fieldMapOpen && (
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 pb-2">
              <div>
                <p className="font-semibold text-slate-900">Field map</p>
                <p className="text-xs text-slate-500">{data.name} · tap an existing home to review it</p>
              </div>
              {session?.role === "rep" && <Link href={`/my-zone${effectiveCampaignId ? `?campaignId=${effectiveCampaignId}` : ""}`} className="flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium text-emerald-800">My zone</Link>}
              <Button type="button" variant="outline" size="sm" onClick={() => setFieldMapOpen(false)}>
                Back
              </Button>
            </div>
          )}
          <div className="relative z-20">
            <div className={`flex gap-2 ${fieldMapOpen ? "flex-row" : "flex-col sm:flex-row"}`}>
              <div className="flex min-h-[52px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 shadow-sm">
                <MapPin className="h-5 w-5 shrink-0 text-orange-500" />
                <input
                  value={addressQuery}
                  onChange={(event) => {
                    setAddressQuery(event.target.value);
                    setAddressSearchOpen(true);
                    if (!event.target.value.trim()) setAddressLookupState("idle");
                  }}
                  onFocus={() => setAddressSearchOpen(true)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      const firstMatch = addressMatches[0];
                      void focusAddress(addressQuery, firstMatch);
                    }
                    if (event.key === "Escape") setAddressSearchOpen(false);
                  }}
                  placeholder="Find a home or enter an address"
                  aria-label="Find a home or enter an address"
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                />
                {addressQuery && (
                  <button
                    type="button"
                    className="text-xs font-medium text-slate-400 hover:text-slate-700"
                    onClick={() => {
                      setAddressQuery("");
                      setAddressSearchOpen(false);
                      setAddressLookupState("idle");
                    }}
                    aria-label="Clear address search"
                  >
                    Clear
                  </button>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="min-h-[52px] sm:w-28"
                onClick={() => void focusAddress(addressQuery, addressMatches[0])}
                disabled={!addressQuery.trim() || addressLookupState === "looking"}
              >
                {addressLookupState === "looking" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Go to home"}
              </Button>
            </div>
            {addressSearchOpen && addressQuery.trim() && (
              <div className="absolute left-0 right-0 top-[60px] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl sm:right-32">
                {addressMatches.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {addressMatches.map((home) => (
                      <button
                        key={home.id}
                        type="button"
                        className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-orange-50"
                        onClick={() => void focusAddress(home.displayAddress, home)}
                      >
                        <Home className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <span>
                          <span className="block text-sm font-medium text-slate-900">{home.displayAddress}</span>
                          <span className="mt-0.5 block text-xs text-slate-500">Known campaign home · zoom to building</span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-3 py-3 text-xs text-slate-500">
                    No matching campaign home. Press <span className="font-medium text-slate-700">Go to home</span> to try forward geocoding.
                  </div>
                )}
              </div>
            )}
            {focusLocation && (
              <p className="mt-2 text-xs text-slate-500">
                Focused on <span className="font-medium text-slate-700">{focusLocation.label}</span>. The orange marker is a map focus, not a GPS presence signal.
              </p>
            )}
          </div>

          <NeighborhoodDetailMap
            centerLat={mapCenter?.lat ?? data.latitude!}
            centerLng={mapCenter?.lng ?? data.longitude!}
            nb={data}
            homes={neighborhoodHomes ?? []}
            campaignId={effectiveCampaignId}
            hull={data.hull}
            zoneColor={data.zoneColor}
            zoneTint={zoneTint}
            onMapClick={handleMapClick}
            onHomeClick={handleHomePinClick}
            onExpand={() => setFieldMapOpen(true)}
            expanded={fieldMapOpen}
            userLocation={userLocation ?? (liveLocation ? {
              lat: liveLocation.latitude,
              lng: liveLocation.longitude,
              accuracy: liveLocation.accuracy,
            } : undefined)}
            liveUserLocation={liveLocation ? {
              lat: liveLocation.latitude,
              lng: liveLocation.longitude,
              accuracy: liveLocation.accuracy,
            } : null}
            focusLocation={focusLocation}
          />

          {!fieldMapOpen && (
            <Button type="button" variant="outline" className="w-full" onClick={() => setFieldMapOpen(true)}>
              Open full-screen field map
            </Button>
          )}

          {/* Map key is reference material for the detail view; in the
              full-screen workspace it starves the map of vertical space
              (168px of legend on a phone), so it's detail-view-only. */}
          {!fieldMapOpen && (
            <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Map key</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-slate-700 bg-slate-50" />
                Actual building footprint — clickable target
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-blue-600 bg-blue-600/5" />
                Official parcel context / click area
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-slate-500 bg-slate-500/10" />
                Surrounding context — not a target
              </span>
              <span className="font-semibold text-slate-800">Logged visit status</span>
              {(["callback_due", "booked", "retry_not_home", "not_interested"] as const).map((status) => {
                const statusMeta = STATUS_META[status];
                return (
                <span key={status} className="inline-flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${statusMeta.dot}`} />
                  {statusMeta.label}
                </span>
                );
              })}
              <span className="text-slate-500">Homes without a logged visit have no status pin; unmatched footprints are labeled in the source report.</span>
            </div>
          )}

          {/* Log This Door + Directions — side-by-side in the full-screen
              workspace even on phones (stacked costs ~56px of map height). */}
          <div className={`grid shrink-0 gap-2 ${fieldMapOpen ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2"}`}>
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
          {gpsAccuracy != null && gpsAccuracy <= 75 && (
            <p className="text-xs text-slate-400 text-center">
              GPS accuracy: ~{gpsAccuracy}m
              {gpsAccuracy > 30 &&
                " (step closer to the door for better accuracy)"}
            </p>
          )}
          {gpsAccuracy != null && gpsAccuracy > 75 && (
            <p
              role="status"
              data-testid="gps-accuracy-warning"
              className="flex items-center justify-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-center text-xs font-medium text-amber-800"
            >
              ±{gpsAccuracy}m — verify the door
            </p>
          )}

          {/* Tap hint — detail view only; the full-screen header already
              says "tap an existing home to review it". */}
          {!fieldMapOpen && (
            <p className="text-center text-xs text-slate-400">
              Tip: tap any spot on the map to log that door
            </p>
          )}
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
      {!scoresHidden && scoreRows.length > 0 && (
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
              <NeighborhoodHomeRow key={home.id} home={home} onSelectOutcome={handleHomeOutcome} />
            ))}
          </div>
        )}
      </div>

      {/* Visit Form Bottom Sheet */}
      <VisitSheet
        open={showVisitForm}
        onClose={closeVisitForm}
        title={reverseGeocoding ? "Looking up address..." : selectedHomeTarget ? "Review Door" : "Log Door Knock"}
        directionsUrl={selectedHomeTarget ? directionsUrl : undefined}
      >
        {reverseGeocoding ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            <span className="ml-2 text-slate-500">Getting address...</span>
          </div>
        ) : (
          <VisitLogForm
            key={selectedHomeTarget ? `home-${selectedHomeTarget.homeId}` : `map-${prefillAddress}-${prefillCoords?.lat ?? ""}-${prefillCoords?.lng ?? ""}`}
            neighborhoodId={id}
            homeId={selectedHomeTarget?.homeId}
            campaignId={selectedHomeTarget?.campaignId}
            onDone={closeVisitForm}
            initialAddress={prefillAddress}
            initialLat={prefillCoords?.lat}
            initialLng={prefillCoords?.lng}
            sourceLabel={sourceLabel}
            initialOutcome={initialOutcome}
            readOnly={selectedHomeTarget?.currentStatus === "booked" && session?.role !== "manager"}
          />
        )}
      </VisitSheet>
    </div>
  );
}
