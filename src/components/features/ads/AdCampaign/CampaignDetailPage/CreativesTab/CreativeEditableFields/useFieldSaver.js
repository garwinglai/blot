"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Per-field debounced PATCH + dirty tracking.
 *
 * Why dirty tracking: while runBatch streams generated copy into the
 * cohort_drafts row, SWR revalidates the form. Without dirty tracking,
 * the user's in-progress typing in a field gets overwritten on the next
 * revalidation. This hook tracks which fields the user has touched and
 * lets the parent skip stream writes for those fields.
 *
 * Returns a saver function the field components call onChange + a dirty
 * map the parent can read.
 */
const DEBOUNCE_MS = 600;

export function useFieldSaver({ planId, adIndex, rowKey, currentValue, onSaved }) {
  const [value, setValue] = useState(currentValue);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const dirtyRef = useRef(false);
  const timerRef = useRef(null);
  const valueRef = useRef(value);

  // Adopt server value when user has NOT typed (dirty=false). This is the
  // streaming-into-form path: runBatch writes the generated copy, SWR
  // revalidates, this effect picks up the new value.
  useEffect(() => {
    if (!dirtyRef.current) {
      setValue(currentValue);
      valueRef.current = currentValue;
    }
  }, [currentValue]);

  const flush = useCallback(async () => {
    if (!planId || adIndex == null || !rowKey) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/cohort-drafts/${planId}/rows/${adIndex}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row_key: rowKey, value: valueRef.current }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `PATCH failed (${res.status})`);
      }
      const { draft } = await res.json();
      dirtyRef.current = false;
      onSaved?.(draft);
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }, [planId, adIndex, rowKey, onSaved]);

  const onChange = useCallback((next) => {
    dirtyRef.current = true;
    setValue(next);
    valueRef.current = next;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { flush(); }, DEBOUNCE_MS);
  }, [flush]);

  // Flush on unmount so a fast tab-away doesn't lose the last keystroke.
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (dirtyRef.current) flush();
  }, [flush]);

  return { value, onChange, saving, error, isDirty: () => dirtyRef.current };
}
