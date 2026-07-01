"use client";

import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Lightweight hover/focus tooltip. Works reliably where native `title` doesn't
 * (e.g. over an SVG that carries its own inner <title>), and — unlike a CSS-only
 * tooltip nested in the trigger — it renders through a portal with fixed
 * positioning, so it floats above any ancestor with `overflow-hidden` (cards,
 * scroll containers) instead of being clipped by them.
 *
 * Position is measured on open and clamped to the viewport so an icon near a
 * panel edge still shows readable text. pointer-events-none keeps it from
 * stealing hover from the element underneath. Renders nothing extra with no label.
 */
const MAX_W = 220; // keep in sync with max-w below for the clamp math

export default function Tooltip({ label, children, className = "" }) {
  const triggerRef = useRef(null);
  const [coords, setCoords] = useState(null);

  const show = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const r = el.getBoundingClientRect();
    const half = MAX_W / 2;
    const x = Math.min(Math.max(r.left + r.width / 2, half + 8), window.innerWidth - half - 8);
    setCoords({ x, y: r.top });
  }, []);
  const hide = useCallback(() => setCoords(null), []);

  if (!label) return children;

  return (
    <span
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className={`inline-flex ${className}`}
    >
      {children}
      {coords && typeof document !== "undefined" &&
        createPortal(
          <span
            role="tooltip"
            style={{
              position: "fixed",
              left: coords.x,
              top: coords.y,
              transform: "translate(-50%, calc(-100% - 6px))",
            }}
            className="pointer-events-none z-[100] w-max max-w-[220px] rounded-md bg-ink px-2 py-1 text-xs font-medium leading-snug text-paper text-center shadow-md"
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}
