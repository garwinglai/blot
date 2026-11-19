/**
 * Which ad formats Blot may build, and what it says about video.
 *
 * ⚠️ VIDEO IS COMING SOON, AND THE CODE THAT MADE IT IS GONE (owner call 2026-10-05). The reel
 * tool, the product-motion build, the text plates and the video model picker were deleted: a
 * video comes back built fresh on the image model. Running a clip the owner
 * already has is unchanged: it binds by its file type, goes to Meta as a video and is analysed.
 */

/**
 * ⚠️ BLOT DRAWS NO CAROUSEL (owner call 2026-11-19). Its cards were laid out as HTML, and that route
 * went when every ad moved to the image model. An owner can still build a carousel from their own
 * images in the editor, and it runs; Blot draws single-image ads.
 */
export const CAROUSEL_CARDS_REPLY = "Blot does not draw carousel cards: it makes single-image ads. "
  + "Say so plainly in one short sentence. They can add their own images as the cards on the Ads page, "
  + "or switch the ad's Format to a single image and have Blot draw that.";

/**
 * The formats an angle may be built in right now.
 *
 * ⚠️ The enum is the gate, not the prompt line beside it. A prompt asking Blot not
 * to pick a format is a suggestion; an enum without it is not.
 */
export const AVAILABLE_AD_FORMATS = ["image"];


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
 * ⚠️ Gates MAKING a video, not HAVING one. Generating a clip is unbuilt. Running a
 * clip the advertiser already has is a file, a Meta upload and an ad — telling them
 * it's impossible would be a false answer that costs them a format they already
 * have footage for.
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
  // Blot makes no video, and a plan can still carry "video" from before.
  if (f === "video") return "image";
  // Nor a carousel: a plan drafted when Blot wrote them can still carry the format.
  if (f === "carousel") return "image";
  return f;
}
