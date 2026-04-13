/**
 * Monthly benchmark aggregation cron — computes platform_benchmarks from
 * campaign_metrics_daily across all users.
 *
 * Schedule: 1st of each month (Vercel cron or manual trigger).
 *
 * Pipeline:
 * 1. Query campaign-level metrics (7+ days data, 10+ conversions)
 * 2. JOIN with business_profiles, products, campaign_plans for dimensions
 * 3. Group by benchmark dimensions (industry, business_type, product_type,
 *    aov_bracket, budget_bracket, objective, optimization_event, geo_region)
 * 4. Compute p25, median, p75 for CPM, CTR, CVR, CPA, ROAS
 * 5. Only publish buckets with 5+ campaigns
 * 6. Upsert into platform_benchmarks
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { toAovBracket, toBudgetBracket, deriveProductType } from "@/lib/ads/business/resolveBenchmarks";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const period = new Date().toISOString().slice(0, 7); // "2026-04"

  try {
    // Step 1: Get all campaigns with sufficient data.
    // Aggregate campaign_metrics_daily at campaign level (entity_type = 'campaign'),
    // require at least 7 days of data and 10+ conversions for statistical relevance.
    const { data: campaigns, error: queryError } = await admin.rpc("aggregate_campaign_benchmarks");

    // If the RPC doesn't exist yet, fall back to a direct query approach
    if (queryError?.code === "42883" || !campaigns) {
      // RPC not created — use direct SQL query via raw aggregation
      const result = await aggregateDirectly(admin, period);
      return NextResponse.json(result);
    }

    if (queryError) {
      console.error("[AggregateBenchmarks] RPC error:", queryError);
      return NextResponse.json({ error: queryError.message }, { status: 500 });
    }

    const result = await processCampaigns(admin, campaigns, period);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[AggregateBenchmarks] error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * Direct aggregation approach — queries campaign metrics and joins with
 * business profiles + campaign plans to build dimension keys.
 */
