/**
 * Unified Blot agent — barrel export.
 *
 * runBlot is the single LLM entry point for every chat turn, including
 * campaign-pinned conversations (they run in analyze mode with the strict-analyst
 * discipline block). See BLOT-UNIFIED-AGENT-PLAN.md.
 */

export { runBlot, computeBlotState } from "./runBlot";
