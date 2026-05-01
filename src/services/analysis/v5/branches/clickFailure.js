/**
 * v5 Phase F — Branch 5: click_failure (master §10).
 *
 * Trigger (deterministic): click stage severity in {warn, critical}
 * AND impressions ≥ CTR ±10% CI floor (500 imp per master §6).
 *
 * Recommended fix levers (master-§15 Meta-safe-zone):
 *   - creative_rotation
 *   - add_creative_to_existing_adset
 *
 * LLM judgment surface (master §16 site #5): clickFailureLlm — body/offer
 * judgment (LOW confidence per research). Lazy-loaded by orchestrator.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §16 | confidence: HIGH (trigger);
 * MEDIUM (recommendation efficacy — LLM diagnostic is LOW per research).
 */

import { findStableId } from "../findStableId";
import { getActionTypeRow } from "@/lib/ads/business/actionTypeTable";

export const branchId = "click_failure";
const MIN_IMPRESSIONS_FOR_TRIGGER = 500; // master §6 CI floor for CTR ±10%
const FIX_LEVERS = ["creative_rotation", "add_creative_to_existing_adset"];

function nextEvalHoursFromCadence() {
  const row = getActionTypeRow("creative_rotation");
  return row?.reEvaluateAtDays?.[0] ? row.reEvaluateAtDays[0] * 24 : 72;
}

export function evaluate({ plan, observed, funnelStates } = {}) {
  if (!plan || !observed || !Array.isArray(funnelStates)) return null;
  const click = funnelStates.find((s) => s.stage === "click");
  if (!click || click.state === "insufficient_signal") return null;
  if (!["warn", "critical"].includes(click.severity)) return null;
  if (Number(observed?.aggregates?.impressions || 0) < MIN_IMPRESSIONS_FOR_TRIGGER) return null;

  const stableId = findStableId({
    planId: plan.id, branchId, affectedTarget: "stage:click", planVersion: plan.version || 1,
  });

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `ctr ${click.observed_pct}% below band low ${click.expected_band?.low_pct}%`,
    affected_stage: "click",
    severity: click.severity,
    confidence: click.confidence || "moderate",
    rule_confidence_at_fire: click.confidence || "moderate",
    finding: {
      title: "Click-through stage below expected band",
      summary: "Viewers are seeing the ad but not clicking through. Body/offer language may be the issue.",
      observed_pct: click.observed_pct,
      expected_band: click.expected_band,
      source: click.source,
    },
    recommendations: FIX_LEVERS.map((actionType) => ({
      action_type: actionType,
      target_stage: "click",
      reasoning: actionType === "creative_rotation"
        ? "Rotate copy/offer variants — fresh angle on the offer often recovers click rate."
        : "Add new variants alongside existing ads to broaden the test pool.",
    })),
    next_evaluation_in_hours: nextEvalHoursFromCadence(),
    resolution_state: "open",
    signal_data: {},
  };
}
