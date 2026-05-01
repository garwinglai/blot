/**
 * POST /api/campaigns/[id]/analyzer
 *
 * v5 Phase F — manual analyzer trigger. Runs the diagnostic-tree analyzer
 * for the v5 plan attached to this campaign and returns the findings +
 * recommendations. Mirrors the cron path (runV5AnalyzerForPlan) so output
 * matches what the scheduled run produces.
 *
 * Returns 409 if the plan is v4 (analyzer is v5-only). Returns 404 if no
 * plan exists yet.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §11 | confidence: HIGH.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { isV5Plan } from "@/hooks/plan/planViewModel";
import { runV5AnalyzerForPlan } from "@/services/analysis/v5/runForPlan";

export async function POST(_request, { params }) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  const adminClient = createAdminClient();

  const { data: plan, error: planErr } = await adminClient
    .from("campaign_plans")
    .select("id, campaign_id, plan_data, version, status")
    .eq("user_id", user.id)
    .eq("campaign_id", metaCampaignId)
    .maybeSingle();

  if (planErr) {
    return NextResponse.json({ error: planErr.message }, { status: 500 });
  }
  if (!plan) {
    return NextResponse.json({ error: "No plan exists for this campaign" }, { status: 404 });
  }
  if (!isV5Plan(plan.plan_data)) {
    return NextResponse.json(
      { error: "Plan is v4 — analyzer is v5-only", plan_version: plan.version },
      { status: 409 },
    );
  }

  try {
    const result = await runV5AnalyzerForPlan(adminClient, user.id, plan);
    return NextResponse.json({
      ok: true,
      plan_id: plan.id,
      findings: result?.findings || [],
      conflicts: result?.conflicts || [],
      health_state: result?.health_state || null,
      ran_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[analyzer route] failed:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
