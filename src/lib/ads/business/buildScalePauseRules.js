/**
 * Phase 4D: Structured scale + pause rules for plan brief.
 *
 * Anchors both to the break-even cost of ONE RESULT of this campaign, so the plan
 * brief mirrors what evaluateCheckpoints.js enforces at runtime. Expressed in CPA
 * vocabulary (not ROAS) — the scale trigger is break-even ÷ 1.5, mathematically
 * identical to ROAS ≥ 1.5× break-even but readable for SMBs.
 *
 * ## ⚠️ THESE RULES SPEND REAL MONEY, AND THEY USED TO SPEND IT ON A LOSER
 *
 * The anchor used to be `targetCpaCents`, which is the per-SALE break-even
 * (aov × margin). On a SALES campaign a result IS a sale, so that was right. On a
 * LEADS campaign a result is a step toward a customer, and the two differ by the
 * close rate — so the rules came out labelled "CPL" while carrying sale-sized
 * numbers.
 *
 * Live 2026-09-10, on a $59/mo product at 75% margin:
 *
 *   per-sale break-even       $44.25   ← what the rules anchored on
 *   per-LEAD break-even       $11.06   ← what a lead is actually worth to keep
 *   emitted scale trigger     $29.50   "scale up when a lead costs under this"
 *   emitted pause trigger     $88.50   "pause when a lead costs over this"
 *
 * So the brief told the owner to INCREASE spend at 2.7× their real break-even, and
 * not to stop until 8×. buildHypothesis already carries the warning that produced
 * this exact class of bug: "THE PROFIT LINE IS PER RESULT, NOT PER SALE, and on a
 * lead campaign those differ by the close rate."
 *
 * ## Fail safe, not fail quiet
 *
 * When nothing can anchor a rule, this emits NO RULES and says why. A missing rule is a
 * brief that does not tell you what to do. A wrong rule is a brief that tells you to
 * scale a campaign that is losing money on every conversion. Those are not equally bad.
 *
 * ## ⚠️ THE GOAL ANCHORS THESE RULES WHEN BREAK-EVEN IS UNKNOWN, AND IT USUALLY IS
 *
 * Owner's rule (2026-09-21): Blot does not guess a close rate or a lifetime value. So on a
 * LEADS campaign where the owner has not said what share of leads close, there IS no
 * per-result break-even — and anchoring on nothing used to mean a leads plan shipped with
 * both rule arrays empty and `rules_unavailable_reason: "no_per_result_break_even"`.
 *
 * The goal cost per result is already in hand (it is what the whole media plan was sized
 * from) and it needs no close rate, so it anchors the rules instead. ⚠️ IT IS A PLAN LINE,
 * NOT A PROFIT LINE: beating it by 1.5x means the campaign is beating what Blot planned,
 * not that it is provably making money. `anchor_source: "goal"` and
 * `anchor_is_profit_line: false` say which one a rule is standing on, because a reader who
 * cannot tell them apart is exactly how the sale-break-even-labelled-CPL bug above shipped.
 *
 * Note what the old benchmark guess would have done HERE, on the same real product: a
 * cited close rate priced a lead at $11.06, so the rules said scale under $7.37 and pause
 * over $22.12 — on a campaign whose own plan expected a lead to cost $61.70. Every honest
 * result would have tripped the pause rule. A guessed anchor is worse than no anchor.
 *
 * Thresholds sourced from playbooks/scalingDecisionPlaybook.js.
 */

import { getScaleThresholds, getPauseThresholds, getRevertRules } from "../../../../playbooks/scalingDecisionPlaybook";
import { RESULT_BASIS, resultBasisFor } from "./valuePerResult";

const REGRESSION_THRESHOLD_PCT = 20;
const REGRESSION_DAYS_REQUIRED = 3;

