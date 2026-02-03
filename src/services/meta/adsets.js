/**
 * Meta Marketing API - Ad Set Operations
 * Handles fetching and transforming ad set data from Meta
 *
 * Ad sets contain targeting, placements, optimization, and delivery settings.
 * API Reference: https://developers.facebook.com/docs/marketing-api/reference/ad-campaign/
 */

import { createMetaClient } from "@/services/integrations/meta";

// Comprehensive ad set fields for ads management
const ADSET_FIELDS = [
  // Core identifiers
  "id",
  "account_id",
  "campaign_id",
  "name",

  // Status
  "status",
  "configured_status",
  "effective_status",

  // Budget & bidding
  "daily_budget",
  "lifetime_budget",
  "budget_remaining",
  "bid_amount",
  "bid_strategy",
  "billing_event",

  // Optimization
  "optimization_goal",
  "optimization_sub_event",
  "destination_type",

  // Targeting (critical for AI analysis)
  "targeting",

  // Scheduling
  "start_time",
  "end_time",
  "created_time",
  "updated_time",
  "adset_schedule",

  // Promoted object
  "promoted_object",

  // Learning phase info (important for optimization decisions)
  "learning_stage_info",

  // Delivery issues
  "issues_info",

  // Attribution
  "attribution_spec",

  // Frequency control
  "frequency_control_specs",

  // Pacing
  "pacing_type",

  // Dynamic creative
  "is_dynamic_creative",

  // iOS 14+ / SKAdNetwork
  "campaign_attribution",

  // Daily spend limits
  "daily_min_spend_target",
  "daily_spend_cap",
  "lifetime_min_spend_target",
  "lifetime_spend_cap",

  // Source (for duplicated ad sets)
  "source_adset_id",

  // DSA (EU regulations)
  "dsa_beneficiary",
  "dsa_payor",

  // Recommendations from Meta
  "recommendations",
].join(",");

// Insights fields for ad set level
const ADSET_INSIGHTS_FIELDS = [
  // Core metrics
  "spend",
  "reach",
  "impressions",
  "frequency",

  // Click metrics
  "clicks",
  "unique_clicks",
  "ctr",
  "unique_ctr",
  "inline_link_clicks",
  "outbound_clicks",

  // Cost metrics
  "cpc",
  "cpm",
  "cpp",
  "cost_per_unique_click",

  // Actions & conversions
  "actions",
  "action_values",
  "conversions",
  "conversion_values",
  "cost_per_action_type",
  "cost_per_conversion",

  // ROAS
  "purchase_roas",

  // Video
  "video_play_actions",
  "video_p25_watched_actions",
  "video_p50_watched_actions",
  "video_p75_watched_actions",
  "video_p100_watched_actions",

  // Quality rankings
  "quality_ranking",
  "engagement_rate_ranking",
  "conversion_rate_ranking",
].join(",");

/**
 * Extract conversions from actions array
 */
function extractConversions(actions) {
  if (!actions || !Array.isArray(actions)) return 0;
  const conversionTypes = ["purchase", "complete_registration", "lead", "subscribe"];
  for (const type of conversionTypes) {
    const action = actions.find((a) => a.action_type === type);
    if (action) return parseInt(action.value, 10);
  }
  const click = actions.find((a) => a.action_type === "link_click");
  return click ? parseInt(click.value, 10) : 0;
}

/**
 * Calculate cost per result from insights
 */
function calculateCostPerResult(insights) {
  if (!insights) return 0;
  const spend = parseFloat(insights.spend || 0);
  const conversions = extractConversions(insights.actions);
  if (conversions === 0) return 0;
  return Math.round((spend / conversions) * 100);
}

/**
 * Map effective_status to simplified UI status
 */
