"use client";

import { useSyncExternalStore } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * Does this reader want motion turned off?
 *
 * ⚠️ useSyncExternalStore RATHER THAN an effect + state, so the server render
 * and the first client render agree. Reading the media query in an effect paints
 * the animated version for a frame first, which is exactly the flash the
 * preference exists to prevent.
 *
 * ⚠️ SHARED ON PURPOSE. This landing page has three independent JS animations —
 * the hero typewriter, the showcase chat playback, the showcase auto-rotation —
 * and each one that re-declares its own matchMedia is another place the
 * guarantee can be dropped silently, with no visible symptom for anyone testing
 * without the preference set. One hook, one subscription, one answer.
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
