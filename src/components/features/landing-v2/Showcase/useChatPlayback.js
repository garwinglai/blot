"use client";

import { useEffect, useRef, useState } from "react";

// Milliseconds.
//
// ⚠️ The rail asks how long the chat takes (playbackDurationMs below) and waits
// that long plus a beat, rather than these being sized to fit a fixed rail
// dwell. So these are free to be whatever reads best, replies can be any
// length, and the pace follows the content instead of the content having to
// fit the pace.
const USER_TO_THINKING_MS = 450;
const THINKING_MS = 500;
// Per word, not per character: a character speed that reads honestly (~40ms)
// would take seven seconds for this text. Words are also what the real product
// emits — an LLM streams tokens, not letters.
const WORD_MS = 30;

/**
 * How long a scene's chat takes end to end, in milliseconds.
 *
 * ⚠️ The single source for the rail's dwell — Showcase reads this rather than
 * carrying a second copy of the arithmetic, so a change to any constant above,
 * or a longer reply in showcase.js, moves the rotation with it.
 *
 * Deliberately does not include the hold after the reply lands; that's the
 * rail's decision about pacing, not a property of the animation.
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
 * ⚠️ Starts on visibility, not on mount. This section sits a full screen below
 * the fold, so a sequence that ran at page load would be over before anyone
 * reached it. The observer fires once the frame is a third on screen.
 *
 * ⚠️ Replays on every scene change: `scene` is in the reset dependency, so
 * picking a role restarts the conversation for that role rather than swapping
 * in a completed one.
 *
 * ⚠️ Reduced motion shows the finished transcript immediately, not a faster
 * version of the animation.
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

    // ⚠️ Every timer is collected and cleared together. Switching tabs mid-run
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