function mapStatus(effectiveStatus) {
  const statusMap = {
    ACTIVE: "Active",
    PAUSED: "Paused",
    DELETED: "Deleted",
    ARCHIVED: "Archived",
    IN_PROCESS: "Processing",
    WITH_ISSUES: "Issues",
    CAMPAIGN_PAUSED: "Campaign Paused",
    ADSET_PAUSED: "Paused",
    PENDING_REVIEW: "In Review",
    DISAPPROVED: "Rejected",
    PREAPPROVED: "Preapproved",
    PENDING_BILLING_INFO: "Billing Required",
  };
  return statusMap[effectiveStatus] || "Unknown";
}

/**
 * Map optimization_goal to friendly display name
 */
function mapOptimizationGoal(goal) {
  const goalMap = {
    APP_INSTALLS: "App Installs",
    AD_RECALL_LIFT: "Ad Recall",
    ENGAGED_USERS: "Engaged Users",
    EVENT_RESPONSES: "Event Responses",
    IMPRESSIONS: "Impressions",
    LEAD_GENERATION: "Leads",
    QUALITY_LEAD: "Quality Leads",
    LINK_CLICKS: "Link Clicks",
    OFFSITE_CONVERSIONS: "Conversions",
    PAGE_LIKES: "Page Likes",
    POST_ENGAGEMENT: "Post Engagement",
    QUALITY_CALL: "Quality Calls",
    REACH: "Reach",
    LANDING_PAGE_VIEWS: "Landing Page Views",
    VISIT_INSTAGRAM_PROFILE: "Profile Visits",
    VALUE: "Value",
    THRUPLAY: "ThruPlay",
    CONVERSATIONS: "Conversations",
  };
  return goalMap[goal] || goal;
}

/**
 * Map billing_event to friendly display name
 */
function mapBillingEvent(event) {
  const eventMap = {
    IMPRESSIONS: "Per 1,000 Impressions (CPM)",
    LINK_CLICKS: "Per Link Click (CPC)",
    APP_INSTALLS: "Per App Install",
    PAGE_LIKES: "Per Page Like",
    POST_ENGAGEMENT: "Per Post Engagement",
    THRUPLAY: "Per ThruPlay",
    PURCHASE: "Per Purchase",
  };
  return eventMap[event] || event;
}

/**
 * Extract targeting summary for display
 */
function extractTargetingSummary(targeting) {
  if (!targeting) return null;

  const summary = {
    // Geographic
    locations: [],
    excludedLocations: [],

    // Demographics
    ageMin: targeting.age_min || 18,
    ageMax: targeting.age_max || 65,
    genders: targeting.genders || [], // 1 = male, 2 = female

    // Placements
    publisherPlatforms: targeting.publisher_platforms || [],
    facebookPositions: targeting.facebook_positions || [],
    instagramPositions: targeting.instagram_positions || [],
    messengerPositions: targeting.messenger_positions || [],
    audienceNetworkPositions: targeting.audience_network_positions || [],

    // Devices
    devicePlatforms: targeting.device_platforms || [],
    userOs: targeting.user_os || [],
    userDevice: targeting.user_device || [],

    // Interests & behaviors
    flexibleSpec: targeting.flexible_spec || [],
    exclusions: targeting.exclusions || [],

    // Custom audiences
    customAudiences: targeting.custom_audiences || [],
    excludedCustomAudiences: targeting.excluded_custom_audiences || [],

    // Lookalike
    // Note: Lookalike info is in custom_audiences

    // Languages
    locales: targeting.locales || [],

    // Raw targeting for advanced use
    raw: targeting,
  };

  // Extract location names
  if (targeting.geo_locations) {
    const geo = targeting.geo_locations;
    if (geo.countries) summary.locations.push(...geo.countries.map((c) => ({ type: "country", value: c })));
    if (geo.regions) summary.locations.push(...geo.regions.map((r) => ({ type: "region", ...r })));
    if (geo.cities) summary.locations.push(...geo.cities.map((c) => ({ type: "city", ...c })));
    if (geo.zips) summary.locations.push(...geo.zips.map((z) => ({ type: "zip", ...z })));
  }

  if (targeting.excluded_geo_locations) {
    const geo = targeting.excluded_geo_locations;
    if (geo.countries) summary.excludedLocations.push(...geo.countries.map((c) => ({ type: "country", value: c })));
    if (geo.regions) summary.excludedLocations.push(...geo.regions.map((r) => ({ type: "region", ...r })));
    if (geo.cities) summary.excludedLocations.push(...geo.cities.map((c) => ({ type: "city", ...c })));
  }

  return summary;
}

