/**
 * v5 Phase F — Record outcomes for executed v5 lifecycle_actions.
 *
 * Master §15 deviation from legacy 72h hardcoded constant: window per
 * action type from actionTypeTable.js. Master §12: "funnel-stage-aware
 * verdict" — compare the metric the branch fired on, not just ROAS.
 *
 * Outcomes stored back on lifecycle_actions.signal_data.outcome so the
 * next analyzer tick can read previousOutcomes via runForPlan and feed
 * them into runV5Analyzer's previousOutcomes input (master §11 contract).
 *
 * Verdict thresholds:
 *   improved  — stage rate climbed back into band [low_pct, high_pct]
 *   declined  — stage rate dropped further from band low
 *   neutral   — within ±10% of pre-action rate, no band crossing
 *
 * Source: BLOT-V5-ARCHITECTURE.md §11, §12, §15 | confidence: HIGH.
 */

import { getActionTypeRow } from "@/lib/ads/business/actionTypeTable";

// Branch IDs map to the rate column they're scored against.
const BRANCH_TO_RATE_KEY = Object.freeze({
  hook_failure:    "hook_rate_pct",
  click_failure:   "ctr_pct",
  lp_failure:      "lpv_per_click_pct",
  atc_failure:     "atc_per_lpv_pct",
  checkout_friction: "purchase_per_atc_pct",
});

const NEUTRAL_BAND_PCT = 10;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function actionDueForOutcome(action, now) {
  if (!action.executed_at) return false;
  const row = getActionTypeRow(action.action_type);
  const days = row?.reEvaluateAtDays?.[0] ?? 3;
  return (now - new Date(action.executed_at).getTime()) >= days * MS_PER_DAY;
}

function classifyVerdict({ branchId, preRate, postRate, expectedBand }) {
  if (preRate == null || postRate == null) return "neutral";
  const lowPct = expectedBand?.low_pct ?? null;
  if (lowPct != null && preRate < lowPct && postRate >= lowPct) return "improved";
  if (lowPct != null && postRate < preRate * 0.7) return "declined";
  const deltaPct = ((postRate - preRate) / preRate) * 100;
  if (Math.abs(deltaPct) <= NEUTRAL_BAND_PCT) return "neutral";
  return deltaPct > 0 ? "improved" : "declined";
}

export async function recordV5Outcome(adminClient, userId) {
  const now = Date.now();

  const { data: actions } = await adminClient
    .from("lifecycle_actions")
    .select("id, campaign_id, action_type, executed_at, signal_data")
    .eq("user_id", userId)
    .eq("status", "executed")
    .not("signal_data->>finding_stable_id", "is", null);

  if (!actions?.length) return [];
  const due = actions.filter((a) => actionDueForOutcome(a, now) && !a.signal_data?.outcome);
  if (!due.length) return [];

  const written = [];
  for (const action of due) {
    const branchId = action.signal_data?.branch_id;
    const rateKey = BRANCH_TO_RATE_KEY[branchId];
    if (!rateKey) continue;

    const { data: postMetric } = await adminClient
      .from("campaign_metrics_daily")
      .select(`date, ${rateKey}`)
      .eq("user_id", userId).eq("campaign_id", action.campaign_id).eq("entity_type", "campaign")
      .order("date", { ascending: false }).limit(1).maybeSingle();

    const verdict = classifyVerdict({
      branchId,
      preRate: action.signal_data?.pre_metric_value ?? null,
      postRate: postMetric?.[rateKey] ?? null,
      expectedBand: action.signal_data?.expected_band ?? null,
    });

    const outcome = {
      verdict,
      measured_at: new Date().toISOString(),
      branch_id: branchId,
      rate_key: rateKey,
      post_value: postMetric?.[rateKey] ?? null,
    };

    await adminClient
      .from("lifecycle_actions")
      .update({ signal_data: { ...action.signal_data, outcome } })
      .eq("id", action.id);

    written.push({ action_id: action.id, ...outcome });
  }
  return written;
}
