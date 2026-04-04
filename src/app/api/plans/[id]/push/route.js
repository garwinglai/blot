/**
 * POST /api/plans/:id/push — Push approved plan to Meta as draft campaign.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { appendAuditEntry, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: plan, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    if (plan.status !== "ready") {
      return NextResponse.json(
        { error: `Plan must be in "ready" status to push. Current: "${plan.status}"` },
        { status: 400 }
      );
    }

    // Update plan status
    await supabase
      .from("campaign_plans")
      .update({ status: "pushed", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id);

    // Baseline audit entry — the true starting line for all future optimization tracking.
    await appendAuditEntry(supabase, id, {
      action: "plan_launched",
      version: plan.version || 1,
      trigger: "push_to_meta",
      action_type: "status_change",
      by: "user",
      snapshot: buildStrategicSnapshot(plan.plan_data),
    });

    return NextResponse.json({
      success: true,
      plan_id: plan.id,
    });
  } catch (err) {
    console.error("[plans/push]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
