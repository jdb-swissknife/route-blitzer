/**
 * Zone planner draw editor (Slice 2b).
 *
 * Manager-only polygon drawing on the Territory map. When a polygon is
 * finished, the candidate ring is POSTed (debounced) to
 * /api/manager/zones/boundary-preview for the live counter
 * (K neighborhoods · ≈N doors). Save persists via
 * PATCH /api/manager/zones/:id/boundary.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { TerraDraw, TerraDrawPolygonMode } from "terra-draw";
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

type PolygonGeometry = { type: "Polygon"; coordinates: number[][][] };

export function ZoneBoundaryEditor({ map, zoneId, zoneName, initialBoundary, onCancel, onSaved }: ZoneBoundaryEditorProps) {
  const drawRef = useRef<TerraDraw | null>(null);
  const previewTimer = useRef<number | null>(null);
  const [ring, setRing] = useState<number[][] | null>(initialBoundary);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState>({ loading: false, neighborhoods: null, estimatedDoors: null, error: null });

  // ---- live preview (debounced) ----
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

  // ---- TerraDraw lifecycle ----
  useEffect(() => {
    if (!map || drawRef.current) return;

    const draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map }),
      modes: [new TerraDrawPolygonMode()],
    });
    drawRef.current = draw;
    draw.start();

    if (initialBoundary && initialBoundary.length >= 3) {
      draw.addFeatures([
        {
          id: "zone-boundary-candidate",
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [[...initialBoundary, initialBoundary[0]]] },
          properties: { mode: "polygon" },
        },
      ]);
    }

    draw.on("finish", (_id, context) => {
      if (context.mode !== "polygon") return;
      const snapshot = draw.getSnapshot();
      const polygon = snapshot.find((f) => f.geometry.type === "Polygon");
      if (polygon && polygon.geometry.type === "Polygon") {
        const ringCoordinates = polygon.geometry.coordinates as unknown as number[][];
        // drop the closing point (repo convention: unclosed rings)
        const unclosed = ringCoordinates
          .slice(0, -1)
          .map((point: number[]) => [Number(point[0].toFixed(6)), Number(point[1].toFixed(6))]);
        setRing(unclosed);
        runPreview(unclosed);
      }
    });

    return () => {
      if (previewTimer.current != null) window.clearTimeout(previewTimer.current);
      draw.stop();
      drawRef.current = null;
    };
  }, [map, initialBoundary, runPreview]);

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
    }
    setRing(null);
    setPreview({ loading: false, neighborhoods: null, estimatedDoors: null, error: null });
  };

  const counterText = useMemo(() => {
    if (preview.error) return `Preview unavailable: ${preview.error}`;
    if (preview.neighborhoods == null) return "Draw a polygon to see the live counter";
    const doors = preview.estimatedDoors != null ? ` ≈${preview.estimatedDoors.toLocaleString()} doors` : "";
    return `${preview.neighborhoods.toLocaleString()} neighborhood${preview.neighborhoods === 1 ? "" : "s"}${doors}`;
  }, [preview]);

  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-30 w-[min(92vw,480px)] -translate-x-1/2 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Zone planner</p>
          <p className="truncate text-sm font-semibold text-slate-900">{zoneName || "New boundary"}</p>
        </div>
        {preview.loading && <span className="text-xs text-slate-400">counting…</span>}
      </div>

      <p className="mt-2 text-sm text-slate-600" data-testid="zone-planner-counter">
        {counterText}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {saving ? "Saving…" : "Save boundary"}
        </button>
        <button
          type="button"
          onClick={handleClear}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="ml-auto rounded-lg px-3 py-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          Cancel
        </button>
      </div>

      {saveError && <p className="mt-2 text-sm text-red-600">{saveError}</p>}
    </div>
  );
}
