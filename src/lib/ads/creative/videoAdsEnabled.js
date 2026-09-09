/**
 * The video kill switch for production.
 *
 * Video ads are being built out on a separate branch and are NOT ready to run
 * money through. None of the video code is deleted — the pipeline, the reel
 * tools, the video scene lock and the burned-on text plates all stay exactly
 * where they are. This flag decides one thing: whether Blot may OFFER a video
 * to the user, or build one when nobody asked for a still.
 *
 * It has to be a single switch rather than a rule in each prompt, because there
 * are four independent places a video can enter a campaign — the angle's
 * `recommended_format`, the scene beat's `media_format`, the analysis path's
 * refresh recommendation, and the chat reel tool. A prompt line in three of them
 * is a format that still ships from the fourth.
 *
 * Flip VIDEO_ADS_ENABLED=true (the video branch, or local testing) to get the
 * whole set back at once.
 */
export const VIDEO_ADS_ENABLED = process.env.VIDEO_ADS_ENABLED === "true";

/**
 * The carousel kill switch. Same shape and same reasoning as the video one above,
 * which is why it lives in this file rather than its own: a format needs ONE switch,
 * because a prompt line in three of the four entry points is a format that still
 * ships from the fourth.
 *
 * ⚠️ OFF BECAUSE IT WAS COSTING WHOLE ADS, not because carousels are bad. Live
 * 2026-09-09: Blot agreed a two-ad test where the second angle's format was a
 * carousel, then failed to draft its shot twice and the campaign stalled with one
 * ad approved and nothing built. The terminal showed the real cause — the art
 * director's structured output was rejected twice ("No object generated: response
 * did not match schema") and fell through to a template the caller does not accept.
 * artDirectAd's own header records this failure chain twice already: a hard cap
 * trips, the whole object fails, and the ad is lost with it. A multi-card brief is
 * exactly the kind of thing that writes past the cap.
 *
 * And propose_ad_scenes has no carousel path at all — not one reference to a card
 * or a card index in 1,486 lines. So Blot could OFFER a carousel from the angles
 * beat and then had nothing to draft it with. Offering a format the drafting step
 * cannot produce is worse than not offering it, because the user picks it.
 *
 * Flip CAROUSEL_ADS_ENABLED=true to get it back. Nothing is deleted: the generator
 * (generateCarouselCards.js), the card roles and the per-card scene keys all stay.
 */
export const CAROUSEL_ADS_ENABLED = process.env.CAROUSEL_ADS_ENABLED === "true";

/**
 * The formats an angle may be built in right now.
 *
 * ⚠️ THE ENUM IS THE GATE, not the prompt line beside it. A prompt asking Blot not
 * to pick a format is a suggestion; an enum without it is not.
 */
export const AVAILABLE_AD_FORMATS = [
  "image",
  ...(VIDEO_ADS_ENABLED ? ["video"] : []),
  ...(CAROUSEL_ADS_ENABLED ? ["carousel"] : []),
];

/**
 * Is there any format DECISION to make right now? With video and carousel both off
 * every ad is a single image, so asking the user to pick is asking a question with
 * one answer — the exact "wall of text with a fake choice in it" this product is
 * trying to stop doing.
 */
export const FORMAT_IS_A_CHOICE = AVAILABLE_AD_FORMATS.length > 1;

/**
 * What Blot tells someone who asks for a video or UGC.
 *
 * Said plainly and once: it is a real product boundary, not a failure, and the
 * person asking should get a straight answer plus the thing we CAN do now.
 * Phrased for Blot to say in its own words rather than recite.
 *
 * COMING SOON, not "in beta". A beta is something a person could plausibly be
 * let into, so "it's in beta" invites the obvious next question and makes Blot
 * sound like it is holding out on them. Nobody is running video today.
 */
/**
 * ⚠️ IT GATES MAKING A VIDEO, NOT HAVING ONE. This read "there is no way to make one
 * today" and forbade listing video at all, which is right about generation and wrong
 * about an advertiser who already owns a clip. Owner's steer 2026-08-19: "the user can
 * upload their own videos and run campaigns with that. Blot should be able to see
 * videos and make decisions with that, however Blot's generating video path should be
 * blocked."
 *
 * The two are different products. Generating one is unbuilt. Running a clip the
 * advertiser hands over is a file, a Meta upload and an ad — and telling them it is
 * impossible is a false answer that costs them a format they already have footage for.
 */
export const VIDEO_COMING_SOON_REPLY =
  "Blot cannot MAKE a video or UGC ad yet — that is coming soon and there is no way to "
  + "generate one today. Say so plainly in one short sentence, with no workaround, no date "
  + "and no apology. Never draft, describe or build a video, and never propose one as a "
  + "format to test. But a video the ADVERTISER already has is a different thing: if they "
  + "have their own clip they can share it and Blot will run it as the ad. Read it, judge "
  + "it, and say what you think of it like any other creative they brought. What you cannot "
  + "do is produce the footage.";

/**
 * Force a stored format back to something buildable.
 *
 * Plans drafted before the switch (and any the model produces anyway) can still
 * carry "video". The build must not honour it — a stale plan is exactly how a
 * format nobody can support reaches Meta.
 *
 * @param {string|null|undefined} format
 * @returns {string} a format that is safe to build right now
 */
export function resolveBuildableFormat(format) {
  const f = typeof format === "string" ? format.trim().toLowerCase() : "";
  if (!f) return "image";
  if (f === "video" && !VIDEO_ADS_ENABLED) return "image";
  // Same reason as video: a plan drafted before the switch still carries the old
  // format, and honouring it is how a format nothing can draft reaches the build.
  if (f === "carousel" && !CAROUSEL_ADS_ENABLED) return "image";
  return f;
}
