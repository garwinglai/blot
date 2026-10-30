/**
 * Ad sets and ads as the slim fact view shows them: what Meta reports and what each spent and
 * returned, without our own grading of it (significance flags, `profitable`, `funnel_graded`,
 * weak stages). The model reads the numbers and makes the calls.
 *
 * An ad with no spend in the window keeps its name, status and, when it ever spent, its all-time
 * numbers (idleAdHistory): a paused winner has to be visible AND recognisable as a winner
 * (turning one back on is a common move), but its 30 empty window fields are not.
 */

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));

const AD_SET_KEYS = [
  "ref", "name", "effectiveStatus", "learningStatus", "dailyBudget", "lifetimeBudget", "bidStrategy",
  "targeting", "ageRange", "placements", "audience", "attribution_window", "optimization",
  "spend", "impressions", "reach", "frequency", "clicks", "conversions", "cpa_cents", "roas", "ctr", "cpm",
  "funnel", "pct_of_campaign_spend", "learning_pace", "segments", "results_vs_reference",
];

const AD_KEYS = [
  "ref", "adset_ref", "name", "effectiveStatus", "format", "headline", "body", "cta",
  "angle_id", "hypothesis", "hooks", "conversion_event",
  "spend", "impressions", "reach", "frequency", "clicks", "link_ctr_pct", "all_clicks_ctr_pct", "cpm",
  "conversions", "cpa_cents", "roas", "qualityRanking", "engagementRanking", "conversionRanking",
  "video", "funnel", "pct_of_adset_spend", "results_vs_reference",
];

export const slimAdSets = (adSets) => (adSets || []).map((s) => pick(s, AD_SET_KEYS));

/** @returns {{ ads: object[], ads_without_spend_in_window: object[] }} */
export function slimAds(ads) {
  const spent = [];
  const idle = [];
  for (const a of ads || []) {
    const created = typeof a.createdTime === "string" ? a.createdTime.slice(0, 10) : null;
    if ((Number(a.spend) || 0) > 0) spent.push({ ...pick(a, AD_KEYS), created });
    else idle.push({ ref: a.ref, adset_ref: a.adset_ref, name: a.name, status: a.effectiveStatus, created, ...(a.allTime ? { all_time: a.allTime } : {}) });
  }
  return { ads: spent, ads_without_spend_in_window: idle };
}
