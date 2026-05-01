/**
 * v5 Phase F — Branch 7: atc_failure (master §10).
 *
 * Trigger (deterministic): atc stage severity in {warn, critical} AND
 * lpvs ≥ ATC/LPV ±10% CI floor (50 LPVs per master §6).
 *
 * Diagnostic stack (master §17):
 *   - pdpAvailability (HEAD on PDP URL)
 *   - pageSpeed (PDP, often differs from LP)
 *   - inventoryCheck (Shopify API when connected)
 *   - pdpCheckoutLlm (vision, lazy)
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §17 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";
import { getActionTypeRow } from "@/lib/ads/business/actionTypeTable";

export const branchId = "atc_failure";
const MIN_LPVS_FOR_TRIGGER = 50; // master §6 CI floor for ATC/LPV ±10%
const FIX_LEVERS = ["offer_change"];

function nextEvalHoursFromCadence() {
  const row = getActionTypeRow("offer_change");
  return row?.reEvaluateAtDays?.[0] ? row.reEvaluateAtDays[0] * 24 : 72;
}

export function evaluate({ plan, observed, funnelStates, services } = {}) {
  if (!plan || !observed || !Array.isArray(funnelStates)) return null;
  const atc = funnelStates.find((s) => s.stage === "atc");
  if (!atc || atc.state === "insufficient_signal") return null;
  if (!["warn", "critical"].includes(atc.severity)) return null;
  const lpvs = Number(observed?.aggregates?.lpv || observed?.aggregates?.landing_page_views || 0);
  if (lpvs < MIN_LPVS_FOR_TRIGGER) return null;

  const stableId = findStableId({
    planId: plan.id, branchId, affectedTarget: "stage:atc", planVersion: plan.version || 1,
  });

  const diagnostics = {
    pdpAvailability: services?.pdpAvailability || null,
    pdpPageSpeed: services?.pdpPageSpeed || null,
    inventory: services?.inventory || null,
  };

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `atc_per_lpv ${atc.observed_pct}% below band low ${atc.expected_band?.low_pct}%`,
    affected_stage: "atc",
    severity: atc.severity,
    confidence: atc.confidence || "moderate",
    rule_confidence_at_fire: atc.confidence || "moderate",
    finding: {
      title: "Add-to-cart stage below expected band",
      summary: "Visitors land on the page but don't add to cart — usually price/offer mismatch or PDP friction.",
      observed_pct: atc.observed_pct,
      expected_band: atc.expected_band,
      source: atc.source,
      diagnostics,
    },
    recommendations: FIX_LEVERS.map((actionType) => ({
      action_type: actionType,
      target_stage: "atc",
      reasoning: "Test a different offer (bundle, discount, free shipping) — ATC is offer-sensitive.",
    })),
    next_evaluation_in_hours: nextEvalHoursFromCadence(),
    resolution_state: "open",
    signal_data: { diagnostics },
  };
}
