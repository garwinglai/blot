"use client";

import {
  MagnifyingGlassPlusIcon,
  MagnifyingGlassMinusIcon,
} from "@heroicons/react/24/outline";

/**
 * Zoom in/out controls for canvas
 */
export default function ZoomControls({ zoom, onZoomIn, onZoomOut, onReset }) {
  const zoomPercent = Math.round(zoom * 100);

  return (
    <div className="flex items-center gap-1 bg-white rounded-lg border border-silver/30 p-1">
      <button
        onClick={onZoomOut}
        disabled={zoom <= 0.25}
        className="p-1.5 rounded hover:bg-silver/20 disabled:opacity-50 disabled:cursor-not-allowed"
        title="Zoom out"
      >
        <MagnifyingGlassMinusIcon className="w-4 h-4 text-slate" />
      </button>

      <button
        onClick={onReset}
        className="px-2 py-1 text-xs font-medium text-slate hover:text-ink min-w-[50px]"
        title="Reset zoom"
      >
        {zoomPercent}%
      </button>

      <button
        onClick={onZoomIn}
        disabled={zoom >= 3}
        className="p-1.5 rounded hover:bg-silver/20 disabled:opacity-50 disabled:cursor-not-allowed"
        title="Zoom in"
      >
        <MagnifyingGlassPlusIcon className="w-4 h-4 text-slate" />
      </button>
    </div>
  );
}
