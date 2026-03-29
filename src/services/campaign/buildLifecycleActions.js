/**
 * Lifecycle actions builder — converts evaluator outputs into a uniform action list.
 * Each action has: actionType, entityType, entityId, reasoning, proposedValue, severity.
 * Consumed by lifecycleUpsert (cron) and buildCampaignContext (chat).
 */

/**
 * Build a unified list of lifecycle actions from all evaluator outputs.
 * @param {{ adEvals?: object, adSetEvals?: object, budgetEval?: object, refreshBrief?: object }} params
 * @returns {Array<{ actionType, entityType, entityId, reasoning, proposedValue, severity }>}
 */
export function buildLifecycleActions({ adEvals, adSetEvals, budgetEval, refreshBrief }) {
  const actions = [];

  // Ad-level: kill losers
  for (const loser of adEvals?.losers || []) {
    actions.push({
      actionType: "kill_ad",
      entityType: "ad",
      entityId: loser.id,
      reasoning: loser.reason,
      proposedValue: {},
      severity: "warning",
    });
  }

  // Ad-set level: kill losers
  for (const loser of adSetEvals?.losers || []) {
    actions.push({
      actionType: "kill_adset",
      entityType: "adset",
      entityId: loser.id,
      reasoning: loser.reason,
      proposedValue: {},
      severity: "warning",
    });
  }

  // Ad-set level: promote winners
  for (const winner of adSetEvals?.winners || []) {
    actions.push({
      actionType: "promote_winner",
      entityType: "adset",
      entityId: winner.id,
      reasoning: winner.reason,
      proposedValue: { preservePostId: winner.preservePostId },
      severity: "info",
    });
  }

  // Budget: scale or reduce
  if (budgetEval?.shouldIncrease) {
    actions.push({
      actionType: "scale_budget",
      entityType: "campaign",
      entityId: budgetEval.campaignId || "",
      reasoning: budgetEval.reasoning,
      proposedValue: { new_budget_cents: budgetEval.newBudgetCents },
      severity: "info",
    });
  }
  if (budgetEval?.shouldReduce) {
    actions.push({
      actionType: "reduce_budget",
      entityType: "campaign",
      entityId: budgetEval.campaignId || "",
      reasoning: budgetEval.reasoning,
      proposedValue: { new_budget_cents: budgetEval.newBudgetCents },
      severity: "critical",
    });
  }

  // Creative refresh
  if (refreshBrief?.shouldRefresh) {
    actions.push({
      actionType: "refresh_creative",
      entityType: "campaign",
      entityId: "",
      reasoning: refreshBrief.brief?.reason || "Creative fatigue detected",
      proposedValue: {
        suggested_angles: refreshBrief.brief?.angles || [],
        hook_patterns: refreshBrief.brief?.hookPatterns?.slice(0, 5) || [],
      },
      severity: "warning",
    });
  }

  return actions;
}
