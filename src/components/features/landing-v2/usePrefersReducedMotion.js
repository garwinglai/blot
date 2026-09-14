"use client";

import { useSyncExternalStore } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * Does this reader want motion turned off?
 *
 * ⚠️ useSyncExternalStore, not an effect plus state. An effect paints the
 * animated version for one frame first, which is the flash the preference exists
 * to prevent.
 *
 * Every JS animation on the landing page should read this hook rather than its
 * own matchMedia, so the guarantee lives in one place.
 */
export default function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(REDUCED);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}
