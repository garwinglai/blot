"use client";

import { useState } from "react";

// Narrow by default so the content pane gets the room; the owner drags wider
// when ad set and ad names run long. Clamped so it can never be dragged to
// nothing or made to eat the whole panel.
const MIN_W = 128;
const MAX_W = 360;
const DEFAULT_W = 176;
const STORAGE_KEY = "builderRailWidth";

/**
 * The draggable width of the builder's structure rail, persisted across visits.
 *
 * Lifted out of PlanAdSetsTab, which had the same drag with its own key —
 * two rails in the same panel remembering two different widths made resizing
 * one feel like it had failed when the other reappeared at its old size.
 */
export function useRailWidth() {
  const [railWidth, setRailWidth] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_W;
    const v = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(v) && v >= MIN_W && v <= MAX_W ? v : DEFAULT_W;
  });

  // Handlers are local to the drag so the width captured at pointer-down stays
  // stable (no stale-closure math), and the final width persists on release.
  function startRailDrag(e) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = railWidth;
    let latest = startW;
    const move = (ev) => {
      latest = Math.min(MAX_W, Math.max(MIN_W, startW + (ev.clientX - startX)));
      setRailWidth(latest);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      document.body.style.userSelect = "";
      if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, String(latest));
    };
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  }

  return { railWidth, startRailDrag };
}
