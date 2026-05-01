/**
 * v5 Phase F — Branch 3: delivery_failure (master §10).
 *
 * Trigger (deterministic): no impressions, no spend, very high CPM, ad
 * rejected. v1 surfaces these as a single finding with a `failures[]`
 * array; per-failure breakdown lives in signal_data for drill-in.
 *
 * Delivery failures are typically resolved by the user (account billing,
 * ad rejection appeal, audience too narrow). Phase F surfaces the finding;
 * Blot does not propose a deterministic Meta-safe-zone action — the
 * appropriate next step is user-initiated (and may include audience_edit /
 * pause_campaign / budget_change_over_20pct, all of which are conflict-card
 * surfaces per master §15).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";

export const branchId = "delivery_failure";

// Source: master §10 + practitioner consensus | confidence: MEDIUM
// CPM ≥ 4× industry baseline triggers; we don't know industry CPM here so
// we check absolute floors that make any campaign uneconomical (>$200 CPM).
const CPM_CENTS_HIGH = 20000;
// Source: 24h+ with zero spend after launch is delivery failure | confidence: HIGH
const ZERO_SPEND_HOURS = 24;
const MS_PER_HOUR = 60 * 60 * 1000;

export function evaluate({ plan, observed, now = Date.now() } = {}) {
  if (!plan || !observed) return null;
  const failures = [];

  const delivery = observed.delivery || {};
  const aggregates = observed.aggregates || {};
  const launchTs = plan.plan_data?.game_plan?.launch_date ? new Date(plan.plan_data.game_plan.launch_date).getTime() : null;
  const hoursSinceLaunch = launchTs ? (now - launchTs) / MS_PER_HOUR : null;

  if (delivery.effective_status && ["AD_PAUSED", "WITH_ISSUES", "DISAPPROVED", "PENDING_REVIEW"].includes(delivery.effective_status)) {
    failures.push(`status_${delivery.effective_status.toLowerCase()}`);
  }
  if (hoursSinceLaunch != null && hoursSinceLaunch >= ZERO_SPEND_HOURS && (delivery.days_with_spend ?? 1) === 0) {
    failures.push("zero_spend_24h");
  }
  if (aggregates.impressions === 0 && hoursSinceLaunch != null && hoursSinceLaunch >= ZERO_SPEND_HOURS) {
    failures.push("zero_impressions_24h");
  }
  const cpmCents = aggregates.cpm_cents ?? null;
  if (cpmCents != null && cpmCents >= CPM_CENTS_HIGH) failures.push("cpm_extreme");

  if (!failures.length) return null;

  const stableId = findStableId({
    planId: plan.id,
    branchId,
    affectedTarget: "delivery:campaign",
    planVersion: plan.version || 1,
  });

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `delivery failures: ${failures.join(", ")}`,
    affected_stage: null,
    severity: "critical",
    confidence: "high",
    rule_confidence_at_fire: "high",
    finding: {
      title: "Campaign isn't delivering",
      summary: "Meta isn't spending the budget — usually billing, audience too narrow, or an ad disapproval.",
      failures,
    },
    recommendations: [], // resolution requires user-initiated actions; no Meta-safe-zone fix
    next_evaluation_in_hours: 24,
    resolution_state: "open",
    signal_data: { failures, hoursSinceLaunch, cpmCents },
  };
}
