/**
 * Unified Blot agent — barrel export.
 *
 * The unified agent is scaffold-only until the eval harness (Phase 1 Day 4)
 * is green. Route handler keeps using the three-agent path until the
 * BLOT_UNIFIED_AGENT env flag flips.
 */

export { buildBlotPrompt } from "./systemPrompt";
export { buildBlotTools } from "./toolRegistry";
export { runBlot, computeBlotState } from "./runBlot";
export { isUnifiedAgentEnabled, isUnifiedAgentEnabledForUser } from "./flags";
export { runPlanStartTrigger } from "./syntheticTriggers/planStart";
