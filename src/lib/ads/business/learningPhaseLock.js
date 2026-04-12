/**
 * Guards against campaign modifications that reset Meta's learning phase.
 * Meta resets learning on: budget change >20%, targeting change, bid strategy change, pause >7 days.
 */

/**
 * Check if a proposed modification should be blocked during learning.
 * @param {Object} params
 * @param {string} params.learningStatus - "LEARNING" | "SUCCESS" | "LEARNING_LIMITED" or null
 * @param {string} params.action - one of: budget_change, targeting_change, bid_strategy_change, creative_swap, pause
 * @param {Object} [params.details] - action-specific details
 * @param {number} [params.details.oldBudgetCents]
 * @param {number} [params.details.newBudgetCents]
 * @returns {{ blocked: boolean, reason: string|null, canOverride: boolean }}
 */
export function checkLearningPhaseLock({ learningStatus, action, details = {} }) {
  if (learningStatus !== "LEARNING") {
    return { blocked: false, reason: null, canOverride: false };
  }

  if (action === "budget_change" && details.oldBudgetCents && details.newBudgetCents) {
    const changePct = Math.abs(details.newBudgetCents - details.oldBudgetCents) / details.oldBudgetCents;
    if (changePct <= 0.20) {
      return { blocked: false, reason: null, canOverride: false };
    }
    return {
      blocked: true,
      reason: `Changing budget by ${Math.round(changePct * 100)}% will reset Meta's learning phase. Meta needs to re-learn who your buyers are, costing more time and money. Budget changes under 20% are safe.`,
      canOverride: true,
    };
  }

  if (action === "targeting_change") {
    return {
      blocked: true,
      reason: "Changing targeting resets Meta's learning phase. Meta will lose all progress finding your audience and start over.",
      canOverride: true,
    };
  }

  if (action === "bid_strategy_change") {
    return {
      blocked: true,
      reason: "Changing bid strategy resets Meta's learning phase. Let the current strategy finish learning before switching.",
      canOverride: true,
    };
  }

  if (action === "creative_swap") {
    return {
      blocked: false,
      reason: "Adding or removing creative during learning may cause a partial reset. Meta adjusts delivery across all active ads.",
      canOverride: true,
    };
  }

  if (action === "pause") {
    return {
      blocked: false,
      reason: "Pausing for more than 7 days resets Meta's learning phase. If you need to pause, try to keep it under 7 days.",
      canOverride: true,
    };
  }

  return { blocked: false, reason: null, canOverride: false };
}

/**
 * Classify what kind of learning-reset actions a plan change represents.
 * @param {Object} oldPlan
 * @param {Object} newPlan
 * @returns {Array<{ action: string, details?: Object }>}
 */
export function classifyPlanChange(oldPlan, newPlan) {
  const changes = [];

  if (oldPlan.budget_cents !== newPlan.budget_cents) {
    changes.push({
      action: "budget_change",
      details: { oldBudgetCents: oldPlan.budget_cents, newBudgetCents: newPlan.budget_cents },
    });
  }

  const oldAudience = JSON.stringify(oldPlan.audience || {});
  const newAudience = JSON.stringify(newPlan.audience || {});
  if (oldAudience !== newAudience) {
    changes.push({ action: "targeting_change" });
  }

  if (oldPlan.objective !== newPlan.objective) {
    changes.push({ action: "bid_strategy_change" });
  }

  return changes;
}
