/**
 * View filters over ads the panel has already paid for: what format the creative
 * is, and how long it has been running. Both are free — they narrow a loaded set
 * and never hit the network.
 *
 * ⚠️ CLASSIFY OFF THE ATTACHED ASSETS, NEVER `display_format`. A third of a real
 * page comes back as DCO or DPA (dynamic creative / dynamic product ads), which
 * are DELIVERY formats rather than media types — bucketing on them puts plenty of
 * video ads in the static pile. `media_type` is set at normalize time from the
 * assets themselves (videos[] → video, cards.length > 1 → carousel), which is why
 * it is trusted here and display_format is not read at all.
 *
 * ⚠️ THERE IS NO MEME FILTER AND THERE CANNOT BE ONE. Meta filters on memes in
 * search but never labels them on the ads it returns, so no local signal
 * separates a meme from any other static. A meme is a new search, not a view.
 */

/**
 * "image" | "video" | "carousel".
 *
 * ⚠️ THE FALLBACK IS FOR ADS PERSISTED BEFORE `media_type` EXISTED. A restored
 * conversation can hold rows older than that field, and reading it blindly files
 * every one of them under "image" — including the videos, which is the one
 * mistake this whole module exists to avoid. An old row can never report
 * carousel, and that is honest: nothing in it says how many cards it had.
 */
export function formatOf(ad) {
  const declared = ad?.media_type;
  if (declared === "image" || declared === "video" || declared === "carousel") return declared;
  return ad?.creative_video_url ? "video" : "image";
}

/** Panel filter values. "all" is the default view. */
export const FORMAT_FILTERS = ["all", "image", "video", "carousel"];

/**
 * How long an ad has been running, in days, or null when Meta gave no start
 * date. Undated ads are dropped by a runtime filter rather than passed: "under
 * 30 days" is a claim, and an ad with no start date cannot support it.
 */
export function daysRunning(ad) {
  const t = ad?.ad_delivery_start_time ? new Date(ad.ad_delivery_start_time).getTime() : NaN;
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}

/** Runtime filter values — a ceiling in days, or "any". */
export const RUNTIME_FILTERS = ["any", "30", "60", "90"];

/**
 * Narrow a loaded set. Unknown values pass everything through, so a stale filter
 * can never silently empty the grid.
 */
export function filterAds(ads, { format = "all", maxDays = "any" } = {}) {
  let list = Array.isArray(ads) ? ads : [];
  if (FORMAT_FILTERS.includes(format) && format !== "all") {
    list = list.filter((ad) => formatOf(ad) === format);
  }
  const ceiling = Number(maxDays);
  if (Number.isFinite(ceiling) && ceiling > 0) {
    list = list.filter((ad) => {
      const days = daysRunning(ad);
      return days !== null && days < ceiling;
    });
  }
  return list;
}

/** Counts per format, so a filter shows its size before it is clicked. */
export function formatCounts(ads) {
  const list = Array.isArray(ads) ? ads : [];
  const counts = { all: list.length, image: 0, video: 0, carousel: 0 };
  for (const ad of list) counts[formatOf(ad)] += 1;
  return counts;
}

/**
 * Panel format → the provider's media_type, for the next page fetch.
 *
 * ⚠️ CAROUSEL MAPS TO "ALL", BECAUSE META HAS NO CAROUSEL BUCKET. Its media_type
 * filter offers ALL / VIDEO / MEME / IMAGE_AND_MEME and nothing else, so carousel
 * is a thing we can RECOGNISE but not a thing we can ASK FOR — "Load more" under
 * it pages the unfiltered search and keeps whatever carousels come back. The
 * button says "Load more" rather than "Load more carousels" for exactly that
 * reason: promising the format would be a promise Meta cannot keep.
 */
export function formatToApiMedia(format) {
  if (format === "video") return "VIDEO";
  if (format === "image") return "IMAGE_AND_MEME";
  return "ALL";
}
