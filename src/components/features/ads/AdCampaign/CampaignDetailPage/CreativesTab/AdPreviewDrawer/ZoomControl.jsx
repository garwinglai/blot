"use client";

import { MinusIcon, PlusIcon } from "@heroicons/react/16/solid";

/** The steps the preview zooms through. 1 is the whole ad fitted to the drawer. */
export const ZOOM_STEPS = [1, 1.5, 2, 3];

/**
 * − 100% + for the preview. The percentage resets the zoom when clicked, so the
 * way back to the whole ad is one click from any step.
 */
export default function ZoomControl({ zoom, onChange }) {
  const i = ZOOM_STEPS.indexOf(zoom);
  const step = (d) => onChange(ZOOM_STEPS[Math.min(Math.max(i + d, 0), ZOOM_STEPS.length - 1)]);
  return (
    <div role="group" aria-label="Zoom" className="flex shrink-0 items-center rounded-lg bg-slate/10 p-0.5">
      <ZoomButton label="Zoom out" disabled={i <= 0} onClick={() => step(-1)}><MinusIcon className="h-3.5 w-3.5" /></ZoomButton>
      <button
        type="button"
        onClick={() => onChange(1)}
        disabled={zoom === 1}
        title="Fit the whole ad"
        className="min-w-[3rem] rounded-md px-1 py-1.5 text-center text-[12px] font-medium tabular-nums text-ink disabled:cursor-default enabled:hover:bg-card"
      >
        {Math.round(zoom * 100)}%
      </button>
      <ZoomButton label="Zoom in" disabled={i >= ZOOM_STEPS.length - 1} onClick={() => step(1)}><PlusIcon className="h-3.5 w-3.5" /></ZoomButton>
    </div>
  );
}

function ZoomButton({ label, disabled, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid h-7 w-7 place-items-center rounded-md text-slate transition-colors hover:bg-card hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate"
    >
      {children}
    </button>
  );
}
