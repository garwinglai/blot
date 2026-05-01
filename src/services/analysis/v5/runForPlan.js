/**
 * v5 Phase F — runV5AnalyzerForPlan
 *
 * Glue between cron + manual API trigger and the pure runV5Analyzer. Reads
 * observed metrics + pixel health + recent actions; calls the analyzer;
 * persists findings + recommendations. Side effects live here — analyzer
 * stays pure per master §11.
 *
 * Tracer-bullet wiring: campaign-level rates only; per-ad and full
 * delivery/aggregates shape lands in the diagnostic-services pass.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §11, §15, §17 | confidence: HIGH.
 */

import { runV5Analyzer } from "@/services/analysis/v5/analyzer";
import { upsertV5Findings, upsertV5Recommendations } from "@/services/analysis/lifecycleUpsert";
import { prefetchDiagnostics } from "@/services/analysis/v5/prefetchDiagnostics";
import { recomputePlanCheckpointsForExecutedActions } from "@/services/analysis/v5/recomputePlanCheckpoints";

export async function runV5AnalyzerForPlan(adminClient, userId, plan) {
  const campaignId = plan.campaign_id;

  const { data: recentMetrics } = await adminClient
    .from("campaign_metrics_daily")
    .select("date, impressions, clicks, conversions, hook_rate_pct, ctr, ctr_pct, lpv_per_click_pct, atc_per_lpv_pct, purchase_per_atc_pct")
    .eq("user_id", userId).eq("campaign_id", campaignId).eq("entity_type", "campaign")
    .order("date", { ascending: false }).limit(1).maybeSingle();

  const observed = {
    window: recentMetrics?.date ? { end_date: recentMetrics.date } : null,
    aggregates: {
      impressions: Number(recentMetrics?.impressions || 0),
      clicks: Number(recentMetrics?.clicks || 0),
      conversions: Number(recentMetrics?.conversions || 0),
    },
    rates: {
      hook_rate_pct: recentMetrics?.hook_rate_pct ?? null,
      ctr_pct: recentMetrics?.ctr_pct ?? recentMetrics?.ctr ?? null,
      lpv_per_click_pct: recentMetrics?.lpv_per_click_pct ?? null,
      atc_per_lpv_pct: recentMetrics?.atc_per_lpv_pct ?? null,
      purchase_per_atc_pct: recentMetrics?.purchase_per_atc_pct ?? null,
    },
    perAd: [],
  };

  const pixelId = plan.plan_data?.source_inputs_snapshot?.pixel_id;
  let pixelHealth = null;
  if (pixelId) {
    const { data } = await adminClient
      .from("pixel_health_snapshots")
      .select("snapshot_date, emq_scores, capi_coverage, last_fired_per_event")
      .eq("user_id", userId).eq("pixel_id", pixelId)
      .order("snapshot_date", { ascending: false }).limit(1).maybeSingle();
    pixelHealth = data || null;
  }

  const { data: recentActions } = await adminClient
    .from("lifecycle_actions")
    .select("id, action_type, signal_data, suppression_until")
    .eq("user_id", userId).eq("campaign_id", campaignId)
    .gt("suppression_until", new Date().toISOString());

  // previousOutcomes: actions whose outcome was already recorded by
  // recordV5Outcome on a prior cron tick. Master §11 contract — analyzer
  // reads these to dampen branches that re-fire after a confirmed outcome.
  const { data: settledActions } = await adminClient
    .from("lifecycle_actions")
    .select("id, action_type, signal_data, executed_at")
    .eq("user_id", userId).eq("campaign_id", campaignId)
    .eq("status", "executed")
    .not("signal_data->>outcome", "is", null)
    .order("executed_at", { ascending: false }).limit(20);
  const previousOutcomes = (settledActions || []).map((a) => ({
    action_id: a.id,
    action_type: a.action_type,
    branch_id: a.signal_data?.branch_id,
    verdict: a.signal_data?.outcome?.verdict,
    measured_at: a.signal_data?.outcome?.measured_at,
  }));

  const diagnosticServices = await prefetchDiagnostics({
    adminClient, userId, campaignId, plan, observed, pixelHealth,
  });

  const result = runV5Analyzer({
    plan,
    observed,
    pixelHealth,
    recentActions: recentActions || [],
    previousOutcomes,
    diagnosticServices,
  });

  if (result.skipped) return result;

  // Per master §12: per-ad findings persist alongside campaign-level findings
  // (same diagnosis_results table). Normalizer in perAdFindings/index.js
  // already conformed them to the branchResult shape.
  const allFindings = [...(result.findings || []), ...(result.per_ad_findings || [])];
  await upsertV5Findings(adminClient, { userId, campaignId, findings: allFindings });
  await upsertV5Recommendations(adminClient, { userId, campaignId, findings: allFindings });

  await adminClient
    .from("campaign_plans")
    .update({ last_analyzed_at: new Date().toISOString() })
    .eq("id", plan.id);

  // Master §14 Class A: any newly-executed v5 action reshapes the timeline.
  // Idempotent per (plan_id, action_id) so re-runs within a tick are safe.
  try {
    await recomputePlanCheckpointsForExecutedActions(adminClient, { plan });
  } catch (err) {
    console.error(`[runForPlan] checkpoint recompute failed for plan ${plan.id}:`, err.message);
  }

  return result;
}
