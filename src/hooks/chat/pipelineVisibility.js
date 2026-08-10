/**
 * When a progress checklist should stop being shown.
 *
 * The emitters can't decide this. `startImageProgress().finish()` marks every
 * row done and leaves the list up, because a tool has no idea whether the turn
 * is over — the model may still have a paragraph to write. So the client owns
 * dismissal, and the rule is: a FINISHED checklist disappears the moment Blot
 * starts talking.
 *
 * Before this, `onDone` was the only thing that cleared the list, which fires
 * after the entire reply has streamed. A completed checklist therefore sat
 * underneath Blot's answer for the whole response, reading as "still working"
 * directly next to the finished result.
 *
 * A checklist with an active or pending row is left ALONE. Text streaming while
 * a step is genuinely mid-flight means both things are true at once, and hiding
 * live progress would be the worse error.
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
 * The next value for pipelineSteps once Blot's first text chunk lands.
 * Returns the SAME array reference when nothing should change, so a setState
 * with this cannot cause a pointless re-render.
 */
export function pipelineStepsAfterFirstChunk(steps) {
  return isPipelineFinished(steps) ? [] : steps;
}
