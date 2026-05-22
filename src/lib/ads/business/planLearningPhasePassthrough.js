/**
 * planLearningPhasePassthrough — strategy primitive for budget recommendations.
 *
 * Meta's learning phase requires 50 conversion events in 7 days per ad set
 * before the ad set exits learning and delivery stabilizes. This function
 * answers the strategic question: given a pool of available cash and a
 * projected cost per conversion, what daily × duration clears that gate?
 *
 * Source: Meta Help 112167992830700 (learning phase definition + 50 events / 7
 * days threshold).
 *
 * Use this as the PRIMARY input to budget recommendations. Stated-daily from
 * the user (after dividing monthly/weekly/lifetime down to a per-day rate) is
 * a SECONDARY comparison — the recommendation should anchor on the learning
 * floor, not on the arithmetic of the user's chosen period.
 */

const LEARNING_PHASE_EVENTS = 50;
const LEARNING_PHASE_DAYS = 7;

/**
 * @typedef {Object} LearningPassthroughPlan
 * @property {number} learning_floor_daily_cents — daily that hits 50 events / 7 days
 *   for the given CPA + ad set count. The recommended daily for learning sprint.
 * @property {number} learning_week_cost_cents — total cash needed for one
 *   learning-phase week at the floor (learning_floor_daily_cents × 7).
 * @property {number} runway_days_at_floor — how many full days the available
 *   cash buys at the learning floor. Floor (not ceil) so partial days don't
 *   over-promise.
 * @property {boolean} clears_learning_phase — true when cash buys ≥ 7 days at
 *   the floor. If false, the learning window slams shut before 50 events hit
 *   and the ad set goes Learning Limited indefinitely.
 * @property {number} events_projected_in_7_days — projected events Meta sees
 *   in the 7-day learning window at this configuration. Capped at 50 when
 *   clears_learning_phase is true; pro-rated when not.
 * @property {number} projected_cpa_cents — echoed back for callers that
 *   want to cite "at projected $X/sale, learning floor is $Y/day".
 * @property {number} ad_set_count — echoed back for transparency.
 */

/**
 * @param {Object} params
 * @param {number} params.totalCashCents — period-agnostic cash window. For
 *   monthly budgets pass the monthly amount; for lifetime pass the lifetime
 *   amount; for daily-rate inputs, pass daily × duration_days (the caller
 *   decides the runway window — typically 7 days for the learning sprint
 *   or the user's stated duration).
 * @param {number} params.projectedCpaCents — funnel-derived cost per event.
 *   Should come from the same source as learningPhaseViabilityCheck (caller
 *   is responsible for resolving funnel projection > break-even > industry
 *   benchmark — this primitive trusts whatever it's given).
 * @param {number} [params.adSetCount=1] — number of ad sets the budget will
 *   be split across. Each ad set needs its own 50 events / 7 days, so the
 *   total daily scales linearly.
 * @returns {LearningPassthroughPlan | null} null when inputs are unusable
 *   (missing CPA or non-positive cash) — caller decides UI fallback.
 */
export function planLearningPhasePassthrough({
  totalCashCents,
  projectedCpaCents,
  adSetCount = 1,
}) {
  if (
    !Number.isFinite(totalCashCents) || totalCashCents <= 0 ||
    !Number.isFinite(projectedCpaCents) || projectedCpaCents <= 0
  ) {
    return null;
  }

  const safeAdSetCount = Math.max(Math.floor(adSetCount) || 1, 1);

  // Learning floor: each ad set independently needs 50 × CPA / 7 per day.
  // ceil so we never under-budget; multiply by ad set count because Meta
  // tracks the 50/7 threshold per ad set, not per campaign.
  const learningFloorDailyCents =
    Math.ceil((LEARNING_PHASE_EVENTS * projectedCpaCents) / LEARNING_PHASE_DAYS) *
    safeAdSetCount;

  const learningWeekCostCents = learningFloorDailyCents * LEARNING_PHASE_DAYS;

  // Floor so we don't promise a day the cash can't fully fund. A partial
  // day at the floor means Meta sees a partial-day's spend, not a full
  // day's events — the projection has to honor that.
  const runwayDaysAtFloor = Math.floor(totalCashCents / learningFloorDailyCents);

  const clearsLearning = runwayDaysAtFloor >= LEARNING_PHASE_DAYS;

  // When clears_learning_phase is true, Meta sees the full 50 events inside
  // the 7-day window. When false, we pro-rate by how many days of the
  // window the cash actually funds.
  const eventsProjectedIn7Days = clearsLearning
    ? LEARNING_PHASE_EVENTS
    : Math.round((runwayDaysAtFloor / LEARNING_PHASE_DAYS) * LEARNING_PHASE_EVENTS);

  return {
    learning_floor_daily_cents: learningFloorDailyCents,
    learning_week_cost_cents: learningWeekCostCents,
    runway_days_at_floor: runwayDaysAtFloor,
    clears_learning_phase: clearsLearning,
    events_projected_in_7_days: eventsProjectedIn7Days,
    projected_cpa_cents: projectedCpaCents,
    ad_set_count: safeAdSetCount,
  };
}

export const LEARNING_PHASE_CONSTANTS = {
  EVENTS_THRESHOLD: LEARNING_PHASE_EVENTS,
  WINDOW_DAYS: LEARNING_PHASE_DAYS,
};
