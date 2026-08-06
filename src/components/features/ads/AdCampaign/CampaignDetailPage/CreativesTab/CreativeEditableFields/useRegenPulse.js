"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Tracks one field through a Blot-driven regeneration, and reports both halves:
 *
 *   isPending — a `blot:field-regenerated` event named this field and its value
 *               hasn't landed yet. The field shows an "updating…" state, so an
 *               approved change reads as in-flight instead of as nothing
 *               happening for the second or two the write takes.
 *   isPulsing — true for ~2.6s right after the new value lands, so the swap is
 *               visible. Silent text changes are easy to miss.
 *
 * Two-step trigger — intent (event) then confirmation (value change) — because
 * the write runs server-side and the new value doesn't reach the input until SWR
 * refetches the cohort draft. Firing the pulse purely on the event would expire
 * the animation before the visible swap. Firing it purely on value change would
 * flash for every external edit (a stream write to a neighbor, the initial
 * generation pass, etc.).
 *
 * Pending auto-clears after 30s in case Blot errors and the value never updates
 * — otherwise the field would sit in "updating…" forever, and an unrelated later
 * edit would trigger a spurious pulse.
 *
 * The pulse visual is a CSS keyframe (.animate-blot-field-pulse) in globals.css.
 */
export function useRegenPulse(adIndex, fieldKey, currentValue) {
  const [isPulsing, setIsPulsing] = useState(false);
  // State, not a ref: the field renders its "updating…" affordance off this, so
  // a change has to re-render.
  const [isPending, setIsPending] = useState(false);
  const pendingTimeoutRef = useRef(null);
  const prevValueRef = useRef(currentValue);
  const pulseTimeoutRef = useRef(null);

  // Listen for the "this field is being regenerated" intent.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!fieldKey) return;
    function onRegen(e) {
      const detail = e?.detail;
      if (!detail) return;
      if (detail.adIndex !== adIndex) return;
      if (!Array.isArray(detail.fields) || !detail.fields.includes(fieldKey)) return;
      setIsPending(true);
      if (pendingTimeoutRef.current) clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = setTimeout(() => setIsPending(false), 30_000);
    }
    window.addEventListener("blot:field-regenerated", onRegen);
    return () => {
      window.removeEventListener("blot:field-regenerated", onRegen);
      if (pendingTimeoutRef.current) clearTimeout(pendingTimeoutRef.current);
    };
  }, [adIndex, fieldKey]);

  // Fire the pulse when a pending regen's value actually lands.
  useEffect(() => {
    if (!fieldKey) return;
    if (currentValue === prevValueRef.current) return;
    prevValueRef.current = currentValue;
    if (!isPending) return;
    setIsPending(false);
    if (pendingTimeoutRef.current) {
      clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = null;
    }
    // Force a remount of the animation: clear then re-set on next frame.
    setIsPulsing(false);
    if (pulseTimeoutRef.current) clearTimeout(pulseTimeoutRef.current);
    const raf = requestAnimationFrame(() => {
      setIsPulsing(true);
      pulseTimeoutRef.current = setTimeout(() => setIsPulsing(false), 2600);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (pulseTimeoutRef.current) clearTimeout(pulseTimeoutRef.current);
    };
  }, [currentValue, fieldKey, isPending]);

  return { isPulsing, isPending };
}
