"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mutate as globalMutate } from "swr";
import { shouldSettleFlush } from "./fieldSaverSync";

/**
 * Per-field debounced PATCH + dirty tracking.
 *
 * Why dirty tracking: while runBatch streams generated copy into the
 * cohort_drafts row, SWR revalidates the form. Without dirty tracking,
 * the user's in-progress typing in a field gets overwritten on the next
 * revalidation. This hook tracks which fields the user has touched and
 * lets the parent skip stream writes for those fields.
 *
 * Why sequence tracking: the save is debounced + async, so the user keeps
 * typing while a PATCH is in flight. Two races drop keystrokes if unhandled:
 *   1. A resolving PATCH that unconditionally cleared dirty + pushed its
 *      (older) draft into the cache — the adopt-server effect then reverted
 *      the newer characters. We now only settle when the field's current
 *      value still equals what we sent (shouldSettleFlush).
 *   2. Out-of-order responses (a slower earlier PATCH landing after a faster
 *      later one). A monotonic seq means only the latest flush settles.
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
  // Monotonic flush id. Bumped at the START of every flush; a response whose id
  // isn't the latest is stale (superseded) and is ignored.
  const seqRef = useRef(0);

  // Keep the latest callbacks in refs so `flush`/`onChange` keep STABLE
  // identities across renders. A parent that hands us a fresh onSaved each
  // render must not re-create our debounce timer or fire the unmount-flush
  // effect (which would PATCH on every render).
  const onSavedRef = useRef(onSaved);
  const onLocalChangeRef = useRef(onLocalChange);
  useEffect(() => { onSavedRef.current = onSaved; }, [onSaved]);
  useEffect(() => { onLocalChangeRef.current = onLocalChange; }, [onLocalChange]);

  // Adopt server value when the user has NOT typed (dirty=false). This is the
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
    const seq = ++seqRef.current;
    // Snapshot exactly what we're sending so we can tell, on resolve, whether
    // the user has typed past it.
    const sent = valueRef.current;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/cohort-drafts/${planId}/rows/${adIndex}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row_key: rowKey, value: sent }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `PATCH failed (${res.status})`);
      }
      const { draft } = await res.json();

      // Only settle (clear dirty + push the fresh draft into the cohort-draft
      // SWR cache) when this response is the latest AND the user hasn't typed
      // past what we sent. Otherwise pushing the just-saved older draft would
      // let the adopt-server effect revert the newer keystrokes.
      if (shouldSettleFlush({ responseSeq: seq, latestSeq: seqRef.current, sentValue: sent, currentValue: valueRef.current })) {
        dirtyRef.current = false;
        if (typeof planId === "string") {
          globalMutate(["cohort-draft", planId], { draft }, { revalidate: false });
        }
      }
      // else: keep dirty=true — the pending debounce will flush the newer value.
      onSavedRef.current?.(draft);
    } catch (err) {
      // Only the latest flush owns the visible error/saving state.
      if (seq === seqRef.current) setError(err?.message || "Save failed");
    } finally {
      if (seq === seqRef.current) setSaving(false);
    }
  }, [planId, adIndex, rowKey]);

  const onChange = useCallback((next) => {
    dirtyRef.current = true;
    setValue(next);
    valueRef.current = next;
    onLocalChangeRef.current?.(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { flush(); }, DEBOUNCE_MS);
  }, [flush]);

  // Flush on unmount so a fast tab-away (or switching ads) doesn't lose the
  // last keystroke. `flush` identity is stable (deps: planId/adIndex/rowKey),
  // so this only runs on real unmount or when the field's target changes.
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (dirtyRef.current) flush();
  }, [flush]);

  return { value, onChange, saving, error, isDirty: () => dirtyRef.current };
}
