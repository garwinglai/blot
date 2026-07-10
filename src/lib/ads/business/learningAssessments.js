/**
 * Shared vocabulary for product_learnings.blot_assessment — one place so every
 * reader agrees on what's "settled" vs "provisional" and how much to trust it.
 *
 * A learning is written at two moments (see crystallizeLearnings):
 *   - FINAL, once the campaign has ended — "complete" (ran its full flight) or
 *     "complete_early_stop" (stopped short, so the read is partial).
 *   - PROVISIONAL, mid-flight, the first time the analyzer's read is significant
 *     — "in_progress". It's refined on each later analysis and overwritten by the
 *     FINAL row when the campaign ends (upsert per plan).
 *
 * Two consumption rules follow from that:
 *   - Statistical bands (P25/P75 across campaigns) read FINAL only — provisional
 *     data isn't settled and would smear the spread. Use FINAL_ASSESSMENTS.
 *   - Narrative / confidence-weighted reads (the CPA blend, the prior-knowledge
 *     the LLM judges) read provisional too, but discounted by assessmentWeight so
 *     a still-running campaign nudges rather than drives. Use READABLE_ASSESSMENTS.
 */

// A campaign that finished — the read is final.
export const FINAL_ASSESSMENTS = Object.freeze(["complete", "complete_early_stop"]);

// Everything a narrative/weighted reader may surface, provisional included.
export const READABLE_ASSESSMENTS = Object.freeze(["complete", "complete_early_stop", "in_progress"]);

// Mid-flight, not yet locked.
export const isProvisionalAssessment = (a) => a === "in_progress";

/**
 * How much to trust a learning when blending it with others — by how settled it
 * is. complete = full flight; early_stop = partial read; in_progress = still
 * running, lowest weight so it nudges the blend, never drives it. Unknown → 0.
 */
export function assessmentWeight(a) {
  switch (a) {
    case "complete": return 1;
    case "complete_early_stop": return 0.25;
    case "in_progress": return 0.15;
    default: return 0;
  }
}
