/**
 * v5 Phase F — Branch 1: input_drift (master §10).
 *
 * Trigger (deterministic): source_inputs_snapshot diverged from current
 * brandKit / product / pixel along any of: industry, sub_niche,
 * business_model, aov_cents, margin_percent, pixel_id (master §4).
 *
 * Branches 1-3 evaluated sequentially; branch 1 firing typically takes
 * priority because the plan's case is stale and downstream branches
 * compare against shifted bands. The orchestrator decides whether to
 * suppress 2-3 when 1 fires; this branch stays pure and just reports.
 *
 * Recommended fix lever: regenerate_plan (proactive-unsafe per §15 — surfaces
 * via PlanInputDriftBanner + PlanRegenerationReview, not as direct lifecycle
 * action). The recommendation is included for downstream conflict logic
 * (input_drift + active scale_signal is one of the 4 conflict types §13).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §4, §10 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";
import { detectInputDrift } from "../detectInputDrift";

export const branchId = "input_drift";

export function evaluate({ plan, currentInputs } = {}) {
  if (!plan?.plan_data || !currentInputs) return null;
  const drift = detectInputDrift({
    snapshot: plan.plan_data.source_inputs_snapshot,
    current: currentInputs,
  });
  if (!drift.drifted) return null;

  const stableId = findStableId({
    planId: plan.id,
    branchId,
    affectedTarget: `dims:${drift.affectedDimensions.sort().join(",")}`,
    planVersion: plan.version || 1,
  });

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `source_inputs_snapshot drifted along ${drift.affectedDimensions.join(", ")}`,
    affected_stage: null, // not stage-keyed
    severity: "warn",
    confidence: "high",
    rule_confidence_at_fire: "high",
    finding: {
      title: "Plan inputs have drifted",
      summary: `Your ${drift.affectedDimensions.join(", ")} ${drift.affectedDimensions.length > 1 ? "have" : "has"} changed since this plan was approved. The bands and recommendations below were calibrated against the prior values.`,
      affected_dimensions: drift.affectedDimensions,
    },
    recommendations: [
      { action_type: "regenerate_plan", reasoning: "Re-analyze with the updated inputs so bands and bets reflect today's profile." },
    ],
    next_evaluation_in_hours: 24,
    resolution_state: "open",
    signal_data: { drift },
  };
}