/**
 * Transform Meta ad set + insights to UI data shape
 */
function transformAdSet(adset, insights = null) {
  return {
    // Core identifiers
    id: adset.id,
    accountId: adset.account_id,
    campaignId: adset.campaign_id,
    name: adset.name,

    // Status
    status: mapStatus(adset.effective_status),
    configuredStatus: adset.configured_status,
    effectiveStatus: adset.effective_status,

    // Budget & bidding (in cents)
    dailyBudget: adset.daily_budget ? parseInt(adset.daily_budget, 10) : null,
    lifetimeBudget: adset.lifetime_budget ? parseInt(adset.lifetime_budget, 10) : null,
    budgetRemaining: adset.budget_remaining ? parseInt(adset.budget_remaining, 10) : null,
    bidAmount: adset.bid_amount ? parseInt(adset.bid_amount, 10) : null,
    bidStrategy: adset.bid_strategy || null,
    billingEvent: adset.billing_event,
    billingEventDisplay: mapBillingEvent(adset.billing_event),

    // Spend limits
    dailyMinSpendTarget: adset.daily_min_spend_target ? parseInt(adset.daily_min_spend_target, 10) : null,
    dailySpendCap: adset.daily_spend_cap ? parseInt(adset.daily_spend_cap, 10) : null,
    lifetimeMinSpendTarget: adset.lifetime_min_spend_target ? parseInt(adset.lifetime_min_spend_target, 10) : null,
    lifetimeSpendCap: adset.lifetime_spend_cap ? parseInt(adset.lifetime_spend_cap, 10) : null,

    // Optimization
    optimizationGoal: adset.optimization_goal,
    optimizationGoalDisplay: mapOptimizationGoal(adset.optimization_goal),
    optimizationSubEvent: adset.optimization_sub_event || null,
    destinationType: adset.destination_type || null,

    // Targeting (critical for AI)
    targeting: extractTargetingSummary(adset.targeting),

    // Scheduling
    startTime: adset.start_time || null,
    endTime: adset.end_time || null,
    createdTime: adset.created_time || null,
    updatedTime: adset.updated_time || null,
    schedule: adset.adset_schedule || null,

    // Promoted object
    promotedObject: adset.promoted_object || null,

    // Learning phase (important for optimization decisions)
    learningStageInfo: adset.learning_stage_info || null,
    isLearning: adset.learning_stage_info?.status === "LEARNING",
    learningStatus: adset.learning_stage_info?.status || null,

    // Issues
    issuesInfo: adset.issues_info || [],
    hasIssues: adset.issues_info && adset.issues_info.length > 0,

    // Attribution
    attributionSpec: adset.attribution_spec || null,

    // Frequency control
    frequencyControlSpecs: adset.frequency_control_specs || null,

    // Pacing
    pacingType: adset.pacing_type || ["standard"],

    // Dynamic creative
    isDynamicCreative: adset.is_dynamic_creative || false,

    // iOS 14+ attribution
    campaignAttribution: adset.campaign_attribution || null,

    // Source (for duplicated)
    sourceAdSetId: adset.source_adset_id || null,

    // DSA (EU)
    dsaBeneficiary: adset.dsa_beneficiary || null,
    dsaPayor: adset.dsa_payor || null,

    // Recommendations from Meta
    recommendations: adset.recommendations || [],

    // Performance insights
    insights: insights
      ? {
          spend: Math.round(parseFloat(insights.spend || 0) * 100),
          reach: parseInt(insights.reach || 0, 10),
          impressions: parseInt(insights.impressions || 0, 10),
          frequency: parseFloat(insights.frequency || 0),
          clicks: parseInt(insights.clicks || 0, 10),
          uniqueClicks: parseInt(insights.unique_clicks || 0, 10),
          ctr: parseFloat(insights.ctr || 0),
          uniqueCtr: parseFloat(insights.unique_ctr || 0),
          cpc: Math.round(parseFloat(insights.cpc || 0) * 100),
          cpm: Math.round(parseFloat(insights.cpm || 0) * 100),
          cpp: Math.round(parseFloat(insights.cpp || 0) * 100),
          conversions: extractConversions(insights.actions),
          costPerResult: calculateCostPerResult(insights),
          qualityRanking: insights.quality_ranking || null,
          engagementRateRanking: insights.engagement_rate_ranking || null,
          conversionRateRanking: insights.conversion_rate_ranking || null,
          actions: insights.actions || [],
          purchaseRoas: insights.purchase_roas?.[0]?.value
            ? parseFloat(insights.purchase_roas[0].value)
            : 0,
        }
      : null,
  };
}

