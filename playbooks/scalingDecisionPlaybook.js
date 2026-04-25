/**
 * Scaling decision playbook — scale/pause/revert decision framework.
 * Composes existing SCALING_RULES from scalingPlaybook.js with additional
 * decision logic: gates, guards, and edge cases.
 *
 * Sources:
 * - Meta Budget Change Guidelines: >20% triggers learning reset [Meta documented]
 * - Marpipe (2025): Scaling methodology [practitioner consensus]
 * - Admetrics (2025): Budget scaling best practices [practitioner consensus]
 * - Meta Help Center: Budget acceleration behavior
 */

import { SCALING_RULES, calculateScaledBudget, canScaleVertically, shouldPauseAfterCPARise } from "./scalingPlaybook";
import { getSeasonalMultiplier } from "./seasonalityMultipliers";

export const PLAYBOOK_META = {
  lastReviewed: "2026-04-17",
  nextReviewDue: "2026-07-17",
  sources: [
    { name: "Meta — Budget Change Impact", url: "https://www.facebook.com/business/help/214319341922580", accessed: "2026-04-17" },
    { name: "Marpipe — Scaling", url: "https://marpipe.com/blog/scaling-meta-ads", accessed: "2026-03-27" },
    { name: "Admetrics — Scaling", url: "https://admetrics.io/blog/scaling-facebook-ads", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["SCALE_GATE", "PAUSE_GATE", "REVERT_RULES"],
};

/**
 * Conditions required BEFORE scaling is even considered.
 * All must be true. Each tagged with research quality.
 */
const SCALE_GATE = {
  minRoasMultiplier: 1.5,           // ROAS >= 1.5x break-even [configurable default — need profitability buffer]
  minConsecutiveDays: 3,             // 3+ days above threshold [practitioner consensus]
  learningExited: true,              // Must have exited learning phase [Meta documented]
  frequencyBelowFatigue: true,       // Frequency must be below fatigue threshold [industry consensus]
  noActiveDeliveryIssues: true,      // No Meta delivery warnings [common sense]
  minHoursSinceLastScale: 48,        // Wait 48h after last scale [practitioner consensus]
};

/**
 * When to stop / pause a campaign.
 */
const PAUSE_GATE = {
  killCpaMultiplier: 2.0,           // CPA > 2x target = kill [configurable default]
  killMinImpressions: 1000,          // Minimum data before kill decision [configurable default]
  killNoImprovingTrend: true,        // Must show no improving trend [reasoning-based]
  pauseCpaMultiplier: 1.5,           // CPA > 1.5x target = pause and diagnose [configurable default]
  pauseMinDays: 5,                   // Days above threshold post-learning [configurable default]
};

/**
 * Rules for handling post-scale CPA changes.
 */
const REVERT_RULES = {
  cpaRiseThresholdPct: SCALING_RULES.CPA_RISE_PAUSE_PCT,     // 15% [practitioner consensus]
  monitorHours: SCALING_RULES.WAIT_HOURS_AFTER_SCALE,         // 48h [practitioner consensus]
  cooldownDays: SCALING_RULES.INTERVAL_DAYS,                   // 3 days [practitioner consensus]
  budgetAccelerationGracePeriod: 24,  // First 24h after scale may show inflated CPA — Meta front-loads spend [observed behavior]
};

/**
 * Get scale thresholds — conditions to check before recommending a scale-up.
 * @returns {object}
 */
export function getScaleThresholds() {
  return { ...SCALE_GATE };
}

/**
 * Get pause/kill thresholds.
 * @returns {object}
 */
export function getPauseThresholds() {
  return { ...PAUSE_GATE };
}

/**
 * Get revert rules for post-scale monitoring.
 * @returns {object}
 */
export function getRevertRules() {
  return { ...REVERT_RULES };
}

/**
 * Evaluate whether a campaign is ready to scale.
 * Returns a verdict with specific reasons.
 *
 * @param {{ roas: number, breakEvenRoas: number, consecutiveDaysAbove: number, learningExited: boolean, frequency: number, frequencyThreshold: number, hasDeliveryIssues: boolean, lastScaledAt?: Date|string, industryCategory?: string }} params
 * @returns {{ canScale: boolean, reasons: string[], warnings: string[] }}
 */
export function evaluateScaleReadiness({
  roas,
  breakEvenRoas,
  consecutiveDaysAbove = 0,
  learningExited = false,
  frequency = 0,
  frequencyThreshold = 3.0,
  hasDeliveryIssues = false,
  lastScaledAt = null,
  industryCategory = null,
}) {
  const reasons = [];
  const warnings = [];
  let canScale = true;

  // ROAS check
  const requiredRoas = breakEvenRoas * SCALE_GATE.minRoasMultiplier;
  if (!roas || roas < requiredRoas) {
    canScale = false;
    reasons.push(`ROAS ${roas?.toFixed(2) || 0}x is below ${SCALE_GATE.minRoasMultiplier}x break-even (need ${requiredRoas.toFixed(2)}x)`);
  }

  // Consecutive days check
  if (consecutiveDaysAbove < SCALE_GATE.minConsecutiveDays) {
    canScale = false;
    reasons.push(`Need ${SCALE_GATE.minConsecutiveDays}+ consecutive days above threshold (currently ${consecutiveDaysAbove})`);
  }

  // Learning phase check
  if (!learningExited) {
    canScale = false;
    reasons.push("Campaign still in learning phase — no scaling until it exits");
  }

  // Frequency check
  if (frequency >= frequencyThreshold) {
    canScale = false;
    reasons.push(`Frequency ${frequency.toFixed(1)} is at/above fatigue threshold (${frequencyThreshold}). Scaling would make it worse.`);
  }

  // Delivery issues
  if (hasDeliveryIssues) {
    canScale = false;
    reasons.push("Active delivery issues — resolve before scaling");
  }

  // Cooldown check
  if (lastScaledAt && !canScaleVertically(lastScaledAt)) {
    canScale = false;
    reasons.push(`Last scaled less than ${REVERT_RULES.cooldownDays} days ago — wait for cooldown`);
  }

  // Seasonal warning (not a blocker, just a flag)
  if (industryCategory) {
    const multiplier = getSeasonalMultiplier(industryCategory);
    if (multiplier > 1.15) {
      warnings.push(`Seasonal CPM inflation detected (${Math.round((multiplier - 1) * 100)}% above baseline). Scaling costs more during this period.`);
    }
  }

  return { canScale, reasons, warnings };
}

/**
 * Adaptive cooldown hours between scales.
 *
 * Principle: cooldown = time needed to separate post-scale CPA signal from
 * noise with enough statistical power to act on. A fixed 3-day default ignores
 * the signals we already have (volume, variance, change size, learning).
 *
 * Math:
 *   - Required events to detect the revert-threshold-sized CPA change follows
 *     Cohen's rule of thumb: n ≈ 16 / d², where d = (effect size / CV).
 *   - effect = revert threshold (15%). CV = coefficient of variation of
 *     recent daily CPA (stddev/mean). High CV → smaller d → more events needed.
 *   - Time to accumulate required events = required_conv / daily_conversions.
 *
 * Overlays on top of the statistical time:
 *   - Change size: Meta documents >20% budget change triggers learning reset.
 *     +20% adds 12h, +50% adds 24h — to ride out the re-learning period
 *     regardless of statistical power.
 *   - Learning phase: during learning, Meta's algorithm is itself unstable.
 *     Force at least 4 days.
 *
 * Hard guardrails (non-negotiable):
 *   - Floor 24h — Meta's budget acceleration window. Post-scale CPA is
 *     meaningless noise in the first 24h regardless of volume.
 *   - Ceiling 168h (7d) — beyond a week, Meta's learning has likely reset
 *     for unrelated reasons, cooldown becomes moot.
 *
 * Research backing:
 *   - Cohen, J. (1988) Statistical Power Analysis, 2nd ed. — n = 16/d² for
 *     α=0.05, power=0.8. Practical default for A/B-style detection.
 *   - Meta Budget Change Guidelines — >20% resets learning [documented].
 *   - Marpipe / Admetrics — 3-day practitioner default (what we're replacing).
 *
 * @param {object} params
 * @param {number|null} [params.dailyConversions] - Avg conversions/day, trailing 7d
 * @param {number|null} [params.cpaVariancePct] - CV of daily CPA as percent (stddev/mean × 100)
 * @param {number} [params.increasePct=0] - Absolute budget change %
 * @param {boolean} [params.inLearning=false] - Entity currently in Meta learning phase
 * @returns {{ hours: number, reason: string, inputs: object }}
 */
export function computeAdaptiveCooldownHours({
  dailyConversions = null,
  cpaVariancePct = null,
  increasePct = 0,
  inLearning = false,
} = {}) {
  const FLOOR_HOURS = 24;
  const CEILING_HOURS = 168;
  const DEFAULT_HOURS = 72;

  const inputs = { dailyConversions, cpaVariancePct, increasePct, inLearning };

  // Insufficient signal → fall back to the practitioner default
  if (dailyConversions == null || cpaVariancePct == null) {
    const hours = inLearning ? Math.max(DEFAULT_HOURS, 96) : DEFAULT_HOURS;
    return {
      hours,
      reason: inLearning
        ? "insufficient_signal_learning"
        : "insufficient_signal_default",
      inputs,
    };
  }

  // Statistical time-to-significance
  const cv = Math.max(cpaVariancePct / 100, 0.05); // floor CV at 5% to avoid overly-low n
  const threshold = 0.15; // matches revert threshold — "detect a change worth reverting"
  const d = threshold / cv;
  const requiredConv = Math.max(16 / (d * d), 20); // 20-event floor for practical significance
  const dailyVol = Math.max(dailyConversions, 0.5);
  let hours = (requiredConv / dailyVol) * 24;

  // Change-size overlay — Meta learning reset effect
  if (increasePct >= 50) hours += 24;
  else if (increasePct >= 20) hours += 12;

  // Learning-phase minimum
  if (inLearning) hours = Math.max(hours, 96);

  // Clamp to physical guardrails
  const rawHours = hours;
  hours = Math.round(Math.max(FLOOR_HOURS, Math.min(CEILING_HOURS, hours)));

  let reason = "computed";
  if (rawHours < FLOOR_HOURS) reason = "clamped_to_floor";
  else if (rawHours > CEILING_HOURS) reason = "clamped_to_ceiling";
  else if (inLearning && rawHours === 96) reason = "learning_phase_minimum";

  return { hours, reason, inputs };
}

/**
 * Calculate the recommended new budget after a scale-up.
 * Delegates to scalingPlaybook's calculateScaledBudget.
 *
 * @param {number} currentBudgetCents
 * @returns {{ newBudgetCents: number, increasePct: number, monitorHours: number }}
 */
export function getScaleRecommendation(currentBudgetCents) {
  const newBudgetCents = calculateScaledBudget(currentBudgetCents);
  const increasePct = currentBudgetCents > 0
    ? Math.round(((newBudgetCents - currentBudgetCents) / currentBudgetCents) * 100)
    : 0;

  return {
    newBudgetCents,
    increasePct,
    monitorHours: REVERT_RULES.monitorHours,
    note: `After scaling, monitor CPA for ${REVERT_RULES.monitorHours}h. If CPA rises >${REVERT_RULES.cpaRiseThresholdPct}%, revert and wait ${REVERT_RULES.cooldownDays} days. Note: first ${REVERT_RULES.budgetAccelerationGracePeriod}h may show inflated CPA due to Meta's budget acceleration.`,
  };
}

// Re-export for convenience
export { shouldPauseAfterCPARise, canScaleVertically };
