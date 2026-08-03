/**
 * Expected creative-generation time per media type, so the loading state can
 * tell the user what to expect instead of an open-ended spinner.
 *
 * Ranges reflect the real Fal floor, not a guess:
 *   - static image  = one nano-banana image pass (~1 min)
 *   - carousel      = its cards generated concurrently, ~1× an image (~1-2 min)
 *   - video         = a still image THEN an image-to-video pass (~2-4 min)
 * Boxes generate concurrently, so the SLOWEST media type present sets the
 * overall wait. Honest estimates, not SLAs.
 */

export const CREATIVE_GEN_ESTIMATES = {
  image: { label: "Static image", one: "static image", many: "static images", range: "about a minute", short: "~1 min" },
  carousel: { label: "Carousel", one: "carousel", many: "carousels", range: "1 to 2 minutes", short: "1-2 min" },
  video: { label: "Video", one: "video", many: "videos", range: "2 to 4 minutes", short: "2-4 min" },
};

// Slowest-first, so the overall estimate picks the type that gates completion.
const SLOWEST_FIRST = ["video", "carousel", "image"];

/** A creative's intended media type before it finishes generating. */
export function creativeMediaType(creative) {
  const format = creative?.angle?.recommended_format || creative?.media_type;
  if (format === "video") return "video";
  if (format === "carousel") return "carousel";
  return "image";
}

/**
 * Summarize a cohort's media mix + expected generation time.
 * @param {Array} creatives - cohort draft creatives (each with angle.recommended_format)
 * @returns {{ breakdown: Array<{type,label,count,range}>, overallRange: string }}
 */
export function summarizeCreativeGen(creatives) {
  const counts = { image: 0, carousel: 0, video: 0 };
  for (const c of creatives || []) counts[creativeMediaType(c)] += 1;
  const total = counts.image + counts.carousel + counts.video;
  if (!total) return { breakdown: [], overallRange: CREATIVE_GEN_ESTIMATES.image.range };

  const breakdown = ["image", "carousel", "video"]
    .filter((t) => counts[t] > 0)
    .map((t) => ({
      type: t,
      label: CREATIVE_GEN_ESTIMATES[t].label,
      count: counts[t],
      range: CREATIVE_GEN_ESTIMATES[t].range,
    }));

  const slowest = SLOWEST_FIRST.find((t) => counts[t] > 0);
  return { breakdown, overallRange: CREATIVE_GEN_ESTIMATES[slowest].range };
}

/**
 * Plain-English media mix for a cohort, e.g. "2 static images and 1 video".
 * Fastest type first so the reason the wait is long lands last, next to the
 * time estimate. Returns "" when there's nothing to describe.
 */
export function describeCreativeMix(creatives) {
  const { breakdown } = summarizeCreativeGen(creatives);
  const parts = breakdown.map(({ type, count }) => {
    const est = CREATIVE_GEN_ESTIMATES[type];
    return `${count} ${count === 1 ? est.one : est.many}`;
  });
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}
