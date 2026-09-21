/**
 * The single place that knows WHERE bid strategy lives in plan_data, and what each
 * code is called in words. The budget equivalent is planBudgetSync.js, and the reason
 * is the same: a plan exists in two shapes and a reader that knows only one silently
 * reports "no bid strategy" on half the plans in the database.
 *
 * ⚠️ TWO SHAPES, TWO GRAINS. v5 plans put bid strategy on each AD SET
 * (llmPlanToPlanData), which is also where Meta puts it under ABO. Older flat plans
 * put it on `campaign` or at the top level, which is where Meta puts it under CBO.
 * Both have to be readable or drift detection fires on plans that never drifted.
 */

/** Meta's codes, in the owner's words. */
export function labelBidStrategy(code) {
  if (code === "LOWEST_COST_WITHOUT_CAP") return "Lowest cost (no cap)";
  if (code === "LOWEST_COST_WITH_BID_CAP") return "Lowest cost (with cap)";
  if (code === "LOWEST_COST_WITH_MIN_ROAS") return "Minimum return on ad spend";
  if (code === "COST_CAP") return "Cost cap";
  return code || "not set";
}

/** The campaign-level (CBO) bid strategy recorded in plan_data, or null. */
export function planCampaignBidStrategy(planData) {
  return planData?.campaign?.bid_strategy || planData?.bid_strategy || null;
}

/** The bid strategy recorded for one ad set (ABO), or null. */
export function planAdSetBidStrategy(planData, metaAdSetId) {
  for (const c of planData?.campaigns || []) {
    for (const a of c.ad_sets || []) {
      if (a?.meta_adset_id === metaAdSetId && a.bid_strategy) return a.bid_strategy;
    }
  }
  for (const a of planData?.ad_sets || []) {
    if (a?.meta_adset_id === metaAdSetId && a.bid_strategy) return a.bid_strategy;
  }
  return null;
}
