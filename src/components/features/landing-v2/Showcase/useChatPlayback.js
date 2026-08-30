"use client";

import { useEffect, useRef, useState } from "react";

// Milliseconds. ⚠️ THESE THREE NUMBERS ARE SET BY ROTATE_MS, NOT BY FEEL. The
// tab rail auto-advances every 2500ms (useAutoRotate), so the whole sequence has
// to finish inside that or no reader ever sees Blot complete a sentence — which
// is the one thing this animation exists to show. The budget:
//
//   450 + 500 + 30 × (longest reply in words)
//   450 + 500 + 30 × 36                        = 2030ms, against 2500
//
// ⚠️ IF A REPLY IN showcase.js GETS LONGER, RE-CHECK THAT SUM. At 36 words there
// is 470ms of headroom; a 50-word reply would need 2450ms and land on the edge.
//
// The thinking beat was 900ms and the word speed 55ms, which totalled 3330ms and
// was correct when the rail sat still. Both came down together rather than
// dropping the beat entirely: the pause before Blot answers is the part that
// reads as thought, so it is shortened, not removed.
const USER_TO_THINKING_MS = 450;
const THINKING_MS = 500;
// Per WORD, not per character. At a character speed that reads honestly (~40ms)
// the same text would take seven seconds. Words are also what the real product
// emits — an LLM streams tokens, not letters — so this is the more faithful
// animation as well as the shorter one.
const WORD_MS = 30;

/**
 * Plays a scene's chat as it would actually arrive: the person's message posts
 * whole, Blot thinks for a beat, then its reply streams in word by word.
 *
 * ⚠️ IT STARTS ON VISIBILITY, NOT ON MOUNT. This section sits a full screen
 * below the fold, so a sequence that ran at page load would be over before
 * anyone reached it — the reader would arrive at a finished transcript and never
 * know it had been live. The observer fires once the frame is a third on screen.
 *
 * ⚠️ IT REPLAYS ON EVERY SCENE CHANGE, which is the payoff for tabbing. `scene`
 * is in the reset dependency, so picking a role restarts the conversation for
 * that role rather than swapping in a completed one.
 *
 * ⚠️ REDUCED MOTION SHOWS THE FINISHED TRANSCRIPT IMMEDIATELY. Not a faster
 * version of the animation — no animation. The information is identical either
 * way, which is the test for whether an effect was decoration.
 */
export default function useChatPlayback(scene, containerRef) {
  const [phase, setPhase] = useState("idle"); // idle | user | thinking | streaming | done
  const [words, setWords] = useState(0);
  const seenRef = useRef(false);

  const reply = scene.chat.find((t) => t.from === "blot");
  const totalWords = reply?.text ? reply.text.split(" ").length : 0;

  // Visibility gate. `seenRef` keeps it to one arm per mount so a reader
  // scrolling back and forth does not restart the sequence under them.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setArmed(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !seenRef.current) {
          seenRef.current = true;
          setArmed(true);
        }
      },
      { threshold: 0.33 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef]);

  useEffect(() => {
    if (!armed) return undefined;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPhase("done");
      setWords(totalWords);
      return undefined;
    }

    // ⚠️ EVERY TIMER IS COLLECTED AND CLEARED TOGETHER. Switching tabs mid-run
    // re-enters this effect, and a stray timeout from the previous scene would
    // advance the new one's phase out of order — the reply appearing before the
    // question that asked for it.
    const timers = [];
    setPhase("user");
    setWords(0);

    timers.push(setTimeout(() => setPhase("thinking"), USER_TO_THINKING_MS));
    timers.push(
      setTimeout(() => {
        setPhase("streaming");
        for (let i = 1; i <= totalWords; i += 1) {
          timers.push(setTimeout(() => setWords(i), i * WORD_MS));
        }
        timers.push(setTimeout(() => setPhase("done"), totalWords * WORD_MS));
      }, USER_TO_THINKING_MS + THINKING_MS),
    );

    return () => timers.forEach(clearTimeout);
  }, [armed, scene.key, totalWords]);

  return { phase, words, totalWords };
}