/**
 * Fetch all ad sets for a campaign
 */
export async function getAdSets(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);

  const params = { fields: ADSET_FIELDS };

  if (options.status) {
    params.effective_status = JSON.stringify(options.status);
  }

  const response = await client.request(`/${campaignId}/adsets`, { params });
  const adsets = response.data || [];

  // Optionally fetch insights
  if (options.includeInsights !== false) {
    const adsetsWithInsights = await Promise.all(
      adsets.map(async (adset) => {
        try {
          const insights = await getAdSetInsights(accessToken, adset.id, options.datePreset);
          return transformAdSet(adset, insights);
        } catch (err) {
          console.warn(`[Meta] Failed to fetch insights for ad set ${adset.id}:`, err.message);
          return transformAdSet(adset, null);
        }
      })
    );
    return adsetsWithInsights;
  }

  return adsets.map((adset) => transformAdSet(adset, null));
}

/**
 * Fetch ad sets for an ad account
 */
export async function getAdSetsByAccount(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);

  const params = { fields: ADSET_FIELDS };

  if (options.status) {
    params.effective_status = JSON.stringify(options.status);
  }

  if (options.campaignIds) {
    params.filtering = JSON.stringify([
      { field: "campaign.id", operator: "IN", value: options.campaignIds },
    ]);
  }

  const response = await client.request(`/${adAccountId}/adsets`, { params });
  return (response.data || []).map((adset) => transformAdSet(adset, null));
}

/**
 * Fetch a single ad set by ID
 */
export async function getAdSet(accessToken, adsetId) {
  const client = createMetaClient(accessToken);

  const adset = await client.request(`/${adsetId}`, {
    params: { fields: ADSET_FIELDS },
  });

  const insights = await getAdSetInsights(accessToken, adsetId);

  return transformAdSet(adset, insights);
}

/**
 * Fetch insights for an ad set
 */
export async function getAdSetInsights(accessToken, adsetId, datePreset = "maximum") {
  const client = createMetaClient(accessToken);

  try {
    const response = await client.request(`/${adsetId}/insights`, {
      params: {
        fields: ADSET_INSIGHTS_FIELDS,
        date_preset: datePreset,
      },
    });

    return response.data?.[0] || null;
  } catch (err) {
    if (err.code === 100) return null;
    throw err;
  }
}

/**
 * Get delivery estimate for an ad set (useful for budget planning)
 */
export async function getDeliveryEstimate(accessToken, adsetId) {
  const client = createMetaClient(accessToken);

  try {
    const response = await client.request(`/${adsetId}/delivery_estimate`, {
      params: {
        optimization_goal: "REACH",
      },
    });

    return response.data?.[0] || null;
  } catch (err) {
    console.warn(`[Meta] Failed to fetch delivery estimate for ad set ${adsetId}:`, err.message);
    return null;
  }
}
