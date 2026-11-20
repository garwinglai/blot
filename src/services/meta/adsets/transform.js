/**
 * Meta Marketing API - Ad set transform helpers (internal)
 */

import { resultForRow } from "@/lib/ads/metrics/adResults";

/**
 * ⚠️ THIS FELL BACK TO link_click AND CALLED IT A RESULT. On a leads campaign
 * the Ad sets table read "Leads 8" when eight was the LINK CLICK count and the
 * real lead count was zero. The objective decides the tier now, and 0 is
 * allowed to be the answer.
 */
function extractConversions(actions, objective) {
  return resultForRow(actions, objective).count;
}

function calculateCostPerResult(insights, objective) {
  if (!insights) return 0;
  const spend = parseFloat(insights.spend || 0);
  const conversions = extractConversions(insights.actions, objective);
  if (conversions === 0) return 0;
  return Math.round((spend / conversions) * 100);
}

function mapStatus(effectiveStatus) {
  const statusMap = {
    ACTIVE: "Active",
    PAUSED: "Paused",
    DELETED: "Deleted",
    ARCHIVED: "Archived",
    IN_PROCESS: "Processing",
    WITH_ISSUES: "Issues",
    CAMPAIGN_PAUSED: "Paused",
    ADSET_PAUSED: "Paused",
    PENDING_REVIEW: "Review",
    DISAPPROVED: "Rejected",
    PREAPPROVED: "Approved",
    PENDING_BILLING_INFO: "Billing",
  };
  return statusMap[effectiveStatus] || "Unknown";
}

export function normalizeLearningStatus(status) {
  if (!status) return null;
  return status === "FAIL" ? "LEARNING_LIMITED" : status;
}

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

