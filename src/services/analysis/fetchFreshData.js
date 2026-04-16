/**
 * Fetch current campaign metrics from Meta API on demand.
 * Returns lifetime + last 7 days for trend comparison.
 * Never throws — returns null on any error so chat isn't blocked.
 */

import { getInsightsWithBreakdowns, extractActionValue, ACTION_TYPES } from "@/services/meta/insights";

export async function fetchFreshCampaignData(accessToken, metaCampaignId) {
  try {
    const [lifetimeResult, weekResult] = await Promise.all([
      getInsightsWithBreakdowns(accessToken, metaCampaignId, { datePreset: "maximum" }),
      getInsightsWithBreakdowns(accessToken, metaCampaignId, { datePreset: "last_7d" }),
    ]);

    return {
      lifetime: summarizeInsights(lifetimeResult?.data?.[0]),
      last7Days: summarizeInsights(weekResult?.data?.[0]),
    };
  } catch (err) {
    console.error("[fetchFreshCampaignData] Failed:", err.message);
    return null;
  }
}

function summarizeInsights(row) {
  if (!row) return null;
  const actions = row.actions || row.raw?.actions || [];
  const conversions =
    extractActionValue(actions, ACTION_TYPES.PURCHASE) ||
    extractActionValue(actions, ACTION_TYPES.OMNI_PURCHASE) ||
    extractActionValue(actions, ACTION_TYPES.LEAD) ||
    extractActionValue(actions, ACTION_TYPES.COMPLETE_REGISTRATION) ||
    0;
  const roasArr = row.purchaseRoas || row.raw?.purchase_roas || [];
  const roas = roasArr[0]?.value ? parseFloat(roasArr[0].value) : null;

  return {
    spend: row.spend || 0,
    impressions: row.impressions || 0,
    reach: row.reach || 0,
    clicks: row.clicks || 0,
    conversions,
    roas,
    ctr: row.ctr || 0,
    cpc: row.cpc || 0,
    cpm: row.cpm || 0,
    frequency: row.frequency || 0,
  };
}
