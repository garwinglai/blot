/**
 * What a business's own Meta account says it converts: what the pixel recorded in the
 * last 28 days, and what past campaigns cost per result, grouped by objective. Their own
 * numbers or none, never a category guess. Pure; the caller does the I/O.
 */

import { formatMoney } from "@/lib/utils/money";
import { normalizeToBlotObjective } from "./objectiveMapping";
import { recommendedLearningDailyCents } from "./mathHelpers";

/** What Meta needs each week before an ad set stops guessing. */
const LEARNING_EVENTS_PER_WEEK = 50;

/** Meta conversion events that mean money changed hands on the site. */
const PURCHASE_EVENTS = ["PURCHASE"];
/** Events that mean someone handed over contact details. */
const LEAD_EVENTS = ["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"];

const sum = (volumes, keys) => keys.reduce((n, k) => n + (Number(volumes?.[k]) || 0), 0);

/**
 * What the owner's own pixel recorded in the last 28 days, reduced to one question: does
 * money change hands here, or do they collect details?
 *
 * ⚠️ Takes the already-resolved standard-event volumes, never raw event names. An event
 * named "Lead | Try Free" can fire on a button click, so counting names would report
 * clicks as signups.
 */
export function pixelSignal(volumes) {
  if (!volumes || typeof volumes !== "object") return null;
  const purchases = sum(volumes, PURCHASE_EVENTS);
  const leads = sum(volumes, LEAD_EVENTS);
  if (!purchases && !leads) {
    return { purchases_28d: 0, leads_28d: 0, records_nothing: true };
  }
  return { purchases_28d: purchases, leads_28d: leads, records_nothing: false };
}

/**
 * Can this budget buy enough of THIS result each week for Meta to learn, at what their
 * own past campaigns paid per result?
 *
 * ⚠️ Their own numbers or none. This divides spend they really spent by results they
 * really got. An objective they have never run reports `null`, never a category guess.
 */
export function reachAtBudget({ costPerResultCents, dailyBudgetCents }) {
  if (!(costPerResultCents > 0) || !(dailyBudgetCents > 0)) return null;
  const weekly = (dailyBudgetCents * 7) / costPerResultCents;
  return {
    weekly_results: Math.round(weekly * 10) / 10,
    clears_learning: weekly >= LEARNING_EVENTS_PER_WEEK,
    daily_to_clear_cents: recommendedLearningDailyCents(costPerResultCents, LEARNING_EVENTS_PER_WEEK),
  };
}

/**
 * What they have actually run, grouped by objective.
 *
 * ⚠️ By the campaign's declared objective, not by what happened to convert. A leads
 * campaign that caught one stray purchase is still a leads campaign.
 */
export function pastObjectives(adSets, currency = "USD", dailyBudgetCents = null) {
  const byObjective = new Map();
  for (const r of adSets || []) {
    const spend = Number(r?.performance?.spend_cents);
    if (!Number.isFinite(spend) || spend <= 0) continue;
    const objective = normalizeToBlotObjective(r?.campaign_objective) || "UNKNOWN";
    const at = byObjective.get(objective) || { objective, ad_sets: 0, spend_cents: 0, results: 0 };
    at.ad_sets += 1;
    at.spend_cents += spend;
    at.results += Number(r?.performance?.conversions) || 0;
    byObjective.set(objective, at);
  }
  return [...byObjective.values()]
    .sort((a, b) => b.spend_cents - a.spend_cents)
    .map((o) => {
      // Their real cost, not a category estimate. Null when nothing converted.
      const cpr = o.results > 0 ? Math.round(o.spend_cents / o.results) : null;
      const reach = reachAtBudget({ costPerResultCents: cpr, dailyBudgetCents });
      return {
        objective: o.objective,
        ad_sets: o.ad_sets,
        results: o.results,
        spend_display: formatMoney(o.spend_cents, currency),
        cost_per_result_display: cpr ? formatMoney(cpr, currency) : null,
        ...(reach ? {
          weekly_results_at_this_budget: reach.weekly_results,
          clears_learning: reach.clears_learning,
          daily_to_clear_learning_display: reach.daily_to_clear_cents
            ? formatMoney(reach.daily_to_clear_cents, currency) : null,
        } : {}),
      };
    });
}
