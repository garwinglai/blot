/**
 * Deterministic ad math — Blot uses these, never AI-calculated.
 * All values in cents (AOV, CPA, budgets).
 */

/**
 * Break-even ROAS = 100 / marginPercent.
 * e.g. 40% margin → ROAS 2.5.
 * @param {number} marginPercent - Gross margin (0–100)
 * @returns {number}
 */
export function calculateBreakEvenROAS(marginPercent) {
  if (!marginPercent || marginPercent <= 0) return 0;
  return 100 / marginPercent;
}

/**
 * Break-even CPA = AOV × (margin/100).
 * Max CPA you can pay per order while breaking even.
 * @param {number} aovCents - Average order value in cents
 * @param {number} marginPercent - Gross margin (0–100)
 * @returns {number} Break-even CPA in cents
 */
export function calculateBreakEvenCPA(aovCents, marginPercent) {
  if (!aovCents || aovCents < 0 || !marginPercent || marginPercent <= 0) return 0;
  return Math.round(aovCents * (marginPercent / 100));
}

/**
 * Min daily budget for Meta learning phase (~50 events/week).
 * Optional seasonMultiplier scales the effective CPA up/down so the floor
 * stays honest in Q4 (CPMs +30-40%) and Q1 (CPMs -15-20%). When omitted,
 * defaults to 1.0 (annual-average behavior).
 * @param {number} targetCPACents - Target CPA in cents
 * @param {number} [eventsPerWeek=50] - Events needed to exit learning
 * @param {number} [seasonMultiplier=1.0] - CPM seasonality multiplier
 * @returns {number} Min daily budget in cents
 */
export function calculateMinBudgetForLearning(targetCPACents, eventsPerWeek = 50, seasonMultiplier = 1.0) {
  if (!targetCPACents || targetCPACents <= 0) return 0;
  const effectiveCpa = targetCPACents * (seasonMultiplier || 1.0);
  return Math.ceil((effectiveCpa * eventsPerWeek) / 7);
}

/**
 * Project cost-per-acquisition from funnel mechanics.
 *
 *   CPA = CPM ÷ (CTR × CVR × 1000)
 *
 * This is the mechanical truth of how Meta's auction works: you pay per 1,000
 * impressions, a fraction click, a fraction of those buy. CPA is the
 * cost-per-impression amortized over the conversion funnel.
 *
 * IMPORTANT: this is the only honest CPA projection. Formulas like
 * `price ÷ industry_avg_roas` are circular — they assume you'll match
 * industry-average ROAS at any budget, which is unfounded. Real CPA depends
 * on how Meta charges (CPM) and how your ad converts (CTR, CVR), not on what
 * your product costs.
 *
 * Inputs come from `resolveCalibratedMetrics`: cascade-resolved benchmarks
 * (platform → industry × objective → industry-pooled → cross-industry),
 * Bayesian-blended with the user's past campaign data when available, and
 * AOV-bracket segmented for CVR. Single source of truth used by both intake
 * (BudgetImpactSimulator) and plan generation (computeProfitabilityCheck).
 *
 * @param {Object} params
 * @param {number} params.cpmCents - Cost per 1,000 impressions, in cents
 * @param {number} params.ctrPct - Click-through rate, as a percent (e.g. 2.13)
 * @param {number} params.cvrPct - Conversion rate from click to event, as a percent (e.g. 1.80)
 * @returns {number|null} Projected CPA in cents, or null when inputs are missing/invalid.
 */
export function projectCpaFromFunnel({ cpmCents, ctrPct, cvrPct } = {}) {
  if (!cpmCents || cpmCents <= 0) return null;
  if (!ctrPct || ctrPct <= 0) return null;
  if (!cvrPct || cvrPct <= 0) return null;
  // CTR and CVR are percents; ×0.01 each → ×0.0001 combined.
  const fractionConverting = (ctrPct / 100) * (cvrPct / 100);
  if (fractionConverting <= 0) return null;
  return Math.round(cpmCents / (fractionConverting * 1000));
}

/**
 * Min budget options by duration — highlights 50 events, not daily $.
 * @param {number} targetCPACents - Target CPA in cents
 * @param {number} [totalEvents=50] - Events needed to exit learning
 * @returns {{ weeks: number; dailyCents: number; weeklyCents: number }[]}
 */
export function getMinBudgetOptionsForLearning(targetCPACents, totalEvents = 50) {
  if (!targetCPACents || targetCPACents <= 0) return [];
  const totalCents = targetCPACents * totalEvents;
  return [1, 2, 4].map((weeks) => {
    const weeklyCents = Math.ceil(totalCents / weeks);
    const dailyCents = Math.ceil(weeklyCents / 7);
    return { weeks, dailyCents, weeklyCents };
  });
}
