/**
 * When a progress checklist should stop being shown.
 *
 * The emitters can't decide this. `startImageProgress().finish()` marks every
 * row done and leaves the list up, because a tool has no idea whether the turn
 * is over — the model may still have a paragraph to write. So the client owns
 * dismissal, and a finished checklist goes on whichever of these comes first:
 *
 *   Blot starts talking     `pipelineStepsWhileTalking`, on every chunk
 *   a short beat passes     `FINISHED_PIPELINE_DWELL_MS`, armed in onPipelinePlan
 *
 * The second exists because the first can be a long way off: a tool finishing does
 * not mean the turn is nearly over, and the model's think-then-first-token after a
 * tool result is commonly 5-15 seconds of nothing moving.
 *
 * A checklist with an active or pending row is left alone by both. Text streaming
 * while a step is genuinely mid-flight means both things are true at once, and
 * hiding live progress would be the worse error.
 *
 * Pure so it can be tested without a DOM — the project has no renderHook.
 *
 * @param {Array<{status?: string}>} steps
 * @returns {boolean} true when the list has served its purpose
 */
export function isPipelineFinished(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return false;
  return steps.every((s) => s?.status === "done");
}

/**
 * How long a completed checklist stays up before it hands off, when Blot has NOT
 * started talking yet.
 *
 * ⚠️ A tool finishing does not mean the turn is nearly over: the model still has
 * to read the tool result, think, and produce a first token, commonly 5-15
 * seconds on a generating turn, with nothing moving in between.
 *
 * The checkmarks have already done their work — the owner watched each row tick
 * over as it completed — so the finished list only needs a beat to register
 * before it gets out of the way and lets the live thinking indicator (or the
 * caret on a reply already in progress) carry the wait. Long enough to read as
 * "done", short enough that it never becomes the thing being waited on.
 */
export const FINISHED_PIPELINE_DWELL_MS = 900;

/**
 * The next value for pipelineSteps on every text chunk Blot streams.
 *
 * ⚠️ Must run on every chunk, not only the turn's first one. A turn that
 * generates something reads text → tool → text: Blot says "five variations
 * coming now", the tool puts up its checklist, the checklist completes, and the
 * rest of the reply streams underneath it. The checklist does not exist yet at
 * the first chunk, so only a later chunk can catch it finished.
 *
 * Returns the same array reference when nothing should change, so calling it on
 * every chunk is free: React bails out of the re-render.
 */
export function pipelineStepsWhileTalking(steps) {
  return isPipelineFinished(steps) ? [] : steps;
}
