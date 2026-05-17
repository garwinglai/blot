/**
 * GET  /api/plans/:id/creatives — list angle experiments + generated_ads for a plan
 * POST /api/plans/:id/creatives — assign an asset to an (ad_set, angle) slot.
 *   Body: { experimentId, adSetIdLocal, assetId, imageUrl }
 *   Inserts a generated_ads row tying the asset to the angle, scoped to the
 *   ad set via metadata.ad_set_id_local. The Meta push reads this scope to
 *   route ads to the right Meta ad set.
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

async function maybeResetCreativesApproval(supabase, planId, userId) {
  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("status")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (plan?.status === "creatives_approved") {
    await supabase
      .from("campaign_plans")
      .update({ status: "approved", updated_at: new Date().toISOString() })
      .eq("id", planId)
      .eq("user_id", userId);
  }
}

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const { experimentId, adSetIdLocal, assetId, imageUrl } = body || {};
    if (!experimentId || !adSetIdLocal || !imageUrl) {
      return NextResponse.json({ error: "experimentId, adSetIdLocal and imageUrl are required" }, { status: 400 });
    }

    // Verify the experiment belongs to this plan + user before inserting.
    const { data: exp } = await supabase
      .from("creative_experiments")
      .select("id, plan_id, user_id, angle_id")
      .eq("id", experimentId)
      .eq("user_id", user.id)
      .eq("plan_id", id)
      .maybeSingle();
    if (!exp) return NextResponse.json({ error: "Experiment not found" }, { status: 404 });

    const { data: inserted, error: insertErr } = await supabase
      .from("generated_ads")
      .insert({
        user_id: user.id,
        experiment_id: experimentId,
        image_url: imageUrl,
        // Match the legacy renderCreativeBatch status so we satisfy the
        // generated_ads_status_check constraint (allowed: generated/proposed/etc.).
        status: "generated",
        // Angle is recoverable via experiment_id → creative_experiments.angle_id;
        // we don't write it on the row so we stay agnostic to whether the
        // legacy `angle` column exists.
        metadata: { ad_set_id_local: adSetIdLocal, asset_id: assetId || null, angle_id: exp.angle_id, source: "manual_assign" },
      })
      .select("id, image_url, status, experiment_id, metadata")
      .single();

    if (insertErr) {
      console.error("[creatives POST]", insertErr);
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    // If the user had already approved creatives, adding a new one drops the
    // plan back to "approved" so they re-confirm. Status drops are a no-op
    // for other states (draft / approved / pushed).
    await maybeResetCreativesApproval(supabase, id, user.id);

    return NextResponse.json({ generatedAd: inserted });
  } catch (err) {
    console.error("[creatives POST]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
