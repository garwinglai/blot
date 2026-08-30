"use client";

import { useEffect, useRef, useState } from "react";
import usePrefersReducedMotion from "./usePrefersReducedMotion";

/**
 * ⚠️ THIS LIVES AT THE landing-v2 ROOT, NOT IN Showcase/, because two sections
 * rotate now: the role carousel and the "What to expect" list. Both need the
 * same three stop conditions and the same two bug fixes underneath them — the
 * touch latch and the unreachable ratio threshold — and a second copy is a
 * second place for either to come back.
 *
 * ROTATE_MS is the carousel's dwell. A caller with a different pace passes its
 * own; see AgencyLevel, which dwells longer because its cards are read rather
 * than watched.
 */

/**
 * Milliseconds a slide holds before the next one takes over.
 *
 * ⚠️ 2500 IS SHORTER THAN THE CHAT IT CARRIES, and that is a chosen pace rather
 * than an oversight. A scene's conversation runs 3.0-3.3s end to end: 450ms
 * before Blot starts thinking, 900ms thinking, then 55ms per word over a 30-36
 * word reply (useChatPlayback). So the reply is still streaming when the next
 * role takes over, and no reader sees Blot finish a sentence.
 *
 * The two ways out, if that ever matters more than the pace: raise this to ~3600,
 * or compress the playback to fit inside it — THINKING_MS 900 → 500 and WORD_MS
 * 55 → 30 puts the longest scene at ~2.1s, which lands with room to spare.
 */
export const ROTATE_MS = 2500;

/**
 * Advances a carousel on a timer, and knows when not to.
 *
 * Three things stop the clock, each for its own reason:
 *
 * ⚠️ OFF SCREEN. Rotating a section nobody is looking at means arriving at it
 * mid-cycle, on whichever slide the timer happened to land — so the reader's
 * first sight of it is slide 3 with a half-finished chat, and the ordering the
 * tabs promise is a lie. Gated on intersection, it always starts where it was
 * left and the chat plays from the top.
 *
 * ⚠️ A REAL POINTER INSIDE — MOUSE ONLY, AND THAT QUALIFIER IS A BUG FIX, NOT A
 * refinement. At this speed a reader reaching for a tab would have the slide
 * swapped out from under the cursor before the click landed, so holding on hover
 * is what makes the control clickable at all. But this used to hold on plain
 * `mouseenter`, and a phone tap synthesises `mouseover` and `mouseenter` for
 * compatibility and then never sends `mouseleave` until you touch something
 * else. So on mobile the first tap latched the hold on and auto-rotation stopped
 * for the rest of the visit — the section simply died after you touched it.
 * Checking `pointerType` keeps the hold for mice and hybrids and costs touch
 * nothing, because a touch reader was never at risk of the cursor problem it
 * solves.
 *
 * ⚠️ KEYBOARD FOCUS ONLY, for the same reason. Tapping a button focuses it on
 * most mobile browsers, so an unguarded `onFocus` is the same latch by another
 * route. `:focus-visible` is exactly the question worth asking here — did this
 * focus arrive from the keyboard — so it is the one being asked.
 *
 * ⚠️ REDUCED MOTION. A carousel that advances on its own is close to the
 * canonical example of what that preference is for. Off means off: the reader
 * keeps the tabs and the arrows, and nothing moves unless they move it.
 *
 * `restartToken` re-arms the interval whenever it changes. Pass something that
 * changes on every manual navigation, so a deliberate pick gets a full turn on
 * screen rather than the remainder of the tick it interrupted.
 */
export default function useAutoRotate(containerRef, advance, restartToken, intervalMs = ROTATE_MS) {
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);
  const [held, setHeld] = useState(false);

  // ⚠️ THE CALLBACK RIDES IN A REF, not in the dependency array. `advance`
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
    // ⚠️ rootMargin, NOT A RATIO THRESHOLD. A ratio is measured against the
    // TARGET's own area, so "30% of this section" is unreachable for any section
    // more than ~3x the viewport tall — the rotation would silently never start
    // on a short phone with a tall section, and the failure would look like a
    // broken feature rather than a threshold that cannot be met. Insetting the
    // root by 15% asks the question that was always meant: is this section in the
    // middle of what the reader is looking at. That holds at every section height.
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
