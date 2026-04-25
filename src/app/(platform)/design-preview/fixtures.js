// Hardcoded v4.0 plan_data fixtures for /design-preview. Three flavors so we
// can verify each design variant against the cases that matter:
//   - dtcRetention: full v4 plan with retention ad set + cohort callout
//   - dtcProspecting: prospecting-only (no retention, no cohort callout)
//   - sacHousing: Special Ad Category — exercises the constraint banner
//
// Shape mirrors src/lib/ads/plan/planDataSchema.js. Numbers are realistic but
// invented; do not treat as ground truth for any business analysis.

const SHARED_PRODUCT = {
  product_id: "gid://shopify/Product/789",
  name: "Blackthorn Candle",
  price_cents: 4500,
  margin_percent: 55,
  image_url: "/blottie/coffee_mug_bean.png",
  landing_page_url: "https://acme.example/products/blackthorn",
};

const SHARED_BRAND_KIT = {
  business: { industry: "Retail & E-commerce", aov_cents_computed: 4500 },
  aov_cents: 4500,
  profit_margin_percent: 55,
};

export const dtcRetention = {
  plan_data: {
    plan_version: "4.0",
    built_at: "2026-04-23T18:42:00.000Z",
    objective: "OUTCOME_SALES",
    constraint_regime: "STANDARD",
    special_ad_categories: [],
    campaign: {
      name: "Acme Candles — Spring Test",
      objective: "OUTCOME_SALES",
      buying_type: "AUCTION",
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      budget_period: "daily",
      daily_budget_cents: 50000,
      lifetime_budget_cents: null,
      schedule: {
        start_date: "2026-04-25",
        end_date: "2026-05-09",
        duration_days: 14,
      },
      expected_advantage_state: "ADVANTAGE_PLUS_SALES",
      promoted_object: {
        pixel_id: "123456789",
        custom_event_type: "PURCHASE",
        page_id: null,
        application_id: null,
        object_store_url: null,
      },
    },
    ad_sets_v4: [
      {
        role: "prospecting",
        name: "Find new buyers — US",
        budget_split_pct: 75,
        optimization_goal: "OFFSITE_CONVERSIONS",
        billing_event: "IMPRESSIONS",
        optimization_event: "PURCHASE",
        ads_per_ad_set: 20,
        targeting: {
          geo_locations: { countries: ["US"], regions: [], custom_locations: [] },
          custom_audiences: [
            { id: "60123456789001", name: "Acme — Customers 1% Lookalike", role: "lookalike_1pct" },
          ],
          excluded_custom_audiences: [
            { id: "60123456789002", name: "Acme — Past Customers", role: "past_customers" },
          ],
          targeting_automation: { advantage_audience: 1 },
          age_range: { min: 18, max: 65 },
        },
      },
      {
        role: "retention",
        name: "Bring back past customers",
        budget_split_pct: 25,
        optimization_goal: "OFFSITE_CONVERSIONS",
        billing_event: "IMPRESSIONS",
        optimization_event: "PURCHASE",
        ads_per_ad_set: 5,
        targeting: {
          geo_locations: { countries: ["US"], regions: [], custom_locations: [] },
          custom_audiences: [
            { id: "60123456789002", name: "Acme — Past Customers", role: "past_customers" },
          ],
          excluded_custom_audiences: [],
          targeting_automation: { advantage_audience: 0 },
          age_range: { min: 18, max: 65 },
        },
      },
    ],
    economics: {
      aov_cents: 4500,
      margin_percent: 55,
      target_cpa_cents: 1733,
      min_daily_budget_cents: 12378,
      projected_weekly_conversions: 202,
      expected_cpa_cents: 1900,
      contribution_buffer_pct: 0.30,
    },
    cohort: {
      size: 1450,
      repeat_rate: 0.34,
      avg_ltv_cents: 8200,
      product_repeat_rate: 0.12,
      product_aov_cents: 4500,
      product_repeat_interval_days: 45,
      match_count: null,
      ad_set_count_decision: { count: 2, retention_eligible: true, reason: "retention_justified" },
    },
    product: SHARED_PRODUCT,
    audit: {
      entries: [
        {
          key: "objective",
          inputs: { user_intent: "sales", pixel_connected: true },
          output: "OUTCOME_SALES",
          reason_code: "sales_with_pixel",
          explanation: "You picked a sales goal and your Meta pixel is active. Full Advantage+ Sales path.",
        },
        {
          key: "ad_set_count",
          inputs: { cohort_size: 1450, repeat_rate: 0.34, daily_budget_cents: 50000, target_cpa_cents: 1733 },
          output: { count: 2, retention_eligible: true },
          reason_code: "retention_justified",
          explanation: "Your product has 1,450 customers with a 34% repeat rate. We added a separate ad set to bring them back; budget supports both audiences through Meta's learning phase.",
        },
        {
          key: "optimization_event",
          inputs: { daily_budget_cents: 50000, target_cpa_cents: 1733 },
          output: "PURCHASE",
          reason_code: "weekly_conv_above_50",
          explanation: "At $500/day and $17 cost per sale, you'll generate around 200 purchases per week. That's well above Meta's 50-event learning threshold.",
        },
        {
          key: "ads_per_ad_set.prospecting",
          inputs: { daily_ad_set_spend_cents: 37500, target_cpa_cents: 1733 },
          output: 20,
          reason_code: "budget_tier_250_500",
          explanation: "At $375/day for the new-customer audience, 20 distinct ads gives Meta the creative diversity it rewards.",
        },
        {
          key: "ads_per_ad_set.retention",
          inputs: { daily_ad_set_spend_cents: 12500, target_cpa_cents: 1733 },
          output: 5,
          reason_code: "small_audience_concentrated",
          explanation: "Past customers are a small audience. 5 ads keeps frequency low without burning the cohort out.",
        },
        {
          key: "constraint_regime",
          inputs: { industry: "Retail & E-commerce" },
          output: "STANDARD",
          reason_code: "no_special_category",
          explanation: "Your industry doesn't fall under Meta's Special Ad Categories (housing, employment, credit, social issues).",
        },
      ],
    },
  },
  brandKit: SHARED_BRAND_KIT,
};

