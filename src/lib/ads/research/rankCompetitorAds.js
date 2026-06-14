/**
 * Ordering policy for competitor ads, shared by the chat tool
 * (research_competitor_ads) and the "find more" API route so both rank a page
 * the same way.
 *
 * Two signals, no spend/CTR (Meta never exposes those for commercial ads):
 *   1. Longevity — longest-running first. An ad that survives Meta's auction
 *      for months is the strongest public proxy for "this is working".
 *   2. Brand spread — round-robin across advertisers so the top of the list
 *      isn't ten variations from one brand. Nothing is dropped; one brand
 *      running many long-lived ads still appears, just not all in a row.
 */

/** Longest-running first. Ads with no start time sink to the bottom. */
function byLongevityAsc(a, b) {
  const at = a.ad_delivery_start_time ? new Date(a.ad_delivery_start_time).getTime() : Infinity;
  const bt = b.ad_delivery_start_time ? new Date(b.ad_delivery_start_time).getTime() : Infinity;
  return at - bt;
}

/**
 * Round-robin by advertiser. Input must already be longevity-sorted, so each
 * brand's queue stays longest-running-first and brands enter in the order of
 * their single longest-running ad.
 */
function interleaveByBrand(ads) {
  const queues = new Map();
  for (const ad of ads) {
    const key = ad.page_id || ad.page_name || "unknown";
    if (!queues.has(key)) queues.set(key, []);
    queues.get(key).push(ad);
  }
  const lanes = [...queues.values()];
  const out = [];
  let drained = false;
  while (!drained) {
    drained = true;
    for (const lane of lanes) {
      if (lane.length) {
        out.push(lane.shift());
        drained = false;
      }
    }
  }
  return out;
}

/**
 * Rank a page of normalized competitor ads: longest-running first, spread
 * across brands, capped so a single huge page can't blow up the panel.
 * @param {Object[]} ads — normalized ads (see scrapeCreators/adLibrary normalizeAd)
 * @param {number} [cap=50]
 * @returns {Object[]}
 */
export function rankCompetitorAds(ads, cap = 50) {
  if (!Array.isArray(ads) || ads.length === 0) return [];
  const sorted = [...ads].sort(byLongevityAsc);
  return interleaveByBrand(sorted).slice(0, cap);
}
