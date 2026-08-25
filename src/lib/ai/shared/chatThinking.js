/**
 * Extended thinking for the chat path — the dialect table and the depth dial.
 *
 * ── WHY THIS FILE EXISTS ──
 *
 * Thinking used to be switched off on every chat turn. The gate read
 * `disableThinking = hasTools ? true : ...`, and tools are composed
 * unconditionally (buildSimpleTools runs on every turn), so `hasTools` was always
 * true and the branch that could turn thinking on was unreachable. Blot planned
 * and built entire campaigns — the decisions that commit real ad spend — with no
 * reasoning at all, and `needs_extended_thinking` was classified every turn and
 * thrown away.
 *
 * The gate's stated reason was "extended thinking + tool use + maxSteps causes
 * silent post-tool failures". The likely real cause is the DIALECT, not the
 * combination: see below.
 *
 * ── THE DIALECT IS THE FEATURE ──
 *
 * `thinking: { type: "adaptive" }` auto-enables INTERLEAVED thinking on 4.6-gen
 * models, with no beta header. Interleaving is what lets Claude produce a thinking
 * block AFTER a tool_result. Without it there is exactly one legal place to reason
 * — before the first tool call — which on a build chain means reasoning before
 * consult_budget_assessment or recommend_test_size have answered anything, and
 * then nothing for the remaining 11 steps. A model that wants to think after a
 * tool result and has nowhere to put it is a very plausible source of "silent
 * post-tool failures."
 *
 * So: `adaptive` on both Anthropic chat models. NOT `enabled + budgetTokens` —
 * deprecated on Sonnet 4.6, and `budgetTokens` was REMOVED on Opus 4.8 (it 400s).
 * Do not copy the analyzer's analyzerProviderOptions here: its Sonnet branch is
 * enabled+budgetTokens, which is fine for a single-shot structured call where
 * interleaving is meaningless, and wrong for a tool chain.
 *
 * ── WHY THINKING IS CONSTANT AND ONLY EFFORT MOVES ──
 *
 * Anthropic caches a PREFIX in the order tools → system → messages, and it
 * invalidates cached message blocks when the thinking parameters change. Varying
 * thinking per turn, per mode, or per A/B bucket would therefore throw away the
 * cache at exactly the busiest moments of a conversation (mode flips converse →
 * plan the instant a working draft exists). So `thinking` here is a pure function
 * of the model key and nothing else.
 *
 * `effort` is different: it rides in `output_config`, which is NOT part of the
 * cached prefix, so it can vary per turn. That is the whole trick — depth control
 * without cache churn. The canary is `cache_read_tokens` in credit_ledger: if it
 * ever goes to zero on a turn where only effort changed, this assumption is wrong
 * and effort has to become uniform too.
 */

// Kill switch. Default ON. Matches ANALYZER_THINKING's shape ("0" disables) rather
// than promptCacheFlag's ("false"), because this is a behavior lever, not a perf one.
const CHAT_THINKING = process.env.CHAT_THINKING !== "0";

// The provider's enum in @ai-sdk/anthropic 3.0.38 is low | medium | high | max.
// There is no xhigh here even though the API has one on some models — sending it
// fails the provider's own zod parse before it reaches Anthropic.
const BASE_EFFORT = process.env.CHAT_EFFORT || "high";
const DEEP_EFFORT = process.env.CHAT_EFFORT_DEEP || "max";

// The Anthropic chat models. Everything else keeps its registry providerOptions:
// haiku has no thinking, and gpt-5.2 / o4-mini carry openrouter.reasoning, which
// must survive untouched (it is also where OpenRouter cost accounting lives).
const ANTHROPIC_CHAT_MODELS = new Set(["claude-sonnet", "claude-opus"]);

/**
 * Is this a turn worth spending the deep effort tier on?
 *
 * `mode` alone is not enough. effectiveMode only becomes "plan" once a working
 * draft exists, so the turn that actually calls build_campaign can still be
 * "converse" — the exact turn we most want reasoning on. `needsExtendedThinking`
 * comes from classifyMode and covers it; this is the job that flag was written
 * for and never got.
 */
export function isDeepThinkTurn({ mode, needsExtendedThinking } = {}) {
  return mode === "plan" || mode === "analyze" || Boolean(needsExtendedThinking);
}

/**
 * Build the per-candidate provider-options resolver for one chat turn.
 *
 * Returns `(modelKey) => providerOptions | null`. Per-candidate rather than a
 * static object because the model that serves a turn is not known here: runBlot
 * forces Opus on analyze turns, resolveChatModel picks on auto turns, and the
 * router can fall through to a different provider entirely.
 *
 * @param {{ mode?: string, needsExtendedThinking?: boolean }} turn
 * @returns {(modelKey: string) => object | null}
 */
export function chatThinkingProviderOptions(turn = {}) {
  if (!CHAT_THINKING) return () => null;
  const effort = isDeepThinkTurn(turn) ? DEEP_EFFORT : BASE_EFFORT;
  return (modelKey) =>
    ANTHROPIC_CHAT_MODELS.has(modelKey)
      ? { anthropic: { thinking: { type: "adaptive" }, effort } }
      : null;
}

export const __test__ = { CHAT_THINKING, BASE_EFFORT, DEEP_EFFORT, ANTHROPIC_CHAT_MODELS };
