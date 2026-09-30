"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mutate as globalMutate } from "swr";
import { shouldSettleFlush } from "./fieldSaverSync";
import { useAdFormSource } from "./adFormSource";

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
 *
 * Where the value goes comes from adFormSource. A draft saves on a debounce. A
 * live ad (Setup tab) saves only on `commit` — a text field's blur, a picker's
 * choice — because each save is a confirmed write to Meta, and a refused or
 * cancelled one puts the field back to what the ad actually says.
 */
const DEBOUNCE_MS = 600;

export function useFieldSaver({ planId, adIndex, rowKey, currentValue, onSaved, onLocalChange }) {
  const source = useAdFormSource();
  const sourceRef = useRef(source);
  useEffect(() => { sourceRef.current = source; }, [source]);
  const [value, setValue] = useState(currentValue);
  const currentRef = useRef(currentValue);
  currentRef.current = currentValue;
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
  // ⚠️ Must compare by value, not reference. Some field components compute
  // currentValue as a fresh object every render, and reference equality would
  // fire this effect → setValue → re-render → fire again, in an infinite loop.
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
    if (!rowKey) return;
    const seq = ++seqRef.current;
    // Snapshot exactly what we're sending so we can tell, on resolve, whether
    // the user has typed past it.
    const sent = valueRef.current;
    setSaving(true);
    setError(null);
    try {
      const { draft } = await sourceRef.current.persist({ planId, adIndex, rowKey, value: sent });

      // Only settle (clear dirty + push the fresh draft into the cohort-draft
      // SWR cache) when this response is the latest AND the user hasn't typed
      // past what we sent. Otherwise pushing the just-saved older draft would
      // let the adopt-server effect revert the newer keystrokes.
      if (shouldSettleFlush({ responseSeq: seq, latestSeq: seqRef.current, sentValue: sent, currentValue: valueRef.current })) {
        dirtyRef.current = false;
        if (draft && typeof planId === "string") {
          globalMutate(["cohort-draft", planId], { draft }, { revalidate: false });
        }
      }
      // else: keep dirty=true — the pending debounce will flush the newer value.
      onSavedRef.current?.(draft);
    } catch (err) {
      // A live save the owner cancelled, or Meta refused: the field goes back to
      // what the ad says. A field showing text the ad does not is the worst outcome.
      if (sourceRef.current.commitOnBlur && seq === seqRef.current) {
        dirtyRef.current = false;
        setValue(currentRef.current);
        valueRef.current = currentRef.current;
        onLocalChangeRef.current?.(currentRef.current);
      }
      // Only the latest flush owns the visible error/saving state. A cancel is
      // not an error.
      if (seq === seqRef.current && !err?.cancelled) setError(err?.message || "Save failed");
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
    if (sourceRef.current.commitOnBlur) return;
    timerRef.current = setTimeout(() => { flush(); }, DEBOUNCE_MS);
  }, [flush]);

  // Save now rather than after the debounce: a text field's blur, a picker's
  // choice. On a draft this only brings the save forward.
  const commit = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (dirtyRef.current) flush();
  }, [flush]);

  // Flush on unmount so a fast tab-away (or switching ads) doesn't lose the
  // last keystroke. `flush` identity is stable (deps: planId/adIndex/rowKey),
  // so this only runs on real unmount or when the field's target changes.
  // Never on a live ad: that write needs the owner's yes, and they have left.
  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (dirtyRef.current && !sourceRef.current.commitOnBlur) flush();
  }, [flush]);

  return { value, onChange, commit, saving, error, isDirty: () => dirtyRef.current };
}
