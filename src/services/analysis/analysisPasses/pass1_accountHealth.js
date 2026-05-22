/**
 * Pass 1 — Account health.
 *
 * Sanity-checks the rough delivery picture: are we getting impressions,
 * is spend tracking the budget, are conversions trickling? Findings
 * here are diagnostic context for downstream passes (not actionable
 * on their own).
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass1_account_health";

export async function pass1({ snapshot }) {
  const campaign = snapshot?.campaign;
  if (!campaign) {
    return makePassResult({ pass_name: PASS_NAME, status: "halt", halt_downstream: false });
  }

  const findings = [];

  // Impressions sanity
  const impressionsPerDay =
    (campaign.impressions || 0) / Math.max(campaign.days_running || 1, 1);
  if (impressionsPerDay < 500) {
    findings.push({
      severity: "warning",
      detail: `Low delivery: ${Math.round(impressionsPerDay)} impressions/day. Audience may be too narrow, budget too low, or quality_ranking poor.`,
      evidence: { impressions_per_day: Math.round(impressionsPerDay) },
    });
  }

  // CTR sanity (industry baseline ~1% — finer comparison happens in pass 4)
  if (campaign.ctr != null && campaign.ctr < 0.005) {
    findings.push({
      severity: "warning",
      detail: `Campaign CTR ${(campaign.ctr * 100).toFixed(2)}% — well below the 1% floor most ecom industries see.`,
      evidence: { ctr: campaign.ctr },
    });
  }

  // Conversion presence
  if (campaign.conversions === 0 && campaign.impressions > 5000) {
    findings.push({
      severity: "warning",
      detail: `5K+ impressions and 0 conversions. Could be pixel/CAPI issue (pass 2 will check) or creative-fit mismatch.`,
      evidence: { impressions: campaign.impressions, conversions: 0 },
    });
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? "flagged" : "healthy",
    findings,
    halt_downstream: false,
    metric_paths: [
      "campaign.impressions",
      "campaign.days_running",
      "campaign.ctr",
      "campaign.conversions",
    ],
  });
}
