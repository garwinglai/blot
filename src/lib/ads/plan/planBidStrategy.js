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

import { getAdSetsFromPlan } from "@/lib/ads/draft";

/**
 * Meta's codes in the words Ads Manager uses TODAY.
 *
 * ⚠️ NOT THE OLD NAMES. Meta renamed these: LOWEST_COST_WITHOUT_CAP is "Highest
 * volume", not "Lowest cost", and COST_CAP is "Cost per result goal", not "Cost cap".
 * Blot carried three different sets of names for the same four codes — the editor had
 * these, two other surfaces had the pre-rename ones. Telling an owner their bid
 * strategy is "Lowest cost" when their own Ads Manager says "Highest volume" makes
 * them check which of the two is wrong, and this avatar reads that as a toy.
 *
 * ⚠️ BID STRATEGY IS NOT BUYING TYPE. Buying type is auction vs reservation and is
 * fixed at campaign creation. This is the Highest volume / Cost per result goal
 * dropdown, and it IS editable on a live campaign.
 */
const BID_STRATEGY_LABELS = {
  LOWEST_COST_WITHOUT_CAP: "Highest volume",
  COST_CAP: "Cost per result goal",
  LOWEST_COST_WITH_BID_CAP: "Bid cap",
  LOWEST_COST_WITH_MIN_ROAS: "ROAS goal",
};

export function labelBidStrategy(code) {
  return BID_STRATEGY_LABELS[code] || code || "not set";
}

/**
 * The campaign-level (CBO) bid strategy the plan asked for, or null.
 *
 * ⚠️ REAL PLANS DO NOT RECORD IT ON THE CAMPAIGN. Checked against all five live plans
 * in the database on 2026-09-21: `campaign.bid_strategy` and the top-level field were
 * null on every one, while each nested AD SET carried LOWEST_COST_WITHOUT_CAP. Meta
 * meanwhile reports the strategy at CAMPAIGN level under CBO, where the campaign owns
 * the budget. So comparing campaign-to-campaign found nothing and ad-set-to-ad-set
 * found nothing either, and the detector could never fire on a Blot-built campaign —
 * a silent failure that no unit test with a hand-built fixture would have caught.
 *
 * The ad sets are the fallback, but only when they AGREE. Ad sets that were given
 * different strategies express no single campaign-level intent, and guessing one would
 * report a change against a number the plan never asked for.
 */
export function planCampaignBidStrategy(planData) {
  const direct = planData?.campaign?.bid_strategy || planData?.bid_strategy;
  if (direct) return direct;
  const recorded = new Set(
    getAdSetsFromPlan(planData).map((a) => a?.bid_strategy).filter(Boolean),
  );
  return recorded.size === 1 ? [...recorded][0] : null;
}

/**
 * The bid strategy recorded for one ad set (ABO), or null.
 *
 * ⚠️ VIA getAdSetsFromPlan, NEVER BY WALKING THE SHAPES BY HAND. Ad sets live under
 * `campaigns[].ad_sets`, the flat `ad_sets`, OR v5's `audience.ad_sets`, and a reader
 * that knows two of the three fails silently on the third: it finds no planned value,
 * so drift detection simply never fires and nothing looks broken.
 */
export function planAdSetBidStrategy(planData, metaAdSetId) {
  const match = findPlanAdSet(planData, metaAdSetId);
  return match?.bid_strategy || null;
}

/** One ad set out of a plan, whichever shape the plan was written in. */
export function findPlanAdSet(planData, metaAdSetId) {
  if (!planData || !metaAdSetId) return null;
  return getAdSetsFromPlan(planData).find((a) => a?.meta_adset_id === metaAdSetId) || null;
}
