/**
 * POST /api/campaign-drafts/confirm
 * Confirm a campaign draft (Phase 1), then auto-generate creative batch (Phase 2).
 * Returns creative_batch_pending so the UI can show CreativeBatchApprovalCard immediately.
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

    const { data: draft, error: fetchErr } = await supabase
      .from("campaign_drafts")
      .select("id, user_id, status, budget_total_cents")
      .eq("id", draftId)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !draft) {
      return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    }

    if (draft.status !== "review" && draft.status !== "propose") {
      return NextResponse.json(
        { error: `Draft cannot be confirmed from status ${draft.status}` },
        { status: 400 }
      );
    }

    const { data: updated, error: updateErr } = await supabase
      .from("campaign_drafts")
      .update({ status: "confirm", updated_at: new Date().toISOString() })
      .eq("id", draftId)
      .eq("user_id", user.id)
      .select("conversation_id")
      .single();

    if (updateErr || !updated) {
      return NextResponse.json({ error: "Failed to confirm draft" }, { status: 500 });
    }

    if (updated.conversation_id) {
      const { data: conv } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", updated.conversation_id)
        .eq("user_id", user.id)
        .single();
      const meta = conv?.metadata || {};
      const businessProfile = {
        ...(meta.business_profile || {}),
        budgetAmount: draft.budget_total_cents,
        budgetPeriod: "daily",
      };
      const { last_proposed_campaign_draft, ...restMeta } = meta;
      await supabase
        .from("conversations")
        .update({
          metadata: {
            ...restMeta,
            campaign_draft_id: draftId,
            business_profile: businessProfile,
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", updated.conversation_id)
        .eq("user_id", user.id);
    }

    // Phase 2: Auto-generate creative batch (hooks, headlines, copy, CTAs)
    let creative_batch_pending = null;
    try {
      const brandKit = await buildBrandKit(supabase, user.id);
      const result = await runCreativeBatchForDraft({
        supabase,
        userId: user.id,
        draftId,
        brandKit,
      });
      if (result) {
        creative_batch_pending = {
          action: "approve_creative_batch",
          payload: {
            experiment_id: result.experiment_id,
            draft_id: result.draft_id,
            creative_batch_summary: result.creative_batch_summary,
          },
          reason: "Creative batch ready for review.",
        };
      }
    } catch (creativeErr) {
      console.error("[campaign-drafts/confirm] Creative batch generation failed:", creativeErr);
      // Still return success for draft confirm; creative batch can be retried via chat
    }

    return NextResponse.json({
      success: true,
      draft_id: draftId,
      ...(creative_batch_pending && { creative_batch_pending }),
    });
  } catch (err) {
    console.error("[campaign-drafts/confirm]", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}
