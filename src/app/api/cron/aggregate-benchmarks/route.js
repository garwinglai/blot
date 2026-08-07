/**
 * Monthly benchmark aggregation cron — computes platform_benchmarks from
 * campaign_metrics_daily across all users.
 *
 * Schedule: 1st of each month (Vercel cron or manual trigger).
 *
 * Pipeline:
 * 1. Query campaign-level metrics (7+ days data, 10+ conversions)
 * 2. JOIN with business_profiles, products, campaign_plans for dimensions
 * 3. Group by benchmark dimensions (industry, product_type,
 *    aov_bracket, budget_bracket, objective, optimization_event, geo_region)
 * 4. Compute p25, median, p75 for CPM, CTR, CVR, CPA, ROAS
 * 5. Only publish buckets with 5+ campaigns
 * 6. Upsert into platform_benchmarks
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { toAovBracket, toBudgetBracket, deriveProductType } from "@/lib/ads/business/resolveBenchmarks";
import { recordCronRun } from "@/services/cron/heartbeat";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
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
      await recordCronRun({ name: "aggregate-benchmarks", startedAt, processed: result?.campaigns ?? null, idle: !result?.campaigns, details: { period, path: "direct" } });
      return NextResponse.json(result);
    }

    if (queryError) {
      console.error("[AggregateBenchmarks] RPC error:", queryError);
      await recordCronRun({ name: "aggregate-benchmarks", startedAt, ok: false, errors: [queryError.message], details: { period } });
      return NextResponse.json({ error: queryError.message }, { status: 500 });
    }

    const result = await processCampaigns(admin, campaigns, period);
    await recordCronRun({ name: "aggregate-benchmarks", startedAt, processed: campaigns.length, idle: !campaigns.length, details: { period, path: "rpc" } });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[AggregateBenchmarks] error:", err);
    await recordCronRun({ name: "aggregate-benchmarks", startedAt, ok: false, errors: [err.message], details: { period } });
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * Direct aggregation approach — queries campaign metrics and joins with
 * business profiles + campaign plans to build dimension keys.
 */
