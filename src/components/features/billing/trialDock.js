"use client";

import { useSyncExternalStore } from "react";

/**
 * Where the trial countdown currently lives: the floating pill, or the rail row
 * it flies into when you close it.
 *
 * ⚠️ A MODULE STORE RATHER THAN CONTEXT, BECAUSE THE TWO ENDS ARE FAR APART. The
 * pill is fixed to the top of the viewport and the row is inside AppRail; the
 * only ancestor they share is the (platform) layout, and threading a provider
 * through it to carry one boolean and one DOM node is more wiring than the fact
 * is worth. Same reasoning as panelWarmup.js.
 *
 * ⚠️ IT IS PLAIN MEMORY, NOT localStorage, ON PURPOSE — the same rule the pill's
 * own dismissal follows. Docked for the rest of this visit (in-app navigation
 * included, since the layout never remounts), back on top on the next page load.
 * Persisting it would answer a different question: dock once, never see the
 * countdown again.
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
