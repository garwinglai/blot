/**
 * Auto mode's chat-model resolver.
 *
 * AUTO LEANS TOWARD QUALITY. A user who leaves Auto on is asking for the best
 * output for the task in front of them, not the cheapest token. So Auto never
 * drops to the cheap tier just because a turn looks easy — the fast tier is
 * reachable only when a HARD capability forces it. Cost breaks ties between
 * models that are equally right for a turn; it never picks the answer.
 *
 * Two stages, and the order is the whole design:
 *
 *   1. HARD FILTER — what CAN serve this turn. A video attachment means Gemini,
 *      full stop: Anthropic and OpenAI take images and PDFs, not video, and a
 *      video part sent to them errors or is silently dropped so the model
 *      describes footage it never saw. A tool-bearing turn needs a model we have
 *      watched drive a multi-step tool loop. Violating one of these BREAKS the
 *      turn; it does not merely make it worse.
 *
 *   2. QUALITY FLOOR — of the survivors, the first that clears the bar this task
 *      demands, in chain order. Chain order already encodes tuning we have paid
 *      for (prompt shape, thinking dialect, tool reliability), so it stays the
 *      preference — the floor is what stops Auto from sliding down it.
 *
 * runBlot computes every signal below before it gets here, so this stays a
 * mechanical mapping. Deliberately NOT an LLM call: choosing a model with a model
 * would add a metered round-trip to every turn to decide something already known.
 */

import { MODELS, CHAINS, QUALITY } from "./modelRegistry";

/**
 * Per-mode routing policy: which preference chain to walk, and the minimum
 * quality rank Auto will accept on it.
 *
 * `converse` sits at HIGH, not BASIC. That is the quality bias in one line: light
 * conversation is the most VISIBLE surface in the product, so Auto answers it
 * with the flagship rather than the cheap tier. Chat is what users judge Blot on.
 */
const POLICY = {
  analyze:  { chain: "analysis", minQuality: QUALITY.TOP },
  plan:     { chain: "chatTurn", minQuality: QUALITY.HIGH },
  converse: { chain: "chatTurn", minQuality: QUALITY.HIGH },
};
const DEFAULT_POLICY = POLICY.converse;

/** Does this model clear every hard requirement the turn imposes? */
function isCapable(key, { needsVideo, needsVision, needsTools }) {
  const c = MODELS[key]?.capabilities;
  if (!c) return false;
  if (needsVideo && !c.video) return false;
  if (needsVision && !c.vision) return false;
  if (needsTools && c.tools !== "strong") return false;
  return true;
}

/**
 * @param {Object} signals
 * @param {"plan"|"analyze"|"converse"|string} signals.mode  effective turn mode
 * @param {boolean} [signals.needsExtendedThinking]
 * @param {boolean} [signals.hasVideo]   turn carries a video part
 * @param {boolean} [signals.hasImages]  turn carries an image part
 * @param {boolean} [signals.needsTools] turn drives a multi-step tool loop
 * @returns {string} a chat model id present in modelRegistry (MODELS)
 */
export function resolveChatModel({
  mode,
  needsExtendedThinking = false,
  hasVideo = false,
  hasImages = false,
  needsTools = false,
} = {}) {
  const needs = { needsVideo: hasVideo, needsVision: hasImages, needsTools };

  // Video overrides the mode's chain entirely — no amount of reasoning quality
  // helps a model that cannot decode the file.
  const policy = hasVideo
    ? { chain: "video", minQuality: QUALITY.BASIC }
    : POLICY[mode] || DEFAULT_POLICY;

  // Extended thinking is a quality signal, so it can only RAISE the floor.
  const minQuality = Math.max(
    policy.minQuality,
    needsExtendedThinking && !hasVideo ? QUALITY.HIGH : 0,
  );

  const chain = CHAINS[policy.chain] || CHAINS.chat;
  const onChain = chain.filter((k) => isCapable(k, needs));
  const pick = onChain.find((k) => MODELS[k].capabilities.quality >= minQuality);
  if (pick) return pick;

  // Nothing on the preferred chain clears the bar (a tool-heavy video turn, say).
  // Widen to the whole registry, best quality first: the quality bias means we
  // would rather overshoot the floor than break the turn.
  const best = (extra = {}) =>
    Object.keys(MODELS)
      .filter((k) => isCapable(k, { ...needs, ...extra }))
      .sort((a, b) => MODELS[b].capabilities.quality - MODELS[a].capabilities.quality)[0];

  // Last resort drops the TOOL requirement before the modality one: a weaker tool
  // loop degrades, while the wrong modality fails outright.
  return best() || onChain[0] || best({ needsTools: false }) || "claude-sonnet";
}
