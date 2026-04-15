/**
 * POST /api/plans/:id/approve — Approve a campaign plan.
 * Transitions status: draft → approved.
 * Generates text creatives and triggers visual ad rendering.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { runCreativeBatchForPlan } from "@/lib/ads/creative/runCreativeBatchForPlan";
import { buildBrandKit } from "@/lib/brand";
import { renderCreativeBatch } from "@/services/creative/renderCreativeBatch";

export const maxDuration = 300;

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: existing, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("id, status, plan_data, conversation_id, campaign_entity_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    if (existing.status !== "draft") {
      return NextResponse.json(
        { error: `Plan cannot be approved from status "${existing.status}"` },
        { status: 400 }
      );
    }

    // 1. Approve the plan
    const { data: plan, error: updateErr } = await supabase
      .from("campaign_plans")
      .update({ status: "approved", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json({ error: "Failed to approve plan" }, { status: 500 });
    }

    // Sync campaign entity status
    if (existing.campaign_entity_id) {
      await supabase
        .from("campaigns")
        .update({ status: "approved" })
        .eq("id", existing.campaign_entity_id);
    }

    // 2. Generate text creatives (hooks, headlines, CTAs)
    let creative_batch = null;
    let rendered_ads = null;
    try {
      const brandKit = await buildBrandKit(supabase, user.id);
      const textResult = await runCreativeBatchForPlan({
        supabase, userId: user.id, planId: id, brandKit,
      });

      if (textResult) {
        creative_batch = textResult;

        // 3. Trigger visual rendering
        try {
          rendered_ads = await renderCreativeBatch({
            supabase, userId: user.id, experimentId: textResult.experiment_id, brandKit,
          });
        } catch (renderErr) {
          console.error("[plans/approve] Visual rendering failed:", renderErr);
        }
      }
    } catch (creativeErr) {
      console.error("[plans/approve] Creative generation failed:", creativeErr);
    }

    return NextResponse.json({
      success: true,
      plan,
      creative_batch,
      rendered_ads,
    });
  } catch (err) {
    console.error("[plans/approve]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
