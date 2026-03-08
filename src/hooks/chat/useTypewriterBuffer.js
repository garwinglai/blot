import { useState, useRef, useCallback, useEffect } from "react";

/**
 * Buffers raw streamed text and reveals it smoothly, a few characters
 * per animation frame, so network bursts don't cause clunky jumps.
 */
export function useTypewriterBuffer() {
  const [displayed, setDisplayed] = useState("");
  const targetRef = useRef("");
  const displayedRef = useRef("");
  const rafRef = useRef(null);
  const lastTimeRef = useRef(0);

  const CHARS_PER_MS = 0.18;

  const tick = useCallback((now) => {
    const target = targetRef.current;
    const current = displayedRef.current;
    if (current.length >= target.length) {
      rafRef.current = null;
      lastTimeRef.current = 0;
      return;
    }

    const elapsed = lastTimeRef.current ? now - lastTimeRef.current : 16;
    lastTimeRef.current = now;

    const lag = target.length - current.length;

    let chars;
    if (lag <= 5) {
      chars = 1;
    } else if (lag <= 15) {
      chars = 2;
    } else if (lag <= 50) {
      chars = Math.max(1, Math.round(CHARS_PER_MS * elapsed));
    } else {
      const base = Math.round(CHARS_PER_MS * elapsed);
      const catchUp = Math.ceil((lag - 50) * 0.05);
      chars = Math.min(15, base + catchUp);
    }

    const next = target.slice(0, current.length + chars);
    displayedRef.current = next;
    setDisplayed(next);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const pushChunk = useCallback(
    (fullText) => {
      targetRef.current = fullText;
      if (!rafRef.current) {
        lastTimeRef.current = 0;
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
    lastTimeRef.current = 0;
  }, []);

  const reset = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    targetRef.current = "";
    displayedRef.current = "";
    setDisplayed("");
    lastTimeRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { displayed, pushChunk, flush, reset };
}
