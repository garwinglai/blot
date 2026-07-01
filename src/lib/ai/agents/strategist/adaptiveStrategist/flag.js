/**
 * Feature flag for the Adaptive Strategist invert (BLOT-GENERIC-STRATEGIST-PLAN.md §0 A1).
 *
 * ON by default (2026-07-01): the adaptive LLM-strategist invert is the standing
 * plan path, working for any business model. When adaptive DECLINES a turn, plan
 * generation still falls through to the deterministic SALES/ecom engine
 * (see proposeAndEmit.js) — so the legacy engine remains the LIVE fallback and
 * must NOT be deleted until adaptive essentially never declines and the T1 eval
 * harness is green across objectives.
 *
 * Kept as a one-line KILL SWITCH: set ADAPTIVE_STRATEGIST_ENABLED=false to force
 * the deterministic path if a regression shows up. Defaulting to on (instead of
 * requiring the env var) removes the footgun where a fresh or mis-configured
 * environment silently reverts plan generation to the legacy engine.
 */
export function isAdaptiveStrategistEnabled() {
  return process.env.ADAPTIVE_STRATEGIST_ENABLED !== "false";
}
