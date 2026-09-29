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
/**
 * A cost per result, rounded the way Meta reports it: whole cents from $1 up, and under $1 to a
 * hundredth of a cent. Engagements and visits cost pennies, where a whole cent is a 20 to 30% swing
 * (3.6 cents read as 4 is "33% over" a 3 cent goal that is really 19% over). Shown to the owner at
 * two decimals like Ads Manager; kept finer so a verdict is never decided by rounding.
 */
export function roundCostCents(cents) {
  if (!Number.isFinite(cents)) return null;
  return cents < 100 ? Math.round(cents * 100) / 100 : Math.round(cents);
}

export function projectCpaFromFunnel({ cpmCents, ctrPct, cvrPct } = {}) {
  if (!cpmCents || cpmCents <= 0) return null;
  if (!ctrPct || ctrPct <= 0) return null;
  if (!cvrPct || cvrPct <= 0) return null;
  // CTR and CVR are percents; ×0.01 each → ×0.0001 combined.
  const fractionConverting = (ctrPct / 100) * (cvrPct / 100);
  if (fractionConverting <= 0) return null;
  return roundCostCents(cpmCents / (fractionConverting * 1000));
}

/**
 * Project CPA as a range, not a single number, using the CPM low/high band
 * from industry benchmarks. CPM is the largest source of cost variance — it
 * swings ~2x between cheap and expensive auctions for the same industry —
 * so the honest projection is a range, not a point estimate.
 *
 * Returns `{ low, mid, high }` in cents, or null when inputs are invalid.
 * `mid` is priced at the estimate's own middle CPM when given, the same CPM the views read
 * uses, else the arithmetic midpoint of low and high.
 *
 * Confidence band rationale: showing "Projected CPA $5–$10" is more honest
 * than "Projected CPA $7.50" because the underlying CPM benchmark IS a range
 * (sourced from WordStream / Triple Whale / SuperAds). Compressing it to a
 * single number hides real uncertainty the user should know about when
 * judging whether an industry is viable for their margin.
 *
 * CTR/CVR variance is intentionally NOT compounded into this band — the
 * industry benchmark sources publish point estimates, not ranges, for those
 * metrics. Inventing CTR/CVR variance to widen the band would be fabricated
 * uncertainty, the opposite of what a confidence interval is for.
 *
 * @param {Object} params
 * @param {number} params.cpmLowCents
 * @param {number} params.cpmHighCents
 * @param {number} params.ctrPct
 * @param {number} params.cvrPct
 * @returns {{ low: number, mid: number, high: number } | null}
 */
export function projectCpaRangeFromFunnel({ cpmLowCents, cpmMidCents = null, cpmHighCents, ctrPct, cvrPct } = {}) {
  if (!cpmLowCents || cpmLowCents <= 0) return null;
  if (!cpmHighCents || cpmHighCents <= 0) return null;
  if (cpmHighCents < cpmLowCents) return null;
  const low = projectCpaFromFunnel({ cpmCents: cpmLowCents, ctrPct, cvrPct });
  const high = projectCpaFromFunnel({ cpmCents: cpmHighCents, ctrPct, cvrPct });
  if (low == null || high == null) return null;
  const midCpm = cpmMidCents >= cpmLowCents && cpmMidCents <= cpmHighCents ? cpmMidCents : Math.round((cpmLowCents + cpmHighCents) / 2);
  const mid = projectCpaFromFunnel({
    cpmCents: midCpm,
    ctrPct,
    cvrPct,
  });
  return { low, mid, high };
}

/**
 * The recommended learning-phase daily budget, rounded UP to a clean $5.
 *
 * This is the ONE function every surface uses to turn a projected CPA into a
 * daily budget, so the chat budget advice and the committed plan can't round
 * differently. `calculateMinBudgetForLearning` gives the raw floor; the $5
 * rounding makes it a dollar amount the user can type back, and rounding UP
 * (never nearest) guarantees the number still clears the floor — rounding
 * down could hand back a budget that silently fails the learning phase and
 * degrades the plan's optimization event.
 *
 * @param {number} cpaCents - Projected CPA in cents (the midpoint estimate)
 * @param {number} [eventsPerWeek=50]
 * @returns {number|null} Daily budget in cents, or null when cpa is invalid.
 */
export function recommendedLearningDailyCents(cpaCents, eventsPerWeek = 50) {
  const floor = calculateMinBudgetForLearning(cpaCents, eventsPerWeek);
  if (!floor) return null;
  return Math.ceil(floor / 500) * 500;
}

/**
 * Deterministic plan-level projection at a CHOSEN budget + duration, off a
 * single canonical CPA (the midpoint estimate from the budget cascade).
 *
 * This is the ONE rollup both the chat budget advisor and the plan builder
 * call. Feeding every surface the same `cpaCents` (budgetRec.projected_cpa_cents,
 * the midpoint) means "projected sales/week", "total spend", and the
 * learning-phase floor never disagree within one conversation.
 *
 * @param {Object} p
 * @param {number} p.cpaCents            Canonical projected CPA (midpoint), cents
 * @param {number} p.dailyBudgetCents    Chosen daily budget, cents
 * @param {number} p.durationDays        Flight length, days
 * @param {number} [p.learningEvents=50] Events to exit Meta's learning phase
 * @param {number} [p.learningDays=7]    Window Meta needs to exit learning
 * @returns {{ total_spend_cents: number, projected_conversions: number,
 *   projected_weekly_conversions: number, learning_floor_daily_cents: number,
 *   clears_learning_phase: boolean, days_to_learning_exit: number|null } | null}
 */
export function projectPlanEconomics({
  cpaCents,
  dailyBudgetCents,
  durationDays,
  learningEvents = 50,
  learningDays = 7,
} = {}) {
  if (!(cpaCents > 0) || !(dailyBudgetCents > 0) || !(durationDays > 0)) return null;
  const totalSpendCents = dailyBudgetCents * durationDays;
  const projectedConversions = totalSpendCents / cpaCents;
  const weeklyConversions = (dailyBudgetCents * 7) / cpaCents;
  const learningFloorDailyCents = calculateMinBudgetForLearning(cpaCents, learningEvents);
  const eventsPerDay = dailyBudgetCents / cpaCents;
  const daysToExit = eventsPerDay > 0 ? Math.ceil(learningEvents / eventsPerDay) : null;
  return {
    total_spend_cents: Math.round(totalSpendCents),
    // One decimal — "24.3 sales/week" reads honest without false precision.
    projected_conversions: Math.round(projectedConversions * 10) / 10,
    projected_weekly_conversions: Math.round(weeklyConversions * 10) / 10,
    learning_floor_daily_cents: learningFloorDailyCents,
    clears_learning_phase: weeklyConversions >= learningEvents,
    days_to_learning_exit: daysToExit,
  };
}

