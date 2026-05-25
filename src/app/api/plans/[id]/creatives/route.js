/**
 * GET /api/plans/:id/creatives — list angle experiments + generated_ads for a plan
 *
 * Read-only. Used by LaunchReviewView to render the final per-ad summary
 * after the cohort → experiments bridge has run (at approve-creatives).
 *
 * The legacy POST + DELETE writers that this module used to expose were
 * removed in Phase C (the chat-driven creative editor + bridge replaced
 * direct image-assign writes). Writes now flow exclusively through
 * cohort-editing tools (seed_cohort, update_creative, remove_creative);
 * generated_ads is materialised by the bridge at approve-creatives.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;

    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("id")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    const { data: experiments = [] } = await supabase
      .from("creative_experiments")
      .select("id, angle_id, primary_text, headlines, hooks, ctas")
      .eq("plan_id", id);

    const expIds = (experiments || []).map((e) => e.id);
    const { data: generatedAds = [] } = expIds.length > 0
      ? await supabase
          .from("generated_ads")
          .select("id, image_url, status, experiment_id, metadata, created_at")
          .in("experiment_id", expIds)
          .neq("status", "failed")
          .order("created_at", { ascending: true })
      : { data: [] };

    return NextResponse.json({ experiments, generatedAds });
  } catch (err) {
    console.error("[creatives GET]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
