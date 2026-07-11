/**
 * Roll a campaign's daily ledger rows (campaign_metrics_daily, campaign level)
 * since a date into one OBJECTIVE-COMPLETE actuals object. Pure DB read.
 *
 * Objective-aware: every Meta objective is paid for a different result event, so
 * the "headline" here is driven by the objective profile — a Sales campaign's
 * result is purchases (cost per purchase / ROAS), an Awareness campaign's is reach
 * (CPM, frequency), an App campaign's is installs (cost per install). The universal
 * delivery metrics (spend, impressions, reach, frequency, CPM, CPC, CTR) are always
 * present; the result_* fields name and cost the objective's own event.
 *
 * Rates are recomputed from summed COUNTS (aggregate then divide), never averaged
 * across daily ratios — a partial day stays honest.
 */
import { profileForObjective, OBJECTIVE_PROFILES } from "./onDemand/objectiveProfiles";

// The objective's result stage → its ledger column. Each maps 1:1 to a real
// campaign_metrics_daily column (purchases/leads/installs/landing_page_views/
// reach/engagement), so the result count is exact for any objective.
const RESULT_COLUMN = {
  purchases: "purchases",
  leads: "leads",
  installs: "installs",
  landing_page_views: "landing_page_views",
  reach: "reach",
  engagement: "engagement",
};

const round2 = (n) => Math.round(n * 100) / 100;

// Count columns summed across days. Rates (CPM/CPC/CTR/CVR/ROAS/frequency) are
// derived from these, so we never read the per-day rate columns.
const COUNT_COLS = [
  "spend_cents", "impressions", "reach", "clicks", "link_clicks", "conversion_value_cents",
  "purchases", "leads", "installs", "engagement", "landing_page_views",
];

function shape(totals, resultStage, days) {
  const t = totals;
  const resultCol = RESULT_COLUMN[resultStage] || "purchases";
  const resultCount = t[resultCol] || 0;
  // CVR divides by link clicks when present (only link clicks load the page), else all clicks.
  const clicksBasis = t.link_clicks || t.clicks;
  const costPerResult = resultCount > 0 ? Math.round(t.spend_cents / resultCount) : null;

  return {
    // Universal delivery — meaningful for EVERY objective.
    spend_cents: t.spend_cents,
    impressions: t.impressions,
    reach: t.reach,
    clicks: t.clicks,
    link_clicks: t.link_clicks,
    conversion_value_cents: t.conversion_value_cents,
    cpm_cents: t.impressions > 0 ? Math.round((t.spend_cents / t.impressions) * 1000) : 0,
    cpc_cents: t.clicks > 0 ? Math.round(t.spend_cents / t.clicks) : 0,
    ctr_pct: t.impressions > 0 ? round2((t.clicks / t.impressions) * 100) : 0,
    frequency: t.reach > 0 ? round2(t.impressions / t.reach) : 0,

    // Objective-driven headline — names + costs THIS objective's result event.
    result_type: resultStage,          // purchases | leads | installs | landing_page_views | reach | engagement
    result_count: resultCount,
    cost_per_result_cents: costPerResult,
    cvr_pct: clicksBasis > 0 ? round2((resultCount / clicksBasis) * 100) : 0,

    // Revenue — real for Sales, 0 elsewhere (no purchase value to divide).
    roas: t.spend_cents > 0 ? round2(t.conversion_value_cents / t.spend_cents) : 0,

    // Back-compat aliases: existing readers key on these. Now objective-correct —
    // cpa_cents is cost-per-result for the objective, conversions is its result count.
    cpa_cents: costPerResult ?? 0,
    conversions: resultCount,

    // Per-event counts, for cross-objective / funnel analysis downstream.
    purchases: t.purchases,
    leads: t.leads,
    installs: t.installs,
    engagement: t.engagement,
    landing_page_views: t.landing_page_views,

    days_with_data: days,
  };
}

/**
 * @param {object} adminClient
 * @param {string} userId
 * @param {string} campaignId — Meta campaign id
 * @param {string} sinceDateStr — YYYY-MM-DD, inclusive lower bound
 * @param {object} [profile] — objective profile (objectiveProfiles). Defaults to Sales.
 */
export async function aggregateActualMetrics(adminClient, userId, campaignId, sinceDateStr, profile = OBJECTIVE_PROFILES.sales) {
  const p = profile || OBJECTIVE_PROFILES.sales;
  const { data: rows } = await adminClient
    .from("campaign_metrics_daily")
    .select(COUNT_COLS.join(", "))
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("entity_type", "campaign")
    .gte("date", sinceDateStr);

  const zero = Object.fromEntries(COUNT_COLS.map((c) => [c, 0]));
  if (!rows || rows.length === 0) return shape(zero, p.resultStage, 0);

  const totals = rows.reduce((acc, r) => {
    for (const c of COUNT_COLS) acc[c] += r[c] || 0;
    return acc;
  }, { ...zero });

  return shape(totals, p.resultStage, rows.length);
}

// Re-export so callers can resolve a profile from a Meta objective string.
export { profileForObjective };
