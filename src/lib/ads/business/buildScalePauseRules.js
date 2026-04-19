/**
 * Phase 4D: Structured scale + pause rules for plan brief.
 *
 * Anchors both to the user's break-even CPA (target_cpa_cents) so the plan
 * brief mirrors what evaluateCheckpoints.js actually enforces at runtime.
 * Expressed in CPA vocabulary (not ROAS) — scale trigger is break-even ÷ 1.5,
 * mathematically identical to ROAS ≥ 1.5× break-even but readable for SMBs.
 *
 * Regression rule only fires when Phase 4C populated expected_cpa_cents —
 * "above your norm" signal, separate from the hard break-even pause rail.
 *
 * Thresholds sourced from playbooks/scalingDecisionPlaybook.js.
 */

import { getScaleThresholds, getPauseThresholds, getRevertRules } from "../../../../playbooks/scalingDecisionPlaybook";

const REGRESSION_THRESHOLD_PCT = 20;
const REGRESSION_DAYS_REQUIRED = 3;

/**
 * @param {Object} params
 * @param {number|null} params.targetCpaCents - Break-even CPA
 * @param {number|null} params.expectedCpaCents - Phase 4C Bayesian projection (nullable)
 * @param {string|null} params.objective - Meta objective (OUTCOME_SALES, OUTCOME_LEADS, etc.)
 * @returns {{ scaling_rules: Array, pausing_rules: Array, revert_rule?: Object, rules_unavailable_reason?: string }}
 */
export function buildScalePauseRules({ targetCpaCents, expectedCpaCents, objective } = {}) {
  const normalizedObjective = normalizeObjective(objective);

  if (normalizedObjective === "OUTCOME_AWARENESS") {
    return {
      scaling_rules: [],
      pausing_rules: [],
      rules_unavailable_reason: "awareness_objective",
    };
  }

  if (!targetCpaCents || targetCpaCents <= 0) {
    return {
      scaling_rules: [],
      pausing_rules: [],
      rules_unavailable_reason: "no_target_cpa",
    };
  }

  const scaleGate = getScaleThresholds();
  const pauseGate = getPauseThresholds();
  const costLabel = getCostLabel(normalizedObjective);

  const scaleThresholdCents = Math.round(targetCpaCents / scaleGate.minRoasMultiplier);
  const pauseThresholdCents = Math.round(targetCpaCents * pauseGate.killCpaMultiplier);

  const scaling_rules = [
    {
      id: "scale_trigger",
      trigger: "cpa_below",
      cpa_threshold_cents: scaleThresholdCents,
      days_required: scaleGate.minConsecutiveDays,
      after_learning_exit: true,
      action: "recommend_scale",
      scale_pct: 15,
      source: "break_even",
      cost_label: costLabel,
    },
  ];

  const pausing_rules = [
    {
      id: "pause_break_even",
      trigger: "cpa_above",
      cpa_threshold_cents: pauseThresholdCents,
      days_required: pauseGate.pauseMinDays,
      after_learning_exit: true,
      action: "recommend_pause",
      source: "break_even",
      cost_label: costLabel,
    },
  ];

  if (expectedCpaCents && expectedCpaCents > 0) {
    const regressionThresholdCents = Math.round(expectedCpaCents * (1 + REGRESSION_THRESHOLD_PCT / 100));
    pausing_rules.push({
      id: "regression_alert",
      trigger: "cpa_above",
      cpa_threshold_cents: regressionThresholdCents,
      baseline_cpa_cents: expectedCpaCents,
      threshold_pct_above: REGRESSION_THRESHOLD_PCT,
      days_required: REGRESSION_DAYS_REQUIRED,
      after_learning_exit: false,
      action: "flag_for_review",
      source: "expected",
      cost_label: costLabel,
    });
  }

  // Phase 4E: revert_rule surfaces alongside scaling_rules. After any scale,
  // Blot watches CPA for N hours. If it rises X% from the pre-scale baseline,
  // Blot recommends reverting. Thresholds sourced from scalingDecisionPlaybook
  // so the plan brief stays in sync with runtime behavior.
  const revertRules = getRevertRules();
  const revert_rule = {
    id: "revert_watch",
    cpa_rise_threshold_pct: revertRules.cpaRiseThresholdPct,
    monitor_hours: revertRules.monitorHours,
    source: "practitioner_consensus",
    sources_cited: ["Marpipe", "Admetrics"],
    cost_label: costLabel,
  };

  return { scaling_rules, pausing_rules, revert_rule };
}

/**
 * CPA / CPL / CPC label from objective. Matches the switch pattern in
 * applyProductLearnings.js:245 so UI copy stays consistent across Phase 4C/4D.
 */
export function getCostLabel(objective) {
  const obj = normalizeObjective(objective);
  if (obj === "OUTCOME_LEADS") return "CPL";
  if (obj === "OUTCOME_TRAFFIC") return "CPC";
  return "CPA";
}

function normalizeObjective(objective) {
  if (!objective) return null;
  if (objective.startsWith("OUTCOME_")) return objective;
  return `OUTCOME_${objective}`;
}
