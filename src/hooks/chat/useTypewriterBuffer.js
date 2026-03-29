import { useState, useRef, useCallback, useEffect } from "react";

/**
 * Smooth streaming text reveal — constant pace like ChatGPT/Claude.
 *
 * Network delivers tokens in batches (multiple SSE events per browser read).
 * Without buffering, React batches setState calls and text appears in blocks.
 * This hook reveals at a steady ~480-960 chars/sec via rAF, smoothing
 * network jitter while staying fast enough to keep pace with the LLM.
 */
export function useTypewriterBuffer() {
  const [displayed, setDisplayed] = useState("");
  const targetRef = useRef("");
  const displayedRef = useRef("");
  const rafRef = useRef(null);
  const idleStartRef = useRef(0);

  const BASE_CHARS = 8; // chars per frame at 60fps ≈ 480 chars/sec
  const GRACE_MS = 2000;

  const tick = useCallback((now) => {
    const target = targetRef.current;
    const current = displayedRef.current;

    if (current.length >= target.length) {
      // Grace period: keep loop alive so new chunks render instantly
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
    const lag = target.length - current.length;
    // Constant base rate + gentle catch-up when buffer grows (no jarring speed tiers)
    const catchUp = lag > 50 ? Math.min(8, Math.ceil((lag - 50) * 0.1)) : 0;
    const chars = BASE_CHARS + catchUp;

    const next = target.slice(0, current.length + chars);
    displayedRef.current = next;
    setDisplayed(next);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const pushChunk = useCallback(
    (fullText) => {
      targetRef.current = fullText;
      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      }
    },
    [tick]
  );

  const flush = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    displayedRef.current = targetRef.current;
    setDisplayed(targetRef.current);
  }, []);

  const reset = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    targetRef.current = "";
    displayedRef.current = "";
    setDisplayed("");
    idleStartRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { displayed, pushChunk, flush, reset };
}
