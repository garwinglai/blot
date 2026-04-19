/**
 * POST /api/plans/:id/push — Push approved plan to Meta.
 *
 * Pre-launch validation, then creates campaign + ad sets + creatives + ads
 * on Meta via the Marketing API. Stores Meta IDs back in our DB.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { appendAuditEntry, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { runPreLaunchChecks } from "@/lib/ads/business/preLaunchChecks";
import { pushPlanToMeta } from "@/services/meta/campaigns/push";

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
    if (plan.status !== "approved") {
      return NextResponse.json(
        { error: `Plan must be approved before pushing. Current status: "${plan.status}"` },
        { status: 400 }
      );
    }

    // ── Meta credentials ──
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      .limit(1)
      .single();

    if (!integration?.access_token || !integration?.ad_account_id) {
      return NextResponse.json(
        { error: "Meta account not connected. Connect your ad account in Settings." },
        { status: 422 }
      );
    }

    const { access_token: accessToken, ad_account_id: adAccountId } = integration;

    // ── Pre-launch checks ──
    const checks = await runPreLaunchChecks(plan.plan_data, { accessToken, adAccountId });
    if (!checks.pass) {
      return NextResponse.json({
        success: false, blocked: true,
        blockers: checks.blockers, warnings: checks.warnings,
      }, { status: 422 });
    }

    // ── Fetch creative experiments + generated ads ──
    const { data: experiments } = await supabase
      .from("creative_experiments")
      .select("id, angle_id, primary_text, headlines, hooks, ctas")
      .eq("plan_id", id);

    const expIds = (experiments || []).map((e) => e.id);
    const { data: generatedAds } = expIds.length > 0
      ? await supabase
          .from("generated_ads")
          .select("id, title, image_url, status, experiment_id, metadata")
          .in("experiment_id", expIds)
          .neq("status", "failed")
      : { data: [] };

    if (!generatedAds?.length) {
      return NextResponse.json(
        { error: "No ad creatives found. Generate creatives before pushing to Meta." },
        { status: 422 }
      );
    }

    // ── Landing page URL (plan_data > brand kit fallback) ──
    let landingPageUrl = plan.plan_data.landing_page || plan.plan_data.audience?.landing_page || "";
    if (!landingPageUrl) {
      const { data: brandKit } = await supabase
        .from("brand_kits").select("website_url")
        .eq("user_id", user.id).limit(1).single();
      landingPageUrl = brandKit?.website_url || "";
    }

    // ── Push to Meta (Phase 4B: multi-campaign) ──
    const pixelId = checks.pixelResolution?.pixel?.id || null;
    const campaignName = plan.plan_data.campaign_name || "Campaign";

    // Fetch brand kit for special_ad_categories
    const { data: brandKitData } = await supabase
      .from("brand_kits").select("industry")
      .eq("user_id", user.id).limit(1).maybeSingle();

    const result = await pushPlanToMeta({
      accessToken, adAccountId,
      planData: plan.plan_data, campaignName,
      experiments: experiments || [], generatedAds: generatedAds || [],
      pixelId, landingPageUrl,
      brandKit: brandKitData || {},
    });

    // ── Store Meta IDs in DB (multi-campaign) ──
    const campaignEntityIds = [];
    for (const campaignResult of result.campaignResults) {
      if (campaignResult.campaignEntityId) {
        await supabase.from("campaigns")
          .update({ meta_campaign_id: campaignResult.metaCampaignId, status: "paused" })
          .eq("id", campaignResult.campaignEntityId);
        campaignEntityIds.push({ id: campaignResult.campaignEntityId, role: campaignResult.campaignRole });
      }
    }

    // Store first meta_ad_id per generated_ad
    const adIdMap = {};
    for (const campaignResult of result.campaignResults) {
      for (const { generatedAdId, metaAdId } of campaignResult.createdAds) {
        if (!adIdMap[generatedAdId]) adIdMap[generatedAdId] = metaAdId;
      }
    }
    await Promise.all(
      Object.entries(adIdMap).map(([genId, metaAdId]) =>
        supabase.from("generated_ads").update({ meta_ad_id: metaAdId }).eq("id", genId)
      )
    );

    // ── Update plan status + audit ──
    const gamePlan = plan.plan_data?.game_plan || {};
    const checkpoints = gamePlan.checkpoints || [];
    const firstCheckpointDay = checkpoints.length > 0
      ? Math.min(...checkpoints.map((cp) => cp.day))
      : null;

    const primaryCampaignId = result.campaignResults[0]?.metaCampaignId || null;

    // Persist Meta ad set IDs back into plan_data so audience-level learnings
    // (Phase 4C) can map winner_entity_id → audience_type after the campaign runs.
    const resultsByRole = new Map(result.campaignResults.map((r) => [r.campaignRole, r]));
    const planCampaigns = (plan.plan_data?.campaigns || []).map((c) => {
      const res = resultsByRole.get(c.campaign_role) || resultsByRole.get("combined");
      if (!res?.adSetMappings) return c;
      return {
        ...c,
        meta_campaign_id: res.metaCampaignId,
        ad_sets: (c.ad_sets || []).map((as, i) => ({
          ...as,
          meta_adset_id: res.adSetMappings[i]?.meta_adset_id || as.meta_adset_id || null,
        })),
      };
    });
    // Also update the legacy flat ad_sets field for consistency.
    const flatMappings = result.campaignResults.flatMap((r) => r.adSetMappings || []);
    const planAdSetsFlat = (plan.plan_data?.ad_sets || []).map((as, i) => ({
      ...as,
      meta_adset_id: flatMappings[i]?.meta_adset_id || as.meta_adset_id || null,
    }));

    const updatedPlanData = {
      ...plan.plan_data,
      campaigns: planCampaigns.length > 0 ? planCampaigns : plan.plan_data?.campaigns,
      ad_sets: planAdSetsFlat.length > 0 ? planAdSetsFlat : plan.plan_data?.ad_sets,
      game_plan: {
        ...gamePlan,
        launch_date: new Date().toISOString(),
        next_checkpoint_day: firstCheckpointDay,
      },
    };

    const planUpdate = {
      status: "pushed",
      plan_data: updatedPlanData,
      updated_at: new Date().toISOString(),
    };
    if (campaignEntityIds.length > 0) {
      planUpdate.campaign_entity_ids = campaignEntityIds;
    }

    await supabase.from("campaign_plans")
      .update(planUpdate)
      .eq("id", id).eq("user_id", user.id);

    await appendAuditEntry(supabase, id, {
      action: "plan_launched",
      version: plan.version || 1,
      trigger: "push_to_meta",
      action_type: "status_change",
      by: "user",
      snapshot: buildStrategicSnapshot(updatedPlanData),
      pixel: pixelId,
      meta_campaign_id: primaryCampaignId,
      meta_campaign_ids: result.campaignResults.map((r) => r.metaCampaignId),
    });

    const totalAds = result.campaignResults.reduce((sum, r) => sum + r.createdAds.length, 0);
    return NextResponse.json({
      success: true,
      plan_id: plan.id,
      meta_campaign_id: primaryCampaignId,
      meta_campaign_ids: result.campaignResults.map((r) => r.metaCampaignId),
      campaigns_created: result.campaignResults.length,
      ads_created: totalAds,
      warnings: checks.warnings,
    });
  } catch (err) {
    console.error("[plans/push]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
