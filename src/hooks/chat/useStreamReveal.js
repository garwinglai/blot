import { useState, useRef, useCallback, useEffect } from "react";

/**
 * Character-level streaming text reveal — same technique as ChatGPT.
 *
 * TCP delivers LLM tokens in batches (10-20 at once). This hook reveals
 * characters at a base rate of 2 chars/frame (120 chars/sec), which is
 * always below LLM output (~200-400 chars/sec). The buffer never empties.
 *
 * Proportional catch-up kicks in above 50 chars of buffer, auto-tuning
 * the drain speed to match any LLM. Buffer stabilizes at ~100-200 chars
 * (~0.5s of content), providing smooth continuous flow with no idle gaps.
 */
export function useStreamReveal() {
  const [displayed, setDisplayed] = useState("");
  const targetRef = useRef("");
  const posRef = useRef(0);
  const rafRef = useRef(null);
  const idleStartRef = useRef(0);

  const BASE = 2; // 120 chars/sec at 60fps — always below LLM speed
  const GRACE_MS = 2000;

  const tick = useCallback((now) => {
    const target = targetRef.current;
    const pos = posRef.current;

    if (pos >= target.length) {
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
    const remaining = target.length - pos;

    // Base rate of 2 chars/frame (120/sec) is always below LLM output,
    // so the buffer never empties during active streaming.
    // Proportional catch-up engages when buffer > 50 chars, auto-tuning
    // to match any LLM speed. Buffer stabilizes at ~100-200 chars (~0.5s).
    const catchUp = remaining > 50 ? Math.ceil((remaining - 50) / 30) : 0;
    const chars = BASE + catchUp;

    const newPos = Math.min(pos + chars, target.length);
    posRef.current = newPos;
    setDisplayed(target.slice(0, newPos));

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  /** Push the full accumulated text so far (not individual chunks). */
  const setTarget = useCallback(
    (fullText) => {
      targetRef.current = fullText;
      if (!rafRef.current) {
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
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { displayed, setTarget, reset };
}
