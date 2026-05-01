/**
 * v5 Phase F — D4: Mobile vs desktop CTR/CVR split.
 *
 * Master §17: "Reads campaign_metrics_breakdowns for the window; returns
 * CTR/CVR per device."
 *
 * Reads breakdown_type='device' rows for the campaign+window, sums per
 * device, returns rate-per-device. Used by lp_failure to flag cases where
 * one device class is the actual culprit (e.g., desktop LP works, mobile
 * doesn't).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 + breakdowns table | confidence: HIGH.
 */

function rate(num, denom) {
  if (!denom) return null;
  return (num / denom) * 100;
}

export async function check({ adminClient, userId, campaignId, sinceDate } = {}) {
  if (!adminClient || !userId || !campaignId) {
    return { status: "skipped", reason: "missing_inputs" };
  }
  const since = sinceDate || new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

  const { data, error } = await adminClient
    .from("campaign_metrics_breakdowns")
    .select("breakdown_value, impressions, clicks, conversions")
    .eq("user_id", userId)
    .eq("entity_type", "campaign")
    .eq("entity_id", campaignId)
    .eq("breakdown_type", "device")
    .gte("date", since);

  if (error) return { status: "db_error", reason: error.message };
  if (!data?.length) return { status: "no_data" };

  const byDevice = new Map();
  for (const row of data) {
    const cur = byDevice.get(row.breakdown_value) || { impressions: 0, clicks: 0, conversions: 0 };
    cur.impressions += Number(row.impressions || 0);
    cur.clicks += Number(row.clicks || 0);
    cur.conversions += Number(row.conversions || 0);
    byDevice.set(row.breakdown_value, cur);
  }

  const result = { status: "ok", devices: {} };
  for (const [device, agg] of byDevice.entries()) {
    result.devices[device] = {
      ...agg,
      ctr_pct: rate(agg.clicks, agg.impressions),
      cvr_pct: rate(agg.conversions, agg.clicks),
    };
  }
  return result;
}
