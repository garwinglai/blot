/**
 * POST /api/creative-batch/regenerate
 * Generate a new creative batch for a confirmed draft (Phase 7.2).
 * Returns pending_action for approve_creative_batch so UI can refresh the card.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { runCreativeBatchForDraft } from "@/lib/ads/creative/runCreativeBatchForDraft";
import { buildBrandKit } from "@/lib/brand";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const draftId = body.draft_id;

    if (!draftId || typeof draftId !== "string") {
      return NextResponse.json({ error: "draft_id required" }, { status: 400 });
    }

    const brandKit = await buildBrandKit(supabase, user.id);
    const result = await runCreativeBatchForDraft({
      supabase,
      userId: user.id,
      draftId,
      brandKit,
    });

    if (!result) {
      return NextResponse.json(
        { error: "Draft not found or not confirmed. Creative batch requires an approved campaign draft." },
        { status: 400 }
      );
    }

    const pendingAction = {
      action: "approve_creative_batch",
      payload: {
        experiment_id: result.experiment_id,
        draft_id: result.draft_id,
        creative_batch_summary: result.creative_batch_summary,
      },
      reason: "Creative batch ready for review.",
    };

    return NextResponse.json({
      success: true,
      pending_action: pendingAction,
    });
  } catch (err) {
    console.error("[creative-batch/regenerate]", err);
    return NextResponse.json(
      { error: err.message || "Creative generation failed" },
      { status: 500 }
    );
  }
}
