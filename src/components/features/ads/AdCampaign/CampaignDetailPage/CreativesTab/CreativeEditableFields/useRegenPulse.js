"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Returns true for ~2.6s when the field's `currentValue` changes
 * following a `blot:field-regenerated` window event with detail =
 * { adIndex, fields[] } that includes this field's key.
 *
 * Two-step trigger — intent (event) then confirmation (value change) —
 * because Blot's apply_field_revision tool runs mid-chat-stream and
 * the new value doesn't land in the input until SWR refetches the
 * cohort draft. Firing the pulse purely on the event would expire
 * the animation before the visible swap. Firing it purely on value
 * change would flash for every external edit (a stream write to a
 * neighbor, the initial generation pass, etc.).
 *
 * Pending state auto-clears after 30s in case Blot errors and the
 * value never updates — prevents an unrelated future edit from
 * triggering a spurious pulse.
 *
 * The actual visual is a CSS keyframe (.animate-blot-field-pulse)
 * defined in globals.css.
 */
export function useRegenPulse(adIndex, fieldKey, currentValue) {
  const [isPulsing, setIsPulsing] = useState(false);
  const pendingRef = useRef(false);
  const pendingTimeoutRef = useRef(null);
  const prevValueRef = useRef(currentValue);
  const pulseTimeoutRef = useRef(null);

  // Listen for the "user requested regen" intent.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!fieldKey) return;
    function onRegen(e) {
      const detail = e?.detail;
      if (!detail) return;
      if (detail.adIndex !== adIndex) return;
      if (!Array.isArray(detail.fields) || !detail.fields.includes(fieldKey)) return;
      pendingRef.current = true;
      if (pendingTimeoutRef.current) clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = setTimeout(() => {
        pendingRef.current = false;
      }, 30_000);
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
    if (!pendingRef.current) return;
    pendingRef.current = false;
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
  }, [currentValue, fieldKey]);

  return isPulsing;
}
