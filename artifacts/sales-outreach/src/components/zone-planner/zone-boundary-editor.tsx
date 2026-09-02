/**
 * Zone planner draw editor (Slice 2b, revised in S61).
 *
 * Manager-only polygon drawing on the Territory map. TerraDraw is created
 * with polygon + select modes; the editor manages which mode is active:
 *  - "polygon": taps/clicks add ring coordinates; close on the closing point
 *    or press Enter (double-click also finishes via Enter synthesis below).
 *  - "select": an existing boundary can be selected and dragged/edited.
 * When a candidate ring changes (finished, edited, or cleared) it is POSTed
 * (debounced) to /api/manager/zones/boundary-preview for the live counter
 * (K neighborhoods · ≈N doors). Save persists via
 * PATCH /api/manager/zones/:id/boundary.
 *
 * Layout: the control strip docks to the TOP of the map (absolute inset-x-0
 * top-0) so it never covers the lower drawing area. Only the strip itself is
 * pointer-events-auto; the wrapper passes touches through to the canvas.
 *
 * Safari notes: TerraDraw delivers pointer events to the map canvas; iOS
 * Safari needs touch-action:none while a draw mode is active (set below) or
 * taps are consumed by page gestures. Double-tap/double-click zoom is
 * suspended for the planner's lifetime.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode, TerraDrawFreehandMode } from "terra-draw";
import { TerraDrawMapLibreGLAdapter } from "terra-draw-maplibre-gl-adapter";
import { api } from "@/lib/api";

export interface ZoneBoundaryEditorProps {
  map: maplibregl.Map;
  /** Zone being edited; null = draw a new boundary before a zone exists. */
  zoneId: number | null;
  zoneName: string;
  initialBoundary: number[][] | null;
  onCancel: () => void;
  onSaved: (boundary: number[][] | null) => void;
  /** S67 campaign mode: campaign-scoped preview + campaign endpoints. */
  campaignId?: number;
  /** S67 create mode: called instead of PATCH when no zone exists yet. */
  onSaveCreate?: (boundary: number[][]) => Promise<void>;
}

interface PreviewState {
  loading: boolean;
  neighborhoods: number | null;
  estimatedDoors: number | null;
  doorsSource: "in_ring_homes" | "estimate" | "none" | null;
  error: string | null;
}

/** S67 campaign preview shape. */
interface CampaignPreviewState {
  loading: boolean;
  homesInRing: number | null;
  totalCampaignHomes: number | null;
  overlapHomeCount: number;
  overlapZoneNames: string[];
  error: string | null;
}

const PREVIEW_DEBOUNCE_MS = 400;
const CANDIDATE_FEATURE_ID = "zone-boundary-candidate";

/** Editor tool modes: freehand (press-drag-release), polygon (tap points), select (edit). */
type EditorMode = "freehand" | "polygon" | "select";

/** Perpendicular distance from point p to segment ab (degrees, planar approx). */
function perpendicularDistance(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / len;
}

/**
 * Douglas-Peucker simplification for a traced ring (repo convention: no turf).
 * Tolerance is relative to the ring's own bounding box so it scales with the
 * size of the drawn area: a hand-drawn loop of hundreds of raw samples
 * collapses to the handful of vertices that actually define its shape.
 */
export function simplifyRing(ring: number[][], fraction = 0.015): number[][] {
  if (ring.length <= 5) return ring.map((p) => [p[0], p[1]]);

  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lng, lat] of ring) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  const tolerance = fraction * Math.max(maxLng - minLng, maxLat - minLat);
  if (tolerance <= 0) return ring.map((p) => [p[0], p[1]]);

  const keep = new Set<number>([0, ring.length - 1]);
  const stack: Array<[number, number]> = [[0, ring.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let maxDistance = -1;
    let maxIndex = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = perpendicularDistance(ring[i]!, ring[start]!, ring[end]!);
      if (distance > maxDistance) {
        maxDistance = distance;
        maxIndex = i;
      }
    }
    if (maxDistance > tolerance && maxIndex > 0) {
      keep.add(maxIndex);
      stack.push([start, maxIndex], [maxIndex, end]);
    }
  }
  const simplified = [...keep].sort((a, b) => a - b).map((i) => [ring[i]![0], ring[i]![1]]);
  return simplified.length >= 3 ? simplified : ring.map((p) => [p[0], p[1]]);
}

