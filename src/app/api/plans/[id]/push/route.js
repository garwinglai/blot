/**
 * POST /api/plans/:id/push — Push approved plan to Meta.
 *
 * Pre-launch validation (Phase 5):
 *   - Sales campaigns require an active pixel
 *   - Blockers prevent the push; remediation steps are returned
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { appendAuditEntry, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { runPreLaunchChecks } from "@/lib/ads/business/preLaunchChecks";
import { toPlatformObjective } from "@/lib/ads/business/objectiveMapping";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: plan, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    if (plan.status !== "approved") {
      return NextResponse.json(
        { error: `Plan must be approved before pushing. Current status: "${plan.status}"` },
        { status: 400 }
      );
    }

    // ── Pre-launch validation (Phase 5) ──
    let metaCreds = { accessToken: null, adAccountId: null };
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      .limit(1)
      .single();

    if (integration) {
      metaCreds = { accessToken: integration.access_token, adAccountId: integration.ad_account_id };
    }

    const checks = await runPreLaunchChecks(plan.plan_data, metaCreds);

    if (!checks.pass) {
      return NextResponse.json({
        success: false,
        blocked: true,
        blockers: checks.blockers,
        warnings: checks.warnings,
      }, { status: 422 });
    }

    // Translate Blot-normalized objective to Meta-native for API push.
    // Currently unused (route only marks status); ready for when Meta API calls are wired.
    const metaObjective = toPlatformObjective(plan.plan_data.objective, "meta");

    // ── Push — set launch_date + first checkpoint ──
    const gamePlan = plan.plan_data?.game_plan || {};
    const checkpoints = gamePlan.checkpoints || [];
    const firstCheckpointDay = checkpoints.length > 0
      ? Math.min(...checkpoints.map((cp) => cp.day))
      : null;

    const updatedPlanData = {
      ...plan.plan_data,
      game_plan: {
        ...gamePlan,
        launch_date: new Date().toISOString(),
        next_checkpoint_day: firstCheckpointDay,
      },
    };

    await supabase
      .from("campaign_plans")
      .update({
        status: "pushed",
        plan_data: updatedPlanData,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id);

    // Sync campaign entity status to live
    if (plan.campaign_entity_id) {
      await supabase
        .from("campaigns")
        .update({ status: "live" })
        .eq("id", plan.campaign_entity_id);
    }

    await appendAuditEntry(supabase, id, {
      action: "plan_launched",
      version: plan.version || 1,
      trigger: "push_to_meta",
      action_type: "status_change",
      by: "user",
      snapshot: buildStrategicSnapshot(updatedPlanData),
      pixel: checks.pixelResolution?.pixel?.id || null,
    });

    return NextResponse.json({
      success: true,
      plan_id: plan.id,
      warnings: checks.warnings,
    });
  } catch (err) {
    console.error("[plans/push]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
