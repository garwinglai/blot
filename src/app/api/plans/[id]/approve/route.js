/**
 * POST /api/plans/:id/approve — Approve a campaign plan.
 * Transitions status: draft → approved.
 *
 * Pure metadata: status flip + campaign-entity sync. No creative generation.
 * The Creative step is a chat-driven editor — Blot collaborates with the user
 * to fill creative_cohort_drafts; a launch-time bridge then synthesizes
 * creative_experiments + generated_ads for Meta push. Pre-generating angles
 * upfront wastes LLM calls the user will rewrite.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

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

    // Idempotent: re-approving an already-approved plan is a no-op. Block
    // from invalid states (e.g. pushed/archived).
    const isReapprove = existing.status === "approved";
    if (!isReapprove && existing.status !== "draft") {
      return NextResponse.json(
        { error: `Plan cannot be approved from status "${existing.status}"` },
        { status: 400 }
      );
    }

    let plan = existing;
    if (!isReapprove) {
      const { data: updated, error: updateErr } = await supabase
        .from("campaign_plans")
        .update({ status: "approved", updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", user.id)
        .select("*")
        .single();

      if (updateErr) {
        return NextResponse.json({ error: "Failed to approve plan" }, { status: 500 });
      }
      plan = updated;

      if (existing.campaign_entity_id) {
        await supabase
          .from("campaigns")
          .update({ status: "approved" })
          .eq("id", existing.campaign_entity_id);
      }
    }

    // is_first_approve = the client should kick off the creative discussion
    // in chat. Suppressed on re-approves so users don't get repeat openers.
    return NextResponse.json({
      success: true,
      plan,
      is_first_approve: !isReapprove,
    });
  } catch (err) {
    console.error("[plans/approve]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
