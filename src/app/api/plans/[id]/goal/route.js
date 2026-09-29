/**
 * Set the owner's goal on a plan.
 * POST /api/plans/[id]/goal  { goal_cents, why, conversation_id, product_id }
 *
 * The Apply on the goal card (revise_goal's proposal). This is the only way a campaign's goal moves,
 * and it only moves on the owner's click. See applyOwnerGoal.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { applyOwnerGoal } from "@/lib/ads/plan/applyOwnerGoal";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const { goal_cents: cents, why = null, reprice = false, conversation_id: conversationId, product_id: productId } = await request.json();
    if ((!reprice && (!Number.isInteger(cents) || cents <= 0)) || !conversationId || !productId) {
      return NextResponse.json({ error: "A goal, a conversation and a product are required." }, { status: 400 });
    }

    const { data: conversation } = await supabase
      .from("conversations").select("id, metadata").eq("id", conversationId).eq("user_id", user.id).maybeSingle();
    if (!conversation) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

    const result = await applyOwnerGoal({
      supabase, userId: user.id, planId: id, conversationId, conversation, productId, cents, why, reprice: reprice === true,
    });
    if (!result.applied) {
      const message = result.fix_these?.[0] || (result.error === "plan_not_found" ? "Plan not found" : "The goal could not be set.");
      return NextResponse.json({ error: message, reason: result.error || "refused" }, { status: result.error === "plan_not_found" ? 404 : 422 });
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error("[plans/goal]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
