/**
 * The research checklist the owner watches while Blot reads their business.
 *
 * A row is added the moment its work starts, never predicted, so the list only ever
 * names work that is really happening. When the work finishes, the row's label is
 * replaced with what it found ("Found 3 past campaigns worth comparing"). Rows run in
 * parallel, so several can be active at once. Timers on the client are keyed by row
 * index and runId, so rows are only ever appended.
 *
 * A finished row carries how long its work took, measured here. Reads finish in tens of
 * milliseconds and arrive in the same network chunk, so a clock in the browser can only
 * guess, and it guessed "1s" for work that took 0.1s.
 */
import { randomUUID } from "crypto";

export function createResearchProgress(emitSSE, { now = Date.now } = {}) {
  const emit = typeof emitSSE === "function" ? emitSSE : null;
  const runId = randomUUID();
  const rows = [];
  const indexByKey = new Map();

  const publish = () => {
    if (!emit) return;
    try {
      emit({ type: "pipeline_plan", steps: rows.map(({ label, status, ms }) => ({ label, status, runId, ...(ms == null ? {} : { ms }) })) });
    } catch { /* the stream may already be closed */ }
  };

  const settle = (key, status, label) => {
    const i = indexByKey.get(key);
    if (i == null) return;
    rows[i] = { ...rows[i], label: label || rows[i].label, status, ms: now() - rows[i].startedAt };
    publish();
  };

  return {
    start(key, label) {
      if (indexByKey.has(key)) return;
      indexByKey.set(key, rows.length);
      rows.push({ label, status: "active", startedAt: now() });
      publish();
    },
    done: (key, label) => settle(key, "done", label),
    /** Finished without a result. Still "done": a failed read is not work left to do. */
    missed: (key, label) => settle(key, "done", label),
    rows: () => rows.map(({ label, status, ms }) => ({ label, status, ms })),
  };
}

/** Run one reader under a checklist row. A throw resolves to `fallback`, never rejects. */
export async function tracked(progress, { key, label, found, missed, fallback = null }, work) {
  progress?.start(key, label);
  try {
    const value = await work();
    progress?.done(key, typeof found === "function" ? found(value) : found);
    return value;
  } catch (err) {
    console.warn(`[research] ${key} failed (non-fatal):`, err?.message || err);
    progress?.missed(key, missed);
    return fallback;
  }
}
