"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mutate as globalMutate } from "swr";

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

export function useFieldSaver({ planId, adIndex, rowKey, currentValue, onSaved, onLocalChange }) {
  const [value, setValue] = useState(currentValue);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const dirtyRef = useRef(false);
  const timerRef = useRef(null);
  const valueRef = useRef(value);

  // Adopt server value when user has NOT typed (dirty=false). This is the
  // streaming-into-form path: runBatch writes the generated copy, SWR
  // revalidates, this effect picks up the new value.
  //
  // We must compare by VALUE not REFERENCE here. Some field components
  // (notably PrimaryTextField) compute currentValue as a fresh object on
  // every render — `buildCopyWithPrimaryText(...)` returns a new object
  // literal. With a pure reference-equality dep check, every parent
  // re-render produces a new `currentValue` ref → effect fires → setValue
  // schedules a re-render → effect fires again → infinite loop. This
  // surfaced when polling on useCohortDraft started re-rendering the
  // staged view every 2-3s during generation; previously the parent
  // re-rendered only on user actions so the loop was masked.
  //
  // Primitives compare with ===. Objects fall through to a structural
  // compare — JSON.stringify is fine for the small copy payloads we deal
  // with here (a few short strings nested in known keys).
  useEffect(() => {
    if (dirtyRef.current) return;
    if (currentValue === valueRef.current) return;
    if (
      typeof currentValue === "object"
      && currentValue !== null
      && typeof valueRef.current === "object"
      && valueRef.current !== null
    ) {
      if (JSON.stringify(currentValue) === JSON.stringify(valueRef.current)) {
        return;
      }
    }
    setValue(currentValue);
    valueRef.current = currentValue;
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
      // Push the fresh draft into the cohort-draft SWR cache so the next
      // render sees up-to-date `creative`. Without this, the field's
      // currentValue is built from the previous stale draft on the next
      // re-render. With dirty just cleared, the adopt-server-value branch
      // fires and the user's just-cleared text gets restored. Stays stale
      // for up to 3s until the polling interval refetches.
      if (typeof planId === "string") {
        globalMutate(["cohort-draft", planId], { draft }, { revalidate: false });
      }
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
    onLocalChange?.(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { flush(); }, DEBOUNCE_MS);
  }, [flush, onLocalChange]);

  // Flush on unmount so a fast tab-away doesn't lose the last keystroke.
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (dirtyRef.current) flush();
  }, [flush]);

  return { value, onChange, saving, error, isDirty: () => dirtyRef.current };
}
