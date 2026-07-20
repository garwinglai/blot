/**
 * Deterministic chat-model router for Auto mode.
 *
 * The composer sends model="auto" when the user has Auto on for the chat model;
 * runBlot resolves it here from signals it ALREADY computes for the turn — no AI,
 * no separate classifier (the LLM choosing the tool + the mode classifier are the
 * intelligence; this is a mechanical mapping).
 *
 * Routing:
 *   - analyze (campaign-pinned follow-ups + "how's my campaign" turns) → the strongest
 *     reasoning model (Claude Opus 4.8), so the chat shares the analyzer's brain and the
 *     report + the conversation feel like one analyst. Thinking is disabled on these turns
 *     anyway (tool-bearing turns disable it in chatStreamUnified), keeping replies snappy.
 *   - plan, or a turn that needs extended thinking → flagship reasoning + reliable
 *     tool-calling (Claude Sonnet).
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
  if (mode === "analyze") return "claude-opus";
  if (mode === "plan" || needsExtendedThinking) return "claude-sonnet";
  return "gemini-3.1-flash-lite";
}
