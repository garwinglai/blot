/**
 * Build 2-3 budget recommendation options for the intake budget step.
 * Each option includes a smart duration and plain-English description.
 * Pure deterministic — no AI calls.
 */

import { computeBudgetBreakdown } from "./budgetComputation";

const LEARNING_EVENTS = 50;
const fmt = (cents) => `$${Math.round(cents / 100)}`;

function smartDuration(dailyCents) {
  const monthly = dailyCents * 30;
  return computeBudgetBreakdown(monthly).durationDays;
}

function makeOption(id, dailyCents, durationDays, tag, description) {
  const totalCents = dailyCents * durationDays;
  return {
    id,
    dailyCents,
    durationDays,
    totalCents,
    dailyLabel: `${fmt(dailyCents)}/day`,
    detailLabel: `${durationDays} days · ${fmt(totalCents)} total`,
    label: `${fmt(dailyCents)}/day for ${durationDays} days (${fmt(totalCents)})`,
    tag,
    description,
  };
}

/**
 * @param {{ objectiveKey: string, costPerEventCents: number, industryCategory?: string, userBudget?: { dailyCents?: number, totalCents?: number } }} params
 * @returns {Array<{ id: string, dailyCents: number, durationDays: number, totalCents: number, label: string, tag: string, description: string }>}
 */
export function buildBlotRecommendations({ objectiveKey, costPerEventCents, userBudget, industryCategory }) {
  if (!costPerEventCents || costPerEventCents <= 0) return [];

  const eventName = objectiveKey === "OUTCOME_SALES" ? "sale"
    : objectiveKey === "OUTCOME_LEADS" ? "lead" : "click";
  const costDisplay = costPerEventCents >= 100
    ? `$${Math.round(costPerEventCents / 100)}`
    : `$${(costPerEventCents / 100).toFixed(2)}`;
  const industryLabel = industryCategory || "your industry";

  const recDaily = Math.ceil((LEARNING_EVENTS * costPerEventCents) / 7);
  const budgetFriendlyDaily = Math.ceil((25 * costPerEventCents) / 7);
  const recDuration = smartDuration(recDaily);
  const bfDuration = smartDuration(budgetFriendlyDaily);

  const options = [
    makeOption("blot_recommended", recDaily, recDuration, "Recommended",
      `A ${eventName} costs ~${costDisplay} in ${industryLabel}. Meta needs ~50 in the first week to optimize your ads.`),
    makeOption("blot_budget_friendly", budgetFriendlyDaily, bfDuration, "Budget-friendly",
      `Same ~${costDisplay} per ${eventName}. Gives Meta 2 weeks to learn instead of 1 — slower start, same destination.`),
  ];

  // Option 3: user's stated budget (only if provided and meaningfully different)
  if (userBudget) {
    let userDaily = userBudget.dailyCents;
    if (!userDaily && userBudget.totalCents) {
      userDaily = computeBudgetBreakdown(userBudget.totalCents).dailyCents;
    }
    if (userDaily && userDaily > 0) {
      const tooClose = options.some((o) => Math.abs(o.dailyCents - userDaily) < 500);
      if (!tooClose) {
        const userDuration = smartDuration(userDaily);
        const weeklyEvents = (userDaily * 7) / costPerEventCents;
        const weeksToLearn = weeklyEvents > 0 ? Math.ceil(LEARNING_EVENTS / weeklyEvents) : null;
        const desc = weeklyEvents >= LEARNING_EVENTS
          ? `At ~${costDisplay} per ${eventName}, your budget drives ~${Math.round(weeklyEvents)}/week — Meta can fully optimize.`
          : weeklyEvents >= 25
            ? `At ~${costDisplay} per ${eventName}, that's ~${Math.round(weeklyEvents)}/week. Meta needs 50 to optimize, so learning takes ~${weeksToLearn} weeks.`
            : `At ~${costDisplay} per ${eventName}, that's ~${Math.round(weeklyEvents)}/week. Limited data at this level — learning will be slow.`;
        const userOpt = makeOption("blot_user_budget", userDaily, userDuration, "Your budget", desc);

        // If user budget is above recommended, put it first
        if (userDaily > recDaily) {
          options.unshift(userOpt);
        } else {
          options.push(userOpt);
        }
      }
    }
  }

  return options;
}
