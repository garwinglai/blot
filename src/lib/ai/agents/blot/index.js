/**
 * Unified Blot agent — barrel export.
 *
 * runBlot is the single LLM entry point for every chat turn except the
 * campaign-pinned route (which keeps buildCampaignAnalystPrompt + the legacy
 * stream pipeline). See BLOT-UNIFIED-AGENT-PLAN.md.
 */

export { buildBlotPrompt } from "./systemPrompt";
export { buildBlotTools } from "./toolRegistry";
export { runBlot, computeBlotState } from "./runBlot";
export { runPlanStartTrigger } from "./syntheticTriggers/planStart";
