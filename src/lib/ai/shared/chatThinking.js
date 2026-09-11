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
//
// ⚠️ BASE WAS "high" AND IT WAS THE PRODUCT'S BIGGEST LATENCY COST. Measured over
// 98 real turns from credit_ledger: 1,676 output tokens generated per turn against
// a 220-token visible reply. 87% of everything the model wrote was never shown to
// anyone. Wall clock tracks generation, not prefill — a two-step turn spent 1,515
// hidden tokens and 49s at the median to produce a 193-token question. Base is the
// tier for turns whose whole job is asking one thing, so it is "low".
//
// ⚠️ AND THERE ARE THREE TIERS, NOT TWO, BECAUSE TWO WAS MEASURABLY WRONG. With a
// bare base/deep split, every turn that mattered at all got "max" — the analyzer's
// tier. Live 2026-09-09: five of seven turns in one build landed on deep and the
// median turn went from 29s to 64s, with 3,443 output tokens per turn against a
// baseline of 1,676. The worst single turn spent 5,906 output tokens to produce a
// 219-token question about where to capture leads.
//
// MID exists for the turns that genuinely reason but whose OUTPUT is still one
// paragraph and one question — proposing angles, putting shots up for approval. DEEP
// is for the turn that commits: the build, the live-campaign read, and whatever the
// classifier flags. Reserving "max" for those is the whole point of the middle tier.
const BASE_EFFORT = process.env.CHAT_EFFORT || "low";
const MID_EFFORT = process.env.CHAT_EFFORT_MID || "medium";
const DEEP_EFFORT = process.env.CHAT_EFFORT_DEEP || "max";

/**
 * The tier vocabulary, kept ABSTRACT on purpose. Callers name a tier; only this
 * file maps a tier to a provider effort value. That is what lets campaignBeat say
 * "angles are mid" without knowing or caring what the provider's enum looks like.
 */
export const EFFORT_TIERS = Object.freeze({ BASE: "base", MID: "mid", DEEP: "deep" });

const EFFORT_BY_TIER = {
  [EFFORT_TIERS.BASE]: () => BASE_EFFORT,
  [EFFORT_TIERS.MID]: () => MID_EFFORT,
  [EFFORT_TIERS.DEEP]: () => DEEP_EFFORT,
};

// The Anthropic chat models. Everything else keeps its registry providerOptions:
// haiku has no thinking, and gpt-5.2 / o4-mini carry openrouter.reasoning, which
// must survive untouched (it is also where OpenRouter cost accounting lives).
const ANTHROPIC_CHAT_MODELS = new Set(["claude-sonnet", "claude-opus"]);

/**
 * Which tier this turn earns.
 *
 * ⚠️ `mode === "plan"` USED TO FORCE DEEP AND IT MEANT "always". Mode is a property
 * of the CONVERSATION, not of the turn: once planning starts, every message until
 * launch is "plan", so asking someone their budget and deciding the angle set bought
 * max-effort reasoning alike. That is what made the median planning turn 36s.
 *
 * Three inputs, in precedence order:
 *   - analyze — the live-campaign read is the crown jewel and stays expensive on
 *     purpose (runBlot forces Opus there too).
 *   - needsExtendedThinking — classifyMode's per-message judgment. It is also the
 *     only thing that catches a build turn still classified "converse".
 *   - tier — what the caller's own state says this turn is (see campaignBeat).
 *
 * ⚠️ THE CLASSIFIER IS LOAD-BEARING HERE, so it stays observable: runBlot stamps
 * `effort_tier`, `beat` and `deep_source` onto the chat row's credit_ledger
 * metadata. If the tiers stop matching the decision moments, fix the caller's
 * mapping rather than the effort values.
 *
 * ## ⚠️ THE BEAT IS A CEILING, NOT A FLOOR, AND THIS LINE USED TO GET IT BACKWARDS
 *
 * `needsExtendedThinking` sat ABOVE the caller's `tier` in precedence, so a
 * one-line chat message could force max effort onto a beat the ladder had already
 * priced. Live on 2026-09-10 the owner typed "give me more angles to consider":
 * beat=angles, which BEAT_EFFORT prices at MID, `deep_source="classifier"`,
 * effort_tier=deep — 4,819 output tokens and 111.8 seconds of wall clock to produce
 * 379 tokens of visible reply. Across this account's stamped turns the classifier
 * fires on 2 of 32 and averages 4,328 output tokens against 1,977 for a
 * beat-assigned MID, and duration tracks output tokens at r = 0.78.
 *
 * The classifier still matters — it is the only thing that catches a build turn
 * still labelled "converse" — so it can RAISE a turn the caller left unpriced. What
 * it can no longer do is overrule a caller that already said what this turn is.
 * DEEP is now reserved for the live-campaign read and for a caller that asked for
 * it by name, which is what campaignBeat's own comment always said DEEP was: "the
 * one beat that reasons hard, happens once, and spends money".
 */
