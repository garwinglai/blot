/**
 * GET /api/plans/:id/estimate?adset=0 — the two numbers beside the ad set form.
 *
 * Meta's: how many people this targeting reaches, asked of the same account the
 * push will use, with the same targeting spec push will send.
 *
 * Blot's own projection is NOT computed here. It comes off the plan the page
 * already has (cost per result and the daily budget), so it needs no round trip
 * and can never disagree with the brief for want of a refetch.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { buildEstimateTargeting } from "@/lib/ads/plan/estimateTargeting";
import { resolveAdSetOptimization } from "@/lib/ads/plan/resolveOptimization";
import { resolveUsStateRegionKeys } from "@/services/meta/geo/resolveRegionKeys";
import { resolveCityKeys } from "@/services/meta/geo/resolveCityKeys";
import { getAccountDeliveryEstimate } from "@/services/meta/adsets/accountDeliveryEstimate";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const index = Number(new URL(request.url).searchParams.get("adset")) || 0;

    const { user, integration, supabase, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("id, plan_data")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    const adSet = getAdSets(plan.plan_data)[index];
    if (!adSet) return NextResponse.json({ error: "Ad set not found" }, { status: 404 });

    // Geo keys, the one part of the spec that needs the token. A lookup that
    // fails leaves the spec incomplete, which is reported rather than guessed.
    const t = adSet.targeting || {};
    let regionKeys = null;
    let cityKeys = null;
    if (t.regions?.length) {
      regionKeys = (await resolveUsStateRegionKeys(integration.access_token, t.regions).catch(() => null))?.resolved || null;
    }
    if (t.cities?.length) {
      cityKeys = (await resolveCityKeys(integration.access_token, t.cities).catch(() => null))?.resolved || null;
    }

    const { spec, missing } = buildEstimateTargeting(adSet, { regionKeys, cityKeys });
    if (!spec) return NextResponse.json({ estimate: null, missing });

    // The goal Meta will actually optimize for. A plan still missing its pixel
    // or Page can't resolve one — the estimate falls back to reach, which is
    // what Ads Manager shows before a conversion event is picked.
    let optimizationGoal = "REACH";
    try {
      optimizationGoal = resolveAdSetOptimization(plan.plan_data, adSet, {
        pixelId: plan.plan_data?.pixel_id || null,
        pageId: integration.metadata?.page_id || null,
      }).optimizationGoal;
    } catch {
      optimizationGoal = "REACH";
    }

    const estimate = await getAccountDeliveryEstimate(integration.access_token, integration.ad_account_id, {
      optimizationGoal,
      targetingSpec: spec,
    });
    return NextResponse.json({ estimate, missing: null });
  } catch (err) {
    console.error("[plans/estimate]", err);
    return NextResponse.json({ error: "Estimate failed" }, { status: 500 });
  }
}
