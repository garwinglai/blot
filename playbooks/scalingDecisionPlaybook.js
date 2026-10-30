/**
 * Scaling decision playbook — scale/pause/revert decision framework.
 * Composes existing SCALING_RULES from scalingPlaybook.js with additional
 * decision logic: gates, guards, and edge cases.
 *
 * Sources:
 * - Budget steps of ~20%: [practitioner habit: Meta publishes no % cutoff, only that a big change may restart learning]
 * - Marpipe (2025): Scaling methodology [practitioner consensus]
 * - Admetrics (2025): Budget scaling best practices [practitioner consensus]
 * - Meta Help Center: Budget acceleration behavior
 */

import { SCALING_RULES, canScaleVertically, shouldPauseAfterCPARise } from "./scalingPlaybook";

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
 *   - Change size: a bigger change can restart learning (Meta gives no % cutoff; ~20% is a buyer habit).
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
 *   - Budget steps of ~20% — [practitioner habit: Meta publishes no % cutoff, only that a big change may restart learning].
 *   - Marpipe / Admetrics — 3-day practitioner default (the fallback when signal is insufficient).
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

export { shouldPauseAfterCPARise, canScaleVertically };
