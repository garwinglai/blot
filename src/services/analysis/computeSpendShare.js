/**
 * v5 Phase D: 3-day rolling spend share per ad.
 *
 * Pure read-time helper used by Phase F for the kill_signal Meta-starvation
 * check (master §10: "ad's spend share < 5% of campaign over 3 days").
 *
 * Master §18 explicit: "Not stored." This is a pure function — no DB query,
 * no side effects. Caller passes the funnel rows for the campaign and the
 * helper returns a Map<ad_id, spend_share_pct>.
 *
 * Default windowDays: 3
 *   Source: BLOT-V5-ARCHITECTURE.md §18, §10 + scalingDecisionPlaybook
 *           | confidence: HIGH (locked in master).
 *
 * NOTE: Phase D ships this orphaned. Phase F imports it into the analyzer.
 */

function dateNDaysAgoUtc(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().split("T")[0];
}

/**
 * @param {object} args
 * @param {Array<{ad_id: string, date: string, spend_cents?: number}>} args.adRows
 *   Ad-level rows with spend_cents per day. Source: campaign_metrics_daily
 *   filtered to entity_type='ad' for the campaign in question.
 * @param {number} [args.windowDays=3] - Rolling window in days.
 * @returns {Map<string, number>} ad_id -> spend share % (0-100).
 */
export function computeSpendShare({ adRows, windowDays = 3 } = {}) {
  const result = new Map();
  if (!Array.isArray(adRows) || adRows.length === 0) return result;

  const cutoff = dateNDaysAgoUtc(windowDays);

  const adSpend = new Map();
  let totalSpend = 0;

  for (const row of adRows) {
    if (!row?.ad_id || !row?.date) continue;
    if (row.date < cutoff) continue;
    const cents = Number(row.spend_cents || 0);
    adSpend.set(row.ad_id, (adSpend.get(row.ad_id) || 0) + cents);
    totalSpend += cents;
  }

  if (totalSpend === 0) {
    for (const adId of adSpend.keys()) result.set(adId, 0);
    return result;
  }

  for (const [adId, cents] of adSpend.entries()) {
    result.set(adId, (cents / totalSpend) * 100);
  }
  return result;
}
