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
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from "terra-draw";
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
}

interface PreviewState {
  loading: boolean;
  neighborhoods: number | null;
  estimatedDoors: number | null;
  error: string | null;
}

const PREVIEW_DEBOUNCE_MS = 400;
const CANDIDATE_FEATURE_ID = "zone-boundary-candidate";

/** Strip in-progress TerraDraw scaffolding; keep only finished polygons. */
function finishedRingFrom(draw: TerraDraw): number[][] | null {
  const polygon = draw
    .getSnapshot()
    .find((f) => f.geometry.type === "Polygon" && !(f.properties as Record<string, unknown>).currentlyDrawing);
  if (!polygon || polygon.geometry.type !== "Polygon") return null;
  // TerraDraw polygons are closed; repo convention stores unclosed rings.
  const closed = polygon.geometry.coordinates[0] ?? [];
  return closed
    .slice(0, -1)
    .map((point: number[]) => [Number(point[0].toFixed(6)), Number(point[1].toFixed(6))]);
}

export function ZoneBoundaryEditor({ map, zoneId, zoneName, initialBoundary, onCancel, onSaved }: ZoneBoundaryEditorProps) {
  const drawRef = useRef<TerraDraw | null>(null);
  const previewTimer = useRef<number | null>(null);
  const [ring, setRing] = useState<number[][] | null>(initialBoundary);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<"polygon" | "select">("polygon");
  const [preview, setPreview] = useState<PreviewState>({ loading: false, neighborhoods: null, estimatedDoors: null, error: null });

  // Run the debounced preview for a candidate ring.
  const runPreview = useCallback((candidate: number[][] | null) => {
    if (previewTimer.current != null) window.clearTimeout(previewTimer.current);
    if (!candidate || candidate.length < 3) {
      setPreview({ loading: false, neighborhoods: null, estimatedDoors: null, error: null });
      return;
    }
    previewTimer.current = window.setTimeout(async () => {
      setPreview((p) => ({ ...p, loading: true, error: null }));
      try {
        const result = await api.previewZoneBoundary(candidate);
        setPreview({ loading: false, neighborhoods: result.counts.neighborhoods, estimatedDoors: result.counts.estimatedDoors, error: null });
      } catch (error) {
        setPreview({ loading: false, neighborhoods: null, estimatedDoors: null, error: error instanceof Error ? error.message : "Preview failed" });
      }
    }, PREVIEW_DEBOUNCE_MS);
  }, []);

  // ---- TerraDraw lifecycle (once per planner session) ----
  useEffect(() => {
    if (!map || drawRef.current) return;

    const draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map }),
      modes: [
        new TerraDrawPolygonMode(),
        new TerraDrawSelectMode({
          flags: {
            polygon: {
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
    // explicitly (this was the S60 "can't draw" root cause).
    draw.setMode("polygon");

    if (initialBoundary && initialBoundary.length >= 3) {
      draw.addFeatures([
        {
          id: CANDIDATE_FEATURE_ID,
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [[...initialBoundary, initialBoundary[0]]] },
          properties: { mode: "polygon" },
        },
      ]);
    }

    const syncFromDraw = () => {
      const unclosed = finishedRingFrom(draw);
      setRing(unclosed);
      runPreview(unclosed);
    };

    draw.on("finish", () => {
      syncFromDraw();
      // A finished polygon switches to select so it is immediately editable;
      // the buttons let the user jump back to draw a replacement.
      draw.setMode("select");
      setActiveMode("select");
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

  const activateMode = (mode: "polygon" | "select") => {
    const draw = drawRef.current;
    if (!draw) return;
    draw.setMode(mode);
    setActiveMode(mode);
  };

  const canSave = ring != null && ring.length >= 3 && !saving;

  const handleSave = async () => {
    if (zoneId == null || ring == null) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.updateZoneBoundary(zoneId, ring);
      onSaved(ring);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Save failed");
      setSaving(false);
    }
  };

  const handleClear = () => {
    const draw = drawRef.current;
    if (draw) {
      const ids = draw
        .getSnapshot()
        .map((f) => f.id)
        .filter((id): id is string | number => id != null);
      if (ids.length) draw.removeFeatures(ids);
      draw.setMode("polygon");
      setActiveMode("polygon");
    }
    setRing(null);
    setPreview({ loading: false, neighborhoods: null, estimatedDoors: null, error: null });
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

  const counterText = useMemo(() => {
    if (preview.error) return `Preview unavailable: ${preview.error}`;
    if (preview.neighborhoods == null) return "Tap the map to add boundary points";
    const doors = preview.estimatedDoors != null ? ` ≈${preview.estimatedDoors.toLocaleString()} doors` : "";
    return `${preview.neighborhoods.toLocaleString()} neighborhood${preview.neighborhoods === 1 ? "" : "s"}${doors}`;
  }, [preview]);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30">
      <div className="pointer-events-auto mx-auto flex w-[min(94vw,560px)] flex-wrap items-center gap-x-3 gap-y-2 rounded-b-xl border border-t-0 border-slate-200 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Zone planner</p>
          <p className="max-w-[180px] truncate text-sm font-semibold text-slate-900 sm:max-w-none">{zoneName || "New boundary"}</p>
        </div>

        <p className="text-sm text-slate-600" data-testid="zone-planner-counter">
          {preview.loading ? "counting…" : counterText}
        </p>
        {preview.neighborhoods === 0 && !preview.loading && !preview.error && (
          <p className="text-xs text-amber-600">No neighborhoods inside — drag the shape over a colored circle (Edit) or redraw around one.</p>
        )}
        {activeMode === "polygon" && (
          <p className="hidden text-xs text-slate-400 sm:block">Tap map to add points · double-tap or ⏎ to finish</p>
        )}
        {activeMode === "select" && (
          <p className="hidden text-xs text-slate-400 sm:block">Drag the shape or its dots to adjust · Draw to replace</p>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => activateMode("polygon")}
            className={
              activeMode === "polygon"
                ? "rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white"
                : "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            }
          >
            Draw
          </button>
          <button
            type="button"
            onClick={() => activateMode("select")}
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
