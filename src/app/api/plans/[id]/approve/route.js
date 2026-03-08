/**
 * POST /api/plans/:id/approve — Approve a campaign plan.
 * Transitions status: draft → approved.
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
      .select("id, status, plan_data")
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

    return NextResponse.json({
      success: true,
      plan,
      prompt_for_choice: { type: "plan_images" },
    });
  } catch (err) {
    console.error("[plans/approve]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
