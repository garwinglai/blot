/**
 * v5 Phase F — Branch 10: kill_signal (master §10).
 *
 * Trigger (deterministic) — revised from existing scalingDecisionPlaybook
 * per master §10 for the philosophical alignment with Advantage+:
 *   "don't kill what Meta is investing in"
 *
 *   - CPA > 2.0× target for 5+ days
 *   - AND Meta starvation: ad's spend share < 5% of campaign over 3 days
 *   - AND 1000+ impressions
 *
 * Uses Phase D's computeSpendShare.js orphan helper (master §18 — read-time,
 * not stored). Per-ad iteration: an ad is kill-eligible only when ALL three
 * conditions hold for that ad. Recommendation surfaces creative_kill scoped
 * to the eligible ad ids.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §18 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";
import { computeSpendShare } from "@/services/analysis/computeSpendShare";

export const branchId = "kill_signal";

// Source: master §10 verbatim | confidence: HIGH
const CPA_MULTIPLIER_TRIGGER = 2.0;
const CPA_DAYS_TRIGGER = 5;
const META_SPEND_SHARE_PCT_FLOOR = 5;
const MIN_IMPRESSIONS_TRIGGER = 1000;

export function evaluate({ plan, observed } = {}) {
  if (!plan || !observed) return null;

  const targetCpaCents = plan.plan_data?.hypothesis?.expected_unit_economics?.target_cpa_cents
    || plan.plan_data?.economics?.target_cpa_cents
    || null;
  if (!targetCpaCents) return null;

  const adRows = observed.adRows || [];
  if (!adRows.length) return null;

  const spendShareMap = computeSpendShare({ adRows, windowDays: 3 });

  // Per-ad check
  const eligible = (observed.perAd || []).filter((ad) => {
    const adCpaCents = ad.cpa_cents ?? null;
    const adImpressions = Number(ad.impressions || 0);
    const adDaysAboveCpa = Number(ad.days_above_cpa_threshold || 0);
    const spendSharePct = spendShareMap.get(ad.ad_id) ?? null;
    if (adCpaCents == null || spendSharePct == null) return false;
    return adCpaCents > targetCpaCents * CPA_MULTIPLIER_TRIGGER
        && adDaysAboveCpa >= CPA_DAYS_TRIGGER
        && spendSharePct < META_SPEND_SHARE_PCT_FLOOR
        && adImpressions >= MIN_IMPRESSIONS_TRIGGER;
  });

  if (!eligible.length) return null;

  const stableId = findStableId({
    planId: plan.id, branchId, affectedTarget: `ads:${eligible.map((a) => a.ad_id).sort().join(",")}`,
    planVersion: plan.version || 1,
  });

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `${eligible.length} ad(s): CPA > 2× target for 5+d AND spend share < 5% over 3d AND 1000+ imp`,
    affected_stage: null,
    severity: "warn",
    confidence: "high",
    rule_confidence_at_fire: "high",
    finding: {
      title: "Underperforming ads — Meta has stopped investing",
      summary: "These ads have CPA above 2× target for 5+ days and Meta is allocating less than 5% of campaign spend to them. Killing these is aligned with Meta's own signal.",
      contributing_ads: eligible.map((a) => a.ad_id),
    },
    recommendations: eligible.map((ad) => ({
      action_type: "creative_kill",
      target_stage: null,
      entity_type: "ad",
      entity_id: ad.ad_id,
      reasoning: "Pause this ad — Meta has already deprioritized it and CPA is sustained above 2× target.",
    })),
    next_evaluation_in_hours: 72,
    resolution_state: "open",
    signal_data: { eligibleAds: eligible.map((a) => a.ad_id) },
  };
}
