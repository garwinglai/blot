"use client";

import { useState } from "react";

// The shapes a user can drop onto the canvas. icon = inline SVG glyph (heroicons
// has no shape primitives), id = what addShape expects.
const SHAPES = [
  {
    id: "rect",
    label: "Rectangle",
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <rect x="4" y="6" width="16" height="12" rx="1.5" />
      </svg>
    ),
  },
  {
    id: "ellipse",
    label: "Ellipse",
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <ellipse cx="12" cy="12" rx="8" ry="6" />
      </svg>
    ),
  },
];

// Combined square + circle glyph for the trigger — reads as "shapes" at a glance.
function ShapesIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="3" width="11" height="11" rx="1.5" />
      <circle cx="15.5" cy="15.5" r="5.5" />
    </svg>
  );
}

/**
 * Shapes tool — one toolbar button that opens a small picker of shape types,
 * collapsing the old rectangle + ellipse buttons. Pick-and-go: choosing a shape
 * adds it and closes the menu.
 */
export default function ShapesMenu({ disabled, onAddShape }) {
  const [open, setOpen] = useState(false);

  const pick = (id) => {
    if (disabled) return;
    setOpen(false);
    onAddShape(id);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        title="Shapes"
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md text-slate hover:text-ink hover:bg-paper transition-colors disabled:opacity-50"
      >
        <ShapesIcon className="w-4 h-4" />
        Shapes
      </button>

      {open && (
        <>
          {/* Click-away backdrop. */}
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1 z-40 w-40 p-1 bg-paper border border-slate/15 rounded-lg shadow-md">
            {SHAPES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => pick(s.id)}
                disabled={disabled}
                className="flex items-center gap-2.5 w-full px-2 py-1.5 text-[12px] text-slate hover:text-ink hover:bg-slate/10 rounded text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="w-4 h-4 flex items-center justify-center">{s.icon}</span>
                <span className="font-medium">{s.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
