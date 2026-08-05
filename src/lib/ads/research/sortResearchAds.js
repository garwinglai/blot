/**
 * View-only ordering for the Research panel. Free — reorders ads already loaded,
 * never fetches.
 *
 * "relevance" is the load order, which is the provider's relevance ranking after
 * rankCompetitorAds tidies it. It is the default because it is the only ordering
 * that reflects what the user actually searched for.
 *
 * The two date orders answer genuinely different questions:
 *   newest  — what is being launched right now (trends, seasonal angles)
 *   longest — what has survived the auction longest (the closest thing the Ad
 *             Library gives us to "this is working", though it is not proof)
 *
 * Neither is a performance ranking. Meta exposes no spend, impressions, or CTR
 * for commercial ads, so there is nothing here to sort by results.
 */

export const SORT_OPTIONS = [
  { value: "relevance", label: "Closest match" },
  { value: "newest", label: "Newest first" },
  { value: "longest", label: "Longest running" },
];

const startedAt = (ad) => {
  const t = ad?.ad_delivery_start_time ? new Date(ad.ad_delivery_start_time).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

/**
 * @param {Object[]} ads — already filtered
 * @param {"relevance"|"newest"|"longest"} sortBy
 * @returns {Object[]} a new array; the input is never mutated
 */
export function sortResearchAds(ads, sortBy) {
  const list = Array.isArray(ads) ? [...ads] : [];
  if (sortBy !== "newest" && sortBy !== "longest") return list;

  // Ads with no start date can't be ordered by date. Park them at the end in
  // their existing relevance order rather than letting them win either extreme.
  const dated = [];
  const undated = [];
  for (const ad of list) (startedAt(ad) === null ? undated : dated).push(ad);

  dated.sort((a, b) => (sortBy === "newest"
    ? startedAt(b) - startedAt(a)
    : startedAt(a) - startedAt(b)));

  return [...dated, ...undated];
}
