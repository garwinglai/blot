/**
 * Compute AOV from Meta insights for a SINGLE campaign.
 *
 * Per-campaign AOV is the right granularity for plan generation: account-wide
 * Past Meta AOV blends purchases across every campaign the merchant has run
 * (different products, audiences, price points), so the average describes
 * nothing useful. A specific past campaign's AOV — when the user picks it as
 * a historical analog at intake — is a much better input for projecting the
 * NEW campaign's break-even and target CPA.
 *
 * Used by the per-plan AOV override flow at intake (when the user selects a
 * qualifying past campaign in IntakeHistoricalDataCard, the chosen campaign's
 * AOV becomes the override for that plan).
 *
 * Returns null on any failure / no purchase data — the caller falls back to
 * the global business_economics AOV (Shopify cascade).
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
