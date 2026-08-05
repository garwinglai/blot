/**
 * Local media classification for competitor ads, so the Research panel can
 * filter what it already has without spending an API call.
 *
 * Classify off the ATTACHED ASSETS, not the ad's `display_format`. A third of a
 * real page comes back as DCO or DPA (dynamic creative / dynamic product ads),
 * which are delivery formats rather than media types — bucketing on them puts
 * plenty of video ads in the static pile.
 *
 * Deliberate limitation: "meme" is not here. Meta exposes MEME as a search
 * filter but never labels it on the ads it returns, so there is no honest way to
 * tell a meme from any other static locally. Meme is a NEW SEARCH (ask Blot),
 * not a view filter.
 */

/** "video" | "static" — normalizeAd only sets creative_video_url for real video. */
export function mediaKindOf(ad) {
  return ad?.creative_video_url ? "video" : "static";
}

/** The panel's filter values. "all" is the default view. */
export const MEDIA_FILTERS = ["all", "video", "static"];

/** Filter a loaded set. Unknown/all filters pass everything through. */
export function filterByMedia(ads, filter) {
  const list = Array.isArray(ads) ? ads : [];
  if (filter !== "video" && filter !== "static") return list;
  return list.filter((ad) => mediaKindOf(ad) === filter);
}

/**
 * Counts for the filter chips, so the user can see whether a filter is worth
 * clicking before they click it.
 * @returns {{ all: number, video: number, static: number }}
 */
export function mediaCounts(ads) {
  const list = Array.isArray(ads) ? ads : [];
  let video = 0;
  for (const ad of list) if (mediaKindOf(ad) === "video") video += 1;
  return { all: list.length, video, static: list.length - video };
}

/** Panel filter → the provider's media_type, for the next page fetch. */
export function mediaFilterToApi(filter) {
  if (filter === "video") return "VIDEO";
  if (filter === "static") return "IMAGE_AND_MEME";
  return "ALL";
}
