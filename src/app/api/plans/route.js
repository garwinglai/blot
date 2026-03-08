/**
 * POST /api/plans — Create a campaign plan.
 * Called by propose_plan_document tool (server-side), not directly by client.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { conversation_id, plan_data } = await request.json();
    if (!plan_data || typeof plan_data !== "object") {
      return NextResponse.json({ error: "plan_data required" }, { status: 400 });
    }

    const { data: plan, error } = await supabase
      .from("campaign_plans")
      .insert({
        user_id: user.id,
        conversation_id: conversation_id || null,
        status: "draft",
        plan_data,
      })
      .select("id, status, plan_data, created_at")
      .single();

    if (error) {
      console.error("[plans/create]", error);
      return NextResponse.json({ error: "Failed to create plan" }, { status: 500 });
    }

    return NextResponse.json({ plan });
  } catch (err) {
    console.error("[plans/create]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