/**
 * Minimum ring area in degrees² (~1 hectare / 100m × 100m). Freehand strokes
 * that are mostly straight collapse (after simplification) into slivers with
 * tiny-but-nonzero area; anything smaller than this is not a usable zone.
 */
const MIN_RING_AREA_DEG2 = 1e-6;

/** Shoelace area (degrees², planar approx) — zero for collinear/identical points. */
function ringAreaOf(ring: number[][]): number {
  let sum = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[(i + 1) % n]!;
    sum += xi * yj - xj * yi;
  }
  return Math.abs(sum) / 2;
}

/** Distinct coordinate count (collapsed taps produce N identical points). */
function distinctPoints(ring: number[][]): number {
  return new Set(ring.map((p) => `${p[0]},${p[1]}`)).size;
}

/** True when a ring cannot be a real zone (tap-dot, sliver, or too small). */
export function isDegenerateRing(ring: number[][] | null): boolean {
  if (!ring || ring.length < 3) return true;
  if (distinctPoints(ring) < 3) return true;
  return ringAreaOf(ring) < MIN_RING_AREA_DEG2;
}

/** Strip in-progress TerraDraw scaffolding; keep only finished polygons. */
function finishedRingFrom(draw: TerraDraw): number[][] | null {
  const polygon = draw
    .getSnapshot()
    .find((f) => f.geometry.type === "Polygon" && !(f.properties as Record<string, unknown>).currentlyDrawing);
  if (!polygon || polygon.geometry.type !== "Polygon") return null;
  // TerraDraw polygons are closed; repo convention stores unclosed rings.
  const closed = polygon.geometry.coordinates[0] ?? [];
  const unclosed = closed
    .slice(0, -1)
    .map((point: number[]) => [Number(point[0].toFixed(6)), Number(point[1].toFixed(6))]);
  // Degenerate rings (tap-dots from freehand) must never become the candidate.
  return isDegenerateRing(unclosed) ? null : unclosed;
}

