import { useState, useRef, useCallback, useEffect } from "react";
import { revealStop } from "./revealBlocks";

/**
 * Character-level streaming text reveal — same technique as ChatGPT.
 *
 * TCP delivers LLM tokens in batches (10-20 at once). This hook drains that
 * buffer at a readable pace instead of painting each batch the instant it
 * lands, so the reply types out rather than jumping in blocks.
 *
 * ⚠️ The pace is per second, not per frame. Anything measured in "per frame" is
 * measured in a unit the display picks: at 120Hz (every ProMotion Mac, many
 * phones and gaming monitors), a per-frame rate runs at double the intended
 * speed.
 *
 * The rate is proportional: aim to clear whatever is buffered in LAG_SECONDS,
 * held between a floor and a ceiling. That gives three behaviours from one
 * line — it eases in at the start of a reply, holds a readable ceiling through
 * the body, and speeds up if it ever falls a long way behind.
 */

/**
 * ⚠️ The ceiling is the whole point, and it costs a tail. Sustained display
 * speed cannot stay below the model's output speed forever or text piles up
 * without bound, so a ceiling below the model's ~200-400 chars/sec means the
 * reveal finishes after the stream does. OVERFLOW_CHARS caps how far behind the
 * reveal is ever allowed to get, so the worst-case wait after the model stops
 * is OVERFLOW_CHARS / MAX_CPS ≈ 2.7s. Raising the ceiling shortens the tail;
 * lowering it slows the typing. Same dial, no setting does both.
 */
const MIN_CPS = 55; // floor: the gentle pace when the buffer is nearly empty
const MAX_CPS = 150; // ceiling: ~25 words/sec, the readable body speed
const LAG_SECONDS = 0.8; // aim to clear the buffer in this long
const OVERFLOW_CHARS = 400; // past this the ceiling lifts rather than trail further
const GRACE_MS = 2000;
// A backgrounded tab hands back one enormous delta on return. Capping it keeps
// that from dumping a whole paragraph in a single frame.
const MAX_FRAME_S = 0.1;

/** Characters per second to reveal, given how much is waiting. Pure — tested. */
export function revealRate(remaining) {
  const proportional = remaining / LAG_SECONDS;
  if (remaining > OVERFLOW_CHARS) return proportional;
  return Math.min(MAX_CPS, Math.max(MIN_CPS, proportional));
}

export function useStreamReveal() {
  const [displayed, setDisplayed] = useState("");
  const targetRef = useRef("");
  // Fractional, because at 55 chars/sec on a 120Hz display a frame is worth
  // less than half a character. Rounding that up per frame is how a "slow"
  // setting silently becomes a fast one again.
  const posRef = useRef(0);
  const rafRef = useRef(null);
  const idleStartRef = useRef(0);
  const lastTsRef = useRef(0);

  const tick = useCallback((now) => {
    const target = targetRef.current;
    const pos = posRef.current;

    if (pos >= target.length) {
      lastTsRef.current = now;
      if (!idleStartRef.current) idleStartRef.current = now;
      if (now - idleStartRef.current > GRACE_MS) {
        rafRef.current = null;
        idleStartRef.current = 0;
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
      return;
    }

    idleStartRef.current = 0;
    const dt = lastTsRef.current ? Math.min((now - lastTsRef.current) / 1000, MAX_FRAME_S) : 0;
    lastTsRef.current = now;

    const remaining = target.length - pos;
    // A strategy document section appears whole rather than typing out its data.
    const newPos = Math.max(pos, revealStop(target, Math.min(pos + revealRate(remaining) * dt, target.length)));
    posRef.current = newPos;
    setDisplayed(target.slice(0, Math.floor(newPos)));

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  /** Push the full accumulated text so far (not individual chunks). */
  const setTarget = useCallback(
    (fullText) => {
      targetRef.current = fullText;
      if (!rafRef.current) {
        // Not stamped with a timestamp here: the first tick has no previous
        // frame to measure against, so it reveals nothing and starts the clock.
        lastTsRef.current = 0;
        rafRef.current = requestAnimationFrame(tick);
      }
    },
    [tick]
  );

  const reset = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    targetRef.current = "";
    posRef.current = 0;
    setDisplayed("");
    idleStartRef.current = 0;
    lastTsRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { displayed, setTarget, reset };
}
