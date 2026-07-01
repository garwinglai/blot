/**
 * Ad set count — decides whether to run 1 ad set (prospecting only) or 2
 * (prospecting + retention).
 *
 * 2026 Meta reality: fewer ad sets is better. Advantage+ Audience handles
 * audience diversity inside a single ad set; fragmenting into multiple
 * ad sets disqualifies each from Advantage+ state and splinters the 50-
 * conversions-per-week learning signal. We default to 1.
 *
 * A second (retention) ad set is worth the fragmentation ONLY when:
 *   1. retention economics actually exist (repeat rate ≥ 25%)
 *   2. the cohort is big enough to drive a meaningful audience (≥ 500)
 *   3. Meta will have a usable Custom Audience (match count ≥ 1,000)
 *   4. the budget can clear the learning phase on BOTH ad sets independently
 *
 * The 25% repeat-rate threshold is OPINION anchored in DTC benchmarks
 * (typical retention advertisers show 20–35%). 500-customer cohort and
 * 1,000-match floors are FACT from Meta's documented audience minimums.
 *
 * Pure function. No I/O. No external calls.
 */

import { calculateMinBudgetForLearning } from "./mathHelpers";
import { getAverageSeasonalityForRange } from "./seasonality";

const REPEAT_RATE_THRESHOLD = 0.25;       // OPINION (DTC benchmark)
const MIN_COHORT_SIZE = 1000;             // OPINION (meaningful retention audience)
const LEARNING_EVENTS_PER_WEEK = 50;      // FACT (Meta learning threshold)
const RETENTION_BUDGET_SPLIT = 0.25;      // OPINION (75/25 default split)

/**
 * Quality veto: when Meta has reported a real match count, reject the
 * retention ad set if the match rate falls below this floor. Meta's normal
 * hashed-list match rate runs 40–60%. Below 40% signals data quality issues
 * (invalid emails, stale list, formatting problems) — agency best practice
 * is to fix the list before spending on retention. The veto does NOT apply
 * during intake (when match_count is null/unknown) — plan stays stable
 * until real data is available at plan-push time.
 */
const MATCH_RATE_VETO_THRESHOLD = 0.40;   // OPINION anchored in Meta's 40–60% typical range

/**
 * Rationale codes — machine-readable so Phase 5 UI can render decision
 * explanations without re-running the tree.
 */
export const AdSetCountReason = Object.freeze({
  RETENTION_JUSTIFIED: "retention_justified",
  NO_COHORT: "no_cohort",
  LOW_REPEAT_RATE: "low_repeat_rate",
  SMALL_COHORT: "small_cohort",
  LOW_MATCH_QUALITY: "low_match_quality",
  BUDGET_INSUFFICIENT: "budget_insufficient",
});

/**
 * @param {Object} params
 * @param {number} params.cohortRepeatRate  — fraction 0..1 of cohort with >1 order
 * @param {number} params.cohortSize        — count of unique product-cohort customers
 * @param {number} params.cohortMatchCount  — Meta's approximate_count for the cohort CA
 * @param {number} params.dailyBudgetCents  — total daily budget for the campaign
 * @param {number} params.targetCpaCents    — target CPA for the campaign
 * @param {string|Date} [params.launchDate] — campaign start (ISO/Date); used for seasonality
 * @param {number} [params.durationDays]    — campaign run length; used for seasonality
 * @returns {{ count: 1 | 2, retentionEligible: boolean, reason: string }}
 */
