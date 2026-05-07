/**
 * Compute AOV from Meta insights for a SINGLE campaign.
 *
 * Helper retained for any future per-campaign AOV use case. The intake-time
 * AOV override path (which previously consumed this) was removed alongside
 * the historical_data intake step — AOV now flows from the brand_economics
 * step (with brandKit fallback). Returns null on any failure / no purchase
 * data so callers can fall back to the global business_economics AOV
 * (Shopify cascade in src/lib/db/aovCascade.js).
 */

import { getInsightsWithBreakdowns, ACTION_TYPES } from "./insights";

/**
 * Find both omni_purchase and purchase entries; return whichever has data.
 * Meta sometimes reports them separately (omni_purchase = web + offline +
 * app, purchase = web only). Prefer omni_purchase when present because it's
 * the broader measure that lines up with what the merchant sees.
 */
function pickPurchaseEntry(items) {
  if (!Array.isArray(items)) return null;
  const omni = items.find((a) => a.action_type === ACTION_TYPES.OMNI_PURCHASE);
  if (omni) return omni;
  return items.find((a) => a.action_type === ACTION_TYPES.PURCHASE) || null;
}

function toNumber(value) {
  if (value == null) return 0;
  const n = parseFloat(value);
  return isNaN(n) ? 0 : n;
}

/**
 * @param {string} accessToken - Meta access token (from user_integrations)
 * @param {string} campaignId  - Meta campaign ID (act_xxx/campaigns/xxx — pass the bare numeric ID)
 * @param {number} [windowDays=90] - lookback window
 * @returns {Promise<{ cents, sample, window_days, synced_at } | null>}
 */
export async function computeCampaignAov(accessToken, campaignId, windowDays = 90) {
  if (!accessToken || !campaignId) return null;

  try {
    const since = new Date();
    since.setDate(since.getDate() - windowDays);
    const timeRange = {
      since: since.toISOString().slice(0, 10),
      until: new Date().toISOString().slice(0, 10),
    };

    const result = await getInsightsWithBreakdowns(accessToken, campaignId, { timeRange });
    const rows = result?.data || [];

    let totalValue = 0;
    let totalCount = 0;
    for (const row of rows) {
      // transformInsightsData normalizes actions/action_values to camelCase on
      // the row, but keeps the raw response accessible too.
      const actions = row.actions || row.raw?.actions || [];
      const actionValues = row.actionValues || row.raw?.action_values || [];
      totalValue += toNumber(pickPurchaseEntry(actionValues)?.value);
      totalCount += toNumber(pickPurchaseEntry(actions)?.value);
    }

    if (totalCount <= 0 || totalValue <= 0) return null;

    const aovDollars = totalValue / totalCount;
    return {
      cents: Math.round(aovDollars * 100),
      sample: Math.round(totalCount),
      window_days: windowDays,
      synced_at: new Date().toISOString(),
    };
  } catch (err) {
    console.warn(`[meta-aov] insights fetch failed for campaign ${campaignId}:`, err.message);
    return null;
  }
}