async function aggregateDirectly(admin, period) {
  // Get campaign-level aggregates with at least 7 days and 10 conversions.
  // Phase E: NOTE — campaign_metrics_daily does not currently store LPV/ATC/IC
  // counts as scalar columns. Phase D added outbound_clicks + video_3_sec_watched
  // but the per-stage event counts that would let us compute lpv_rate_pct,
  // atc_per_lpv_pct, purchase_per_atc_pct live in Meta's `actions` arrays, not
  // here. The funnel-stage rate columns on platform_benchmarks therefore stay
  // NULL after this aggregator run; they populate when Phase F's analyzer
  // pipeline surfaces stage-level counts at campaign-day grain. Master §7
  // schema columns exist (Phase A); aggregator-side population deferred. |
  // confidence: HIGH (the deferral; the columns themselves are HIGH-confidence
  // platform aggregates).
  const { data: rawMetrics, error } = await admin
    .from("campaign_metrics_daily")
    .select("user_id, campaign_id, spend_cents, impressions, reach, clicks, conversions, conversion_value_cents, frequency, link_clicks, purchases, leads")
    .eq("entity_type", "campaign")
    .gt("spend_cents", 0);

  if (error || !rawMetrics?.length) {
    return { status: "no_data", period, buckets: 0 };
  }

  // Group by user_id + campaign_id to get per-campaign aggregates.
  // Frequency averages across days (weighted by impressions later).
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
        reach: 0,
        clicks: 0,
        link_clicks: 0,
        conversions: 0,
        purchases: 0,
        leads: 0,
        conversion_value_cents: 0,
        weighted_frequency: 0,
      });
    }
    const c = campaignMap.get(key);
    c.days += 1;
    c.spend_cents += row.spend_cents || 0;
    c.impressions += row.impressions || 0;
    c.reach += row.reach || 0;
    c.clicks += row.clicks || 0;
    c.link_clicks += row.link_clicks || 0;
    c.conversions += row.conversions || 0;
    c.purchases += row.purchases || 0;
    c.leads += row.leads || 0;
    c.conversion_value_cents += row.conversion_value_cents || 0;
    // Impression-weighted frequency averages out daily fluctuation honestly.
    c.weighted_frequency += (row.frequency || 0) * (row.impressions || 0);
  }

  // Filter: 7+ days data and enough signal of *some* kind. Conversions threshold
  // alone rejected every Traffic/Awareness campaign — relaxed to "≥10
  // conversions OR ≥200 clicks OR ≥50k impressions" so non-conversion
  // objectives can publish CPC/CTR/CPM benchmarks honestly.
  const qualifying = [...campaignMap.values()].filter((c) =>
    c.days >= 7 &&
    (c.conversions >= 10 || c.clicks >= 200 || c.impressions >= 50000),
  );

  if (qualifying.length === 0) {
    return { status: "insufficient_data", period, qualifying: 0, buckets: 0 };
  }

  // Get user business profiles for dimension keying
  const userIds = [...new Set(qualifying.map((c) => c.user_id))];
  const { data: profiles } = await admin
    .from("business_profiles")
    .select("user_id, industry")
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

  // Build dimension buckets. v5 includes audience_role (master §7); margin_tier
  // was removed 2026-05-01 — every metric this table aggregates is buyer-behavior
  // or Meta-delivery driven, not seller-economics driven. Margin influences
  // decisions downstream of this table, not the data itself.
  const buckets = new Map();
  for (const campaign of qualifying) {
    const profile = profileMap.get(campaign.user_id);
    if (!profile?.industry) continue;

    const planData = planMap.get(campaign.user_id);
    const objective = planData?.objective || "SALES";
    const dailyBudgetCents = planData?.daily_budget_cents || Math.round(campaign.spend_cents / campaign.days);
    const aovCents = planData?.aov_cents || null;

    // Phase E: derive audience_role per campaign. v1 default 'all' until
    // per-ad-set role attribution lands; first ad set's role wins when
    // plan_data carries an audience.ad_sets[] array.
    const audienceRole = planData?.audience?.ad_sets?.[0]?.role || "all";

    const dimKey = [
      "meta",
      profile.industry,
      deriveProductType(profile.industry),
      toAovBracket(aovCents),
      toBudgetBracket(dailyBudgetCents),
      objective,
      audienceRole,
    ].join("|");

    if (!buckets.has(dimKey)) {
      buckets.set(dimKey, {
        ad_platform: "meta",
        industry: profile.industry,
        product_type: deriveProductType(profile.industry),
        aov_bracket: toAovBracket(aovCents),
        daily_budget_bracket: toBudgetBracket(dailyBudgetCents),
        objective,
        audience_role: audienceRole,
        campaigns: [],
      });
    }
    buckets.get(dimKey).campaigns.push(computeCampaignMetrics(campaign));
  }

  // Compute percentiles and upsert. Per-objective cost metrics (CPL/CPP/CPC)
  // are computed from granular action counts so SALES vs LEADS buckets get
  // honest, non-overlapping numbers.
  let upserted = 0;
  for (const [, bucket] of buckets) {
    if (bucket.campaigns.length < 5) continue;

    const cpms = bucket.campaigns.map((c) => c.cpm_cents);
    const ctrs = bucket.campaigns.map((c) => c.ctr_pct);
    const cvrs = bucket.campaigns.map((c) => c.cvr_pct);
    const cpas = bucket.campaigns.map((c) => c.cpa_cents);
    const cpcs = bucket.campaigns.map((c) => c.cpc_cents);
    const cpls = bucket.campaigns.map((c) => c.cpl_cents);
    const cpps = bucket.campaigns.map((c) => c.cpp_cents);
    const roases = bucket.campaigns.map((c) => c.roas);
    const freqs = bucket.campaigns.map((c) => c.frequency);
    // Phase E: per-stage funnel rates left as NULL for now per master §7
    // schema deferral note above. Phase F populates these via the analyzer.

    const row = {
      ad_platform: bucket.ad_platform,
      industry: bucket.industry,
      product_type: bucket.product_type,
      aov_bracket: bucket.aov_bracket,
      daily_budget_bracket: bucket.daily_budget_bracket,
      objective: bucket.objective,
      optimization_event: null,
      geo_region: null,
      placement_category: null,
      audience_role: bucket.audience_role,
      campaign_count: bucket.campaigns.length,
      total_spend_cents: bucket.campaigns.reduce((s, c) => s + c.spend_cents, 0),

      // CPM
      median_cpm_cents: percentile(cpms, 50),
      p25_cpm_cents: percentile(cpms, 25),
      p75_cpm_cents: percentile(cpms, 75),

      // CTR
      median_ctr_pct: percentile(ctrs, 50),
      p25_ctr_pct: percentile(ctrs, 25),
      p75_ctr_pct: percentile(ctrs, 75),

      // CVR
      median_cvr_pct: percentile(cvrs, 50),
      p25_cvr_pct: percentile(cvrs, 25),
      p75_cvr_pct: percentile(cvrs, 75),

      // Generic CPA (purchases + leads, kept for backward compat)
      median_cpa_cents: percentile(cpas, 50),
      p25_cpa_cents: percentile(cpas, 25),
      p75_cpa_cents: percentile(cpas, 75),

      // CPC — populated for all buckets where clicks data exists
      median_cpc_cents: percentile(cpcs, 50),
      p25_cpc_cents: percentile(cpcs, 25),
      p75_cpc_cents: percentile(cpcs, 75),

      // CPL — populated for LEADS-objective buckets only
      median_cpl_cents: percentile(cpls, 50),
      p25_cpl_cents: percentile(cpls, 25),
      p75_cpl_cents: percentile(cpls, 75),

      // CPP — populated for SALES-objective buckets only
      median_cpp_cents: percentile(cpps, 50),
      p25_cpp_cents: percentile(cpps, 25),
      p75_cpp_cents: percentile(cpps, 75),

      // ROAS
      median_roas: percentile(roases, 50),
      p25_roas: percentile(roases, 25),
      p75_roas: percentile(roases, 75),

      // Frequency
      median_frequency: percentile(freqs, 50),
      p25_frequency: percentile(freqs, 25),
      p75_frequency: percentile(freqs, 75),

      // Phase E v5 funnel-stage rates: schema columns exist (Phase A) but
      // aggregator population deferred to Phase F (LPV/ATC/IC scalar counts
      // not in campaign_metrics_daily today). Master §7.
      median_lpv_rate_pct: null, p25_lpv_rate_pct: null, p75_lpv_rate_pct: null,
      median_atc_per_lpv_pct: null, p25_atc_per_lpv_pct: null, p75_atc_per_lpv_pct: null,
      median_purchase_per_atc_pct: null, p25_purchase_per_atc_pct: null, p75_purchase_per_atc_pct: null,

      period,
      computed_at: new Date().toISOString(),
    };

    const { error: upsertError } = await admin
      .from("platform_benchmarks")
      // onConflict matches platform_benchmarks_v5_bucket_key — 10 columns
      // after margin_tier removal (20260501_v5_remove_margin_tier_dim.sql).
      .upsert(row, {
        onConflict: "ad_platform,industry,product_type,aov_bracket,daily_budget_bracket,objective,optimization_event,geo_region,audience_role,period",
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
  const {
    spend_cents,
    impressions,
    clicks,
    link_clicks,
    conversions,
    purchases,
    leads,
    conversion_value_cents,
    weighted_frequency,
  } = campaign;
  // Click base: prefer link_clicks (more accurate for ad CTR/CPC), fall back
  // to total clicks when link_clicks isn't populated (old data).
  const clickBase = link_clicks > 0 ? link_clicks : clicks;
  return {
    spend_cents,
    cpm_cents: impressions > 0 ? Math.round((spend_cents / impressions) * 1000) : null,
    ctr_pct: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : null,
    cvr_pct: clickBase > 0 ? Math.round((conversions / clickBase) * 10000) / 100 : null,
    cpa_cents: conversions > 0 ? Math.round(spend_cents / conversions) : null,
    cpc_cents: clickBase > 0 ? Math.round(spend_cents / clickBase) : null,
    cpl_cents: leads > 0 ? Math.round(spend_cents / leads) : null,
    cpp_cents: purchases > 0 ? Math.round(spend_cents / purchases) : null,
    roas: spend_cents > 0 ? Math.round((conversion_value_cents / spend_cents) * 100) / 100 : null,
    frequency: impressions > 0 ? Math.round((weighted_frequency / impressions) * 100) / 100 : null,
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
