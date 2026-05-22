/**
 * Pass 7 — Audience diagnosis.
 *
 * Compares ad sets to surface audience-level imbalance:
 *   - Best ad set ROAS vs worst — wide spread means a clear winner/loser
 *   - Spend share concentrated vs spread — informs consolidation
 *   - Single-ad-set delivery (everything funneling to one) — over-narrow
 *
 * Stays per-cohort and aggregate; doesn't second-guess targeting itself.
 * The LLM in Layer 2 interprets these patterns to recommend
 * consolidation or audience rebalancing.
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass7_audience_diagnosis";

export async function pass7({ snapshot }) {
  const adSets = (snapshot?.ad_sets || []).filter((s) => (s.spend_cents || 0) > 0);
  if (adSets.length < 2) {
    return makePassResult({
      pass_name: PASS_NAME,
      status: "healthy",
      findings: adSets.length === 1
        ? [{ severity: "info", detail: "Single ad set — no audience comparison available." }]
        : [],
    });
  }

  const findings = [];

  // ── Sort by ROAS to find spread
  const withRoas = adSets.filter((s) => s.roas != null && s.conversions >= 3);
  if (withRoas.length >= 2) {
    const sorted = [...withRoas].sort((a, b) => b.roas - a.roas);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const spread = worst.roas > 0 ? best.roas / worst.roas : Infinity;
    if (spread >= 2.0) {
      findings.push({
        severity: "watch",
        detail: `Ad set ROAS spread: ${spread.toFixed(1)}× between best (${best.roas.toFixed(2)}) and worst (${worst.roas.toFixed(2)}). Concentrating budget on the leader may lift overall ROAS.`,
        evidence: {
          best_ad_set_id: best.ad_set_id,
          best_roas: best.roas,
          worst_ad_set_id: worst.ad_set_id,
          worst_roas: worst.roas,
          spread,
        },
      });
    }
  }

  // ── Spend concentration — Herfindahl-style index, light version
  const totalSpend = adSets.reduce((sum, s) => sum + (s.spend_cents || 0), 0);
  if (totalSpend > 0) {
    const shares = adSets.map((s) => (s.spend_cents || 0) / totalSpend);
    const maxShare = Math.max(...shares);
    if (maxShare > 0.85) {
      findings.push({
        severity: "info",
        detail: `One ad set is taking ${Math.round(maxShare * 100)}% of spend. If that's by design, fine. If not, check pacing settings — Meta may be funneling to the cheapest delivery.`,
        evidence: { max_share: maxShare },
      });
    }
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? "flagged" : "healthy",
    findings,
    halt_downstream: false,
    metric_paths: ["ad_sets[].roas", "ad_sets[].spend_cents", "ad_sets[].conversions"],
  });
}