export const dtcProspecting = {
  plan_data: {
    ...dtcRetention.plan_data,
    campaign: {
      ...dtcRetention.plan_data.campaign,
      name: "Acme Candles — First Test",
      daily_budget_cents: 20000,
    },
    ad_sets_v4: [
      {
        ...dtcRetention.plan_data.ad_sets_v4[0],
        budget_split_pct: 100,
        ads_per_ad_set: 10,
      },
    ],
    economics: {
      ...dtcRetention.plan_data.economics,
      projected_weekly_conversions: 80,
    },
    cohort: {
      size: 0,
      repeat_rate: 0,
      avg_ltv_cents: 0,
      product_repeat_rate: 0,
      product_aov_cents: null,
      product_repeat_interval_days: null,
      match_count: null,
      ad_set_count_decision: { count: 1, retention_eligible: false, reason: "no_cohort" },
    },
    audit: {
      entries: [
        ...dtcRetention.plan_data.audit.entries.filter((e) => e.key !== "ad_set_count" && e.key !== "ads_per_ad_set.retention"),
        {
          key: "ad_set_count",
          inputs: { cohort_size: 0, daily_budget_cents: 20000 },
          output: { count: 1, retention_eligible: false },
          reason_code: "no_cohort",
          explanation: "Not enough order history yet. Connect Shopify, or wait for past customers to accumulate before adding a retention ad set.",
        },
      ],
    },
  },
  brandKit: SHARED_BRAND_KIT,
};

export const sacHousing = {
  plan_data: {
    ...dtcRetention.plan_data,
    constraint_regime: "SPECIAL_AD_CATEGORY",
    special_ad_categories: ["HOUSING"],
    campaign: {
      ...dtcRetention.plan_data.campaign,
      name: "Riverside Lofts — Spring Leasing",
      promoted_object: { ...dtcRetention.plan_data.campaign.promoted_object, custom_event_type: "LEAD" },
    },
    ad_sets_v4: dtcRetention.plan_data.ad_sets_v4.map((adSet) => ({
      ...adSet,
      targeting: {
        ...adSet.targeting,
        custom_audiences: adSet.targeting.custom_audiences.filter((a) => a.role !== "lookalike_1pct"),
        targeting_automation: { advantage_audience: 1 },
        age_range: { min: 18, max: 65 },
      },
    })),
    product: {
      ...SHARED_PRODUCT,
      name: "Riverside Lofts — 2BR",
      price_cents: 280000,
      margin_percent: 25,
    },
    audit: {
      entries: [
        ...dtcRetention.plan_data.audit.entries.filter((e) => e.key !== "constraint_regime"),
        {
          key: "constraint_regime",
          inputs: { industry: "Real Estate", category: "HOUSING" },
          output: "SPECIAL_AD_CATEGORY",
          reason_code: "housing",
          explanation: "Housing ads must run under Meta's Special Ad Category. This removes lookalike targeting, forces age 18-65, and turns on Meta's audience expansion regardless of opt-in.",
        },
      ],
    },
  },
  brandKit: { ...SHARED_BRAND_KIT, business: { industry: "Real Estate", aov_cents_computed: 280000 } },
};

export const FIXTURES = {
  dtcRetention,
  dtcProspecting,
  sacHousing,
};

export const FIXTURE_LABELS = {
  dtcRetention: "DTC Sales — retention enabled",
  dtcProspecting: "DTC Sales — prospecting only",
  sacHousing: "Housing — Special Ad Category",
};
