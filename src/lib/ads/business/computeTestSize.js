/**
 * Test-size FACTS — derived from the user's own budget + projected cost per
 * result, NOT generic per-ad dollar rules.
 *
 * The real ceiling on how many ads (and therefore angles) you can test is
 * CONVERSIONS, not dollars: you can't tell whether one ad beat another until
 * each has accumulated enough results to rise above noise. So capacity is
 * bounded by the conversions the flight will actually produce at THIS budget and
 * THIS projected cost per result — which is exactly what changes between a $34
 * product and a $340 one.
 *
 * This function does NOT decide the counts. It hands Blot the grounded numbers
 * and the hard statistical/platform limits; Blot decides the final ad + angle
 * counts (leaning conservative — fewer ads means more signal each).
 *
 * Hard limits, all applied to the user's OWN projected volume (not generic):
 *   - min_conversions_per_ad: 25 over the flight — the floor to read one ad as a
 *     winner with any confidence (master Section 3 significance_thresholds,
 *     min_conversions_per_variant = 25 | confidence: HIGH).
 *   - learning_events_per_week: ~50 per ad set — Meta's learning-phase exit
 *     (Meta Business Help Center, "About the learning phase" | confidence: HIGH).
 *   - platform_max_ads_per_ad_set: 50 — Meta's hard cap per ad set.
 */

const MIN_CONVERSIONS_PER_AD = 25;
const LEARNING_EVENTS_PER_WEEK = 50;
const PLATFORM_MAX_ADS_PER_AD_SET = 50;

/**
 * @param {Object} params
 * @param {number} params.dailyBudgetCents
 * @param {number|null} params.projectedCpaCents - expected cost per result (funnel midpoint)
 * @param {number} [params.durationDays]
 * @param {number} [params.adSetCount]
 * @returns {Object} facts only — no decided ad/angle count
 */
export function computeTestSize({ dailyBudgetCents, projectedCpaCents, durationDays = 14, adSetCount = 1 }) {
  const budget = Number(dailyBudgetCents) || 0;
  const cpa = Number(projectedCpaCents) || 0;
  const days = Math.max(1, Number(durationDays) || 14);
  const sets = Math.max(1, Number(adSetCount) || 1);

  const totalSpendCents = budget * days;
  const projectedConversions = cpa > 0 ? totalSpendCents / cpa : 0;
  const weeks = days / 7;
  const perWeek = weeks > 0 ? projectedConversions / weeks : 0;
  const perWeekPerAdSet = perWeek / sets;

  // Ceiling: how many ads can EACH still clear the read threshold over the
  // flight. Unknown (null) without a CPA projection — Blot then reasons
  // qualitatively rather than from a fabricated number.
  const maxAdsForSignal = cpa > 0
    ? Math.max(1, Math.min(PLATFORM_MAX_ADS_PER_AD_SET, Math.floor(projectedConversions / MIN_CONVERSIONS_PER_AD)))
    : null;

  // How many ISOLATED test cells (separate ad sets) this budget can fund so
  // EACH clears Meta's ~50-events/week learning-phase floor. This is the
  // affordability gate for "Way A" angle isolation (one angle per ad set):
  // below 1, isolation is impossible — a separate ad set can't get a clean
  // read. NOT a decision and NOT a "worth it" threshold (no validated spend
  // flip point exists — see BLOT-ANGLE-CAPACITY-UNIFY.md §9). It is a hard
  // FLOOR: isolation is only even possible at or above the cell count it
  // returns. Default structure stays consolidated regardless; the choice to
  // isolate is LLM judgment gated by this fact. null when CPA is unknown.
  const affordableCleanCells = cpa > 0
    ? Math.floor(perWeek / LEARNING_EVENTS_PER_WEEK)
    : null;

  const round1 = (n) => Math.round(n * 10) / 10;

  return {
    projected_conversions_total: round1(projectedConversions),
    projected_conversions_per_week: round1(perWeek),
    projected_conversions_per_week_per_ad_set: round1(perWeekPerAdSet),
    min_conversions_per_ad: MIN_CONVERSIONS_PER_AD,
    learning_events_per_week: LEARNING_EVENTS_PER_WEEK,
    clears_learning_phase: perWeekPerAdSet >= LEARNING_EVENTS_PER_WEEK,
    // The most ads each of which still clears min_conversions_per_ad. Test AT OR
    // BELOW this; fewer = more signal each. null when CPA is unknown.
    max_ads_for_signal: maxAdsForSignal,
    // Hard FLOOR for separate-ad-set angle isolation (Way A). Isolation is only
    // possible when the plan would run ≤ this many isolated cells; consolidated
    // (Way B) is the default at every budget. null when CPA is unknown.
    affordable_clean_cells: affordableCleanCells,
    platform_max_ads_per_ad_set: PLATFORM_MAX_ADS_PER_AD_SET,
    duration_days: days,
  };
}

export { MIN_CONVERSIONS_PER_AD, LEARNING_EVENTS_PER_WEEK, PLATFORM_MAX_ADS_PER_AD_SET };