export function computeAdSetCount({
  cohortRepeatRate,
  cohortSize,
  cohortMatchCount,
  dailyBudgetCents,
  targetCpaCents,
  launchDate,
  durationDays,
}) {
  const rate = Number(cohortRepeatRate);
  const size = Number(cohortSize);
  const match = Number(cohortMatchCount);
  const daily = Number(dailyBudgetCents);
  const cpa = Number(targetCpaCents);

  // Gate 1 — any meaningful cohort at all? No Shopify, no upload, no data.
  if (!Number.isFinite(size) || size <= 0) {
    return { count: 1, retentionEligible: false, reason: AdSetCountReason.NO_COHORT };
  }

  // Gate 2 — cohort is big enough to target.
  if (size < MIN_COHORT_SIZE) {
    return { count: 1, retentionEligible: false, reason: AdSetCountReason.SMALL_COHORT };
  }

  // Gate 3 — retention economics exist.
  if (!Number.isFinite(rate) || rate < REPEAT_RATE_THRESHOLD) {
    return { count: 1, retentionEligible: false, reason: AdSetCountReason.LOW_REPEAT_RATE };
  }

  // Gate 4 — quality veto. Only enforced when match_count is actually known
  // (Meta has finished matching). During intake (match null/missing), skip
  // this gate so the plan stays stable. At plan-push time, a low match rate
  // signals data quality issues and blocks the retention carve-out.
  if (Number.isFinite(match) && match > 0) {
    const matchRate = match / size;
    if (matchRate < MATCH_RATE_VETO_THRESHOLD) {
      return { count: 1, retentionEligible: false, reason: AdSetCountReason.LOW_MATCH_QUALITY };
    }
  }

  // Gate 5 — both ad sets can clear the learning phase on their allocation.
  // Prospecting gets (1 - RETENTION_SPLIT) of daily budget; retention gets
  // RETENTION_SPLIT. Each must independently reach the min budget for 50
  // events/week at the target CPA.
  if (!Number.isFinite(daily) || !Number.isFinite(cpa) || cpa <= 0 || daily <= 0) {
    return { count: 1, retentionEligible: false, reason: AdSetCountReason.BUDGET_INSUFFICIENT };
  }
  // Forward-projecting learning floor: in Q4, CPMs spike 30-40% which means
  // the same dollar buys fewer events. The 50-events/week floor stays the
  // same; the *budget* needed to clear it scales with the season multiplier.
  const { multiplier: seasonMult } = launchDate
    ? getAverageSeasonalityForRange({ startDate: launchDate, durationDays })
    : { multiplier: 1.0 };
  const minPerAdSet = calculateMinBudgetForLearning(cpa, LEARNING_EVENTS_PER_WEEK, seasonMult);
  const prospectingSpend = daily * (1 - RETENTION_BUDGET_SPLIT);
  const retentionSpend = daily * RETENTION_BUDGET_SPLIT;
  if (prospectingSpend < minPerAdSet || retentionSpend < minPerAdSet) {
    return { count: 1, retentionEligible: false, reason: AdSetCountReason.BUDGET_INSUFFICIENT };
  }

  return { count: 2, retentionEligible: true, reason: AdSetCountReason.RETENTION_JUSTIFIED };
}

/**
 * Feasibility + validity clamp for a retention ad set — gates 4 + 5 only
 * (match quality + budget-sustains-both). These are MATH/PLATFORM facts, not
 * the "is retention worth it?" judgment (gates 1–3, which is the strategist's
 * call). The unified model lets the LLM decide worth-it and uses this to clamp:
 * even when the strategist wants retention, we can't build it if the matched
 * audience is too low-quality or the budget can't clear learning on both.
 *
 * @returns {{ feasible: boolean, reason?: string }}
 */
