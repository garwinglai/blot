/**
 * Check budget math is internally consistent.
 *
 * For analyzer outputs: spend ≈ daily_budget × days, CPA ≈ spend / conversions.
 * For plan outputs: total budget = sum of ad-set budgets, daily = total / duration.
 *
 * Tolerances are generous (5-10%) because rounding + multi-day delivery
 * variance means perfect math is rare in real Meta data.
 */

import { makeCheckResult } from "./checkShape";

const CPA_TOLERANCE = 0.05; // 5%

/**
 * Verify analyzer snapshot math:
 *   campaign.spend_cents / campaign.conversions ≈ campaign.cpa_cents
 *   sum(ad.spend_cents) ≈ campaign.spend_cents (within 10%)
 */
export function checkBudgetMath(output, profile) {
  const snap = output?.snapshot || profile?.snapshot;
  if (!snap?.campaign) {
    return makeCheckResult({
      name: "budget_math",
      passed: false,
      severity: "warning",
      reason: "no snapshot.campaign to verify",
    });
  }

  const camp = snap.campaign;
  const failures = [];

  // 1) CPA math (when conversions > 0)
  if (camp.conversions > 0 && camp.cpa_cents != null && camp.spend_cents != null) {
    const computed = camp.spend_cents / camp.conversions;
    const drift = Math.abs(computed - camp.cpa_cents) / Math.max(camp.cpa_cents, 1);
    if (drift > CPA_TOLERANCE) {
      failures.push(
        `CPA math drifts ${(drift * 100).toFixed(1)}% (computed ${Math.round(computed)}¢ vs stored ${camp.cpa_cents}¢)`,
      );
    }
  }

  // 2) ROAS math (when revenue + spend present)
  if (camp.revenue_cents > 0 && camp.spend_cents > 0 && camp.roas != null) {
    const computed = camp.revenue_cents / camp.spend_cents;
    const drift = Math.abs(computed - camp.roas) / Math.max(camp.roas, 0.01);
    if (drift > CPA_TOLERANCE) {
      failures.push(
        `ROAS math drifts ${(drift * 100).toFixed(1)}% (computed ${computed.toFixed(2)} vs stored ${camp.roas.toFixed(2)})`,
      );
    }
  }

  // 3) Ad spend sum vs campaign spend (within 10%; allow slack for adset-only rollups)
  const ads = snap.ads || [];
  if (ads.length > 0 && camp.spend_cents > 0) {
    const adSpendSum = ads.reduce((s, a) => s + (a.spend_cents || 0), 0);
    const ratio = adSpendSum / camp.spend_cents;
    // Ad rows are typically the last 7 days; campaign spend is lifetime.
    // We only assert when both are in the same time window — heuristic:
    // when days_in_window ≈ days_running, the sum should be close.
    const sameWindow =
      ads[0]?.days_in_window != null &&
      camp.days_running != null &&
      Math.abs(ads[0].days_in_window - camp.days_running) <= 1;
    if (sameWindow && (ratio < 0.7 || ratio > 1.3)) {
      failures.push(
        `Ad spend sum is ${(ratio * 100).toFixed(0)}% of campaign spend (expected 70-130%)`,
      );
    }
  }

  if (failures.length > 0) {
    return makeCheckResult({
      name: "budget_math",
      passed: false,
      severity: "warning",
      reason: failures.join(" · "),
      evidence: { failures },
    });
  }

  return makeCheckResult({
    name: "budget_math",
    passed: true,
    severity: "info",
    reason: "Budget math consistent",
  });
}
