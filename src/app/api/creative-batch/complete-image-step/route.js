/**
 * POST /api/creative-batch/complete-image-step
 * Phase 6: Save layout + on-image text selections, return final_review_pending.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { experiment_id: experimentId, draft_id: draftId, layout_id, hook_on_image, headline_on_image, creative_batch_summary } = body;

    if (!experimentId || typeof experimentId !== "string") {
      return NextResponse.json({ error: "experiment_id required" }, { status: 400 });
    }

    const { data: experiment, error: fetchErr } = await supabase
      .from("creative_experiments")
      .select("id, user_id, status, draft_id")
      .eq("id", experimentId)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !experiment) {
      return NextResponse.json({ error: "Creative experiment not found" }, { status: 404 });
    }

    const imageLayout = {
      layout_id: layout_id || "p45_topText_bottomImage",
      hook_on_image: hook_on_image || null,
      headline_on_image: headline_on_image || null,
    };

    if (experiment.draft_id) {
      const { data: draftRow } = await supabase
        .from("campaign_drafts")
        .select("metadata")
        .eq("id", experiment.draft_id)
        .eq("user_id", user.id)
        .single();
      const meta = draftRow?.metadata || {};
      const { error: draftUpdateErr } = await supabase
        .from("campaign_drafts")
        .update({
          metadata: { ...meta, image_layout: imageLayout },
          updated_at: new Date().toISOString(),
        })
        .eq("id", experiment.draft_id)
        .eq("user_id", user.id);
      if (draftUpdateErr) {
        return NextResponse.json({ error: "Failed to save image selections" }, { status: 500 });
      }
    }

    let draftSummary = null;
    if (experiment.draft_id) {
      const { data: draft } = await supabase
        .from("campaign_drafts")
        .select("campaign_name, budget_total_cents, metadata")
        .eq("id", experiment.draft_id)
        .eq("user_id", user.id)
        .single();
      if (draft) {
        const meta = draft.metadata || {};
        draftSummary = {
          campaign_name: draft.campaign_name,
          budget_display: meta.budget_display || `$${((draft.budget_total_cents || 0) / 100).toFixed(0)}/day`,
          ...(meta.break_even_roas != null && { break_even_roas: meta.break_even_roas }),
          ...(meta.break_even_cpa != null && { break_even_cpa: meta.break_even_cpa }),
        };
      }
    }

    const finalReviewPending = {
      action: "approve_final_review",
      payload: {
        draft_id: experiment.draft_id,
        experiment_id: experimentId,
        draft_summary: draftSummary,
        creative_batch_summary: creative_batch_summary || null,
        image_layout: imageLayout,
      },
      reason: "Review and submit as draft or go live.",
    };

    return NextResponse.json({
      success: true,
      final_review_pending: finalReviewPending,
    });
  } catch (err) {
    console.error("[creative-batch/complete-image-step]", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}
