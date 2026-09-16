"use client";

import { useLayoutEffect, useRef, useState } from "react";

// Clamped so the rail can never be dragged to nothing or made to eat the whole panel.
const MIN_W = 128;
const MAX_W = 360;
const DEFAULT_W = 176;
const STORAGE_KEY = "builderRailWidth";

const clamp = (w) => Math.min(MAX_W, Math.max(MIN_W, Math.round(w)));

function readStored() {
  if (typeof window === "undefined") return null;
  try {
    const v = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(v) && v >= MIN_W && v <= MAX_W ? v : null;
  } catch {
    return null;
  }
}

/**
 * The rail width that shows a truncated label in full: the width now, plus what the
 * label is cut short by. Only ever grows, so a short name leaves the default alone.
 */
export function widthToFit(railWidth, labelScrollWidth, labelClientWidth) {
  const cutBy = labelScrollWidth - labelClientWidth;
  return cutBy > 0 ? clamp(railWidth + cutBy + 2) : railWidth;
}

/**
 * The draggable width of the builder's structure rail, persisted across visits.
 *
 * Shared across surfaces, not reimplemented per component: two rails in the
 * same panel remembering different widths makes resizing one feel like it
 * failed when the other reappears at its own size.
 *
 * ⚠️ THE DEFAULT FITS THE CAMPAIGN NAME. Until the owner drags it, the rail widens
 * to show the label marked `data-rail-fit` (the campaign row) in full, up to MAX_W.
 * It is measured off the rendered row, not estimated from a character count, so the
 * real font, weight and indent are all in it. `fitKey` is the name: when it arrives
 * or changes, the rail measures again. Once the owner drags, their width wins.
 */
export function useRailWidth(fitKey = null) {
  const railRef = useRef(null);
  const [stored] = useState(readStored);
  const userSized = useRef(stored !== null);
  const [railWidth, setRailWidth] = useState(stored ?? DEFAULT_W);

  useLayoutEffect(() => {
    if (userSized.current || !fitKey) return undefined;
    let live = true;
    const fit = () => {
      const label = railRef.current?.querySelector("[data-rail-fit]");
      if (!live || userSized.current || !label) return;
      // The pencil takes 24px off the label while the row is hovered. Fitting to the
      // resting width alone would show the whole name until the pointer arrived.
      const room = Number(label.dataset.railFitRoom) || 0;
      setRailWidth((w) => widthToFit(w, label.scrollWidth + room, label.clientWidth));
    };
    fit();
    // The web font can land after the first measure and change the width it needs.
    document.fonts?.ready?.then(fit);
    return () => { live = false; };
  }, [fitKey]);

  // Handlers are local to the drag so the width captured at pointer-down stays
  // stable (no stale-closure math), and the final width persists on release.
  function startRailDrag(e) {
    e.preventDefault();
    userSized.current = true;
    const startX = e.clientX;
    const startW = railWidth;
    let latest = startW;
    const move = (ev) => {
      latest = clamp(startW + (ev.clientX - startX));
      setRailWidth(latest);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      document.body.style.userSelect = "";
      try { window.localStorage.setItem(STORAGE_KEY, String(latest)); } catch { /* private mode */ }
    };
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
  }

  return { railWidth, railRef, startRailDrag };
}
