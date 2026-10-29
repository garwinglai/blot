/**
 * What an ad that did not spend in the read's window did before it went quiet.
 *
 * ⚠️ A PAUSED WINNER WAS A NAME AND A STATUS. The read runs on a recent window (last 14 days
 * once a verdict exists), so an ad paused before it came back with zero everything, and the
 * slim view rightly cut its empty fields. The creative ledger only knows ads Blot built, and
 * this owner mostly built theirs in Ads Manager. Blot was told "a paused winner can come back"
 * with no way to tell a winner from a dud. This gives each idle ad its all-time numbers.
 *
 * One insights request per idle ad, capped, run only when the window is not already all-time.
 * Fails open: an ad whose history cannot be read simply has none.
 */

import { getAdInsights } from "@/services/meta/ads/read";
import { transformAd } from "@/services/meta/ads/transform";

const MAX_IDLE_ADS = 8;

/** The all-time numbers the read needs to judge a paused ad, from Meta's raw insights row. */
export function allTimeOf(raw, objective) {
  const ins = raw ? transformAd({ campaign: { objective } }, raw).insights : null;
  if (!ins || !(ins.spend > 0)) return null;
  return {
    spend_cents: ins.spend,
    results: ins.conversions,
    cost_per_result_cents: ins.costPerResult || null,
    roas: ins.purchaseRoas || null,
    link_ctr_pct: ins.linkCtr,
    impressions: ins.impressions,
  };
}

/**
 * @param {string} accessToken
 * @param {object[]|null} adSummaries  summarizeAds output for the window
 * @param {{ range: object, objective?: string }} opts  range = { datePreset } or { timeRange } for all time
 * @returns {Promise<object[]|null>} the same ads, idle ones carrying `allTime`
 */
export async function attachIdleAdHistory(accessToken, adSummaries, { range, objective } = {}) {
  const idle = (adSummaries || []).filter((a) => a.id && !(a.spend > 0)).slice(0, MAX_IDLE_ADS);
  if (!idle.length) return adSummaries;
  const rows = await Promise.all(idle.map((a) => getAdInsights(accessToken, a.id, range).catch(() => null)));
  const byId = new Map(idle.map((a, i) => [a.id, allTimeOf(rows[i], objective)]));
  return adSummaries.map((a) => (byId.get(a.id) ? { ...a, allTime: byId.get(a.id) } : a));
}
