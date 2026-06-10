/**
 * Feature flag for the Simplified Chat path (the "bring the LLM back" spike).
 *
 * When OFF (default), every chat turn flows through the existing pipeline:
 * classifyMode → phase machine → gap classifier → synthetic triggers →
 * deterministic budget cascade → LLM-as-translator. That path is the proven
 * (if rigid) production behavior.
 *
 * When ON, the unified non-campaign-pinned path swaps to a single free-thinking
 * LLM loop: ONE system prompt (Blot's voice), ~15 curated tools (math to ground
 * numbers, context to personalize, real work — research/image/Meta — and ONE
 * propose_plan tool), no phase gates, no intake-card sequence, no recommendations
 * card. The LLM drives the conversation; tools keep numbers honest and mutations
 * behind approval.
 *
 * Decision (gar/adaptive-strategist): flag-gate the simplified path with the
 * existing pipeline as the fallback, A/B the two, one-line revert if the
 * free-form loop regresses to the old flakiness (card spam, tool-loop stalls).
 * Modeled on the ADAPTIVE_STRATEGIST_ENABLED / REEL_GENERATION_ENABLED pattern.
 */
export function isSimpleChatEnabled() {
  return process.env.SIMPLE_CHAT_ENABLED === "true";
}
