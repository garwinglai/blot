/**
 * Feature flag for the lean campaign-generation prompt (BLOT-PROMPT-DIET.md).
 *
 * ON swaps the ~17k-token imperative prompt for the ~10k-token lean rebuild —
 * same load-bearing judgment, decision-tree prose cut, one silence-default in
 * place of scattered narration rules. It gates the whole prompt diet: the
 * planning, creative-phase, funnel-estimator, and visual-concept lean variants.
 *
 * DEFAULT ON (2026-07-02) — dogfood-validated ("works beautifully"). This is a
 * one-line kill switch mirroring ADAPTIVE_STRATEGIST_ENABLED: set
 * LEAN_PROMPT_ENABLED="false" to force the full legacy prompts, which stay as
 * the fallback until they're deleted.
 */
export function isLeanPromptEnabled() {
  return process.env.LEAN_PROMPT_ENABLED !== "false";
}
