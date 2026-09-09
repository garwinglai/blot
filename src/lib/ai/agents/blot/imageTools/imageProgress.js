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
 * For a run of several generations in ONE turn, use `claimBatchRow` instead —
 * per-generation checklists overwrite each other in the single slot the client
 * renders. See its note.
 *
 * Guarded: non-chat callers (background jobs, the build route) pass a context
 * with no emitSSE and every call here is a no-op.
 */

import { randomUUID } from "crypto";

/**
 * ⚠️ "SAVING YOUR IMAGE" IS GONE, AND IT WAS A LIE TWICE OVER — 2026-09-09.
 *
 * Every image tool closed its checklist with a row reading "Saving your image".
 * Nothing was being saved. `emitGeneratedImage` copies the model's EXPIRING url
 * into conversation-scoped storage and says so in its own comment: "NOTHING is
 * written to the assets library here" — a generated image is a proposal until the
 * owner clicks Save to library on the card. So the row promised an action the
 * product deliberately withholds, and the owner who read it had every reason to
 * think their library was filling up.
 *
 * It was also not worth a row. It runs in about a second, against a 20-90s
 * generation, and a step nobody can act on that finishes before they read it is
 * noise. Removed rather than reworded.
 *
 * What replaced it is a row that is real: CHECK_STEP. Every ad is inspected after
 * it renders, and a broken one is drawn again — 3-15s of genuine work that used to
 * happen in total silence under a completed checklist. See renderCreativeChecked.
 */
export const CHECK_STEP = "Checking it over";
export const REDRAW_STEP = "Drawing it again";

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
 * @returns {{advance: Function, next: Function, append: Function, finish: Function, clear: Function}}
 */
export function startImageProgress(context, labels) {
  const emitSSE = typeof context?.emitSSE === "function" ? context.emitSSE : null;
  // Identifies THIS generation so the client's seconds counter restarts when a
  // turn runs two tools back to back (generate an ad, then upscale it).
  // Without it the second checklist inherits the first's start time and counts
  // from the wrong zero.
  const runId = randomUUID();
  // Mutable, because the last row of a checked render only exists once the
  // inspection has found something. See `append`.
  const rows = [...labels];
  let active = 0;

  const emit = () => {
    if (!emitSSE) return;
    emitSSE({
      type: "pipeline_plan",
      steps: rows.map((label, i) => ({
        label,
        runId,
        status: i < active ? "done" : i === active ? "active" : "pending",
      })),
    });
  };

  emit();
  return {
    // Move to step `idx`, marking everything before it done.
    advance: (idx) => { active = idx; emit(); },
    // Move to the next step. Saves every caller tracking an index it doesn't own,
    // which matters now that a checklist is driven from more than one layer.
    next: () => { active += 1; emit(); },
    /**
     * Add a step that could NOT be predicted when the list went up, and return its
     * index. A reroll only exists once the defect screen has found a defect, so
     * predicting the row would put up a step for work that usually never happens.
     *
     * Same rule the plan build already follows for its "Checking your landing page"
     * row: append at the moment the work really begins, never on a guess.
     */
    append: (label) => { rows.push(label); emit(); return rows.length - 1; },
    // All steps done. The completed checklist stays up until Blot starts talking
    // (the client owns dismissal — see hooks/chat/pipelineVisibility).
    finish: () => { active = rows.length; emit(); },
    // Generation failed. Drop the checklist so a half-spun row isn't sitting
    // next to Blot explaining what went wrong.
    clear: () => clearImageProgress(context),
  };
}

/**
 * ONE checklist for a BATCH of generations, one row per ad.
 *
 * ⚠️ THE PROBLEM THIS SOLVES IS N LISTS IN ONE SLOT. "Generate all five" is five
 * separate `generate_ad` calls, and the model fires them in the same step — so five
 * two-row checklists raced to overwrite the same `pipeline_plan`. The user watched
 * "Designing your ad image" restart from zero over and over with no way to tell how
 * many were left, or that more than one was even running.
 *
 * The rows live on the TURN'S TOOL CONTEXT, which every tool in the turn shares, so
 * each call writes into the same list rather than replacing it. Several rows may be
 * active at once and that renders correctly — useStepTimings keeps a clock per row,
 * and PipelineProgress spins every active one.
 *
 * @param {Object} context — tool ctx; `emitSSE` is read, and the rows are parked on it
 * @param {number} total — how many ads this batch makes. Below 2 there is no batch,
 *        and the caller keeps its own two-row checklist.
 * @returns {{start: () => void, done: () => void, fail: () => void}|null}
 */
export function claimBatchRow(context, total) {
  const n = Number(total);
  if (!context || !Number.isInteger(n) || n < 2) return null;

  // A second batch in the same turn ("now five more") starts a fresh list rather
  // than spilling into rows the first batch already filled. A new runId restarts
  // the client's clocks with it.
  const state = context.__imageBatch;
  const batch = state && state.claimed < state.rows.length
    ? state
    : (context.__imageBatch = {
        runId: randomUUID(),
        claimed: 0,
        rows: Array.from({ length: n }, (_, i) => ({
          label: `Designing ad ${i + 1} of ${n}`,
          status: "pending",
        })),
      });

  const row = batch.rows[batch.claimed];
  batch.claimed += 1;

  const emit = () => {
    if (typeof context.emitSSE !== "function") return;
    context.emitSSE({
      type: "pipeline_plan",
      steps: batch.rows.map((r) => ({ label: r.label, runId: batch.runId, status: r.status })),
    });
  };

  return {
    start: () => { row.status = "active"; emit(); },
    done: () => { row.status = "done"; emit(); },
    /**
     * ⚠️ ONE AD'S FAILURE IS NOT THE BATCH'S — and the row has to say so. Marking it
     * done would put a check beside an ad that never rendered, and clearing the whole
     * list would erase the four that did. The row keeps its number and says what
     * happened, which is also what Blot is about to say in prose.
     */
    fail: () => { row.status = "done"; row.label = `${row.label} — didn't render`; emit(); },
  };
}
