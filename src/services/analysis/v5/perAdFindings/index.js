/**
 * v5 Phase F — Per-ad findings barrel + normalizer.
 *
 * Wires the three per-ad finding modules into a single evaluator the
 * analyzer calls per tick. Normalizes each per-ad signal into the
 * branchResult shape so downstream persistence (upsertV5Findings +
 * upsertV5Recommendations) is one code path, not two.
 *
 * Output goes into AnalyzerResult.per_ad_findings per master §11/§12.
 */

import { findStableId } from "../findStableId";
import * as fatigue from "./fatigue";
import * as metaStarvation from "./metaStarvation";
import * as qualityRanking from "./qualityRanking";

export const PER_AD_EVALUATORS = [fatigue, metaStarvation, qualityRanking];

function normalizePerAd(plan, signal) {
  return {
    branch_id: signal.finding_type,
    stable_id: findStableId({
      planId: plan.id,
      branchId: signal.finding_type,
      affectedTarget: `ad:${signal.ad_id}`,
      planVersion: plan.version || 1,
    }),
    fired_at: new Date().toISOString(),
    trigger_rule: signal.trigger_rule,
    affected_stage: null,
    severity: signal.severity,
    confidence: "moderate",
    rule_confidence_at_fire: "moderate",
    finding: {
      title: signal.summary,
      summary: signal.summary,
      contributing_ads: [signal.ad_id],
    },
    recommendations: signal.recommendation ? [signal.recommendation] : [],
    next_evaluation_in_hours: 72,
    resolution_state: "open",
    signal_data: { ad_id: signal.ad_id, per_ad: true },
  };
}

export function evaluatePerAdFindings({ plan, observed } = {}) {
  if (!plan) return [];
  return PER_AD_EVALUATORS
    .flatMap((m) => m.evaluate({ plan, observed }))
    .map((signal) => normalizePerAd(plan, signal));
}

export { fatigue, metaStarvation, qualityRanking };
