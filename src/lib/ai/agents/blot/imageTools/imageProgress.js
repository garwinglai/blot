/**
 * Live progress for the chat image/video tools.
 *
 * A generation is ONE opaque tool step that runs 20-90s of real work (the Fal
 * call alone, then the persist). Without progress the user watches a single
 * frozen phrase and can't tell a slow model from a hung turn. This emits the
 * same `pipeline_plan` SSE the plan build uses, so the client renders the
 * identical checklist (PipelineProgress: spinner on the active row, check on
 * done rows, live seconds counter) — one progress language across the app.
 *
 * Start it right before the slow call, not at the top of the tool: a bail
 * (missing image, clarification needed) should never flash a checklist.
 *
 * Guarded: non-chat callers (background jobs, the build route) pass a context
 * with no emitSSE and every call here is a no-op.
 */

import { randomUUID } from "crypto";

// Second step for every tool that lands the result in the user's library.
export const SAVE_TO_LIBRARY_STEP = "Saving it to your library";
// Second step for the tools that only persist the file for this conversation.
export const SAVE_IMAGE_STEP = "Saving your image";

/**
 * Drop any checklist on the client. For a tool's catch block, which has no
 * handle on the run that was in flight (it may not have started one at all).
 */
export function clearImageProgress(context) {
  if (typeof context?.emitSSE === "function") {
    context.emitSSE({ type: "pipeline_plan", steps: [] });
  }
}

/**
 * @param {Object} context — tool ctx; only `emitSSE` is read
 * @param {string[]} labels — one per step, in order
 * @returns {{advance: (idx: number) => void, finish: () => void, clear: () => void}}
 */
export function startImageProgress(context, labels) {
  const emitSSE = typeof context?.emitSSE === "function" ? context.emitSSE : null;
  // Identifies THIS generation so the client's seconds counter restarts when a
  // turn runs two tools back to back (generate an ad, then upscale it).
  // Without it the second checklist inherits the first's start time and counts
  // from the wrong zero.
  const runId = randomUUID();

  const emit = (activeIdx) => {
    if (!emitSSE) return;
    emitSSE({
      type: "pipeline_plan",
      steps: labels.map((label, i) => ({
        label,
        runId,
        status: i < activeIdx ? "done" : i === activeIdx ? "active" : "pending",
      })),
    });
  };

  emit(0);
  return {
    // Move to step `idx`, marking everything before it done.
    advance: (idx) => emit(idx),
    // All steps done. The completed checklist stays up until the turn ends.
    finish: () => emit(labels.length),
    // Generation failed. Drop the checklist so a half-spun row isn't sitting
    // next to Blot explaining what went wrong.
    clear: () => clearImageProgress(context),
  };
}
