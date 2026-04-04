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
export function buildBlotRecommendations({ objectiveKey, costPerEventCents, userBudget }) {
  if (!costPerEventCents || costPerEventCents <= 0) return [];

  const recDaily = Math.ceil((LEARNING_EVENTS * costPerEventCents) / 7);
  const budgetFriendlyDaily = Math.ceil((25 * costPerEventCents) / 7);
  const recDuration = smartDuration(recDaily);
  const bfDuration = smartDuration(budgetFriendlyDaily);

  const options = [
    makeOption("blot_recommended", recDaily, recDuration, "Recommended",
      "Meta finds your ideal customers within the first week. Ads get cheaper and more consistent after that."),
    makeOption("blot_budget_friendly", budgetFriendlyDaily, bfDuration, "Budget-friendly",
      "Takes longer to dial in. Your ads still work, but costs will be less predictable early on."),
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
        const desc = weeklyEvents >= LEARNING_EVENTS
          ? "Your budget is solid — Meta can fully optimize your ads."
          : weeklyEvents >= 25
            ? "Learning will be slower, but you're building the right data."
            : "Limited data at this level, but still finds buyers, not just clickers.";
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