export function ZoneBoundaryEditor({ map, zoneId, zoneName, initialBoundary, onCancel, onSaved, campaignId, onSaveCreate }: ZoneBoundaryEditorProps) {
  const drawRef = useRef<TerraDraw | null>(null);
  const previewTimer = useRef<number | null>(null);
  const [ring, setRing] = useState<number[][] | null>(initialBoundary);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<EditorMode>("freehand");
  const [flashHint, setFlashHint] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState>({ loading: false, neighborhoods: null, estimatedDoors: null, doorsSource: null, error: null });
  const [campaignPreview, setCampaignPreview] = useState<CampaignPreviewState>({ loading: false, homesInRing: null, totalCampaignHomes: null, overlapHomeCount: 0, overlapZoneNames: [], error: null });

  const modeName = (mode: EditorMode) => (mode === "select" ? "select" : mode);

  // Run the debounced preview for a candidate ring (campaign-scoped when a
  // campaignId is present — counts real in-ring campaign homes + overlap).
  const runPreview = useCallback((candidate: number[][] | null) => {
    if (previewTimer.current != null) window.clearTimeout(previewTimer.current);
    if (!candidate || candidate.length < 3) {
      setPreview({ loading: false, neighborhoods: null, estimatedDoors: null, doorsSource: null, error: null });
      setCampaignPreview({ loading: false, homesInRing: null, totalCampaignHomes: null, overlapHomeCount: 0, overlapZoneNames: [], error: null });
      return;
    }
    previewTimer.current = window.setTimeout(async () => {
      if (campaignId != null) {
        setCampaignPreview((p) => ({ ...p, loading: true, error: null }));
        try {
          const result = await api.previewCampaignZoneBoundary(campaignId, candidate);
          setCampaignPreview({
            loading: false,
            homesInRing: result.preview.homesInRing,
            totalCampaignHomes: result.preview.totalCampaignHomes,
            overlapHomeCount: result.preview.overlap.homeCount,
            overlapZoneNames: result.preview.overlap.zones.map((z) => z.zoneName),
            error: null,
          });
        } catch (error) {
          setCampaignPreview({ loading: false, homesInRing: null, totalCampaignHomes: null, overlapHomeCount: 0, overlapZoneNames: [], error: error instanceof Error ? error.message : "Preview failed" });
        }
        return;
      }
      setPreview((p) => ({ ...p, loading: true, error: null }));
      try {
        const result = await api.previewZoneBoundary(candidate);
        setPreview({
          loading: false,
          neighborhoods: result.counts.neighborhoods,
          estimatedDoors: result.counts.estimatedDoors,
          doorsSource: result.counts.doorsSource ?? null,
          error: null,
        });
      } catch (error) {
        setPreview({ loading: false, neighborhoods: null, estimatedDoors: null, doorsSource: null, error: error instanceof Error ? error.message : "Preview failed" });
      }
    }, PREVIEW_DEBOUNCE_MS);
  }, [campaignId]);

  // ---- TerraDraw lifecycle (once per planner session) ----
  useEffect(() => {
    if (!map || drawRef.current) return;

    const draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map }),
      modes: [
        // Press-drag-release drawing: the natural touch gesture. Plain taps
        // are ignored in click-drag mode (no accidental polygons); release
        // auto-closes the ring and fires finish.
        new TerraDrawFreehandMode({
          drawInteraction: "click-drag",
          minDistance: 16,
          smoothing: 0.35,
          autoClose: true,
          autoCloseTimeout: 400,
          preventPointsNearClose: true,
        }),
        // Classic tap-to-place: bigger closing point for easier finishing.
        new TerraDrawPolygonMode({
          pointerDistance: 40,
          showCoordinatePoints: true,
          styles: { closingPointWidth: 10, closingPointColor: "#0f172a" },
        }),
        new TerraDrawSelectMode({
          flags: {
            polygon: {
              feature: {
                draggable: true,
                coordinates: { midpoints: true, draggable: true, deletable: true },
              },
            },
            freehand: {
              feature: {
                draggable: true,
                coordinates: { midpoints: true, draggable: true, deletable: true },
              },
            },
          },
        }),
      ],
    });
    drawRef.current = draw;
    draw.start();
    // Test probe (S61): lets the s64 browser check inspect draw state.
    (window as unknown as { __zonePlanner?: unknown }).__zonePlanner = { draw, map };

    // Safari/iOS: while a draw mode is active the canvas must own touch
    // gestures, otherwise taps pan/zoom the page instead of placing points.
    // The adapter exposes setDoubleClickToZoom(false) for the same reason.
    const canvas = map.getCanvas();
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = "none";

    // TerraDraw boots in its internal "static" no-op mode; activate drawing
    // explicitly (this was the S60 "can't draw" root cause). Freehand is the
    // default tool: press-drag-release suits touch and trackpad alike.
    draw.setMode("freehand");

    if (initialBoundary && initialBoundary.length >= 3) {
      draw.addFeatures([
        {
          id: CANDIDATE_FEATURE_ID,
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [[...initialBoundary, initialBoundary[0]]] },
          properties: { mode: "freehand" },
        },
      ]);
    }

    const syncFromDraw = () => {
      const raw = finishedRingFrom(draw);
      // Traced rings arrive as dense polylines; simplify before preview/save
      // so the boundary is a clean polygon (fewer vertices, stable edits).
      const unclosed = raw ? simplifyRing(raw) : null;
      setRing(unclosed);
      runPreview(unclosed);
    };

    draw.on("finish", (_id, context) => {
      if (context.mode !== "polygon" && context.mode !== "freehand") return;
      // A degenerate finish (tap / sub-minDistance drag in freehand) creates
      // a zero-area feature: delete it, keep drawing, tell the user why.
      const snapshot = draw.getSnapshot();
      const known = new Set(snapshot.map((f) => String(f.id)));
      const degenerate = snapshot.filter((f) =>
        f.geometry.type === "Polygon" &&
        !(f.properties as Record<string, unknown>).currentlyDrawing &&
        isDegenerateRing((f.geometry.coordinates[0] ?? []).slice(0, -1) as number[][]),
      );
      const junkIds = degenerate
        .map((f) => f.id)
        .filter((id): id is string | number => id != null && known.has(String(id)));
      if (junkIds.length > 0) {
        // Guard against a double-finish race deleting the same id twice.
        for (const id of junkIds) {
          try {
            draw.removeFeatures([id]);
          } catch {
            // already gone — nothing to clean
          }
        }
        setFlashHint("Hold and drag to trace — a tap won't create a zone.");
        return;
      }
      syncFromDraw();
      // A finished polygon switches to select so it is immediately editable;
      // the buttons let the user jump back and draw a replacement.
      draw.setMode("select");
      setActiveMode("select");
      setFlashHint(null);
    });

    // Covers select-mode edits (drag vertex, drag midpoint, delete vertex)
    // and programmatic updates; commit + style changes are the ones that
    // can alter ring geometry.
    draw.on("change", (_ids, type) => {
      if (type === "commit" || type === "style") syncFromDraw();
    });

    return () => {
      if (previewTimer.current != null) window.clearTimeout(previewTimer.current);
      canvas.style.touchAction = previousTouchAction;
      draw.stop();
      drawRef.current = null;
    };
    // initialBoundary is intentionally excluded: re-running would recreate
    // the TerraDraw instance mid-session. The session is keyed by planner
    // open/close (parent mounts/unmounts this component).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, runPreview]);

  // Initial counter for an existing boundary (server-derived, no draw events fire).
  useEffect(() => {
    if (initialBoundary && initialBoundary.length >= 3) runPreview(initialBoundary);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activateMode = (mode: EditorMode) => {
    const draw = drawRef.current;
    if (!draw) return;
    draw.setMode(modeName(mode));
    setActiveMode(mode);
  };

  const canSave = ring != null && ring.length >= 3 && !saving && !isDegenerateRing(ring);

  const handleSave = async () => {
    if (ring == null) return;
    if (zoneId == null) {
      // Create mode (S67): the parent creates the zone from the drawn ring.
      if (!onSaveCreate) return;
      setSaving(true);
      setSaveError(null);
      try {
        await onSaveCreate(ring);
        onSaved(ring);
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "Save failed");
        setSaving(false);
      }
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      if (campaignId != null) {
        await api.updateCampaignZoneBoundary(campaignId, zoneId, ring);
      } else {
        await api.updateZoneBoundary(zoneId, ring);
      }
      onSaved(ring);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Save failed");
      setSaving(false);
    }
  };

  const handleClear = () => {
    const draw = drawRef.current;
    if (draw) {
      for (const f of draw.getSnapshot()) {
        if (f.id == null) continue;
        try {
          draw.removeFeatures([f.id]);
        } catch {
          // already removed (double-finish race) — skip
        }
      }
      draw.setMode("freehand");
      setActiveMode("freehand");
    }
    setRing(null);
    setPreview({ loading: false, neighborhoods: null, estimatedDoors: null, doorsSource: null, error: null });
  };

  // Synthesize Enter to finish the in-progress polygon (Safari trackpads
  // commonly fire dblclick without a clean second closing-point tap).
  useEffect(() => {
    const onDoubleClick = (event: MouseEvent) => {
      if (event.target !== map.getCanvas()) return;
      drawRef.current?.getSnapshot(); // no-op guard: instance alive
      document.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    };
    document.addEventListener("dblclick", onDoubleClick);
    return () => document.removeEventListener("dblclick", onDoubleClick);
  }, [map]);

  // Escape closes the planner when no stroke is mid-draw (Escape mid-stroke
  // belongs to TerraDraw's cancel and must not close the overlay).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const snapshot = drawRef.current?.getSnapshot() ?? [];
      const drawing = snapshot.some((f) => (f.properties as Record<string, unknown>).currentlyDrawing);
      if (!drawing) onCancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  const counterText = useMemo(() => {
    if (campaignId != null) {
      if (campaignPreview.error) return `Preview unavailable: ${campaignPreview.error}`;
      if (campaignPreview.homesInRing == null) return "Press and drag on the map to trace a zone boundary";
      const overlap = campaignPreview.overlapHomeCount > 0
        ? ` · ⚠ ${campaignPreview.overlapHomeCount} already in ${campaignPreview.overlapZoneNames.join(", ")}`
        : "";
      return `${campaignPreview.homesInRing.toLocaleString()} campaign home${campaignPreview.homesInRing === 1 ? "" : "s"} in zone${overlap}`;
    }
    if (preview.error) return `Preview unavailable: ${preview.error}`;
    if (preview.neighborhoods == null) return "Press and drag on the map to trace a boundary";
    const doorsLabel = preview.doorsSource === "in_ring_homes" ? "homes in zone" : "doors";
    const doors = preview.estimatedDoors != null ? ` ≈${preview.estimatedDoors.toLocaleString()} ${doorsLabel}` : "";
    return `${preview.neighborhoods.toLocaleString()} neighborhood${preview.neighborhoods === 1 ? "" : "s"}${doors}`;
  }, [campaignId, campaignPreview, preview]);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 pt-[env(safe-area-inset-top)]">
      <div className="pointer-events-auto mx-auto flex w-[min(94vw,720px)] flex-wrap items-center gap-x-3 gap-y-2 rounded-b-xl border border-t-0 border-slate-200 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Zone planner</p>
          <p className="max-w-[180px] truncate text-sm font-semibold text-slate-900 sm:max-w-none">{zoneName || "New boundary"}</p>
        </div>

        <p className="text-sm text-slate-600" data-testid="zone-planner-counter">
          {campaignId != null && campaignPreview.loading
            ? "counting…"
            : campaignId == null && preview.loading
              ? "counting…"
              : counterText}
        </p>
        {ring != null && ring.length >= 3 && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
            {ring.length} pts
          </span>
        )}
        {flashHint && (
          <p className="w-full text-xs font-medium text-amber-600" data-testid="zone-planner-flash">{flashHint}</p>
        )}
        {campaignId == null && preview.neighborhoods === 0 && !preview.loading && !preview.error && !flashHint && (
          <p className="text-xs text-amber-600">No neighborhoods inside — drag the shape over a colored circle (Edit) or redraw around one.</p>
        )}
        {campaignId != null && campaignPreview.homesInRing === 0 && !campaignPreview.loading && !campaignPreview.error && !flashHint && (
          <p className="text-xs text-amber-600">No campaign homes inside — drag the shape over imported home pins.</p>
        )}
        {campaignId != null && campaignPreview.overlapHomeCount > 0 && !campaignPreview.loading && (
          <p className="text-xs text-red-600" data-testid="zone-planner-overlap">
            Overlaps {campaignPreview.overlapHomeCount} home(s) already sliced into {campaignPreview.overlapZoneNames.join(", ")} — saving will be rejected until adjusted.
          </p>
        )}
        {activeMode === "freehand" && (
          <p className="hidden text-xs text-slate-400 sm:block">Press &amp; drag to trace · release to finish</p>
        )}
        {activeMode === "polygon" && (
          <p className="hidden text-xs text-slate-400 sm:block">Tap map to add points · tap the first point or double-tap to finish</p>
        )}
        {activeMode === "select" && (
          <p className="hidden text-xs text-slate-400 sm:block">Drag the shape or its dots to adjust · Trace/Points to replace</p>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => activateMode("freehand")}
            title="Press and drag to trace a boundary; release to finish"
            className={
              activeMode === "freehand"
                ? "rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white"
                : "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            }
          >
            Trace
          </button>
          <button
            type="button"
            onClick={() => activateMode("polygon")}
            title="Tap to add points; tap the first point (or double-tap) to finish"
            className={
              activeMode === "polygon"
                ? "rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white"
                : "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            }
          >
            Points
          </button>
          <button
            type="button"
            onClick={() => activateMode("select")}
            title="Drag the shape or its dots to adjust"
            className={
              activeMode === "select"
                ? "rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white"
                : "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            }
          >
            Edit
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {saving ? "Saving…" : "Save boundary"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Cancel
          </button>
        </div>

        {saveError && <p className="w-full text-sm text-red-600">{saveError}</p>}
      </div>
    </div>
  );
}
