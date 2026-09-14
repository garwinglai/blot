"use client";

import { useSyncExternalStore } from "react";

/**
 * Where the trial countdown currently lives: the floating pill, or the rail row
 * it flies into when you close it.
 *
 * A module store rather than context. The pill and the row only share the
 * (platform) layout, and a provider there for one boolean and one DOM node is not
 * worth the wiring. Same approach as panelWarmup.js.
 *
 * Plain memory, not localStorage, on purpose. Docked for the rest of this visit
 * (the layout never remounts on in-app navigation), back on top on the next page
 * load. Persisting it would hide the pill for good.
 */
let docked = false;

// The row's own element, registered by TrialRailRow while it is mounted. The
// pill measures it to know where to fly, so it has to exist BEFORE the row does
// — TrialRailRow keeps a zero-height wrapper in the layout and grows the row
// inside it, which is why this is a live node and not a remembered rectangle.
let anchor = null;

const listeners = new Set();

function emit() {
  for (const fn of listeners) fn();
}

export function setTrialDockAnchor(node) {
  anchor = node;
}

/** The rectangle the pill should land on, or null if the rail is not there. */
export function getTrialDockRect() {
  return anchor?.getBoundingClientRect() ?? null;
}

export function dockTrialPill() {
  if (docked) return;
  docked = true;
  emit();
}

export function useTrialDocked() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => docked,
    () => false,
  );
}
