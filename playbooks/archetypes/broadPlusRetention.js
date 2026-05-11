/**
 * Archetype: BROAD_PLUS_RETENTION
 *
 * Two ad sets in one campaign: prospecting Advantage+ + retention to past
 * customers, default 75/25 budget split. Used when retention economics are
 * proven (cohort size + repeat rate + match quality) AND the budget can
 * clear the learning floor on BOTH ad sets independently.
 *
 * The eligibility gate IS computeAdSetCount — we wrap it. If that function
 * returns count=2, this archetype is the right shape. We don't reinvent the
 * gate; we narrate it.
 *
 * Note: 2026 best practice debate is whether retention belongs in a SEPARATE
 * campaign (e.g., DPA retargeting). v0 keeps the in-campaign split because
 * (a) we don't have catalog/DPA infra yet, (b) Path A's existing math
 * supports it, (c) v5 schema accommodates ad_sets[].length=2 cleanly.
 */

import { computeAdSetCount, AdSetCountReason } from "@/lib/ads/business/computeAdSetCount";

const broadPlusRetention = {
  name: "BROAD_PLUS_RETENTION",
  display_name: "Advantage+ Sales (prospecting + retention split)",

  /**
   * Eligible iff computeAdSetCount returns count=2. Reasoning passes through
   * the deterministic reason code so the selector + audit log explain WHY.
   *
   * @param {Object} inputs
   * @returns {{ fit: number, eligible: boolean, reasoning: string, reason_code?: string }}
   */
  applicability(inputs) {
    // Hard gate — Meta blocks lookalike audiences on Special Ad Category
    // campaigns (HOUSING / EMPLOYMENT / CREDIT / POLITICS / GAMBLING). The
    // retention split depends on a lookalike-driven prospecting ad set, so it
    // becomes structurally invalid the moment SAC applies. Fall back to
    // BROAD_ACQUISITION (which uses cold targeting only).
    if (inputs.sac_active) {
      return {
        fit: 0,
        eligible: false,
        reasoning: "Meta blocks lookalike audiences on Special Ad Category campaigns, so the prospecting half of the retention split can't run. Falls back to BROAD_ACQUISITION (cold targeting only).",
        reason_code: "SAC_BLOCKS_LOOKALIKES",
      };
    }

    const result = computeAdSetCount({
      cohortRepeatRate: inputs.cohort_repeat_rate,
      cohortSize: inputs.cohort_size,
      cohortMatchCount: inputs.cohort_match_count,
      dailyBudgetCents: inputs.daily_budget_cents,
      targetCpaCents: inputs.target_cpa_cents,
      launchDate: inputs.launch_date,
      durationDays: inputs.duration_days,
    });

    if (result.count === 2 && result.reason === AdSetCountReason.RETENTION_JUSTIFIED) {
      const repeatPct = Math.round(inputs.cohort_repeat_rate * 100);
      return {
        fit: 0.9,
        eligible: true,
        reasoning: `Retention split justified: ${inputs.cohort_size}-customer cohort, ${repeatPct}% repeat rate, budget supports learning floor on both ad sets.`,
        reason_code: result.reason,
      };
    }

    return {
      fit: 0,
      eligible: false,
      reasoning: `Retention gate failed: ${result.reason}. Falls back to BROAD_ACQUISITION.`,
      reason_code: result.reason,
    };
  },

  spec: {
    ad_set_count: 2,
    audience_signal_strategy: "LAL_PLUS_PAST_CUSTOMERS",
    optimization_event_cascade: ["PURCHASE"],
    ads_per_ad_set_range: [10, 25],
    budget_split_pct: { prospecting: 75, retention: 25 },
    retention_eligible: true,
  },

  kill_rules: {
    ad_level: { spend_multiplier_no_conversion: 3.0, action: "pause" },
    creative_refresh: { frequency_threshold: 3.5, action: "refresh" },
    ad_set_level: { cpa_over_target_for_days: 7, multiplier: 1.5, action: "kill" },
    retention_specific: { roas_floor: 1.5, evaluate_after_days: 14, action: "review_split" },
  },
  refresh_cadence_days: 14,

  citations: [
    "Meta: Advantage+ Sales — combining prospecting and retention",
    "Meta: Custom audiences (uploaded customer lists)",
    "Meta: Lookalike audiences from Custom seeds",
    "Meta: Learning phase per ad set (50 events / 7 days)",
  ],

  last_meta_review: "2026-05-07",
  meta_best_practice_version: "2026-Q2",
};

export default broadPlusRetention;
