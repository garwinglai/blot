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
 * The formats an angle may be built in right now.
 *
 * Carousel is unaffected — it is a still-image format and ships today.
 */
export const AVAILABLE_AD_FORMATS = VIDEO_ADS_ENABLED
  ? ["image", "video", "carousel"]
  : ["image", "carousel"];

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
  return f;
}
