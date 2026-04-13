/**
 * Build personalized budget options based on user's stated budget.
 * Shows user's budget first, then Blot's recommended tiers.
 * Pure deterministic — no AI calls.
 */

import { computeBudgetBreakdown } from "./budgetComputation";
import {
  MIN_DAILY_BY_OBJECTIVE,
  RECOMMENDED_DAILY_BY_OBJECTIVE,
} from "@/playbooks/budgetAdequacyPlaybook";
import { OBJECTIVE_BUDGET_KNOWLEDGE } from "@/playbooks/objectivePlacementPlaybook";

const OBJECTIVE_LABELS = {
  OUTCOME_SALES: "Sales",
  OUTCOME_LEADS: "Leads",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
};

const LADDER = ["OUTCOME_SALES", "OUTCOME_LEADS", "OUTCOME_TRAFFIC"];

const fmt = (cents) => `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function resolveToTotalCents({ amountCents, period }) {
  if (period === "daily") return amountCents * 14;
  if (period === "weekly") return amountCents * 2;
  // "lifetime", "total", "ambiguous", "monthly" → treat as total
  return amountCents;
}

function makeOption(id, dailyCents, durationDays, description, recommended = false, fromUser = false) {
  const total = dailyCents * durationDays;
  const suffix = fromUser ? " · from your budget" : "";
  return {
    id,
    dailyCents,
    durationDays,
    label: `${fmt(dailyCents)}/day for ${durationDays} days (${fmt(total)}${suffix})`,
    description,
    ...(recommended && { recommended: true }),
  };
}

function getAdequacyNote(dailyCents, objectiveKey) {
  const knowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective?.[objectiveKey];
  if (!knowledge) return "No conversion threshold — optimizes for reach";
  if (dailyCents >= knowledge.minDailyCentsForLearning) {
    return "Hits the 50-event threshold — the algorithm can fully optimize for your best customers";
  }
  const weeklyEvents = Math.round((dailyCents * 7 / knowledge.typicalCostPerEventCents) * 10) / 10;
  return `~${weeklyEvents} ${knowledge.eventType}/week — below 50 for full optimization, but enough to start testing`;
}

/**
 * Build personalized budget options for a given objective.
 * @param {{ amountCents: number, period: string }} extractedBudget
 * @param {string} objectiveKey - e.g. "OUTCOME_SALES"
 * @param {string} [businessModel] - "product"|"service"|"mixed"|"saas"|"creator"|"nonprofit"
 * @returns {{ options: Array, ladderTip: string|null }}
 */
export function buildPersonalizedBudgetOptions(extractedBudget, objectiveKey, businessModel = null) {
  const totalCents = resolveToTotalCents(extractedBudget);
  const breakdown = computeBudgetBreakdown(totalCents);
  const userDaily = breakdown.dailyCents;
  const userDays = breakdown.durationDays;

  // Enforce objective minimum: reduce duration rather than showing below-minimum daily
  const minDaily = MIN_DAILY_BY_OBJECTIVE[objectiveKey] ?? 500;
  let adjustedDaily = userDaily;
  let adjustedDays = userDays;

  if (userDaily < minDaily && totalCents >= minDaily) {
    adjustedDays = Math.floor(totalCents / minDaily);
    adjustedDaily = Math.round(totalCents / adjustedDays);
  }

  const canAffordObjective = totalCents >= minDaily;

  const recDaily = RECOMMENDED_DAILY_BY_OBJECTIVE[objectiveKey] ?? 10000;
  const recDuration = 14;

  const stretchDaily = recDaily * 2;
  const stretchDuration = 21;

  const options = [];

  if (adjustedDaily >= stretchDaily) {
    options.push(makeOption("budget_user", adjustedDaily, adjustedDays, getAdequacyNote(adjustedDaily, objectiveKey), true, true));
    const bigStretchDaily = adjustedDaily * 2;
    options.push(makeOption("budget_stretch", bigStretchDaily, 21, getAdequacyNote(bigStretchDaily, objectiveKey)));
  } else if (adjustedDaily >= recDaily) {
    options.push(makeOption("budget_user", adjustedDaily, adjustedDays, getAdequacyNote(adjustedDaily, objectiveKey), true, true));
    options.push(makeOption("budget_stretch", stretchDaily, stretchDuration, getAdequacyNote(stretchDaily, objectiveKey)));
  } else {
    if (canAffordObjective) {
      options.push(makeOption("budget_user", adjustedDaily, adjustedDays, getAdequacyNote(adjustedDaily, objectiveKey), false, true));
    }
    options.push(makeOption("budget_recommended", recDaily, recDuration, getAdequacyNote(recDaily, objectiveKey), true));
    options.push(makeOption("budget_stretch", stretchDaily, stretchDuration, getAdequacyNote(stretchDaily, objectiveKey)));
  }

  // Ladder tip: business-model-aware
  const knowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective?.[objectiveKey];
  let ladderTip = null;
  const isProductBusiness = businessModel === "product" || businessModel === "mixed";

  if (knowledge && adjustedDaily < knowledge.minDailyCentsForLearning) {
    if (isProductBusiness) {
      // Product/mixed: never suggest Traffic — Sales finds buyers, not clickers
      ladderTip = `Tip: Learning will be slower at ${fmt(totalCents)}, but Sales is the right objective — Meta learns who buys, not just who clicks.`;
    } else if (businessModel === "service" && userDaily >= 1000) {
      // Service above $10/day: stay on Leads
      ladderTip = `Tip: Leads is still the right objective at ${fmt(totalCents)} — it finds people ready to inquire or book.`;
    } else {
      // SaaS, service at micro budgets, unknown: original ladder logic
      const ladderIdx = LADDER.indexOf(objectiveKey);
      if (ladderIdx >= 0) {
        for (let i = ladderIdx + 1; i < LADDER.length; i++) {
          const altKnowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective?.[LADDER[i]];
          if (altKnowledge && userDaily >= altKnowledge.minDailyCentsForLearning) {
            const altLabel = OBJECTIVE_LABELS[LADDER[i]];
            ladderTip = `Tip: With ${fmt(totalCents)}, a ${altLabel} campaign gives Meta enough data to optimize.`;
            break;
          }
        }
      }
    }
  }

  return { options, ladderTip };
}
