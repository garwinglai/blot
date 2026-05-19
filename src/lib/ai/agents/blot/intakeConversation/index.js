/**
 * Intake conversation — the LLM-driven replacement for hard-coded INTRO_TEXT
 * lookups in syntheticTriggers. See runIntakeTurn.js for architecture.
 *
 * Phase 1: module is built + unit-testable but NOT wired into route handlers.
 * Wiring happens in Phase 2 (planStart) and Phase 3 (surfaceNextCard +
 * buildGatherContinuation).
 */

export { runIntakeTurn } from "./runIntakeTurn";
export { buildIntakeConversationPrompt } from "./systemPrompt";
