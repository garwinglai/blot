/**
 * DELETE /api/plans/:id/creatives/:generatedAdId — remove an assigned asset.
 * Verifies the row belongs to a creative_experiment under this plan + user
 * before deleting.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function DELETE(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id, generatedAdId } = await params;

    const { data: ad } = await supabase
      .from("generated_ads")
      .select("id, experiment_id, user_id")
      .eq("id", generatedAdId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!ad) return NextResponse.json({ error: "Generated ad not found" }, { status: 404 });

    const { data: exp } = await supabase
      .from("creative_experiments")
      .select("plan_id")
      .eq("id", ad.experiment_id)
      .maybeSingle();
    if (!exp || exp.plan_id !== id) {
      return NextResponse.json({ error: "Generated ad not part of this plan" }, { status: 403 });
    }

    const { error: delErr } = await supabase
      .from("generated_ads")
      .delete()
      .eq("id", generatedAdId)
      .eq("user_id", user.id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });

    // Removing a creative invalidates a prior creative approval — the user
    // should re-confirm before launching. No-op for other plan statuses.
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("status")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (plan?.status === "creatives_approved") {
      await supabase
        .from("campaign_plans")
        .update({ status: "approved", updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", user.id);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[creatives DELETE]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
