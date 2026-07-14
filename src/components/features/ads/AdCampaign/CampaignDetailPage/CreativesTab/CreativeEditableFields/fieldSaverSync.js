/**
 * Pure helpers for useFieldSaver's debounced-save race handling. Extracted so
 * the settle decision can be unit-tested without a DOM (the hook itself needs
 * React + SWR + fetch, which our node test env doesn't provide).
 */

/**
 * Value equality for the field payloads: primitives compare with ===, objects
 * (the copy payload) with a stable JSON compare. Good enough for the small,
 * known-shape values these fields carry.
 */
export function valuesEqual(a, b) {
  if (a === b) return true;
  if (a && b && typeof a === "object" && typeof b === "object") {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

/**
 * After a PATCH resolves, should we "settle" it — clear the dirty flag and push
 * the returned draft into the SWR cache? Only when BOTH hold:
 *   1. No newer flush has started (this response isn't superseded by a later,
 *      possibly out-of-order one).
 *   2. The field's current value still equals what we sent — i.e. the user
 *      hasn't typed anything since this PATCH left. If they have, settling would
 *      re-render the field from the just-saved OLDER draft and the adopt-server
 *      effect would revert those newer keystrokes (the dropped-letters bug).
 *
 * When this returns false we keep dirty=true; the pending debounce flushes the
 * newer value, and the adopt-server effect stays disabled so nothing reverts.
 */
export function shouldSettleFlush({ responseSeq, latestSeq, sentValue, currentValue }) {
  if (responseSeq !== latestSeq) return false;
  return valuesEqual(sentValue, currentValue);
}