/**
 * @param {Object} params
 * @param {number|null} params.targetCpaCents - Per-SALE break-even (aov × margin). The
 *   correct anchor only when a result of this campaign IS a sale.
 * @param {number|null} [params.breakEvenPerResultCents] - Break-even for ONE RESULT of
 *   this campaign. Required for LEADS / APP_INSTALLS, where a result is not a sale.
 *   This is `hypothesis.expected_unit_economics.break_even_per_result_cents`.
 * @param {number|null} [params.goalCostPerResultCents] - What Blot planned ONE result to cost
 *   (`strategy.goal_cost_cents`). A plan line, not a profit line — used as the anchor only
 *   when no break-even resolves, and labelled as itself when it is.
 * @param {number|null} params.expectedCpaCents - Phase 4C Bayesian projection (nullable)
 * @param {string|null} params.objective - Meta objective (OUTCOME_SALES, OUTCOME_LEADS, etc.)
 * @returns {{ scaling_rules: Array, pausing_rules: Array, revert_rule?: Object, rules_unavailable_reason?: string }}
 */
export function buildScalePauseRules({
  targetCpaCents,
  breakEvenPerResultCents = null,
  goalCostPerResultCents = null,
  expectedCpaCents,
  objective,
} = {}) {
  const normalizedObjective = normalizeObjective(objective);

  if (normalizedObjective === "OUTCOME_AWARENESS") {
    return {
      scaling_rules: [],
      pausing_rules: [],
      rules_unavailable_reason: "awareness_objective",
    };
  }

  /**
   * ⚠️ WHICH BREAK-EVEN THIS CAMPAIGN IS GRADED AGAINST. On SALES the result is a sale
   * and the per-sale number is right. On LEADS it is not, and using the per-sale number
   * is how a "CPL" threshold came to carry a sale-sized figure.
   */
  const basis = resultBasisFor(normalizedObjective);
  const perSale = positiveCents(targetCpaCents);
  const perResult = positiveCents(breakEvenPerResultCents);
  const breakEven = basis === RESULT_BASIS.SALE ? perSale : perResult;
  // The profit line when we have one, the plan line when we do not. Never a guessed
  // profit line: the whole point is that these two are told apart downstream.
  const goal = positiveCents(goalCostPerResultCents);
  const anchorCents = breakEven || goal;
  const anchorSource = breakEven ? "break_even" : "goal";

  if (!anchorCents) {
    return {
      scaling_rules: [],
      pausing_rules: [],
      // Distinguishable on purpose: "we never priced the product" is a different
      // problem from "we priced it, but nobody has said what a lead is worth".
      rules_unavailable_reason:
        basis === RESULT_BASIS.SALE ? "no_target_cpa" : "no_per_result_break_even",
    };
  }

  const scaleGate = getScaleThresholds();
  const pauseGate = getPauseThresholds();
  const costLabel = getCostLabel(normalizedObjective);

  const scaleThresholdCents = Math.round(anchorCents / scaleGate.minRoasMultiplier);
  const pauseThresholdCents = Math.round(anchorCents * pauseGate.killCpaMultiplier);

  const scaling_rules = [
    {
      id: "scale_trigger",
      trigger: "cpa_below",
      cpa_threshold_cents: scaleThresholdCents,
      days_required: scaleGate.minConsecutiveDays,
      after_learning_exit: true,
      action: "recommend_scale",
      scale_pct: 15,
      source: anchorSource,
      // What the threshold was actually derived from, so a reader can check it
      // rather than trust the label. This is the field that would have made the
      // sale-break-even-labelled-CPL bug visible on the brief.
      anchor_cents: anchorCents,
      anchor_basis: basis,
      // ⚠️ FALSE MEANS "BEATING THE PLAN", NOT "MAKING MONEY". A surface that reads this as
      // a profit guarantee would recommend scaling on an unpriced campaign.
      anchor_is_profit_line: anchorSource === "break_even",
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
      source: anchorSource,
      anchor_cents: anchorCents,
      anchor_basis: basis,
      anchor_is_profit_line: anchorSource === "break_even",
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

const positiveCents = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);

function normalizeObjective(objective) {
  if (!objective) return null;
  if (objective.startsWith("OUTCOME_")) return objective;
  return `OUTCOME_${objective}`;
}