export function resolveEffortTier({
  mode,
  needsExtendedThinking,
  tier,
  hasCampaignContext = false,
} = {}) {
  if (tier === EFFORT_TIERS.DEEP) return EFFORT_TIERS.DEEP;
  /**
   * ⚠️ THE READ, NOT THE LABEL, AND THE PARAGRAPH ABOVE ALWAYS SAID SO. "The
   * live-campaign read is the crown jewel" describes a turn with a campaign in
   * front of it. This line read `mode` alone, which is classifyMode's GUESS about
   * one message, so the crown-jewel treatment was bought by a word rather than by
   * a campaign.
   *
   * ⚠️ IT WAS ALSO FIRST, WHICH MADE THE CALLER'S OWN VERDICT UNREACHABLE. runBlot
   * resolves the tier once and forwards it, and the comment at that call site says
   * this function "is idempotent on an explicit tier" — it was not, because a mode
   * check sitting above the tier check re-raised every analyze turn no matter what
   * the caller had decided. An explicit DEEP now wins outright, so the forwarded
   * tier means what it says.
   *
   * Live 2026-09-11: one "yes", answering a question about ad pictures, was read
   * as analyze. No campaign was in scope, so the prompt correctly withheld the
   * analyst discipline and every campaign tool — and this line still bought Opus
   * at max effort. 494,601 input tokens, 30,262 output, $2.08, 488 seconds, and
   * the reply was a question.
   */
  if (mode === "analyze" && hasCampaignContext) return EFFORT_TIERS.DEEP;
  if (tier === EFFORT_TIERS.MID) return EFFORT_TIERS.MID;
  // Unpriced by the caller: the classifier's judgment is the only signal there is.
  if (needsExtendedThinking) return tier ? EFFORT_TIERS.MID : EFFORT_TIERS.DEEP;
  return EFFORT_TIERS.BASE;
}

/**
 * Build the per-candidate provider-options resolver for one chat turn.
 *
 * Returns `(modelKey) => providerOptions | null`. Per-candidate rather than a
 * static object because the model that serves a turn is not known here: runBlot
 * forces Opus on analyze turns, resolveChatModel picks on auto turns, and the
 * router can fall through to a different provider entirely.
 *
 * @param {{ mode?: string, needsExtendedThinking?: boolean, tier?: string,
 *   hasCampaignContext?: boolean }} turn
 * @returns {(modelKey: string) => object | null}
 */
export function chatThinkingProviderOptions(turn = {}) {
  if (!CHAT_THINKING) return () => null;
  const effort = EFFORT_BY_TIER[resolveEffortTier(turn)]();
  return (modelKey) =>
    ANTHROPIC_CHAT_MODELS.has(modelKey)
      ? { anthropic: { thinking: { type: "adaptive" }, effort } }
      : null;
}

export const __test__ = {
  CHAT_THINKING, BASE_EFFORT, MID_EFFORT, DEEP_EFFORT, ANTHROPIC_CHAT_MODELS,
};
