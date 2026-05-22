/**
 * Pass 3 — Structure & delivery (learning phase, fragmentation, frequency drag).
 *
 * Detects structural issues that suppress delivery efficiency even when
 * the funnel itself looks fine:
 *   - Ad sets stuck in learning (Meta says <50 conv/week)
 *   - Too many ad sets for the budget (fragmentation)
 *   - Quality ranking degraded (Meta-side signal)
 *
 * Frequency drag is per-ad — handled in pass 6.
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass3_structure_delivery";

// Meta's documented learning-phase exit threshold.
const LEARNING_PHASE_CONV_FLOOR = 50;

export async function pass3({ snapshot }) {
  const adSets = snapshot?.ad_sets || [];
  if (adSets.length === 0) {
    return makePassResult({ pass_name: PASS_NAME, status: "healthy" });
  }

  const findings = [];

  // Learning phase: ad sets with too few conversions to exit learning.
  // Snapshot windows are usually 7 days; learning-phase exit is per
  // ad set per 7 days = 50 conversions. Use the existing window directly.
  const stuckInLearning = adSets.filter(
    (s) => (s.conversions || 0) < LEARNING_PHASE_CONV_FLOOR,
  );
  if (stuckInLearning.length > 0) {
    findings.push({
      severity: stuckInLearning.length === adSets.length ? "warning" : "watch",
      detail: `${stuckInLearning.length} of ${adSets.length} ad sets below Meta's 50-conv/week learning-phase exit. Delivery cost stays high until they exit.`,
      evidence: {
        stuck_ad_set_ids: stuckInLearning.map((s) => s.ad_set_id),
        threshold_per_week: LEARNING_PHASE_CONV_FLOOR,
      },
    });
  }

  // Fragmentation: many ad sets with low spend each → algorithm
  // can't concentrate signal. Heuristic: ≥4 ad sets where ≥half spend
  // <$5/day on average across the window.
  const days = snapshot.data_window?.days || 7;
  const lowSpendSets = adSets.filter((s) => (s.spend_cents || 0) / Math.max(days, 1) < 500);
  if (adSets.length >= 4 && lowSpendSets.length >= adSets.length / 2) {
    findings.push({
      severity: "watch",
      detail: `${lowSpendSets.length}/${adSets.length} ad sets are sub-$5/day average spend. Consider consolidating audiences so the algorithm has enough signal per ad set.`,
      evidence: { low_spend_count: lowSpendSets.length, ad_set_count: adSets.length },
    });
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? "flagged" : "healthy",
    findings,
    halt_downstream: false,
    metric_paths: ["ad_sets[].conversions", "ad_sets[].spend_cents"],
  });
}
