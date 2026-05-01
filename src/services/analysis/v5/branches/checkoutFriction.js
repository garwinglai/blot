/**
 * v5 Phase F — Branch 8: checkout_friction (master §10).
 *
 * Trigger (deterministic): purchase stage severity in {warn, critical} AND
 * atcs ≥ Purchase/ATC ±10% CI floor (25 events per master §6).
 *
 * Diagnostic stack (master §17):
 *   - checkoutAvailability (HEAD on checkout URL)
 *   - pageSpeed (checkout page)
 *   - pdpCheckoutLlm (vision, lazy)
 *
 * Note: branch fix-lever set is intentionally EMPTY in v1 — checkout friction
 * resolution typically requires shipping cost / payment option / trust-signal
 * changes, none of which are Meta-safe-zone proactive actions. The user
 * surfaces the diagnostic; checkout fixes are user-initiated.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §17 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";

export const branchId = "checkout_friction";
const MIN_ATCS_FOR_TRIGGER = 25; // master §6 CI floor for Purchase/ATC ±10%

export function evaluate({ plan, observed, funnelStates, services } = {}) {
  if (!plan || !observed || !Array.isArray(funnelStates)) return null;
  const purchase = funnelStates.find((s) => s.stage === "purchase");
  if (!purchase || purchase.state === "insufficient_signal") return null;
  if (!["warn", "critical"].includes(purchase.severity)) return null;
  const atcs = Number(observed?.aggregates?.atc || observed?.aggregates?.add_to_carts || 0);
  if (atcs < MIN_ATCS_FOR_TRIGGER) return null;

  const stableId = findStableId({
    planId: plan.id, branchId, affectedTarget: "stage:purchase", planVersion: plan.version || 1,
  });

  const diagnostics = {
    checkoutAvailability: services?.checkoutAvailability || null,
    checkoutPageSpeed: services?.checkoutPageSpeed || null,
  };

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `purchase_per_atc ${purchase.observed_pct}% below band low ${purchase.expected_band?.low_pct}%`,
    affected_stage: "purchase",
    severity: purchase.severity,
    confidence: purchase.confidence || "moderate",
    rule_confidence_at_fire: purchase.confidence || "moderate",
    finding: {
      title: "Checkout stage below expected band",
      summary: "Carts aren't converting to purchases. Common causes: shipping costs, payment options, surprise fees, trust signals.",
      observed_pct: purchase.observed_pct,
      expected_band: purchase.expected_band,
      source: purchase.source,
      diagnostics,
    },
    recommendations: [], // checkout friction resolution is user-initiated (not Meta-safe-zone)
    next_evaluation_in_hours: 72,
    resolution_state: "open",
    signal_data: { diagnostics },
  };
}
