"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/**
 * Chunked rather than character by character, to look like a model streaming
 * tokens rather than a teletype.
 */
const CHARS_PER_TICK = 4;
const TICK_MS = 14;
const LINE_PAUSE_MS = 140;

/**
 * Blot's lines, typed out rather than pasted in, so the walkthrough matches how
 * the rest of the product streams. `animate=false` (a reloaded, already-seen
 * step) skips straight to the text, as does reduced motion.
 *
 * Reports when finished so the caller can hold the step's card back until Blot
 * is done "speaking".
 */
export default function TypewriterLines({ lines, animate, onDone, onProgress, className = "" }) {
  const reduceMotion = useReducedMotion();
  const instant = !animate || reduceMotion;

  // How many characters of the whole block have been revealed.
  const [shown, setShown] = useState(() => (instant ? Infinity : 0));
  const doneRef = useRef(false);
  /**
   * ⚠️ A ref, not a dependency. Callers pass an inline arrow, so putting
   * `onProgress` in the reveal effect's deps would clear the pending timeout on
   * every parent render, the same failure the content signature below exists to
   * prevent.
   */
  const progressRef = useRef(onProgress);
  progressRef.current = onProgress;

  const total = lines.reduce((n, l) => n + l.length, 0);
  /**
   * ⚠️ The timer depends on the content, never on the `lines` array. Callers
   * build these lists inline, so the array is a new reference on every render
   * even when the words have not changed. Depending on the array would clear
   * the pending timeout on every parent re-render, and a block re-rendering
   * faster than a tick would never advance or report finished.
   */
  const signature = lines.join("\u0000");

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
    /**
     * ⚠️ Once per paragraph, not once per tick. The caller uses this to keep the
     * newest words in view, and scrolling on every tick would fight the reader's
     * own wheel.
     */
    if (atBoundary) progressRef.current?.();
    const id = setTimeout(
      // One character exactly at a paragraph boundary, so the next tick lands
      // inside the new line rather than stepping over the boundary and skipping
      // the pause entirely.
      () => setShown((n) => n + (atBoundary ? 1 : CHARS_PER_TICK)),
      atBoundary ? LINE_PAUSE_MS : TICK_MS,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instant, shown, total, signature]);

  /**
   * ⚠️ New words mean it owes the caller a new "done" report. A block whose copy
   * is rewritten under the reader (the products step, when the scrape answers)
   * keeps this component mounted and swaps its lines, so a stale report would
   * stall the caller's reveal chain. Runs ahead of the report effect below so the
   * two land in order on that commit.
   */
  useEffect(() => {
    doneRef.current = false;
  }, [signature]);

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
