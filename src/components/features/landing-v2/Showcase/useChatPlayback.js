"use client";

import { useEffect, useRef, useState } from "react";

// Milliseconds.
//
// ⚠️ THE DEPENDENCY BETWEEN THESE AND THE ROTATION HAS BEEN INVERTED, AND THAT
// RETIRES A WHOLE CLASS OF BUG. These three used to be chosen to fit inside the
// rail's fixed 2500ms dwell, with a hand-worked sum in this comment and a
// warning to re-check it whenever a reply in showcase.js got longer. Nothing
// enforced that, so the first person to add a sentence would have silently
// broken the one thing the animation exists to show — a reply finishing.
//
// The rail now asks how long the chat takes (playbackDurationMs below) and waits
// that long plus a beat. So these are free to be whatever reads best, replies
// can be any length, and the pace follows the content instead of the content
// having to fit the pace.
//
// The thinking beat was 900ms and the word speed 55ms, shortened together when
// they still had to fit a budget. They are kept at the shorter values: the pause
// before Blot answers is the part that reads as thought, and 500ms still reads
// as one.
const USER_TO_THINKING_MS = 450;
const THINKING_MS = 500;
// Per WORD, not per character. At a character speed that reads honestly (~40ms)
// the same text would take seven seconds. Words are also what the real product
// emits — an LLM streams tokens, not letters — so this is the more faithful
// animation as well as the shorter one.
const WORD_MS = 30;

/**
 * How long a scene's chat takes end to end, in milliseconds.
 *
 * ⚠️ THIS IS THE SINGLE SOURCE FOR THE RAIL'S DWELL. Showcase reads it rather
 * than carrying a second copy of the arithmetic, so a change to any constant
 * above — or a longer reply in showcase.js — moves the rotation with it and
 * cannot fall out of step.
 *
 * It deliberately does NOT include the hold after the reply lands. That is the
 * rail's decision about pacing, not a property of the animation, and it lives
 * with the rail.
 */
export function playbackDurationMs(scene) {
  const reply = scene?.chat?.find((t) => t.from === "blot");
  const words = reply?.text ? reply.text.split(" ").length : 0;
  return USER_TO_THINKING_MS + THINKING_MS + words * WORD_MS;
}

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
