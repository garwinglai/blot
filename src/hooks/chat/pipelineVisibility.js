/**
 * When a progress checklist should stop being shown.
 *
 * The emitters can't decide this. `startImageProgress().finish()` marks every
 * row done and leaves the list up, because a tool has no idea whether the turn
 * is over — the model may still have a paragraph to write. So the client owns
 * dismissal, and a FINISHED checklist goes on whichever of these comes first:
 *
 *   Blot starts talking     `pipelineStepsWhileTalking`, on every chunk
 *   a short beat passes     `FINISHED_PIPELINE_DWELL_MS`, armed in onPipelinePlan
 *
 * The second exists because the first can be a long way off: a tool finishing does
 * not mean the turn is nearly over, and the model's think-then-first-token after a
 * tool result is commonly 5-15 seconds of nothing moving.
 *
 * Before either, `onDone` was the only thing that cleared the list, which fires
 * after the entire reply has streamed. A completed checklist therefore sat
 * underneath Blot's answer for the whole response, reading as "still working"
 * directly next to the finished result.
 *
 * A checklist with an active or pending row is left ALONE by both. Text streaming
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
 * ⚠️ THE GAP THIS CLOSES. A tool finishing does not mean the turn is nearly over: the
 * model still has to read the tool result, think, and produce a first token, which on
 * a generating turn is commonly 5-15 seconds. Dismissal was tied ONLY to that first
 * token, so the whole wait was spent staring at a list of ticked checkboxes under a
 * header still claiming to be designing an ad. Nothing moved. Reported as a freeze,
 * and it read as one.
 *
 * The checkmarks have already done their work — the owner watched each row tick over
 * as it completed — so the finished list only needs a beat to register before it gets
 * out of the way and lets the live thinking indicator (or the caret on a reply already
 * in progress) carry the wait. Long enough to read as "done", short enough that it
 * never becomes the thing being waited on.
 */
export const FINISHED_PIPELINE_DWELL_MS = 900;

/**
 * The next value for pipelineSteps on EVERY text chunk Blot streams.
 *
 * ⚠️ IT USED TO RUN ONLY ON THE TURN'S FIRST CHUNK, and that is almost never when
 * the checklist finishes. A turn that generates something reads text → tool → text:
 * Blot says "five variations coming now", the tool puts up its checklist, the
 * checklist completes, and the rest of the reply streams underneath it. The first
 * chunk had already been spent on the sentence BEFORE the checklist existed, so the
 * one dismissal a turn got was a no-op on an empty list and a finished checklist sat
 * spinning-done next to the answer until onDone. Every path that generates was
 * affected — image, video and the plan build, which had its own server-side clear on
 * plan_document precisely because of this.
 *
 * Returns the SAME array reference when nothing should change, so calling it on every
 * chunk is free: React bails out of the re-render.
 */
export function pipelineStepsWhileTalking(steps) {
  return isPipelineFinished(steps) ? [] : steps;
}
