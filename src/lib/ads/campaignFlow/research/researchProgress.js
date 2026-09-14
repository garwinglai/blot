/**
 * The research checklist the owner watches while Blot reads their business.
 *
 * A row is added the moment its work starts, never predicted, so the list only ever
 * names work that is really happening. When the work finishes, the row's label is
 * replaced with what it found ("Found 3 past campaigns worth comparing"). Rows run in
 * parallel, so several can be active at once. Timers on the client are keyed by row
 * index and runId, so rows are only ever appended.
 */
import { randomUUID } from "crypto";

export function createResearchProgress(emitSSE) {
  const emit = typeof emitSSE === "function" ? emitSSE : null;
  const runId = randomUUID();
  const rows = [];
  const indexByKey = new Map();

  const publish = () => {
    if (!emit) return;
    try {
      emit({ type: "pipeline_plan", steps: rows.map(({ label, status }) => ({ label, status, runId })) });
    } catch { /* the stream may already be closed */ }
  };

  const settle = (key, status, label) => {
    const i = indexByKey.get(key);
    if (i == null) return;
    rows[i] = { label: label || rows[i].label, status };
    publish();
  };

  return {
    start(key, label) {
      if (indexByKey.has(key)) return;
      indexByKey.set(key, rows.length);
      rows.push({ label, status: "active" });
      publish();
    },
    done: (key, label) => settle(key, "done", label),
    /** Finished without a result. Still "done": a failed read is not work left to do. */
    missed: (key, label) => settle(key, "done", label),
    rows: () => rows.map((r) => ({ ...r })),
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
