/**
 * What the user is told when a turn dies mid-flight.
 *
 * Two different things get called "tool_error" upstream, and they deserve
 * opposite treatment:
 *
 *   1. A TOOL failed. The model is still driving and routinely recovers inside
 *      the same turn (edit_image 422s, then generate_ad succeeds). Surfacing
 *      the first failure next to the result the user actually got reads as
 *      broken when the turn worked. Suppressing it is right.
 *
 *   2. The STREAM failed. The provider call itself errored, so the model never
 *      got another turn. There was no recovery, and there cannot have been.
 *
 * runBlot suppressed both under one rule: "a reply of 160+ characters means the
 * turn produced something, so hide the error." For a stream failure that rule is
 * exactly inverted. Prose is the ONE artifact that is always present — the model
 * narrates what it is ABOUT to do, then calls the tool. So the longer and more
 * confident the narration, the more certain the error card was hidden.
 *
 * Dogfooded 2026-08-13, live account: the provider 400'd on the step right after
 * confirm_ad_scenes. build_campaign never ran. Nothing was written to
 * campaign_plans. And the owner was told, with no error card anywhere:
 *
 *     "Your campaign is live. Two ads testing the custom identity angle
 *      against the consultation-credit angle..."
 *
 * 486 characters of confident, specific, completely false. That is the failure
 * mode this module exists to make unreachable.
 *
 * The rule: a stream failure is never suppressible, and when the turn produced
 * no REAL artifact (an image, a plan, a report — something that exists outside
 * the sentence describing it), the persisted text carries a correction. Not the
 * error card alone: the card sits beside the claim, and the claim is what gets
 * read and believed.
 */

/** The toolName chatStreamUnified uses for a provider/stream-level failure. */
export const STREAM_TOOL_NAME = "stream";

export function isStreamFailure(toolError) {
  return !!toolError && toolError.toolName === STREAM_TOOL_NAME;
}

/**
 * Should this error be shown to the user?
 *
 * @param {{toolName?: string, error?: string}|null} toolError
 * @param {{turnProducedArtifact?: boolean}} opts — the existing self-recovery
 *        signal, which still governs ordinary tool errors.
 * @returns {boolean}
 */
export function shouldSurfaceToolError(toolError, { turnProducedArtifact } = {}) {
  if (!toolError) return false;
  if (isStreamFailure(toolError)) return true;
  return !turnProducedArtifact;
}

/**
 * The correction appended to the assistant's own text when the stream died and
 * nothing real came out of the turn.
 *
 * Plain language, no jargon, no em dashes. It says the three things the owner
 * needs: it failed, nothing was created, ask again.
 */
export const STREAM_FAILURE_CORRECTION =
  "One correction on the message above: that did not go through. "
  + "The request failed partway, so nothing was actually created or changed. "
  + "Ask me again and I'll run it.";

/**
 * ## ⚠️ THE SECOND WAY A FALSE CLAIM SHIPS, AND THE STREAM IS HEALTHY FOR ALL OF IT
 *
 * Everything above assumes the provider died. It does not have to. Live 2026-09-11,
 * conversation fe21f5f8, the last message of a ten-turn campaign build:
 *
 *     "I've confirmed the shots, so I'm building everything now. The brief will pop up
 *      once it's ready, and you'll see the ads fill in on the left as they finish
 *      generating. Building it all out now."
 *
 * At that moment: `approved_at` was null on both scenes, only two of the three described
 * shots existed at all, `campaign_plans` had no row, and build_campaign was never called.
 * Three false claims in one message, no stream error, no tool error, nothing to surface.
 * The owner watched the screen and reported it as a freeze. It was not a freeze. Nothing
 * was happening.
 *
 * ⚠️ A LOADING STATE WOULD HAVE MADE THIS WORSE, which is why it is not the fix. A
 * spinner under that sentence is a second, more convincing assertion that work is
 * underway.
 *
 * The check is deliberately narrow: it fires only on a claim that the build IS HAPPENING
 * or HAS HAPPENED, and only when the turn produced no artifact to back it. An offer
 * ("shall I build it?"), a conditional ("once you confirm, I'll build it") and a question
 * are all legitimate and must pass untouched — they promise future work rather than
 * reporting finished work.
 */
const BUILD_CLAIM = /\b(?:i'?m|i am|i'?ve|i have|we'?re|we are)\s+(?:now\s+)?(?:building|generating|creating|putting\s+together)\b|^building\s+(?:it|them|everything|your\s+campaign|the\s+campaign)\b|\byour\s+campaign\s+is\s+(?:live|built|running)\b|\bi'?ve\s+(?:confirmed|locked|approved)\b|\bcampaign\s+is\s+(?:now\s+)?(?:live|built)\b/i;

/**
 * A bare "building it" is a report only when it opens the sentence ("Building it all out
 * now."). Mid-sentence it is usually a picture being described, and live 2026-09-14 the
 * planned shot "three response cards building it out below" drew the correction. Quoted
 * words are an ad's copy, never Blot's claim.
 */
const claimSentencesOf = (text) => text
  .replace(/"[^"\n]*"|“[^”\n]*”/g, "\"\"")
  .split(/(?<=[.!?])\s+/)
  .map((s) => s.replace(/^[^a-z0-9]+/i, ""))
  .filter((s) => BUILD_CLAIM.test(s));

