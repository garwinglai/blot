/**
 * Sum a campaign's daily metrics since a date into one rolled-up actuals object.
 * Pure DB read (campaign_metrics_daily, campaign-level rows). Used by
 * writeProductLearnings to compare planned vs actual at pause/learning time.
 *
 * (Extracted from the retired evaluateCheckpoints/v5 monitor — this is the only
 * piece of it that other code still needs.)
 */
export async function aggregateActualMetrics(adminClient, userId, campaignId, sinceDateStr) {
  const { data: rows } = await adminClient
    .from("campaign_metrics_daily")
    .select("spend_cents, impressions, clicks, conversions, conversion_value_cents, cpm_cents, ctr, roas")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("entity_type", "campaign")
    .gte("date", sinceDateStr);

  if (!rows || rows.length === 0) {
    return {
      spend_cents: 0, impressions: 0, clicks: 0, conversions: 0,
      conversion_value_cents: 0, cpa_cents: 0, roas: 0, ctr_pct: 0, cpm_cents: 0,
      days_with_data: 0,
    };
  }

  const totals = rows.reduce(
    (acc, r) => ({
      spend_cents: acc.spend_cents + (r.spend_cents || 0),
      impressions: acc.impressions + (r.impressions || 0),
      clicks: acc.clicks + (r.clicks || 0),
      conversions: acc.conversions + (r.conversions || 0),
      conversion_value_cents: acc.conversion_value_cents + (r.conversion_value_cents || 0),
    }),
    { spend_cents: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value_cents: 0 },
  );

  return {
    ...totals,
    cpa_cents: totals.conversions > 0 ? Math.round(totals.spend_cents / totals.conversions) : 0,
    roas: totals.spend_cents > 0
      ? Math.round((totals.conversion_value_cents / totals.spend_cents) * 100) / 100
      : 0,
    ctr_pct: totals.impressions > 0
      ? Math.round((totals.clicks / totals.impressions) * 10000) / 100
      : 0,
    cpm_cents: totals.impressions > 0
      ? Math.round((totals.spend_cents / totals.impressions) * 1000)
      : 0,
    days_with_data: rows.length,
  };
}
