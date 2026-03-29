/**
 * Budget advisor — campaign-level budget recommendations only.
 * Blot's job: decide WHEN to increase budget. Meta's job: allocate it internally.
 * Only two actions: increase (when performing well) or reduce (safety pause after CPA spike).
 */

import { calculateScaledBudget, canScaleVertically, shouldPauseAfterCPARise } from "@/playbooks/scalingPlaybook";

const MIN_DATA_DAYS = 7;           // Need 7+ days of data before recommending scale
const ROAS_MULTIPLIER = 1.5;       // ROAS must be 1.5x break-even to justify increase
const HEALTHY_STATUSES = ["healthy"];

/**
 * Evaluate whether campaign budget should be increased or reduced.
 * @param {{ campaign: { id, daily_budget_cents }, healthScore: { compositeHealth }, metrics: { roas, days_running, cpa_cents }, lastIncreaseDate?: string|Date, profileData?: { breakEvenROAS } }} params
 * @returns {{ shouldIncrease: boolean, shouldReduce: boolean, newBudgetCents?: number, previousBudgetCents?: number, reasoning: string }}
 */
export function evaluateBudget({ campaign, healthScore, metrics, lastIncreaseDate, profileData = {} }) {
  const currentBudget = campaign?.daily_budget_cents || 0;
  if (!currentBudget) return { shouldIncrease: false, shouldReduce: false, reasoning: "No budget data" };

  // Safety pause: CPA spiked after a recent increase
  if (lastIncreaseDate && metrics.previous_cpa_cents && metrics.cpa_cents) {
    if (shouldPauseAfterCPARise(metrics.cpa_cents, metrics.previous_cpa_cents)) {
      return {
        shouldIncrease: false,
        shouldReduce: true,
        newBudgetCents: metrics.previous_budget_cents || Math.round(currentBudget / 1.15),
        reasoning: `CPA rose ${(((metrics.cpa_cents - metrics.previous_cpa_cents) / metrics.previous_cpa_cents) * 100).toFixed(0)}% after last increase — recommend reverting budget`,
      };
    }
  }

  // Not enough data yet
  if ((metrics.days_running || 0) < MIN_DATA_DAYS) {
    return { shouldIncrease: false, shouldReduce: false, reasoning: `Need ${MIN_DATA_DAYS}+ days of data (currently ${metrics.days_running || 0})` };
  }

  // Campaign must be healthy
  if (!HEALTHY_STATUSES.includes(healthScore?.compositeHealth)) {
    return { shouldIncrease: false, shouldReduce: false, reasoning: `Campaign health is "${healthScore?.compositeHealth || "unknown"}" — not ready to scale` };
  }

  // Must wait between increases
  if (!canScaleVertically(lastIncreaseDate)) {
    return { shouldIncrease: false, shouldReduce: false, reasoning: "Too soon since last budget increase — wait 3 days between changes" };
  }

  // ROAS must exceed threshold
  const breakEvenROAS = profileData.breakEvenROAS || 0;
  const roasThreshold = breakEvenROAS * ROAS_MULTIPLIER;
  if (breakEvenROAS > 0 && (metrics.roas || 0) < roasThreshold) {
    return { shouldIncrease: false, shouldReduce: false, reasoning: `ROAS ${(metrics.roas || 0).toFixed(1)}x below ${roasThreshold.toFixed(1)}x threshold (${ROAS_MULTIPLIER}x break-even)` };
  }

  // All checks passed — recommend increase
  const newBudgetCents = calculateScaledBudget(currentBudget);
  return {
    shouldIncrease: true,
    shouldReduce: false,
    newBudgetCents,
    reasoning: `Healthy campaign, ROAS ${(metrics.roas || 0).toFixed(1)}x (break-even ${breakEvenROAS.toFixed(1)}x) — recommend 15% increase to $${(newBudgetCents / 100).toFixed(0)}/day`,
  };
}
