/**
 * Compute aggregate CPA from selected Meta campaigns.
 * Uses costPerResult (Meta's reported CPA) to derive implied conversions,
 * avoiding double-counting from extractConversions() matching multiple action types.
 * Pure aggregation helper — no longer feeds the budget recommendation
 * (the campaign-level CPA blend was retired). Kept for any direct consumers
 * that want a quick aggregate view.
 */

function qualityTier(conversions, spendCents) {
  if (conversions >= 30 && spendCents >= 10000) return "strong";
  if (conversions >= 10 && spendCents >= 5000) return "moderate";
  if (conversions >= 3 && spendCents >= 2000) return "weak";
  return "none";
}

function estimateDataAgeDays(campaigns) {
  let mostRecent = null;
  for (const c of campaigns) {
    const d = c.updatedTime || c.endTime;
    if (d) {
      const ts = new Date(d).getTime();
      if (!mostRecent || ts > mostRecent) mostRecent = ts;
    }
  }
  if (!mostRecent) return 60;
  const daysSince = Math.max(1, Math.round((Date.now() - mostRecent) / 86400000));
  return daysSince;
}

/**
 * @param {Array} campaigns - Transformed campaign objects from getCampaigns()
 * @returns {{ eventCpaCents: number, eventCount: number,
 *   purchaseCpaCents: number, purchaseCount: number, dataAgeDays: number,
 *   totalSpendCents: number, weightedRoas: number|null, campaignCount: number,
 *   quality: "strong"|"moderate"|"weak"|"none" }}
 */
export function aggregateCampaignCPA(campaigns) {
  const withData = campaigns.filter((c) => c.insights?.spend > 0);
  const totalSpendCents = withData.reduce((s, c) => s + c.insights.spend, 0);
  const totalConversionValue = withData.reduce((s, c) => s + (c.insights.conversionValue || 0), 0);

  // Derive implied conversions from costPerResult (Meta's actual CPA) to avoid
  // double-counting from extractConversions matching multiple action types.
  const withCPA = withData.filter((c) => c.insights.costPerResult > 0);
  const impliedConversions = withCPA.reduce(
    (s, c) => s + Math.round(c.insights.spend / c.insights.costPerResult), 0
  );

  const purchaseCpaCents = impliedConversions > 0 ? Math.round(totalSpendCents / impliedConversions) : 0;
  const weightedRoas = totalSpendCents > 0 && totalConversionValue > 0
    ? Math.round((totalConversionValue / totalSpendCents) * 100) / 100
    : null;

  return {
    eventCpaCents: purchaseCpaCents,
    eventCount: impliedConversions,
    purchaseCpaCents,
    purchaseCount: impliedConversions,
    dataAgeDays: estimateDataAgeDays(withData),
    totalSpendCents,
    weightedRoas,
    campaignCount: withData.length,
    quality: qualityTier(impliedConversions, totalSpendCents),
  };
}
