/**
 * v5 Phase F — Branch 9: scale_signal (master §10).
 *
 * Trigger (deterministic) — locked from existing playbook per master §10:
 *   - ROAS ≥ 1.5× break-even
 *   - 3+ consecutive days
 *   - Learning phase exited
 *   - Frequency below 3.0
 *   - 48h since last scale
 *
 * Reuses scalingDecisionPlaybook.evaluateScaleReadiness() — single source of
 * truth (anti-pattern §26: "Don't create new playbook files for kill/scale
 * rules"). The playbook's gate is wired through here; we only re-shape its
 * output into a v5 branchResult.
 *
 * Recommended fix lever: scale_budget. NOT in actionTypeTable v5 enum
 * (it's a v4 legacy action_type). Phase F surfaces it as a recommendation
 * with the v4 enum value — lifecycleUpsert will accept it via the existing
 * CHECK admit (Phase A migration kept the legacy 8 enum values).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §15, §26 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";
import { evaluateScaleReadiness } from "@/playbooks/scalingDecisionPlaybook";

export const branchId = "scale_signal";

export function evaluate({ plan, observed, profileData } = {}) {
  if (!plan || !observed) return null;
  const aggregates = observed.aggregates || {};
  const delivery = observed.delivery || {};

  const readiness = evaluateScaleReadiness({
    roas: aggregates.roas ?? null,
    breakEvenRoas: profileData?.breakEvenROAS ?? null,
    consecutiveDaysAbove: aggregates.consecutive_days_above ?? 0,
    learningExited: delivery.learning_exited ?? false,
    frequency: delivery.frequency ?? 0,
    hasDeliveryIssues: delivery.delivery_issues ?? false,
    lastScaledAt: delivery.last_scaled_at ?? null,
  });
  if (!readiness?.canScale) return null;

  const stableId = findStableId({
    planId: plan.id, branchId, affectedTarget: "campaign:scale", planVersion: plan.version || 1,
  });

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: "ROAS ≥ 1.5× break-even, 3+ consecutive days, learning exited, frequency < 3.0",
    affected_stage: null,
    severity: "info",
    confidence: "high",
    rule_confidence_at_fire: "high",
    finding: {
      title: "Campaign is ready to scale",
      summary: "Performance is sustained above break-even. Scaling budget by 20% or less keeps Meta's learning intact.",
      readiness,
    },
    recommendations: [
      // Within Meta-safe-zone: budget_change_under_20pct does NOT reset learning
      { action_type: "budget_change_under_20pct", reasoning: "Increase budget by 20% or less — within Meta's safe scaling window." },
    ],
    next_evaluation_in_hours: 24,
    resolution_state: "open",
    signal_data: { readiness },
  };
}
