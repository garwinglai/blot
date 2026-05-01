/**
 * v5 Phase F — Per-ad finding: creative fatigue.
 *
 * Reuses creativeFatiguePlaybook thresholds (anti-pattern §26: single source
 * of truth, no per-branch hardcoded constants). Per master §12 hybrid
 * per-ad findings live in result.per_ad_findings (NOT result.findings).
 *
 * Fires per ad when:
 *   - frequency ≥ 3.0 (prospecting) or ≥ 5.0 (retargeting), OR
 *   - CTR decline ≥ 10% over 1 week, ≥ 20% over 2 weeks
 *
 * Source: BLOT-V5-ARCHITECTURE.md §12 + creativeFatiguePlaybook | confidence: HIGH.
 */

import {
  detectFrequencyFatigue,
  detectCTRDecline,
} from "@/playbooks/creativeFatiguePlaybook";

export const findingType = "fatigue";

export function evaluate({ plan, observed } = {}) {
  if (!plan || !observed?.perAd?.length) return [];
  const isRetargeting = !!plan.plan_data?.test_structure?.is_retargeting;
  const out = [];

  for (const ad of observed.perAd) {
    const freqState = detectFrequencyFatigue(ad.frequency ?? null, isRetargeting);
    const ctrState = detectCTRDecline(
      ad.ctr_pct ?? null,
      ad.previous_ctr_pct ?? null,
      ad.ctr_compare_weeks ?? 1,
    );
    if (freqState === "ok" && ctrState === "ok") continue;

    const severity = freqState === "watch" || ctrState === "critical" ? "warn" : "info";
    const reasons = [];
    if (freqState !== "ok") reasons.push(`frequency=${ad.frequency}${isRetargeting ? " (retargeting)" : ""}`);
    if (ctrState !== "ok") reasons.push(`CTR ${ad.previous_ctr_pct}→${ad.ctr_pct}`);

    out.push({
      finding_type: findingType,
      ad_id: ad.ad_id,
      severity,
      summary: "Creative is fatiguing — performance degrading with audience repetition.",
      trigger_rule: reasons.join(" + "),
      recommendation: { action_type: "creative_rotation", entity_type: "ad", entity_id: ad.ad_id },
    });
  }
  return out;
}
