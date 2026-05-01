/**
 * POST /api/campaigns/[id]/analyzer
 *
 * v5 Phase F — manual analyzer trigger. Runs the diagnostic-tree analyzer
 * for the v5 plan attached to this campaign and returns the findings +
 * recommendations. Mirrors the cron path (runV5AnalyzerForPlan) so output
 * matches what the scheduled run produces.
 *
 * Routing modes:
 *   - Default: [id] is the meta_campaign_id (post-push plans). Looks up
 *     campaign_plans by campaign_id.
 *   - ?plan_id=<uuid>: lookup by plan UUID instead — supports pre-push
 *     plans where campaign_plans.campaign_id is still null.
 *
 * Synthetic mode:
 *   - ?inject=<branch_id>: uses src/services/analysis/v5/synthetic.js to
 *     force a deterministic firing path. Skips persistence so it doesn't
 *     pollute diagnosis_results / lifecycle_actions. Only allowed in
 *     non-production for safety.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §11 | confidence: HIGH.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { isV5Plan } from "@/hooks/plan/planViewModel";
import { runV5AnalyzerForPlan } from "@/services/analysis/v5/runForPlan";
import { runV5Analyzer } from "@/services/analysis/v5/analyzer";
import {
  buildSyntheticForBranch,
  isSyntheticBranch,
  applyPlanOverrides,
} from "@/services/analysis/v5/synthetic";

export async function POST(request, { params }) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: routeId } = await params;
  const { searchParams } = new URL(request.url);
  const planIdParam = searchParams.get("plan_id");
  const inject = searchParams.get("inject");

  if (inject && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Synthetic injection disabled in production" }, { status: 403 });
  }
  if (inject && !isSyntheticBranch(inject)) {
    return NextResponse.json({ error: `Unknown synthetic branch: ${inject}` }, { status: 400 });
  }

  const adminClient = createAdminClient();

  let query = adminClient
    .from("campaign_plans")
    .select("id, user_id, campaign_id, plan_data, version, status")
    .eq("user_id", user.id);
  if (planIdParam) query = query.eq("id", planIdParam);
  else query = query.eq("campaign_id", routeId);
  const { data: plan, error: planErr } = await query.maybeSingle();

  if (planErr) return NextResponse.json({ error: planErr.message }, { status: 500 });
  if (!plan) return NextResponse.json({ error: "No plan found" }, { status: 404 });
  if (!isV5Plan(plan.plan_data)) {
    return NextResponse.json(
      { error: "Plan is v4 — analyzer is v5-only", plan_version: plan.version },
      { status: 409 },
    );
  }

  try {
    if (inject) {
      const syn = buildSyntheticForBranch(inject);
      const patchedPlan = applyPlanOverrides(plan, syn.planOverrides);
      const result = runV5Analyzer({
        plan: patchedPlan,
        observed: syn.observed,
        pixelHealth: syn.pixelHealth,
        recentActions: [],
      });
      return NextResponse.json({
        ok: true,
        synthetic: inject,
        plan_id: plan.id,
        findings: result?.findings || [],
        conflicts: result?.conflicts || [],
        health_state: result?.health_state || null,
        ran_at: new Date().toISOString(),
      });
    }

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
