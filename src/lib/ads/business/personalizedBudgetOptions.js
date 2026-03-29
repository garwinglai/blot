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
  // "total", "ambiguous", "monthly" → treat as total
  return amountCents;
}

function makeOption(id, dailyCents, durationDays, description, recommended = false) {
  const total = dailyCents * durationDays;
  return {
    id,
    dailyCents,
    durationDays,
    label: `${fmt(dailyCents)}/day for ${durationDays} days (${fmt(total)})`,
    description,
    ...(recommended && { recommended: true }),
  };
}

function getAdequacyNote(dailyCents, objective) {
  const min = MIN_DAILY_BY_OBJECTIVE[objective] ?? 2000;
  const rec = RECOMMENDED_DAILY_BY_OBJECTIVE[objective] ?? 10000;
  if (dailyCents < min) return "Below the 50-event threshold — you can still test, but the algorithm won't fully optimize";
  if (dailyCents < rec) return "Below the 50-event mark — some data, but learning will be slower";
  return "Hits the 50-event threshold — the algorithm can fully optimize for your best customers";
}

/**
 * Build personalized budget options for a given objective.
 * @param {{ amountCents: number, period: string }} extractedBudget
 * @param {string} objectiveKey - e.g. "OUTCOME_SALES"
 * @returns {{ options: Array, ladderTip: string|null }}
 */
export function buildPersonalizedBudgetOptions(extractedBudget, objectiveKey) {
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
  const recTotal = recDaily * 14;
  const recBreakdown = computeBudgetBreakdown(recTotal);

  const stretchDaily = recDaily * 2;
  const stretchTotal = stretchDaily * 21;
  const stretchBreakdown = computeBudgetBreakdown(stretchTotal);

  const options = [];

  if (adjustedDaily >= stretchDaily) {
    // User's budget exceeds stretch — just show theirs + a higher stretch
    options.push(makeOption("budget_user", adjustedDaily, adjustedDays, getAdequacyNote(adjustedDaily, objectiveKey), true));
    const bigStretch = adjustedDaily * 2;
    const bigBreakdown = computeBudgetBreakdown(bigStretch * 21);
    options.push(makeOption("budget_stretch", bigBreakdown.dailyCents, bigBreakdown.durationDays, "Aggressive scaling — maximize reach and learning speed"));
  } else if (adjustedDaily >= recDaily) {
    // User's budget meets recommended — mark theirs recommended, show stretch
    options.push(makeOption("budget_user", adjustedDaily, adjustedDays, getAdequacyNote(adjustedDaily, objectiveKey), true));
    options.push(makeOption("budget_stretch", stretchBreakdown.dailyCents, stretchBreakdown.durationDays, "Well above the threshold — faster learning and room for creative testing"));
  } else {
    // User's budget below recommended — show user option only if it meets objective minimum
    if (canAffordObjective) {
      options.push(makeOption("budget_user", adjustedDaily, adjustedDays, getAdequacyNote(adjustedDaily, objectiveKey)));
    }
    options.push(makeOption("budget_recommended", recBreakdown.dailyCents, recBreakdown.durationDays, "Hits the 50-event mark — enough data for the algorithm to optimize", true));
    options.push(makeOption("budget_stretch", stretchBreakdown.dailyCents, stretchBreakdown.durationDays, "Well above the threshold — faster learning and room for creative testing"));
  }

  // Ladder tip: suggest a cheaper objective if budget is too low
  const knowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective?.[objectiveKey];
  let ladderTip = null;
  if (knowledge && adjustedDaily < knowledge.minDailyCentsForLearning) {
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

  return { options, ladderTip };
}
