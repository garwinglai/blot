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

    const body = await request.json().catch(() => ({}));
    const confirmed = !!body?.confirmed;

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
    // Push requires the user to have walked through the Launch Review step
    // and clicked Approve creatives. status === "approved" means creatives
    // exist but haven't been confirmed yet.
    if (plan.status !== "creatives_approved") {
      return NextResponse.json(
        { error: `Plan must reach the Launch step before pushing. Current status: "${plan.status}"` },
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
    // Soft-warn path: warnings exist (e.g. pixel never fired) but no hard
    // blockers. Require explicit user confirm so the warning is visible
    // before money is spent. Second click sends `confirmed: true`.
    if (checks.warnings.length > 0 && !confirmed) {
      return NextResponse.json({
        success: false, requires_confirm: true,
        warnings: checks.warnings,
      });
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

    // ── v5 pre-push angle backfill (master Section 8 step 3) ──
    // For v5 plans, freeze the committed angles + hooks into
    // plan_data.test_structure so the analyzer (Phase F) can attribute
    // performance per angle. Increment plan_data.version. v4 plans skipped.
    if (plan.plan_data?.plan_version === "5.0" && plan.plan_data?.test_structure) {
      const backfilled = backfillV5AnglesPrePush({ planData: plan.plan_data, experiments, generatedAds });
      const { error: backfillErr } = await supabase
        .from("campaign_plans")
        .update({ plan_data: backfilled })
        .eq("id", id)
        .eq("user_id", user.id);
      if (backfillErr) {
        return NextResponse.json(
          { error: `v5 angle backfill failed: ${backfillErr.message}` },
          { status: 500 }
        );
      }
      plan.plan_data = backfilled;
    }

    // ── Business profile for landing page + special_ad_categories ──
    // Single fetch — used for landing page fallback AND Meta special category
    // routing. `brand_kits` was a non-existent table in earlier code; the real
    // source is business_profiles.
    const { data: businessProfile } = await supabase
      .from("business_profiles")
      .select("industry, source_url")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    // Landing page URL (plan_data > business profile fallback)
    let landingPageUrl = plan.plan_data.landing_page || plan.plan_data.audience?.landing_page || "";
    if (!landingPageUrl) landingPageUrl = businessProfile?.source_url || "";

    // ── Push to Meta (Phase 4B: multi-campaign) ──
    const pixelId = checks.pixelResolution?.pixel?.id || null;
    const campaignName = plan.plan_data.campaign_name || "Campaign";

    // brandKit shape for push: { industry, sub_niche }. sub_niche comes from
    // the plan itself (set at intake for the 5 ambiguous industries) so a
    // single business can run a HOUSING listing campaign AND a CREDIT
    // mortgage-partner campaign from the same brand kit.
    const brandKitForPush = {
      industry: businessProfile?.industry || null,
      sub_niche: plan.plan_data.sub_niche || null,
    };

    // Defensive past-customer exclusion. The strategist SHOULD wire the
    // customer-list audience into ad_set targeting.excluded_custom_audiences
    // when generating the plan; this is the safety net for plans that were
    // generated before exclusion-wiring shipped or where the LLM forgot.
    // We resolve the user's customer_list_choice (a customer_lists row id)
    // to the past_customers_audience_id Meta needs.
    let defensiveExclusionAudienceId = null;
    if (plan.conversation_id) {
      try {
        const { data: conv } = await supabase
          .from("conversations").select("metadata")
          .eq("id", plan.conversation_id).eq("user_id", user.id).maybeSingle();
        const choice = conv?.metadata?.working_draft?.user_inputs?.customer_list_choice;
        if (choice && choice !== "cold_prospecting") {
          const { data: list } = await supabase
            .from("customer_lists")
            .select("past_customers_audience_id")
            .eq("id", choice).eq("user_id", user.id).maybeSingle();
          defensiveExclusionAudienceId = list?.past_customers_audience_id || null;
        }
      } catch (resolveErr) {
        console.warn("[plans/push] defensive exclusion resolution failed:", resolveErr.message);
      }
    }

    const result = await pushPlanToMeta({
      accessToken, adAccountId,
      planData: plan.plan_data, campaignName,
      experiments: experiments || [], generatedAds: generatedAds || [],
      pixelId, landingPageUrl,
      brandKit: brandKitForPush,
      defensiveExclusionAudienceId,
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
    const totalAdSets = result.campaignResults.reduce((sum, r) => sum + (r.adSetIds?.length || 0), 0);
    // Bubble up any per-campaign creative warnings (e.g. App in Dev mode →
    // creatives can't be created, but campaign + ad sets did land). The
    // frontend Launched panel surfaces these so the demo recording can show
    // the user what's missing and why.
    const creativeWarnings = result.campaignResults
      .map((r) => r.creativeWarning).filter(Boolean);
    return NextResponse.json({
      success: true,
      plan_id: plan.id,
      meta_campaign_id: primaryCampaignId,
      meta_campaign_ids: result.campaignResults.map((r) => r.metaCampaignId),
      campaigns_created: result.campaignResults.length,
      ad_sets_created: totalAdSets,
      ads_created: totalAds,
      warnings: checks.warnings,
      creative_warnings: creativeWarnings,
    });
  } catch (err) {
    console.error("[plans/push]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * Master Section 8 step 3: before Meta push, freeze the committed angles +
 * hooks from creative_experiments into plan_data.test_structure. Increment
 * plan_data.version. Append an audit_log entry of type angle_backfill_pre_push.
 *
 * Pure function — caller persists. Tested implicitly via push integration.
 */
function backfillV5AnglesPrePush({ planData, experiments, generatedAds }) {
  const angles = (experiments || []).map((e) => ({
    angle_id: e.angle_id || null,
    experiment_id: e.id,
    ads_assigned: (generatedAds || []).filter((a) => a.experiment_id === e.id).length,
    hypothesis: "",
    source: "creative_experiments",
    confidence: "moderate",
  }));
  const hooks = (experiments || []).flatMap((e) =>
    (e.hooks || []).map((h, idx) => ({
      hook_id: `${e.id}_hook_${idx}`,
      attached_to_angle: e.angle_id || null,
      creative_id: e.id,
      text: typeof h === "string" ? h : (h?.text || ""),
    }))
  );
  const auditLog = Array.isArray(planData.audit_log) ? planData.audit_log : [];
  const nextVersion = (planData.version || 1) + 1;
  return {
    ...planData,
    version: nextVersion,
    test_structure: {
      ...planData.test_structure,
      angles_under_test: angles,
      hooks_under_test: hooks,
    },
    audit_log: [
      ...auditLog,
      {
        type: "angle_backfill_pre_push",
        at: new Date().toISOString(),
        version_after: nextVersion,
        angle_count: angles.length,
        hook_count: hooks.length,
        ad_count: (generatedAds || []).length,
      },
    ],
  };
}
