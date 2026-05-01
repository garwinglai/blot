/**
 * v5 Phase F — Per-site canned fallback text (master §16).
 *
 * Used when an LLM site fails validation twice. Master §16: "fallback:
 * on_validation_fail: 'retry_once_then_use_canned_text'". The canned
 * text is intentionally honest — Blot tells the user the LLM judgment
 * wasn't reliable rather than fabricating one.
 *
 * No numbers, no thresholds, no fix-lever recommendations beyond what
 * the deterministic branch already surfaced. Every site returns the
 * same shape its happy-path returns so call sites don't need to branch
 * on synthetic-vs-real output.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §16 | confidence: HIGH.
 */

export const FALLBACKS = Object.freeze({
  conflict_option_text: {
    pro: "This option may help based on the observed signal.",
    con: "It also resets some of Meta's optimization progress.",
    expected_outcome_if_taken: "Outcome depends on the underlying constraint.",
  },

  hook_failure: {
    root_cause_summary: "The hook isn't holding viewers based on the observed hook rate. The deterministic recommendation is the safe path.",
    hook_variants: [],
  },

  click_failure: {
    root_cause_summary: "Click-through is below the expected band based on the observed metric. Folklore-grade signal — treat as a hint, not a verdict.",
    body_critique: null,
  },

  lp_message_match: {
    summary: "Couldn't reliably judge LP/creative message-match. The deterministic LP fix levers still apply based on the observed funnel.",
    matched_elements: [],
    mismatched_elements: [],
  },

  pdp_checkout: {
    summary: "Couldn't reliably analyze the PDP/checkout page based on the observed funnel. Fix levers from the deterministic branch still apply.",
    issues_detected: [],
  },

  holistic_cluster: {
    summary: "Multiple stages firing — handle the most-upstream finding first based on the funnel order.",
    prioritized_actions: [],
  },
});

export function fallbackFor(site) {
  return FALLBACKS[site] || null;
}
