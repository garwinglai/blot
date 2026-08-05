/**
 * Ordering policy for competitor ads, shared by the chat tool
 * (research_competitor_ads) and the "find more" API route so both order a page
 * the same way.
 *
 * PROVIDER ORDER LEADS. Whatever order the Ad Library returns is the closest
 * thing we have to a relevance ranking, so we preserve it and make only two
 * narrow corrections:
 *
 *   1. Collapse near-duplicates. One advertiser often runs the same creative
 *      many times over — a real "puppy pads" page was 28 ads but only 17 distinct
 *      creatives, one of them repeated seven times. We keep the best-ranked copy
 *      and carry a variation count on it.
 *   2. Break up brand runs. Even after collapsing, one brand can hold the whole
 *      top of the page. We defer a brand's next ad past one from someone else,
 *      which changes the order as little as possible.
 *
 * What we deliberately DON'T do: sort by how long an ad has run. That was the
 * old policy and it was actively harmful — it handed the top slot to whatever
 * had run longest regardless of topic (a six-year-old generic pet-supply ad won
 * slot #1 for "puppy pads"). Longevity is a great thing to SHOW on a card and to
 * let the user sort by on demand (sortResearchAds), but it is not a relevance
 * signal and must never be the default order.
 */

/** Same advertiser + same words = the same ad, however many times it appears. */
function dupeKey(ad) {
  const brand = ad.page_id || ad.page_name || "unknown";
  const copy = `${ad.ad_creative_link_titles?.[0] || ""} ${ad.ad_creative_bodies?.[0] || ""}`
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return `${brand}::${copy}`;
}

/**
 * Keep the first (best-ranked) copy of each creative. `variations` becomes the
 * larger of Meta's own collation count and how many copies we actually folded
 * in, so the card can say "5 variations" honestly.
 */
function collapseDuplicates(ads) {
  const byKey = new Map();
  for (const ad of ads) {
    const key = dupeKey(ad);
    const seen = byKey.get(key);
    if (!seen) {
      byKey.set(key, { ...ad, _folded: 1 });
      continue;
    }
    seen._folded += 1;
  }
  return [...byKey.values()].map(({ _folded, ...ad }) => ({
    ...ad,
    variations: Math.max(ad.variations || 0, _folded) || null,
  }));
}

/**
 * Minimal-disturbance brand spread: walk the relevance-ordered list and, when
 * the next ad repeats the brand we just emitted, pull forward the nearest ad
 * from a different brand instead. The skipped ad keeps its place in line and is
 * emitted as soon as it isn't a repeat. Nothing is dropped or re-sorted.
 */
function spreadBrands(ads) {
  const queue = [...ads];
  const out = [];
  let lastBrand = null;
  while (queue.length) {
    let pick = queue.findIndex((a) => (a.page_id || a.page_name) !== lastBrand);
    if (pick === -1) pick = 0; // everything left is the same brand — emit in order
    const [ad] = queue.splice(pick, 1);
    out.push(ad);
    lastBrand = ad.page_id || ad.page_name;
  }
  return out;
}

/**
 * Rank a page of normalized competitor ads: provider relevance order, duplicates
 * collapsed, brand runs broken up, capped so one huge page can't flood the panel.
 * @param {Object[]} ads — normalized ads (see scrapeCreators/adLibrary normalizeAd)
 * @param {number} [cap=50]
 * @returns {Object[]}
 */
export function rankCompetitorAds(ads, cap = 50) {
  if (!Array.isArray(ads) || ads.length === 0) return [];
  return spreadBrands(collapseDuplicates(ads)).slice(0, cap);
}
