/**
 * POST /api/creative-batch/approve
 * Approve a creative experiment batch (Phase 2).
 * Returns final_review_pending (Phase D) so UI can show FinalReviewCard.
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
    const experimentId = body.experiment_id;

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

    if (experiment.status !== "proposed") {
      return NextResponse.json(
        { error: `Experiment cannot be approved from status ${experiment.status}` },
        { status: 400 }
      );
    }

    const { error: updateErr } = await supabase
      .from("creative_experiments")
      .update({ status: "approved" })
      .eq("id", experimentId)
      .eq("user_id", user.id);

    if (updateErr) {
      return NextResponse.json({ error: "Failed to approve creative batch" }, { status: 500 });
    }

    // Phase D: Fetch draft for final review summary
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
        };
      }
    }

    const finalReviewPending = {
      action: "approve_final_review",
      payload: {
        draft_id: experiment.draft_id,
        experiment_id: experimentId,
        draft_summary: draftSummary,
        creative_batch_summary: body.creative_batch_summary || null,
      },
      reason: "Review and submit as draft or go live.",
    };

    return NextResponse.json({
      success: true,
      experiment_id: experimentId,
      final_review_pending: finalReviewPending,
    });
  } catch (err) {
    console.error("[creative-batch/approve]", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}
