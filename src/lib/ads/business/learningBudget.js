/**
 * What a daily budget buys against Meta's learning phase — pure arithmetic, no server imports.
 *
 * ⚠️ IT LIVES HERE BECAUSE OF WHAT IMPORTING IT USED TO DRAG ALONG. `budgetAtCost` is
 * division and rounding, but it sat in `priceCampaign.js`, which is a hub: that module also
 * reaches the LLM router, the billing meter and the grounded funnel estimator. A module is
 * imported whole, so a client component wanting this arithmetic pulled all of it in and
 * failed the build twice on 2026-09-23 — first on `next/headers`, then, once that edge was
 * cut, on `net` via @tavily/core:
 *
 *   LearningNote.jsx ("use client")
 *     -> lib/ads/plan/readPlanLearning.js
 *        -> lib/ads/business/priceCampaign.js     <- wanted only budgetAtCost
 *           -> business/funnelProjection.js -> strategist/funnelEstimatorGrounded.js
 *              -> services/tavily -> @tavily/core -> https-proxy-agent -> net
 *           -> strategist/.../projectExpectedResultCost.js
 *              -> lib/ai/core/router.js -> lib/billing/usageContext.js -> node:async_hooks
 *
 * Two different builtins down two different subtrees, one shared cause. `priceCampaign`
 * re-exports both names, so its many server-side callers are unchanged.
 */
import { recommendedLearningDailyCents } from "./mathHelpers";
import { META_LEARNING_EVENTS_PER_WEEK as LEARNING_EVENTS_PER_WEEK } from "./resultFloors";

export { LEARNING_EVENTS_PER_WEEK };

/**
 * How a daily budget reads against the learning phase at a given cost per result.
 *
 * @param {{dailyBudgetCents: number, costCents: number}} args
 * @returns {Object} the floor, the weekly result count, and a plain verdict.
 */
export function budgetAtCost({ dailyBudgetCents, costCents }) {
  const cost = costCents > 0 ? costCents : null;
  const floor = cost ? recommendedLearningDailyCents(cost, LEARNING_EVENTS_PER_WEEK) : null;
  const weekly = cost && dailyBudgetCents > 0 ? (dailyBudgetCents * 7) / cost : null;
  const ratio = floor && dailyBudgetCents > 0 ? dailyBudgetCents / floor : null;
  return {
    learning_floor_daily_cents: floor,
    weekly_results: weekly == null ? null : Math.round(weekly * 10) / 10,
    clears_learning: weekly == null ? null : weekly >= LEARNING_EVENTS_PER_WEEK,
    days_to_learning_events: weekly ? Math.ceil(LEARNING_EVENTS_PER_WEEK / (weekly / 7)) : null,
    budget_verdict: ratio == null ? null : ratio >= 0.8 ? "adequate" : ratio >= 0.3 ? "borderline" : "inadequate",
  };
}