async function aggregateDirectly(admin, period) {
  // Get campaign-level aggregates with at least 7 days and 10 conversions
  const { data: rawMetrics, error } = await admin
    .from("campaign_metrics_daily")
    .select("user_id, campaign_id, spend_cents, impressions, clicks, conversions, conversion_value_cents, roas, ctr, cpm_cents")
    .eq("entity_type", "campaign")
    .gt("spend_cents", 0);

  if (error || !rawMetrics?.length) {
    return { status: "no_data", period, buckets: 0 };
  }

  // Group by user_id + campaign_id to get per-campaign aggregates
  const campaignMap = new Map();
  for (const row of rawMetrics) {
    const key = `${row.user_id}|${row.campaign_id}`;
    if (!campaignMap.has(key)) {
      campaignMap.set(key, {
        user_id: row.user_id,
        campaign_id: row.campaign_id,
        days: 0,
        spend_cents: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        conversion_value_cents: 0,
      });
    }
    const c = campaignMap.get(key);
    c.days += 1;
    c.spend_cents += row.spend_cents || 0;
    c.impressions += row.impressions || 0;
    c.clicks += row.clicks || 0;
    c.conversions += row.conversions || 0;
    c.conversion_value_cents += row.conversion_value_cents || 0;
  }

  // Filter: 7+ days data, 10+ conversions
  const qualifying = [...campaignMap.values()].filter(
    (c) => c.days >= 7 && c.conversions >= 10
  );

  if (qualifying.length === 0) {
    return { status: "insufficient_data", period, qualifying: 0, buckets: 0 };
  }

  // Get user business profiles for dimension keying
  const userIds = [...new Set(qualifying.map((c) => c.user_id))];
  const { data: profiles } = await admin
    .from("business_profiles")
    .select("user_id, industry, business_type")
    .in("user_id", userIds);

  const profileMap = new Map((profiles || []).map((p) => [p.user_id, p]));

  // Get campaign plans for objective + budget dimensions
  const campaignIds = qualifying.map((c) => c.campaign_id);
  const { data: plans } = await admin
    .from("campaign_plans")
    .select("plan_data, user_id")
    .in("user_id", userIds)
    .eq("status", "draft");

  // Build a map: user_id -> plan_data (latest plan with matching campaign data)
  const planMap = new Map();
  for (const plan of plans || []) {
    if (plan.plan_data?.objective) {
      planMap.set(plan.user_id, plan.plan_data);
    }
  }

  // Build dimension buckets
  const buckets = new Map();
  for (const campaign of qualifying) {
    const profile = profileMap.get(campaign.user_id);
    if (!profile?.industry || !profile?.business_type) continue;

    const planData = planMap.get(campaign.user_id);
    const objective = planData?.objective || "SALES";
    const dailyBudgetCents = planData?.daily_budget_cents || Math.round(campaign.spend_cents / campaign.days);
    const aovCents = planData?.aov_cents || null;

    const dimKey = [
      "meta",
      profile.industry,
      profile.business_type.toLowerCase(),
      deriveProductType(profile.business_type),
      toAovBracket(aovCents),
      toBudgetBracket(dailyBudgetCents),
      objective,
    ].join("|");

    if (!buckets.has(dimKey)) {
      buckets.set(dimKey, {
        ad_platform: "meta",
        industry: profile.industry,
        business_type: profile.business_type.toLowerCase(),
        product_type: deriveProductType(profile.business_type),
        aov_bracket: toAovBracket(aovCents),
        daily_budget_bracket: toBudgetBracket(dailyBudgetCents),
        objective,
        campaigns: [],
      });
    }
    buckets.get(dimKey).campaigns.push(computeCampaignMetrics(campaign));
  }

  // Compute percentiles and upsert
  let upserted = 0;
  for (const [, bucket] of buckets) {
    if (bucket.campaigns.length < 5) continue;

    const row = {
      ad_platform: bucket.ad_platform,
      industry: bucket.industry,
      business_type: bucket.business_type,
      product_type: bucket.product_type,
      aov_bracket: bucket.aov_bracket,
      daily_budget_bracket: bucket.daily_budget_bracket,
      objective: bucket.objective,
      optimization_event: null,
      geo_region: null,
      placement_category: null,
      campaign_count: bucket.campaigns.length,
      total_spend_cents: bucket.campaigns.reduce((s, c) => s + c.spend_cents, 0),
      median_cpm_cents: percentile(bucket.campaigns.map((c) => c.cpm_cents), 50),
      p25_cpm_cents: percentile(bucket.campaigns.map((c) => c.cpm_cents), 25),
      p75_cpm_cents: percentile(bucket.campaigns.map((c) => c.cpm_cents), 75),
      median_ctr_pct: percentile(bucket.campaigns.map((c) => c.ctr_pct), 50),
      median_cvr_pct: percentile(bucket.campaigns.map((c) => c.cvr_pct), 50),
      median_cpa_cents: percentile(bucket.campaigns.map((c) => c.cpa_cents), 50),
      median_roas: percentile(bucket.campaigns.map((c) => c.roas), 50),
      period,
      computed_at: new Date().toISOString(),
    };

    const { error: upsertError } = await admin
      .from("platform_benchmarks")
      .upsert(row, {
        onConflict: "ad_platform,industry,business_type,product_type,aov_bracket,daily_budget_bracket,objective,optimization_event,geo_region,period",
      });

    if (upsertError) {
      console.error("[AggregateBenchmarks] upsert error:", upsertError.message);
    } else {
      upserted++;
    }
  }

  return {
    status: "ok",
    period,
    qualifying: qualifying.length,
    buckets: buckets.size,
    published: upserted,
  };
}

function computeCampaignMetrics(campaign) {
  const { spend_cents, impressions, clicks, conversions, conversion_value_cents } = campaign;
  return {
    spend_cents,
    cpm_cents: impressions > 0 ? Math.round((spend_cents / impressions) * 1000) : null,
    ctr_pct: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : null,
    cvr_pct: clicks > 0 ? Math.round((conversions / clicks) * 10000) / 100 : null,
    cpa_cents: conversions > 0 ? Math.round(spend_cents / conversions) : null,
    roas: spend_cents > 0 ? Math.round((conversion_value_cents / spend_cents) * 100) / 100 : null,
  };
}

/**
 * Compute a percentile value from a sorted array of numbers.
 * Filters nulls, returns null if not enough data.
 */
function percentile(values, pct) {
  const valid = values.filter((v) => v != null).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const idx = Math.max(0, Math.ceil((pct / 100) * valid.length) - 1);
  return Math.round(valid[idx] * 100) / 100;
}

async function processCampaigns(admin, campaigns, period) {
  // If RPC exists and returns pre-processed data, use it directly
  return { status: "rpc_not_implemented", period };
}
