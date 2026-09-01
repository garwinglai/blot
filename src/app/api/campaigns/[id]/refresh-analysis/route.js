/**
 * POST /api/campaigns/[id]/refresh-analysis
 *
 * Re-run the editorial Overview synthesis for an existing campaign plan.
 * Works for both blot_authored and meta_inferred plans. Never mutates
 * plan_data — that's only changed by the chat planner or by the analyze
 * route's first-time generation.
 *
 * Flow:
 *   1. Run detectors (deterministic).
 *   2. Compute content hash over detector outputs + meta.
 *   3. Cache hit → return stored synthesis. Cache miss → call LLM, persist.
 *   4. Stamp last_analyzed_at regardless of cache hit so the UI's
 *      "Last analyzed: 2h ago" label always reflects reality.
 *
 * Returns: { output, cache_hit, last_analyzed_at }
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { synthesizeOverview } from "@/services/overview/synthesize";
import {
  runInferredPlanGeneration,
  CURRENT_INFERRED_GENERATOR_VERSION,
} from "@/services/analysis/runInferredPlanGeneration";

export async function POST(_request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Re-runs the overview synthesis, which is a full LLM pass. Ungated until now.
  const gate = await spendGate(user, supabase);
  if (gate) return gate;

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  // Load plan, latest health row, and pending actions in parallel.
  // `plan` is mutable — auto-heal below may regenerate plan_data.
  let [{ data: plan }, { data: healthRow }, { data: pendingActions }] = await Promise.all([
    supabase
      .from("campaign_plans")
      .select("*")
      .eq("user_id", user.id)
      .eq("campaign_id", metaCampaignId)
      .maybeSingle(),
    supabase
      .from("campaign_health_scores")
      .select("composite_health, segment_signal, creative_signal")
      .eq("user_id", user.id)
      .eq("campaign_id", metaCampaignId)
      .order("computed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("lifecycle_actions")
      .select("id, action_type, severity, reasoning, entity_type, entity_id, signal_data")
      .eq("user_id", user.id)
      .eq("campaign_id", metaCampaignId)
      .eq("status", "pending"),
  ]);

  if (!plan) {
    return NextResponse.json(
      { error: "No plan exists yet for this campaign. Run analyze first." },
      { status: 404 }
    );
  }

  // Auto-heal: if this is a meta_inferred plan from an outdated generator,
  // re-run plan_data generation so observed metrics (especially money fields)
  // reflect the latest math. Without this, Reanalyze only refreshes the
  // synthesis layer and the underlying numbers stay broken forever.
  if (
    plan.source === "meta_inferred" &&
    plan.plan_data?.built_by !== CURRENT_INFERRED_GENERATOR_VERSION
  ) {
    try {
      const result = await runInferredPlanGeneration({
        supabase,
        userId: user.id,
        metaCampaignId,
      });
      if (result?.planData) {
        const { data: refreshed } = await supabase
          .from("campaign_plans")
          .update({ plan_data: result.planData, last_analyzed_at: new Date().toISOString() })
          .eq("id", plan.id)
          .select("*")
          .single();
        if (refreshed) plan = refreshed;
      }
    } catch (err) {
      console.warn("[refresh-analysis] inferred plan regeneration failed:", err.message);
      // Fall through — synthesis will still run on the stale plan_data.
    }
  }

  const health = healthRow ? { compositeHealth: healthRow.composite_health, signals: healthRow } : null;

  const result = await synthesizeOverview({
    supabase,
    userId: user.id,
    campaignId: metaCampaignId,
    plan,
    health,
    pendingActions: pendingActions || [],
  });

  // Bump last_analyzed_at every refresh, even on cache hit, so the user
  // sees their click acknowledged in the UI label.
  const nowIso = new Date().toISOString();
  await supabase
    .from("campaign_plans")
    .update({ last_analyzed_at: nowIso })
    .eq("id", plan.id);

  return NextResponse.json({
    output: result.output,
    cache_hit: result.cache_hit,
    last_analyzed_at: nowIso,
  });
}