function extractTargetingSummary(targeting) {
  if (!targeting) return null;
  const summary = {
    locations: [],
    excludedLocations: [],
    ageMin: targeting.age_min || 18,
    ageMax: targeting.age_max || 65,
    genders: targeting.genders || [],
    publisherPlatforms: targeting.publisher_platforms || [],
    facebookPositions: targeting.facebook_positions || [],
    instagramPositions: targeting.instagram_positions || [],
    messengerPositions: targeting.messenger_positions || [],
    audienceNetworkPositions: targeting.audience_network_positions || [],
    devicePlatforms: targeting.device_platforms || [],
    userOs: targeting.user_os || [],
    userDevice: targeting.user_device || [],
    flexibleSpec: targeting.flexible_spec || [],
    exclusions: targeting.exclusions || [],
    customAudiences: targeting.custom_audiences || [],
    excludedCustomAudiences: targeting.excluded_custom_audiences || [],
    locales: targeting.locales || [],
    raw: targeting,
  };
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

export function transformAdSet(adset, insights = null) {
  return {
    id: adset.id,
    accountId: adset.account_id,
    campaignId: adset.campaign_id,
    name: adset.name,
    status: mapStatus(adset.effective_status),
    configuredStatus: adset.configured_status,
    effectiveStatus: adset.effective_status,
    dailyBudget: adset.daily_budget ? parseInt(adset.daily_budget, 10) : null,
    lifetimeBudget: adset.lifetime_budget ? parseInt(adset.lifetime_budget, 10) : null,
    budgetRemaining: adset.budget_remaining ? parseInt(adset.budget_remaining, 10) : null,
    bidAmount: adset.bid_amount ? parseInt(adset.bid_amount, 10) : null,
    bidStrategy: adset.bid_strategy || null,
    billingEvent: adset.billing_event,
    billingEventDisplay: mapBillingEvent(adset.billing_event),
    dailyMinSpendTarget: adset.daily_min_spend_target ? parseInt(adset.daily_min_spend_target, 10) : null,
    dailySpendCap: adset.daily_spend_cap ? parseInt(adset.daily_spend_cap, 10) : null,
    lifetimeMinSpendTarget: adset.lifetime_min_spend_target ? parseInt(adset.lifetime_min_spend_target, 10) : null,
    lifetimeSpendCap: adset.lifetime_spend_cap ? parseInt(adset.lifetime_spend_cap, 10) : null,
    optimizationGoal: adset.optimization_goal,
    optimizationGoalDisplay: mapOptimizationGoal(adset.optimization_goal),
    optimizationSubEvent: adset.optimization_sub_event || null,
    destinationType: adset.destination_type || null,
    targeting: extractTargetingSummary(adset.targeting),
    startTime: adset.start_time || null,
    endTime: adset.end_time || null,
    createdTime: adset.created_time || null,
    updatedTime: adset.updated_time || null,
    schedule: adset.adset_schedule || null,
    promotedObject: adset.promoted_object || null,
    learningStageInfo: adset.learning_stage_info || null,
    isLearning: adset.learning_stage_info?.status === "LEARNING",
    // ⚠️ Meta sends LEARNING / SUCCESS / FAIL. FAIL is what Ads Manager calls
    // "Learning limited", and every reader here checks LEARNING_LIMITED, so it is
    // named once, here. Before this the limited state never reached any screen.
    learningStatus: normalizeLearningStatus(adset.learning_stage_info?.status),
    issuesInfo: adset.issues_info || [],
    hasIssues: adset.issues_info && adset.issues_info.length > 0,
    attributionSpec: adset.attribution_spec || null,
    frequencyControlSpecs: adset.frequency_control_specs || null,
    pacingType: adset.pacing_type || ["standard"],
    isDynamicCreative: adset.is_dynamic_creative || false,
    // Meta measures this ad set against a holdout group rather than a click/view window.
    isIncrementalAttribution: adset.is_incremental_attribution_enabled || false,
    campaignAttribution: adset.campaign_attribution || null,
    sourceAdSetId: adset.source_adset_id || null,
    dsaBeneficiary: adset.dsa_beneficiary || null,
    dsaPayor: adset.dsa_payor || null,
    recommendations: adset.recommendations || [],
    insights: insights
      ? {
          spend: Math.round(parseFloat(insights.spend || 0) * 100),
          reach: parseInt(insights.reach || 0, 10),
          impressions: parseInt(insights.impressions || 0, 10),
          frequency: parseFloat(insights.frequency || 0),
          clicks: parseInt(insights.clicks || 0, 10),
          uniqueClicks: parseInt(insights.unique_clicks || 0, 10),
          ctr: parseFloat(insights.ctr || 0),
          // Meta's OWN link CTR, not ours. `ctr` above counts every click
          // including reactions and expands; this is the one Ads Manager shows.
          linkCtr: insights.inline_link_click_ctr != null ? parseFloat(insights.inline_link_click_ctr) : null,
          linkClicks: parseInt(insights.inline_link_clicks || 0, 10),
          costPerLinkClick: insights.cost_per_inline_link_click != null
            ? Math.round(parseFloat(insights.cost_per_inline_link_click) * 100)
            : null,
          uniqueCtr: parseFloat(insights.unique_ctr || 0),
          cpc: Math.round(parseFloat(insights.cpc || 0) * 100),
          cpm: Math.round(parseFloat(insights.cpm || 0) * 100),
          cpp: Math.round(parseFloat(insights.cpp || 0) * 100),
          conversions: extractConversions(insights.actions, adset.campaign?.objective),
          costPerResult: calculateCostPerResult(insights, adset.campaign?.objective),
          qualityRanking: insights.quality_ranking || null,
          engagementRateRanking: insights.engagement_rate_ranking || null,
          conversionRateRanking: insights.conversion_rate_ranking || null,
          actions: insights.actions || [],
          purchaseRoas: insights.purchase_roas?.[0]?.value ? parseFloat(insights.purchase_roas[0].value) : 0,
        }
      : null,
  };
}