export function isRetentionFeasible({
  cohortMatchCount,
  cohortSize,
  dailyBudgetCents,
  targetCpaCents,
  launchDate,
  durationDays,
}) {
  const match = Number(cohortMatchCount);
  const size = Number(cohortSize);
  const daily = Number(dailyBudgetCents);
  const cpa = Number(targetCpaCents);

  // Gate 4 — match quality (only enforced when match count is actually known).
  if (Number.isFinite(match) && match > 0 && Number.isFinite(size) && size > 0) {
    if (match / size < MATCH_RATE_VETO_THRESHOLD) {
      return { feasible: false, reason: AdSetCountReason.LOW_MATCH_QUALITY };
    }
  }

  // Gate 5 — budget clears the learning phase on BOTH ad sets independently.
  if (!Number.isFinite(daily) || !Number.isFinite(cpa) || cpa <= 0 || daily <= 0) {
    return { feasible: false, reason: AdSetCountReason.BUDGET_INSUFFICIENT };
  }
  const { multiplier: seasonMult } = launchDate
    ? getAverageSeasonalityForRange({ startDate: launchDate, durationDays })
    : { multiplier: 1.0 };
  const minPerAdSet = calculateMinBudgetForLearning(cpa, LEARNING_EVENTS_PER_WEEK, seasonMult);
  if (daily * (1 - RETENTION_BUDGET_SPLIT) < minPerAdSet || daily * RETENTION_BUDGET_SPLIT < minPerAdSet) {
    return { feasible: false, reason: AdSetCountReason.BUDGET_INSUFFICIENT };
  }
  return { feasible: true };
}

/**
 * resolveAdSetCount — the unified "1 or 2 ad sets?" decision.
 *
 * The clean model: the STRATEGIST (LLM) owns the worth-it judgment via
 * `structureApproach` ("prospecting_only" | "prospecting_plus_retention"), and
 * this resolver applies the deterministic VALIDITY + FEASIBILITY clamps on top
 * (a retention ad set needs a usable past-customers audience AND a budget that
 * clears learning on both).
 *
 * Backward-compatible: when `structureApproach` is omitted (the deterministic
 * fallback / flag-off path), it falls back to computeAdSetCount's full gate
 * tree — byte-identical to the pre-unification behavior, which the golden
 * snapshots lock.
 *
 * @returns {{ count: 1|2, retentionEligible: boolean, reason: string, downgraded: boolean }}
 */
export function resolveAdSetCount({
  structureApproach,
  cohortRepeatRate,
  cohortSize,
  cohortMatchCount,
  dailyBudgetCents,
  targetCpaCents,
  hasRetentionAudience,
  launchDate,
  durationDays,
}) {
  // Deterministic worth-it decision — used as the fallback when the strategist
  // didn't choose, and for its rationale code in that case.
  const det = computeAdSetCount({
    cohortRepeatRate,
    cohortSize,
    cohortMatchCount,
    dailyBudgetCents,
    targetCpaCents,
    launchDate,
    durationDays,
  });

  const wantsRetention = structureApproach
    ? structureApproach === "prospecting_plus_retention"
    : det.count === 2;

  if (!wantsRetention) {
    return {
      count: 1,
      retentionEligible: false,
      reason: structureApproach ? "strategist_prospecting_only" : det.reason,
      downgraded: false,
    };
  }

  // Strategist wants retention → apply validity + feasibility clamps.
  if (!hasRetentionAudience) {
    return { count: 1, retentionEligible: false, reason: "retention_no_audience", downgraded: true };
  }
  const feas = isRetentionFeasible({
    cohortMatchCount,
    cohortSize,
    dailyBudgetCents,
    targetCpaCents,
    launchDate,
    durationDays,
  });
  if (!feas.feasible) {
    return { count: 1, retentionEligible: false, reason: feas.reason, downgraded: true };
  }
  return { count: 2, retentionEligible: true, reason: AdSetCountReason.RETENTION_JUSTIFIED, downgraded: false };
}

/**
 * Convenience helper — returns just the daily spend per ad set given the
 * count. Used by the ads-per-ad-set downstream step so creative volume
 * matches the budget each ad set actually receives.
 *
 * @param {number} dailyBudgetCents
 * @param {1 | 2} count
 * @returns {{ prospecting: number, retention: number }}  daily cents per ad set
 */
export function splitDailyBudgetByCount(dailyBudgetCents, count) {
  const daily = Number(dailyBudgetCents);
  if (!Number.isFinite(daily) || daily <= 0) return { prospecting: 0, retention: 0 };
  if (count === 2) {
    const retention = Math.round(daily * RETENTION_BUDGET_SPLIT);
    return { prospecting: daily - retention, retention };
  }
  return { prospecting: daily, retention: 0 };
}