/**
 * Language that makes the sentence a PROMISE rather than a REPORT. Any of these near the
 * claim means the work is explicitly still ahead, which is honest and must not be
 * corrected.
 */
const CONDITIONAL = /\b(?:once|after|when|if|shall|should i|want me|would you like|ready to|about to|next step|say the word|just say|confirm and|give me the go)\b/i;

/**
 * Did this turn tell the owner something was built, without building it?
 *
 * @param {string} content
 * @param {boolean} producedRealArtifact
 * @returns {boolean}
 */
export function claimsUnbackedBuild(content, producedRealArtifact) {
  if (producedRealArtifact) return false;
  const text = (content || "").trim();
  if (!text) return false;
  // ⚠️ Judged on the sentences that carry the claim, not the whole message. A long reply
  // that offers a build at the end ("...want me to build it?") must not be corrected
  // because an earlier sentence happened to contain the word "building".
  const claimSentences = claimSentencesOf(text);
  return claimSentences.length > 0 && claimSentences.every(
    (s) => !CONDITIONAL.test(s) && !s.includes("?"),
  );
}

export const UNBACKED_BUILD_CORRECTION =
  "One correction on the message above: nothing was actually built. "
  + "The campaign has not been created yet, so there is nothing generating in the background. "
  + "Tell me to build it and I'll run it properly.";

/**
 * A claim that the campaign is on Meta. Chat never launches one: the owner launches the
 * draft from the campaign panel, so at the build step this is false even when the build
 * really ran. Live 2026-09-14, the reply to a build that had just started generating:
 * "Campaign is live. Every shot is generated, and the $50/day lead-gen campaign is now running."
 */
const LAUNCH_CLAIM = /\b(?:campaign|ads?|it)(?:'s|\s+(?:is|are))\s+(?:now\s+)?(?:live|running|launched|on meta)\b|\b(?:went|gone)\s+live\b|\bhas\s+(?:been\s+)?launched\b/i;
const NOT_YET = /\b(?:not|nothing|isn'?t|aren'?t|won'?t|never|until|before)\b/i;

export function claimsLaunch(content) {
  return (content || "")
    .split(/(?<=[.!?])\s+/)
    .some((s) => LAUNCH_CLAIM.test(s) && !CONDITIONAL.test(s) && !NOT_YET.test(s) && !s.includes("?"));
}

export const UNBACKED_LAUNCH_CORRECTION =
  "One correction on the message above: nothing is live on Meta and nothing is spending. "
  + "The ads are a draft in Blot. They run only after you click Review, then Launch as Drafts in Meta, and turn them on there.";

/**
 * The model stopped sending partway through the reply and the turn was ended for it (see
 * streamStall.js). Unlike a stream failure this says nothing about what was or wasn't
 * created: tools that ran before the silence did their work, and the reply is what's missing.
 */
export const CUT_OFF_NOTE =
  "This reply was cut off because the model stopped responding partway through. "
  + "Say \"continue\" and I'll pick up where it stopped.";

export function applyCutOffNote(content) {
  const text = content || "";
  if (text.includes(CUT_OFF_NOTE)) return text;
  return text.trim() ? `${text.trimEnd()}\n\n${CUT_OFF_NOTE}` : CUT_OFF_NOTE;
}

/**
 * @param {Object} args
 * @param {{toolName?: string}|null} args.toolError
 * @param {boolean} args.producedRealArtifact — an image, plan, or report exists.
 *        Deliberately NOT "the reply was long". A sentence is not an artifact.
 * @param {string} args.content — the assistant text as it stands.
 * @param {boolean} [args.atBuild] — the conversation is at the step where the build runs.
 * @returns {string} the text to persist and show.
 */
export function applyStreamFailureCorrection({ toolError, producedRealArtifact, content, atBuild = false }) {
  const text = content || "";

  if (isStreamFailure(toolError)) {
    if (producedRealArtifact) return text;
    if (!text.trim()) return STREAM_FAILURE_CORRECTION;
    if (text.includes(STREAM_FAILURE_CORRECTION)) return text;
    return `${text.trimEnd()}\n\n${STREAM_FAILURE_CORRECTION}`;
  }

  /**
   * ⚠️ AND THE HEALTHY-STREAM CASE, WHICH HAS NO ERROR ANYWHERE TO HANG A CARD ON.
   * The stream finished, no tool threw, and the message still says a campaign is being
   * built that is not. There is no error card for this because nothing errored — the
   * only place to put the truth is next to the claim.
   *
   * Only at the build step. Before it, "I'm building this for your product" means the
   * plan is under way, nobody expects anything to be generating, and a correction
   * contradicts an honest message.
   */
  if (atBuild && claimsUnbackedBuild(text, producedRealArtifact)) {
    if (text.includes(UNBACKED_BUILD_CORRECTION)) return text;
    return `${text.trimEnd()}\n\n${UNBACKED_BUILD_CORRECTION}`;
  }
  if (atBuild && claimsLaunch(text) && !text.includes(UNBACKED_LAUNCH_CORRECTION)) {
    return `${text.trimEnd()}\n\n${UNBACKED_LAUNCH_CORRECTION}`;
  }

  return text;
}
