/**
 * Ordering policy for competitor ads, shared by the chat tool
 * (research_competitor_ads) and the "find more" API route so both order a page
 * the same way.
 *
 * SHOW WHAT META SHOWS. The panel should read like the Ad Library the user could
 * open in another tab, so the provider's order is the output order and we make
 * exactly ONE correction:
 *
 *   Collapse near-duplicates. One advertiser often runs the same creative many
 *   times over — a real "puppy pads" page was 28 ads but only 17 distinct
 *   creatives, one repeated seven times; an "ai advertising agent" page was 30
 *   ads but 18 distinct. We keep the best-ranked copy and carry a variation
 *   count on it. This is not us second-guessing Meta: the Ad Library website
 *   groups the same creative too ("N ads use this creative and text"), which is
 *   the same signal the provider hands us as collation_count.
 *
 * What we deliberately DON'T do:
 *
 *   - Reorder. We used to spread brand runs apart so one advertiser couldn't
 *     hold the top of the page. It was well-meant and it was wrong: it made our
 *     page disagree with the Ad Library for a purely cosmetic reason, and a
 *     brand running four of the top slots IS the finding. Removed 2026-08-10.
 *   - Sort by how long an ad has run. That was the policy before relevance order
 *     and it was actively harmful — it handed the top slot to whatever had run
 *     longest regardless of topic (a six-year-old generic pet-supply ad won slot
 *     #1 for "puppy pads"). Longevity is worth SHOWING on a card and worth
 *     letting the user sort by on demand (sortResearchAds), but it is not a
 *     relevance signal and must never be the default order.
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
 * Rank a page of normalized competitor ads: the provider's own order, duplicates
 * collapsed, capped so one huge page can't flood the panel.
 * @param {Object[]} ads — normalized ads (see scrapeCreators/adLibrary normalizeAd)
 * @param {number} [cap=50]
 * @returns {Object[]}
 */
export function rankCompetitorAds(ads, cap = 50) {
  if (!Array.isArray(ads) || ads.length === 0) return [];
  return collapseDuplicates(ads).slice(0, cap);
}
