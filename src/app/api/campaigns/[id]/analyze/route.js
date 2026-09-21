/**
 * POST /api/campaigns/[id]/analyze
 *
 * Trigger retrofit plan generation for an existing Meta campaign that
 * doesn't yet have a Blot-authored plan. Creates a campaign_plans row with
 * source='meta_inferred' and walks it through analyzing → analyzed.
 *
 * The [id] param is the Meta campaign ID (string), matching the convention
 * used by the rest of the campaign detail surface.
 *
 * Returns: { plan } on success, { error } on failure.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { runInferredPlanGeneration } from "@/services/analysis/runInferredPlanGeneration";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: metaCampaignId } = await params;
    if (!metaCampaignId) {
      return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
    }

    // 1. Find or create the campaign_plans row, mark as analyzing.
    //    We mark first so the UI can show the loading state immediately even
    //    if the user reloads mid-analysis.
    const { data: existingPlan } = await supabase
      .from("campaign_plans")
      .select("id, source, analysis_state")
      .eq("user_id", user.id)
      .eq("campaign_id", metaCampaignId)
      .maybeSingle();

    let planRowId = existingPlan?.id;
    if (planRowId) {
      // Block re-analyzing a chat-authored plan. Those came from real intake
      // and shouldn't be overwritten by retrofit logic.
      if (existingPlan.source === "blot_authored") {
        return NextResponse.json(
          { error: "This campaign already has a Blot-authored plan. Edit it directly instead of re-analyzing." },
          { status: 409 }
        );
      }
      const { error: updateErr } = await supabase
        .from("campaign_plans")
        .update({ analysis_state: "analyzing", analysis_error: null })
        .eq("id", planRowId);
      if (updateErr) throw new Error(`Failed to mark analyzing: ${updateErr.message}`);
    } else {
      const { data: newRow, error: insertErr } = await supabase
        .from("campaign_plans")
        .insert({
          user_id: user.id,
          campaign_id: metaCampaignId,
          status: "draft",
          source: "meta_inferred",
          analysis_state: "analyzing",
          plan_data: {},
        })
        .select("id")
        .single();
      if (insertErr) throw new Error(`Failed to create plan row: ${insertErr.message}`);
      planRowId = newRow.id;
    }

    // 2. Run the analysis via the shared helper. Anything that throws here
    //    lands in the catch and the row gets marked failed.
    let planData;
    try {
      const result = await runInferredPlanGeneration({
        supabase,
        userId: user.id,
        metaCampaignId,
      });
      if (!result?.planData) {
        throw new Error("Meta connection required to analyze this campaign");
      }
      planData = result.planData;
    } catch (genErr) {
      console.error("[analyze] Generation failed:", genErr);
      await supabase
        .from("campaign_plans")
        .update({ analysis_state: "failed", analysis_error: genErr.message })
        .eq("id", planRowId);
      return NextResponse.json(
        { error: `Analysis failed: ${genErr.message}` },
        { status: 500 }
      );
    }

    // 3. Persist the result.
    // Flip inferred plans to status='pushed' so they read as a real, launched plan
    // everywhere downstream. This used to be about the nightly monitor cron picking
    // them up; that cron is gone (2026-09 cleanup), but the status still matters —
    // without it the Analyze button is a one-shot snapshot and revisits show stale data.
    const { data: finalPlan, error: persistErr } = await supabase
      .from("campaign_plans")
      .update({
        plan_data: planData,
        analysis_state: "analyzed",
        analysis_error: null,
        last_analyzed_at: new Date().toISOString(),
        status: "pushed",
      })
      .eq("id", planRowId)
      .select("*")
      .single();

    if (persistErr) {
      await supabase
        .from("campaign_plans")
        .update({ analysis_state: "failed", analysis_error: persistErr.message })
        .eq("id", planRowId);
      throw new Error(`Failed to persist plan: ${persistErr.message}`);
    }

    // Audit log entry — gives the editorial Overview's History section
    // something to render right after the user clicks Analyze. Without this
    // the History panel sits empty until the first cron pass.
    await appendAuditEntry(supabase, planRowId, {
      action: "plan_analyzed",
      trigger: "user_analyze",
      action_type: "blot_auto",
      by: "blot",
      lifecycle_stage: planData?.assessment?.lifecycle_stage || null,
      tone: planData?.assessment?.tone || null,
    });

    return NextResponse.json({ plan: finalPlan });
  } catch (err) {
    console.error("[analyze] route error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
