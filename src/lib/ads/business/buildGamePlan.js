/**
 * Deterministic game_plan with checkpoint schedule.
 *
 * Adapts checkpoints based on:
 * - Campaign duration (short campaigns get fewer checkpoints)
 * - User experience level (new advertisers get extra pixel check)
 * - Audience strategy (lookalike campaigns get audience comparison)
 * - Optimization event (ADD_TO_CART gets adjusted thresholds)
 *
 * Contingencies are deterministic runtime triggers still read by
 * evaluateCheckpoints.js. Phase 4D adds scaling_rules + pausing_rules:
 * dollar-anchored, objective-aware rules surfaced to the user in the
 * plan brief. These do not replace contingencies — they are the
 * user-facing contract; contingencies remain the runtime signal names.
 */

import { buildScalePauseRules } from "./buildScalePauseRules";
import { getAdSetAudienceRole } from "@/lib/ads/draft/getCampaignsFromPlan";

/**
 * @param {Object} params
 * @param {number} params.durationDays - Campaign duration
 * @param {string} params.userExperienceLevel - new | intermediate | experienced
 * @param {string} params.audienceStrategy - cold | cold_plus_lookalike | full_funnel
 * @param {string} params.optimizationEvent - PURCHASE, ADD_TO_CART, LEAD, etc.
 * @param {boolean} params.hasPixel - Whether active Meta pixel exists
 * @param {number|null} [params.targetCpaCents] - Per-SALE break-even (aov × margin)
 * @param {number|null} [params.breakEvenPerResultCents] - Break-even for ONE RESULT of this
 *   campaign. On SALES that equals targetCpaCents; on LEADS it is smaller by the close
 *   rate, and without it the scale/pause rules refuse to emit rather than grade a lead
 *   against a sale. See buildScalePauseRules' header.
 * @param {number|null} [params.expectedCpaCents] - Phase 4C Bayesian projection, nullable
 * @param {string|null} [params.objective] - Meta objective (OUTCOME_SALES, OUTCOME_LEADS, etc.)
 * @returns {Object} game_plan
 */
export function buildGamePlan({
  durationDays,
  userExperienceLevel = "new",
  audienceStrategy = "cold",
  optimizationEvent = "PURCHASE",
  hasPixel = false,
  targetCpaCents = null,
  breakEvenPerResultCents = null,
  goalCostPerResultCents = null,
  expectedCpaCents = null,
  objective = null,
}) {
  const checkpoints = buildCheckpoints({
    durationDays,
    userExperienceLevel,
    audienceStrategy,
    optimizationEvent,
    hasPixel,
  });

  const contingencies = buildContingencies(optimizationEvent);
  const scalePauseRules = buildScalePauseRules({
    targetCpaCents,
    breakEvenPerResultCents,
    goalCostPerResultCents,
    expectedCpaCents,
    objective,
  });

  return {
    user_type: userExperienceLevel === "new" ? "new_advertiser"
      : userExperienceLevel === "experienced" ? "experienced" : "has_data",
    audience_strategy: audienceStrategy,
    launch_date: null, // set when pushed to Meta (full ISO timestamp)
    checkpoints,
    contingencies,
    scaling_rules: scalePauseRules.scaling_rules,
    pausing_rules: scalePauseRules.pausing_rules,
    rules_unavailable_reason: scalePauseRules.rules_unavailable_reason || null,
    next_checkpoint_day: checkpoints.length > 0 ? checkpoints[0].day : null,
  };
}

function buildCheckpoints({ durationDays, userExperienceLevel, audienceStrategy, optimizationEvent, hasPixel }) {
  const checks = [];

  // Day 1: launch health check — pixel, delivery pacing, CPM sanity
  if (durationDays >= 3) {
    checks.push({
      day: 1,
      type: "launch_health",
      description: "Verify campaign launched correctly — pixel firing, budget spending, CPMs reasonable",
    });
  }

  // Day 3: early signal check
  if (durationDays >= 5) {
    checks.push({
      day: 3,
      type: "early_signal",
      description: "Check ad delivery started and impressions are flowing",
    });
  }

  // Day 7: first performance read (learning phase review)
  if (durationDays >= 7) {
    const desc = optimizationEvent === "ADD_TO_CART"
      ? "First performance read — check add-to-cart volume and cost trends"
      : "First performance read — assess learning phase progress";
    checks.push({
      day: 7,
      type: "learning_review",
      description: desc,
    });

    // Audience comparison for lookalike/full funnel campaigns
    if (audienceStrategy !== "cold") {
      checks.push({
        day: 7,
        type: "audience_comparison",
        description: "Compare performance across audience types (cold vs lookalike)",
      });
    }
  }

  // Day 14: strategy decision (for campaigns >= 14 days)
  if (durationDays >= 14) {
    checks.push({
      day: 14,
      type: "strategy_decision",
      description: "Kill underperformers, scale winners, or refresh creative",
    });
  }

  // Day 21: mid-flight review (for longer campaigns)
  if (durationDays >= 25) {
    checks.push({
      day: 21,
      type: "mid_flight_review",
      description: "Review creative fatigue signals and refresh if needed",
    });
  }

  // Final day - 1: wrap-up check
  //
  // ⚠️ IT HAS TO COME AFTER EVERY OTHER CHECKPOINT, NOT JUST AVOID COLLIDING WITH ONE.
  // The old guard only skipped an exact duplicate, so a 14-day campaign — a completely
  // standard length — put "Final performance review" on day 13 and "Kill underperformers,
  // scale winners" on day 14: the wrap-up preceding the decision it is meant to close.
  // Live on plan 0121f5c0. A run whose decision lands on its second-to-last day has no
  // room for a separate wrap-up, and that decision IS the wrap-up.
  if (durationDays >= 10) {
    const wrapDay = durationDays - 1;
    if (!checks.some((c) => c.day >= wrapDay)) {
      checks.push({
        day: wrapDay,
        type: "wrap_up",
        description: "Final performance review — prepare post-campaign learnings",
      });
    }
  }

  return checks;
}

function buildContingencies(optimizationEvent) {
  const contingencies = [
    {
      trigger: "cpa_above_150pct",
      action: "pause_investigate",
      description: "CPA exceeds 150% of target for 3+ days",
    },
    {
      trigger: "zero_conversions_day5",
      action: "check_pixel_and_landing",
      description: "No conversions by day 5 — check pixel, landing page, and offer",
    },
    {
      trigger: "learning_exit",
      action: "assess_scale_opportunity",
      description: "Learning phase complete — evaluate scaling budget 20-30%",
    },
    {
      trigger: "creative_fatigue",
      action: "refresh_creative",
      description: "Frequency > 3/week or CTR declining — rotate creative",
    },
  ];

  if (optimizationEvent === "ADD_TO_CART") {
    contingencies.push({
      trigger: "atc_no_purchase_day10",
      action: "check_checkout_flow",
      description: "Add-to-carts flowing but no purchases — check checkout experience",
    });
  }

  return contingencies;
}

/**
 * Derive audience strategy label from ad set structure.
 */
export function deriveAudienceStrategy(adSets) {
  if (!adSets || adSets.length === 0) return "cold";
  // Read audience through the canonical accessor so this works regardless of
  // which producer wrote the ad set (audience_role / audience_type / role).
  const types = new Set(adSets.map(getAdSetAudienceRole));
  if (types.has("retargeting") && types.has("lookalike")) return "full_funnel";
  if (types.has("lookalike")) return "cold_plus_lookalike";
  if (types.has("retargeting")) return "cold_plus_retargeting";
  return "cold";
}
