/**
 * POST /api/plans/:id/approve — Approve a campaign plan.
 * Transitions status: draft → approved.
 * Auto-creates a campaign draft, confirms it, generates text creatives,
 * and triggers visual ad rendering (Round 2 creative engine).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { runCreativeBatchForDraft } from "@/lib/ads/creative/runCreativeBatchForDraft";
import { buildBrandKit } from "@/lib/brand";
import { renderCreativeBatch } from "@/services/creative/renderCreativeBatch";

export const maxDuration = 300;

const OBJECTIVE_MAP = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: existing, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("id, status, plan_data, conversation_id")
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

    // 2. Auto-create campaign draft from plan data
    const pd = existing.plan_data || {};
    const metaObjective = OBJECTIVE_MAP[pd.objective] || "OUTCOME_LEADS";

    const { data: draft, error: draftErr } = await supabase
      .from("campaign_drafts")
      .insert({
        user_id: user.id,
        plan_id: id,
        conversation_id: existing.conversation_id,
        campaign_name: pd.campaign_name || "Campaign",
        objective: metaObjective,
        budget_total_cents: pd.budget_cents || 0,
        ad_sets: pd.ad_sets || [{ name: "Broad", targeting: {} }],
        status: "confirm",
      })
      .select("id")
      .single();

    if (draftErr) {
      console.error("[plans/approve] Draft creation failed:", draftErr);
      return NextResponse.json({ success: true, plan, draft_error: draftErr.message });
    }

    // 3. Generate text creatives (hooks, headlines, CTAs)
    let creative_batch = null;
    let rendered_ads = null;
    try {
      const brandKit = await buildBrandKit(supabase, user.id);
      const textResult = await runCreativeBatchForDraft({
        supabase, userId: user.id, draftId: draft.id, brandKit,
      });

      if (textResult) {
        creative_batch = textResult;

        // 4. Trigger visual rendering (Round 2)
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
      draft_id: draft.id,
      creative_batch,
      rendered_ads,
    });
  } catch (err) {
    console.error("[plans/approve]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
