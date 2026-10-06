"use client";

import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";

export const DEFAULT_ZOOM = 0.8;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;
export const zoomStep = (z, dir) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(dir > 0 ? z * 1.25 : z / 1.25).toFixed(3)));

const btn = "flex items-center justify-center w-7 h-7 rounded-full text-slate hover:text-ink hover:bg-slate/10 transition-colors disabled:opacity-35 disabled:hover:bg-transparent";

/** Zoom out, back to the default, zoom in. Zoom is relative to the picture fit to the panel. */
export default function ZoomControls({ zoom, onChange, disabled }) {
  return (
    <div className="absolute bottom-3 right-3 z-20 flex items-center gap-0.5 rounded-full bg-paper/90 border border-slate/15 shadow-sm p-0.5">
      <Tooltip label="Zoom out">
        <button type="button" aria-label="Zoom out" className={btn} disabled={disabled || zoom <= MIN_ZOOM} onClick={() => onChange(zoomStep(zoom, -1))}>
          <MagnifyingGlassMinusIcon className="w-4 h-4" />
        </button>
      </Tooltip>
      <Tooltip label="Reset zoom">
        <button
          type="button"
          onClick={() => onChange(DEFAULT_ZOOM)}
          disabled={disabled || zoom === DEFAULT_ZOOM}
          className="min-w-[44px] h-7 px-1.5 rounded-full text-[12px] font-medium text-slate tabular-nums hover:text-ink hover:bg-slate/10 disabled:hover:bg-transparent disabled:hover:text-slate"
        >
          {`${Math.round(zoom * 100)}%`}
        </button>
      </Tooltip>
      <Tooltip label="Zoom in">
        <button type="button" aria-label="Zoom in" className={btn} disabled={disabled || zoom >= MAX_ZOOM} onClick={() => onChange(zoomStep(zoom, 1))}>
          <MagnifyingGlassPlusIcon className="w-4 h-4" />
        </button>
      </Tooltip>
    </div>
  );
}
