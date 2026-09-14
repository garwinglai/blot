"use client";

import { useEffect, useRef, useState } from "react";
import usePrefersReducedMotion from "./usePrefersReducedMotion";

/**
 * ⚠️ Lives at the landing-v2 root, not in Showcase/: two sections rotate,
 * Showcase's role carousel and AgencyLevel's card list. Both need the same
 * three stop conditions below, and a second copy is a second place for either
 * to drift.
 *
 * ROTATE_MS is the carousel's dwell. A caller with a different pace passes its
 * own; AgencyLevel dwells longer because its cards are read rather than
 * watched.
 */

/**
 * Milliseconds a slide holds before the next one takes over.
 *
 * ⚠️ Sized against the chat it carries: playbackDurationMs (useChatPlayback)
 * computes how long a scene's reply takes to finish streaming, and this stays
 * above the longest scene's duration so the reply is done before the next
 * role takes over.
 */
export const ROTATE_MS = 2500;

/**
 * Advances a carousel on a timer, and knows when not to.
 *
 * Three things stop the clock, each for its own reason:
 *
 * ⚠️ Off screen. Rotating a section nobody is looking at means arriving at it
 * mid-cycle, on whichever slide the timer happened to land, breaking the order
 * the tabs promise. Gated on intersection, it always starts where it was left
 * and the chat plays from the top.
 *
 * ⚠️ A real pointer inside, mouse only. Touch synthesises `mouseenter` without
 * ever firing `mouseleave`, so an unguarded hold-on-hover would latch on
 * permanently after the first tap and kill rotation for the rest of the visit.
 * Checking `pointerType` keeps the hold for mice and hybrids only.
 *
 * ⚠️ Keyboard focus only, for the same reason: tapping a button focuses it on
 * most mobile browsers, so an unguarded `onFocus` is the same latch by another
 * route. `:focus-visible` asks whether the focus arrived from the keyboard.
 *
 * ⚠️ Reduced motion. Off means off: the reader keeps the tabs and the arrows,
 * and nothing moves unless they move it.
 *
 * `restartToken` re-arms the interval whenever it changes. Pass something that
 * changes on every manual navigation, so a deliberate pick gets a full turn on
 * screen rather than the remainder of the tick it interrupted.
 */
export default function useAutoRotate(containerRef, advance, restartToken, intervalMs = ROTATE_MS) {
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);
  const [held, setHeld] = useState(false);

  // ⚠️ The callback rides in a ref, not in the dependency array. `advance`
  // closes over state that changes on every tick, so depending on it directly
  // would tear down and rebuild the interval each time — the timer would never
  // reach ROTATE_MS and the carousel would sit still.
  const advanceRef = useRef(advance);
  useEffect(() => {
    advanceRef.current = advance;
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return undefined;
    }
    // ⚠️ rootMargin, not a ratio threshold. A ratio is measured against the
    // target's own area, so "30% of this section" is unreachable for any section
    // more than ~3x the viewport tall — rotation would silently never start on a
    // short phone with a tall section. Insetting the root by 15% asks the
    // question that was always meant: is this section in the middle of what the
    // reader is looking at. That holds at every section height.
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0, rootMargin: "-15% 0px -15% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef]);

  useEffect(() => {
    if (reduced || !visible || held) return undefined;
    const id = setInterval(() => advanceRef.current(), intervalMs);
    return () => clearInterval(id);
  }, [reduced, visible, held, restartToken, intervalMs]);

  return {
    hold: () => setHeld(true),
    release: () => setHeld(false),
  };
}
