/**
 * Feature flag for the Simplified Chat path (the "bring the LLM back" work).
 *
 * DEFAULT: ON. The simplified path is now the committed default — the unified
 * non-campaign-pinned chat turn runs a single free-thinking LLM loop: ONE
 * system prompt (Blot's voice), ~15 curated tools (math to ground numbers,
 * context to personalize, real work — research/image/Meta — and ONE propose_plan
 * tool), no phase gates, no intake-card sequence, no recommendations card. The
 * LLM drives the conversation; tools keep numbers honest and mutations behind
 * approval.
 *
 * REVERT: set SIMPLE_CHAT_ENABLED="false" to fall back to the legacy pipeline
 * (classifyMode → phase machine → gap classifier → synthetic triggers →
 * deterministic budget cascade → LLM-as-translator). The legacy path is kept as
 * the one-line env revert until the simplified path is fully hardened and the
 * legacy code is removed in a dedicated PR. Set =false in a specific environment
 * (e.g. production) to keep that environment on legacy while the default rolls
 * out elsewhere.
 */
export function isSimpleChatEnabled() {
  return process.env.SIMPLE_CHAT_ENABLED !== "false";
}
