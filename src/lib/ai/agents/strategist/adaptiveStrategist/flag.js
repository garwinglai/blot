/**
 * Feature flag for the Adaptive Strategist invert (BLOT-GENERIC-STRATEGIST-PLAN.md §0 A1).
 *
 * When OFF (default), every plan path is byte-identical to the deterministic
 * SALES/ecom engine that exists today — the golden SALES net guards this.
 * When ON, plan generation routes through the LLM-strategist invert that works
 * for any business model.
 *
 * Decision A1: flag-gate the invert with the deterministic engine as the
 * fallback; flip on per-objective only once the T1 eval harness is green; delete
 * the legacy engine LAST. One-line revert if anything regresses.
 *
 * Modeled on the existing REEL_GENERATION_ENABLED env pattern (buildImageTools.js).
 */
export function isAdaptiveStrategistEnabled() {
  return process.env.ADAPTIVE_STRATEGIST_ENABLED === "true";
}
