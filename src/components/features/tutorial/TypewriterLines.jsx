"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/**
 * ⚠️ CHUNKED, NOT CHARACTER BY CHARACTER, BECAUSE THAT IS WHAT A MODEL LOOKS
 * LIKE. A real stream arrives in tokens — a few characters at a time — and a
 * strict one-per-tick teletype reads slower and more mechanical than the thing
 * it is imitating. Four characters per frame at 14ms puts a 180-character
 * paragraph on screen in about 0.6s, against 2.2s for the first version.
 */
const CHARS_PER_TICK = 4;
const TICK_MS = 14;
const LINE_PAUSE_MS = 140;

/**
 * Blot's lines, typed out rather than pasted in.
 *
 * ⚠️ THE PACING IS THEATRE AND IT HAS TO EARN ITS DELAY. Nothing here is waiting
 * on a model — every word is in memory the instant the step unlocks. It types
 * because three paragraphs appearing at once is a wall nobody reads, and because
 * the rest of the product answers by streaming: a walkthrough that pastes would
 * be the one screen where Blot does not behave like Blot.
 *
 * ⚠️ ONLY WHAT ARRIVES AFTER MOUNT IS TYPED. Someone reloading at step six would
 * otherwise sit through six steps being retyped at them before they could act.
 * TutorialTranscript decides which steps are new; this just does as it is told.
 *
 * ⚠️ IT REPORTS WHEN IT IS FINISHED, and the caller holds the step's card back
 * until then. Offering a button while Blot is still mid-sentence asks someone to
 * answer a question they have not been asked yet. Same rule as the /start
 * transcript.
 *
 * ⚠️ REDUCED MOTION SKIPS STRAIGHT TO THE TEXT. The animation carries no
 * information the finished paragraph does not.
 */
export default function TypewriterLines({ lines, animate, onDone, className = "" }) {
  const reduceMotion = useReducedMotion();
  const instant = !animate || reduceMotion;

  // How many characters of the whole block have been revealed.
  const [shown, setShown] = useState(() => (instant ? Infinity : 0));
  const doneRef = useRef(false);

  const total = lines.reduce((n, l) => n + l.length, 0);

  useEffect(() => {
    if (instant || shown >= total) return undefined;
    // Pause at a paragraph boundary so the lines land as separate beats rather
    // than as one long ribbon of text.
    let consumed = 0;
    let atBoundary = false;
    for (const line of lines) {
      consumed += line.length;
      if (shown === consumed) { atBoundary = true; break; }
    }
    const id = setTimeout(
      // One character exactly at a paragraph boundary, so the next tick lands
      // inside the new line rather than stepping over the boundary and skipping
      // the pause entirely.
      () => setShown((n) => n + (atBoundary ? 1 : CHARS_PER_TICK)),
      atBoundary ? LINE_PAUSE_MS : TICK_MS,
    );
    return () => clearTimeout(id);
  }, [instant, shown, total, lines]);

  useEffect(() => {
    if (doneRef.current) return;
    if (instant || shown >= total) {
      doneRef.current = true;
      onDone?.();
    }
  }, [instant, shown, total, onDone]);

  // Walk the budget across the lines so each paragraph gets its slice.
  let budget = shown;
  return (
    <>
      {lines.map((line) => {
        const take = Math.max(0, Math.min(line.length, budget));
        budget -= line.length;
        if (take === 0) return null;
        return (
          <p key={line} className={className}>
            {line.slice(0, take)}
          </p>
        );
      })}
    </>
  );
}
