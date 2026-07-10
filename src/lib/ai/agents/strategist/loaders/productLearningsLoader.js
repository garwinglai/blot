/**
 * Layer 0 of the projection cascade — per-product Blot history.
 *
 * Aggregates `product_learnings` rows already loaded into contextSnapshot
 * (loadPastLearnings populates `meta.past_winning_angles`) into a single
 * record for the chosen product. The cascade prefers this over Layer 1
 * (Meta calibrated rollup) because prior Blot-run campaigns ON THIS EXACT
 * PRODUCT are the highest-fidelity prior we have.
 *
 * Filtered to:
 *   - SETTLED assessments only (complete / complete_early_stop). loadPastLearnings
 *     now also loads provisional (still-running) rows for the LLM read-back, so
 *     this layer filters them back out explicitly — the budget projection reads
 *     final data only, never a mid-flight CPA.
 *   - actual_cpa_cents > 0  (a 0 CPA means no conversions; useless for projection)
 *
 * Pure synchronous aggregator — no I/O. Returns null when:
 *   - no chosen product yet
 *   - no past_learnings array on snapshot
 *   - no rows match the product after filtering
 */

import { normalizeObjectiveKey } from "@/lib/ads/business/objectiveKey";
import { isProvisionalAssessment } from "@/lib/ads/business/learningAssessments";

/**
 * @param {{
 *   contextSnapshot: Object,
 *   productId: string | null,
 *   objective?: string | null,   // the NEW plan's objective — prefer same-objective priors
 * }} args
 * @returns {{
 *   campaign_count: number,
 *   weighted_avg_cpa_cents: number,
 *   p25_cpa_cents: number,
 *   p75_cpa_cents: number,
 *   last_run_date: string | null,
 *   objective_matched: boolean,   // false = priors are cross-objective (lower confidence)
 * } | null}
 */
export function aggregateProductLearnings({ contextSnapshot, productId, objective = null }) {
  if (!productId) return null;
  const learnings = contextSnapshot?.meta?.past_winning_angles;
  if (!Array.isArray(learnings) || learnings.length === 0) return null;

  const base = learnings.filter(
    (l) =>
      l.product_id === productId &&
      // Settled only — a provisional row's mid-flight CPA must not move the budget.
      // (Missing assessment → treated as settled, matching buildPriorKnowledge.)
      !isProvisionalAssessment(l.assessment) &&
      typeof l.actual_cpa_cents === "number" &&
      l.actual_cpa_cents > 0,
  );
  if (base.length === 0) return null;

  // Prefer same-objective priors — a Leads CPA is not comparable to a Sales CPA
  // (different events). Fall back to all when none share the objective so we never
  // lose the prior; flag the fallback so the caller can lower confidence.
  const wantKey = normalizeObjectiveKey(objective);
  const sameObjective = wantKey
    ? base.filter((l) => normalizeObjectiveKey(l.objective) === wantKey)
    : [];
  const matched = sameObjective.length > 0 ? sameObjective : base;
  const objective_matched = sameObjective.length > 0;

  // Weight each campaign equally — we don't have impressions/spend on the
  // aggregate at this layer (drilldown tool surfaces deeper detail when the
  // LLM asks). Mean is the honest aggregate when sample size is 1-3 and we
  // can't split by spend share.
  const cpas = matched.map((m) => m.actual_cpa_cents).sort((a, b) => a - b);
  const sum = cpas.reduce((acc, v) => acc + v, 0);
  const weightedAvgCpaCents = Math.round(sum / cpas.length);
  const p25CpaCents = cpas[Math.floor(cpas.length * 0.25)];
  const p75CpaCents = cpas[Math.min(cpas.length - 1, Math.floor(cpas.length * 0.75))];

  // Sort matches by created_at desc to surface the freshest run.
  const lastRunDate = matched
    .map((m) => m.created_at)
    .filter(Boolean)
    .sort()
    .reverse()[0] || null;

  return {
    campaign_count: matched.length,
    weighted_avg_cpa_cents: weightedAvgCpaCents,
    p25_cpa_cents: p25CpaCents,
    p75_cpa_cents: p75CpaCents,
    last_run_date: lastRunDate,
    objective_matched,
  };
}
