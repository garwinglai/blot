/**
 * v5 Phase F — Branch 6: lp_failure (master §10).
 *
 * Trigger (deterministic): lpv stage severity in {warn, critical} AND
 * clicks ≥ LPV/click ±10% CI floor (100 clicks per master §6).
 *
 * Diagnostic stack (master §17):
 *   D1 pixelHealthDerived (LPV/outbound_click ratio, 50%/30% thresholds)
 *   D2 urlAvailability   (HEAD + redirect chain + 4xx/5xx)
 *   D3 pageSpeed         (Google PSI mobile LCP / SI / TTFB)
 *   D4 mobileDesktopSplit (campaign_metrics_breakdowns)
 *   D5 lpMessageMatchLlm (lazy, only when D1-D4 pass)
 *
 * D1-D4 run prophylactically when this branch fires. D5 is lazy (orchestrator
 * fires on user drill-in to control vision-LLM cost).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §17 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";
import { getActionTypeRow } from "@/lib/ads/business/actionTypeTable";

export const branchId = "lp_failure";
const MIN_CLICKS_FOR_TRIGGER = 100; // master §6 CI floor for LPV/click ±10%
const FIX_LEVERS = ["lp_change", "link_landing_page_change"];

function nextEvalHoursFromCadence() {
  const row = getActionTypeRow("lp_change");
  return row?.reEvaluateAtDays?.[0] ? row.reEvaluateAtDays[0] * 24 : 72;
}

export function evaluate({ plan, observed, funnelStates, services } = {}) {
  if (!plan || !observed || !Array.isArray(funnelStates)) return null;
  const lpv = funnelStates.find((s) => s.stage === "lpv");
  if (!lpv || lpv.state === "insufficient_signal") return null;
  if (!["warn", "critical"].includes(lpv.severity)) return null;
  const clicks = Number(observed?.aggregates?.clicks || 0);
  if (clicks < MIN_CLICKS_FOR_TRIGGER) return null;

  const stableId = findStableId({
    planId: plan.id, branchId, affectedTarget: "stage:lpv", planVersion: plan.version || 1,
  });

  // D1-D4 prophylactic — services injected by orchestrator. Each may be null
  // when the orchestrator chose not to run it (cost gate, missing API key, etc.).
  const diagnostics = {
    pixelHealth: services?.pixelHealth || null,
    urlAvailability: services?.urlAvailability || null,
    pageSpeed: services?.pageSpeed || null,
    mobileDesktopSplit: services?.mobileDesktopSplit || null,
  };

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `lpv_per_click ${lpv.observed_pct}% below band low ${lpv.expected_band?.low_pct}%`,
    affected_stage: "lpv",
    severity: lpv.severity,
    confidence: lpv.confidence || "moderate",
    rule_confidence_at_fire: lpv.confidence || "moderate",
    finding: {
      title: "Landing page view stage below expected band",
      summary: "Clicks are happening but landing pages aren't loading the pixel reliably or visitors are bouncing immediately.",
      observed_pct: lpv.observed_pct,
      expected_band: lpv.expected_band,
      source: lpv.source,
      diagnostics,
    },
    recommendations: FIX_LEVERS.map((actionType) => ({
      action_type: actionType,
      target_stage: "lpv",
      reasoning: actionType === "lp_change"
        ? "Test a different landing page — message-match between ad and LP is a common LPV driver."
        : "If the LP URL itself is the issue (404, slow), swap to the canonical URL.",
    })),
    next_evaluation_in_hours: nextEvalHoursFromCadence(),
    resolution_state: "open",
    signal_data: { diagnostics },
  };
}
