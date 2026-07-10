/**
 * Fetch this product's curated prior knowledge for the ANALYSIS path — the same
 * graded read-back the planner gets, so analysis judges a campaign against the
 * product's own history (baseline + creative priors), not just generic benchmarks.
 *
 * Product-scoped by query (analysis always knows the campaign's product), so the
 * account-wide blend the planner has to guard against can't happen here. Returns
 * null when the product has no completed campaigns — the block simply won't render.
 */

import { buildPriorKnowledge } from "./priorKnowledge";
import { READABLE_ASSESSMENTS } from "@/lib/ads/business/learningAssessments";

export async function fetchPriorKnowledgeForProduct({ adminClient, userId, productId, objective = null }) {
  if (!adminClient || !userId || !productId) return null;

  // Include provisional (still-running) learnings — buildPriorKnowledge keeps the
  // settled economics/creative bands on FINAL rows and surfaces provisional as a
  // labeled `in_flight` read the analyzer weighs, so a live campaign informs the
  // picture without smearing the baseline.
  const { data } = await adminClient
    .from("product_learnings")
    .select("product_id, objective, created_at, winning_angles, losing_angles, creative_insights, optimization_event, daily_budget_cents, duration_days, actual_metrics, blot_assessment")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .in("blot_assessment", READABLE_ASSESSMENTS)
    .order("created_at", { ascending: false })
    .limit(10);
  if (!data?.length) return null;

  const rows = data.map((r) => ({
    product_id: r.product_id,
    objective: r.objective,
    created_at: r.created_at,
    blot_assessment: r.blot_assessment || null,
    winning_angles: r.winning_angles || [],
    losing_angles: r.losing_angles || [],
    creative_insights: r.creative_insights || null,
    optimization_event: r.optimization_event || null,
    daily_budget_cents: r.daily_budget_cents ?? null,
    duration_days: r.duration_days ?? null,
    cpa_cents: r.actual_metrics?.cpa_cents ?? null,
    roas: r.actual_metrics?.roas ?? null,
  }));
  return buildPriorKnowledge(rows, { objective, productId });
}
