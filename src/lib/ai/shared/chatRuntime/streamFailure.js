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
 * @param {Object} args
 * @param {{toolName?: string}|null} args.toolError
 * @param {boolean} args.producedRealArtifact — an image, plan, or report exists.
 *        Deliberately NOT "the reply was long". A sentence is not an artifact.
 * @param {string} args.content — the assistant text as it stands.
 * @returns {string} the text to persist and show.
 */
export function applyStreamFailureCorrection({ toolError, producedRealArtifact, content }) {
  const text = content || "";
  if (!isStreamFailure(toolError)) return text;
  if (producedRealArtifact) return text;
  if (!text.trim()) return STREAM_FAILURE_CORRECTION;
  if (text.includes(STREAM_FAILURE_CORRECTION)) return text;
  return `${text.trimEnd()}\n\n${STREAM_FAILURE_CORRECTION}`;
}
