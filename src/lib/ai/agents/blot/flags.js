/**
 * Feature flag for the unified Blot agent cutover.
 *
 * Default OFF — route.js still uses the three-agent path (strategist /
 * analyst / converse). Set BLOT_UNIFIED_AGENT=1 to route turns through
 * runBlot instead, once the live-LLM evals are green.
 *
 * Phase 2 Day 10 wires the fork point. The actual cutover blocks until:
 *   - Phase 1 Day 5 (live-LLM eval iteration) is green
 *   - runBlot's streaming loop is lifted from runStrategist
 *
 * Keep this in its own file so callers don't need to import process.env
 * directly (mockable in tests, swappable for a more sophisticated rollout
 * mechanism later — percentage ramp, user allowlist, etc.).
 */

export function isUnifiedAgentEnabled() {
  if (typeof process === "undefined" || !process.env) return false;
  return process.env.BLOT_UNIFIED_AGENT === "1" || process.env.BLOT_UNIFIED_AGENT === "true";
}

/**
 * Per-user ramp hook. Returns true when this specific user should see the
 * new path. Currently global on/off via env; Phase 3 will extend this to
 * percentage ramps and allowlists without touching the route handler.
 */
export function isUnifiedAgentEnabledForUser(_userId) {
  return isUnifiedAgentEnabled();
}
