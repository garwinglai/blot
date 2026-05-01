/**
 * v5 Phase F — Branch 11: conflict detection (master §13).
 *
 * 4 conflict types in v1:
 *   1. scale_signal + any funnel-stage failure
 *   2. kill_signal + recent user_actioned finding (suppression-aware)
 *   3. input_drift + active scale_signal
 *   4. Multiple primary funnel-stage failures with no likely_consequence_of chain
 *
 * Behavior locked: Blot stays neutral. Surfaces both options with reasoning
 * per option. NO Blot recommendation between them. User picks.
 *
 * Pure function. Returns conflict_finding[] rows of the documented shape.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §13 | confidence: HIGH.
 */

const FUNNEL_STAGE_BRANCHES = new Set(["hook_failure", "click_failure", "lp_failure", "atc_failure", "checkout_friction"]);

function buildConflict(type, options) {
  return {
    type,
    competing_recommendations: options,
    user_decision_required: true,
  };
}

export function findConflicts({ findings = [], recentActions = [] } = {}) {
  if (!findings.length) return [];
  const conflicts = [];

  const scale = findings.find((f) => f.branch_id === "scale_signal");
  const kill = findings.find((f) => f.branch_id === "kill_signal");
  const drift = findings.find((f) => f.branch_id === "input_drift");
  const stageFailures = findings.filter((f) => FUNNEL_STAGE_BRANCHES.has(f.branch_id));
  const primaryStageFailures = stageFailures.filter((f) => !f.finding?.likely_consequence_of?.length);

  // Type 1: scale_signal + any funnel-stage failure
  if (scale && stageFailures.length) {
    for (const stageFinding of stageFailures) {
      conflicts.push(buildConflict("scale_vs_stage_failure", [
        { action: "scale_budget", pro: "Performance is sustained above break-even.", con: `${stageFinding.affected_stage} stage is below band — scaling may amplify the leak.`, expected_outcome_if_taken: "Higher spend, possibly higher revenue but also higher waste downstream.", confidence: "moderate" },
        { action: `fix_${stageFinding.affected_stage}_first`, pro: `Address the ${stageFinding.affected_stage} stage drop-off before scaling.`, con: "Sustained scaling window may close while diagnosing.", expected_outcome_if_taken: "Lower immediate spend, healthier funnel for next scale window.", confidence: "moderate" },
      ]));
    }
  }

  // Type 2: kill_signal + recent user_actioned finding
  if (kill && recentActions.some((a) => a?.signal_data?.user_actioned_finding_id)) {
    conflicts.push(buildConflict("kill_vs_recent_action", [
      { action: "creative_kill", pro: "CPA above 2× target for 5+d AND Meta has stopped investing.", con: "User just took an action — give it a re-evaluation cycle.", expected_outcome_if_taken: "Pause underperformer immediately; possibly redundant if recent action would have fixed it.", confidence: "moderate" },
      { action: "wait_one_cycle", pro: "Recent action may be working — give the suppression window to play out.", con: "Continued spend on a Meta-deprioritized ad is wasted.", expected_outcome_if_taken: "More data on whether the action worked, at the cost of a few more days of marginal spend.", confidence: "moderate" },
    ]));
  }

  // Type 3: input_drift + active scale_signal
  if (drift && scale) {
    conflicts.push(buildConflict("drift_vs_scale", [
      { action: "regenerate_plan", pro: "Inputs have changed — current bands are stale.", con: "Regenerating resets the plan version and may pause active scale momentum.", expected_outcome_if_taken: "Fresh plan tuned to today's inputs; scale opportunity re-evaluated against new bands.", confidence: "high" },
      { action: "scale_budget", pro: "Performance is good — extend the win.", con: "Bands the analyzer is comparing against may no longer reflect the current business.", expected_outcome_if_taken: "Continued scale, with the risk that recent input changes silently make the win less sustainable.", confidence: "moderate" },
    ]));
  }

  // Type 4: multiple primary funnel-stage failures (no likely_consequence_of chain)
  if (primaryStageFailures.length >= 2) {
    conflicts.push(buildConflict("multiple_primary_stage_failures", primaryStageFailures.slice(0, 3).map((f) => ({
      action: `fix_${f.affected_stage}_first`,
      pro: `${f.affected_stage} stage is independently below band — addressing it directly is high-leverage.`,
      con: `Other stages are also failing; fixing only this one may not move the overall metric.`,
      expected_outcome_if_taken: `${f.affected_stage}-stage recovery; downstream stages remain to be evaluated.`,
      confidence: f.confidence || "moderate",
    }))));
  }

  return conflicts;
}
