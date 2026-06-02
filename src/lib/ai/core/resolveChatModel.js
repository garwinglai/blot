/**
 * Deterministic chat-model router for Auto mode.
 *
 * The composer sends model="auto" when the user has Auto on for the chat model;
 * runBlot resolves it here from signals it ALREADY computes for the turn — no AI,
 * no separate classifier (the LLM choosing the tool + the mode classifier are the
 * intelligence; this is a mechanical mapping).
 *
 * Routing:
 *   - plan / analyze, or a turn that needs extended thinking → flagship reasoning
 *     + reliable tool-calling (Claude Sonnet).
 *   - everything else (light converse) → the fast/cheap tier (Gemini Flash).
 *
 * Deliberately does NOT key off "hasTools": the image tools are always registered,
 * so that flag is true on every turn and would pin everything to the flagship.
 *
 * @param {Object} signals
 * @param {"plan"|"analyze"|"converse"|string} signals.mode  effective turn mode
 * @param {boolean} [signals.needsExtendedThinking]
 * @returns {string} a chat model id present in modelRegistry (MODELS)
 */
export function resolveChatModel({ mode, needsExtendedThinking = false } = {}) {
  if (mode === "plan" || mode === "analyze") return "claude-sonnet";
  if (needsExtendedThinking) return "claude-sonnet";
  return "gemini-2.5-flash";
}
