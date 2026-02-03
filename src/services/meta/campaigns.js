/**
 * Meta Marketing API - Campaign Operations
 * Handles fetching and transforming campaign data from Meta
 *
 * API Reference: https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-group/
 * Insights Reference: https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-group/insights/
 */

import { createMetaClient } from "@/services/integrations/meta";

// Fields to fetch for campaigns (comprehensive set for ads management)
const CAMPAIGN_FIELDS = [
  // Core identifiers
  "id",
  "account_id",
  "name",

  // Objective & configuration
  "objective",
  "buying_type",
  "bid_strategy",
  "special_ad_categories",

  // Status fields
  "status",
  "configured_status",
  "effective_status",

  // Budget & spend
  "daily_budget",
  "lifetime_budget",
  "budget_remaining",
  "spend_cap",

  // Scheduling
  "start_time",
  "stop_time",
  "created_time",
  "updated_time",

  // Promoted object (what the campaign is promoting)
  "promoted_object",

  // Delivery issues (important for troubleshooting)
  "issues_info",

  // iOS 14+ attribution
  "is_skadnetwork_attribution",

  // Pacing
  "pacing_type",

  // Additional useful fields
  "can_use_spend_cap",
  "source_campaign_id",
].join(",");

// Fields to fetch for campaign insights (comprehensive performance metrics)
const INSIGHTS_FIELDS = [
  // Core spend & reach metrics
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
  "inline_link_click_ctr",
  "outbound_clicks",

  // Cost metrics
  "cpc",
  "cpm",
  "cpp",
  "cost_per_inline_link_click",
  "cost_per_unique_click",
  "cost_per_outbound_click",

  // Actions & conversions
  "actions",
  "action_values",
  "conversions",
  "conversion_values",
  "cost_per_action_type",
  "cost_per_conversion",

  // ROAS metrics
  "purchase_roas",
  "website_purchase_roas",
  "mobile_app_purchase_roas",

  // Video metrics
  "video_play_actions",
  "video_30_sec_watched_actions",
  "video_p25_watched_actions",
  "video_p50_watched_actions",
  "video_p75_watched_actions",
  "video_p100_watched_actions",
  "video_avg_time_watched_actions",
  "cost_per_thruplay",

  // Social
  "social_spend",

  // Quality metrics
  "quality_ranking",
  "engagement_rate_ranking",
  "conversion_rate_ranking",
].join(",");

/**
 * Map Meta effective_status to simplified UI status
 */
function mapStatus(effectiveStatus) {
  const statusMap = {
    ACTIVE: "Active",
    PAUSED: "Paused",
    DELETED: "Deleted",
    ARCHIVED: "Archived",
    IN_PROCESS: "Draft",
    WITH_ISSUES: "Active",
    PENDING_REVIEW: "Draft",
    DISAPPROVED: "Paused",
    PREAPPROVED: "Draft",
    PENDING_BILLING_INFO: "Draft",
    CAMPAIGN_PAUSED: "Paused",
    ADSET_PAUSED: "Paused",
  };
  return statusMap[effectiveStatus] || "Draft";
}

/**
 * Map Meta objective to friendly display name
 */
function mapObjective(objective) {
  const objectiveMap = {
    OUTCOME_AWARENESS: "Awareness",
    OUTCOME_ENGAGEMENT: "Engagement",
    OUTCOME_LEADS: "Lead Generation",
    OUTCOME_SALES: "Conversions",
    OUTCOME_TRAFFIC: "Traffic",
    OUTCOME_APP_PROMOTION: "App Promotion",
    // Legacy objectives
    BRAND_AWARENESS: "Awareness",
    REACH: "Awareness",
    LINK_CLICKS: "Traffic",
    POST_ENGAGEMENT: "Engagement",
    PAGE_LIKES: "Engagement",
    LEAD_GENERATION: "Lead Generation",
    CONVERSIONS: "Conversions",
    PRODUCT_CATALOG_SALES: "Conversions",
    STORE_VISITS: "Traffic",
  };
  return objectiveMap[objective] || objective;
}

/**
 * Extract conversions count from actions array
 * Prioritizes purchase actions, falls back to leads, then link clicks
 */
function extractConversions(actions) {
  if (!actions || !Array.isArray(actions)) return 0;
  
  // Priority order: purchases > leads > link clicks
  const priorityTypes = [
    ["purchase", "omni_purchase"],
    ["lead", "complete_registration"],
    ["link_click", "landing_page_view"],
  ];
  
  for (const types of priorityTypes) {
    const count = actions
      .filter((a) => types.some((t) => a.action_type === t || a.action_type?.includes(t)))
      .reduce((sum, a) => sum + parseInt(a.value || 0, 10), 0);
    if (count > 0) return count;
  }
  
  return 0;
}

/**
 * Extract cost per result from cost_per_action_type
 */
function extractCostPerResult(costPerActionType) {
  if (!costPerActionType || !Array.isArray(costPerActionType)) return 0;
  
  // Prioritize purchase, then lead, then any action
  const priority = ["purchase", "lead", "complete_registration"];
  for (const type of priority) {
    const action = costPerActionType.find((a) => a.action_type?.includes(type));
    if (action) return Math.round(parseFloat(action.value || 0) * 100);
  }
  
  // Fallback to first action if any
  if (costPerActionType.length > 0) {
    return Math.round(parseFloat(costPerActionType[0].value || 0) * 100);
  }
  return 0;
}

/**
 * Extract ROAS value from purchase_roas array
 * Meta returns this in different formats, so we try multiple approaches
 */
function extractRoas(purchaseRoas) {
  if (!purchaseRoas || !Array.isArray(purchaseRoas) || purchaseRoas.length === 0) return 0;
  
  // Try to find specific action types first
  const roasEntry = purchaseRoas.find(
    (r) => r.action_type === "omni_purchase" || r.action_type === "purchase"
  );
  if (roasEntry?.value) return parseFloat(roasEntry.value);
  
  // Fallback: just take the first entry's value (common format)
  if (purchaseRoas[0]?.value) return parseFloat(purchaseRoas[0].value);
  
  return 0;
}

/**
 * Extract video views from video actions
 */
function extractVideoViews(videoPlayActions) {
  if (!videoPlayActions || !Array.isArray(videoPlayActions)) return 0;
  return videoPlayActions.reduce((sum, v) => sum + parseInt(v.value || 0, 10), 0);
}

/**
 * Transform Meta campaign + insights to UI data shape
 */
function transformCampaign(campaign, insights = null) {
  return {
    // Core identifiers
    id: campaign.id,
    accountId: campaign.account_id,
    name: campaign.name,

    // Objective & configuration
    objective: mapObjective(campaign.objective),
    objectiveRaw: campaign.objective, // Keep raw value for API calls
    buyingType: campaign.buying_type || "AUCTION",
    bidStrategy: campaign.bid_strategy || null,
    specialAdCategories: campaign.special_ad_categories || [],

    // Status
    status: mapStatus(campaign.effective_status),
    configuredStatus: campaign.configured_status,
    effectiveStatus: campaign.effective_status,

    // Budget & spend (values in cents for consistency)
    dailyBudget: campaign.daily_budget ? parseInt(campaign.daily_budget, 10) : null,
    lifetimeBudget: campaign.lifetime_budget ? parseInt(campaign.lifetime_budget, 10) : null,
    budgetRemaining: campaign.budget_remaining ? parseInt(campaign.budget_remaining, 10) : null,
    spendCap: campaign.spend_cap ? parseInt(campaign.spend_cap, 10) : null,
    canUseSpendCap: campaign.can_use_spend_cap || false,

    // Scheduling
    startTime: campaign.start_time || null,
    endTime: campaign.stop_time || null,
    createdTime: campaign.created_time || null,
    updatedTime: campaign.updated_time || null,

    // Promoted object
    promotedObject: campaign.promoted_object || null,

    // Delivery issues (critical for troubleshooting)
    issuesInfo: campaign.issues_info || [],
    hasIssues: campaign.issues_info && campaign.issues_info.length > 0,

    // iOS 14+ attribution
    isSkadnetworkAttribution: campaign.is_skadnetwork_attribution || false,

    // Pacing
    pacingType: campaign.pacing_type || ["standard"],

    // Source (for duplicated campaigns)
    sourceCampaignId: campaign.source_campaign_id || null,

    // Images require fetching ad creatives - added in future iteration
    images: [],

    // Performance insights
    insights: {
      // Spend & reach
      spend: insights ? Math.round(parseFloat(insights.spend || 0) * 100) : 0,
      reach: insights ? parseInt(insights.reach || 0, 10) : 0,
      impressions: insights ? parseInt(insights.impressions || 0, 10) : 0,
      frequency: insights ? parseFloat(insights.frequency || 0) : 0,

      // Click metrics
      clicks: insights ? parseInt(insights.clicks || 0, 10) : 0,
      uniqueClicks: insights ? parseInt(insights.unique_clicks || 0, 10) : 0,
      ctr: insights ? parseFloat(insights.ctr || 0) : 0,
      uniqueCtr: insights ? parseFloat(insights.unique_ctr || 0) : 0,
      inlineLinkClicks: insights ? parseInt(insights.inline_link_clicks || 0, 10) : 0,
      outboundClicks: insights?.outbound_clicks?.[0]?.value
        ? parseInt(insights.outbound_clicks[0].value, 10)
        : 0,

      // Cost metrics (in cents)
      cpc: insights ? Math.round(parseFloat(insights.cpc || 0) * 100) : 0,
      cpm: insights ? Math.round(parseFloat(insights.cpm || 0) * 100) : 0,
      cpp: insights ? Math.round(parseFloat(insights.cpp || 0) * 100) : 0,
      costPerUniqueClick: insights
        ? Math.round(parseFloat(insights.cost_per_unique_click || 0) * 100)
        : 0,

      // Actions & conversions
      conversions: insights ? extractConversions(insights.actions) : 0,
      conversionValue: insights?.conversion_values
        ? Math.round(
            insights.conversion_values.reduce((sum, v) => sum + parseFloat(v.value || 0), 0) * 100
          )
        : 0,
      costPerResult: insights ? extractCostPerResult(insights.cost_per_action_type) : 0,

      // ROAS
      purchaseRoas: insights ? extractRoas(insights.purchase_roas) : 0,
      websitePurchaseRoas: insights ? extractRoas(insights.website_purchase_roas) : 0,
      mobileAppPurchaseRoas: insights ? extractRoas(insights.mobile_app_purchase_roas) : 0,

      // Video metrics
      videoViews: insights ? extractVideoViews(insights.video_play_actions) : 0,
      video25Watched: insights ? extractVideoViews(insights.video_p25_watched_actions) : 0,
      video50Watched: insights ? extractVideoViews(insights.video_p50_watched_actions) : 0,
      video75Watched: insights ? extractVideoViews(insights.video_p75_watched_actions) : 0,
      video100Watched: insights ? extractVideoViews(insights.video_p100_watched_actions) : 0,

      // Quality rankings (for ad quality insights)
      qualityRanking: insights?.quality_ranking || null,
      engagementRateRanking: insights?.engagement_rate_ranking || null,
      conversionRateRanking: insights?.conversion_rate_ranking || null,

      // Raw actions for detailed breakdowns
      actions: insights?.actions || [],
      actionValues: insights?.action_values || [],
    },
  };
}

/**
 * Fetch all campaigns for an ad account
 * @param {string} accessToken - Meta access token
 * @param {string} adAccountId - Ad account ID (e.g., "act_123456")
 * @param {Object} options - Optional filters
 * @param {Array} options.status - Filter by effective status
 * @param {string} options.datePreset - Date preset for insights (e.g., "last_30d")
 * @param {Object} options.timeRange - Custom date range { since: "YYYY-MM-DD", until: "YYYY-MM-DD" }
 * @returns {Promise<Array>} - Transformed campaigns array
 */
export async function getCampaigns(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);
  
  // Build params
  const params = { fields: CAMPAIGN_FIELDS };
  
  // Filter by status if provided
  if (options.status) {
    params.effective_status = JSON.stringify(options.status);
  }
  
  // Fetch campaigns
  const response = await client.request(`/${adAccountId}/campaigns`, { params });
  const campaigns = response.data || [];
  
  // Build insights options
  const insightsOptions = {};
  if (options.timeRange) {
    insightsOptions.timeRange = options.timeRange;
  } else if (options.datePreset) {
    insightsOptions.datePreset = options.datePreset;
  }
  
  // Fetch insights for all campaigns in parallel
  const campaignsWithInsights = await Promise.all(
    campaigns.map(async (campaign) => {
      try {
        const insights = await getCampaignInsights(accessToken, campaign.id, insightsOptions);
        return transformCampaign(campaign, insights);
      } catch (err) {
        // If insights fail, return campaign without insights
        console.warn(`[Meta] Failed to fetch insights for campaign ${campaign.id}:`, err.message);
        return transformCampaign(campaign, null);
      }
    })
  );
  
  return campaignsWithInsights;
}

/**
 * Fetch insights for a single campaign
 * @param {string} accessToken - Meta access token
 * @param {string} campaignId - Campaign ID
 * @param {Object} options - Date range options
 * @param {string} options.datePreset - Date range preset (default: "maximum" - up to 37 months)
 * @param {Object} options.timeRange - Custom range { since: "YYYY-MM-DD", until: "YYYY-MM-DD" }
 * @returns {Promise<Object|null>} - Insights object or null
 */
export async function getCampaignInsights(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  
  try {
    const params = { fields: INSIGHTS_FIELDS };
    
    // Use custom time range if provided, otherwise use date preset
    if (options.timeRange) {
      params.time_range = JSON.stringify({
        since: options.timeRange.since,
        until: options.timeRange.until,
      });
    } else {
      params.date_preset = options.datePreset || "maximum";
    }
    
    const response = await client.request(`/${campaignId}/insights`, { params });
    
    // Insights returns an array, take first item
    return response.data?.[0] || null;
  } catch (err) {
    // Insights may not exist for draft campaigns (error code 100)
    if (err.code === 100) return null;
    throw err;
  }
}

/**
 * Fetch a single campaign by ID
 * @param {string} accessToken - Meta access token
 * @param {string} campaignId - Campaign ID
 * @param {Object} options - Query options
 * @param {string} options.datePreset - Date preset for insights
 * @returns {Promise<Object>} - Transformed campaign object
 */
export async function getCampaign(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  
  const campaign = await client.request(`/${campaignId}`, {
    params: { fields: CAMPAIGN_FIELDS },
  });
  
  const insights = await getCampaignInsights(accessToken, campaignId, {
    datePreset: options.datePreset,
  });
  
  return transformCampaign(campaign, insights);
}

/**
 * Fetch ad account spending status
 * @param {string} accessToken - Meta access token
 * @param {string} adAccountId - Ad account ID (with act_ prefix)
 * @returns {Promise<Object>} - Account spending status
 */
export async function getAdAccountSpendingStatus(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  
  const account = await client.request(`/${adAccountId}`, {
    params: {
      fields: [
        "id",
        "name",
        "account_status",
        "spend_cap",
        "amount_spent",
        "balance",
        "currency",
        "disable_reason",
        "funding_source_details",
      ].join(","),
    },
  });
  
  // Parse spending values (Meta returns strings in cents)
  const spendCap = account.spend_cap ? parseInt(account.spend_cap, 10) : null;
  const amountSpent = account.amount_spent ? parseInt(account.amount_spent, 10) : 0;
  
  // Determine if account has hit spending limit
  const isSpendLimitReached = spendCap !== null && amountSpent >= spendCap;
  
  // Account status meanings:
  // 1 = ACTIVE, 2 = DISABLED, 3 = UNSETTLED, 7 = PENDING_RISK_REVIEW
  // 8 = PENDING_SETTLEMENT, 9 = IN_GRACE_PERIOD, 100 = PENDING_CLOSURE, 101 = CLOSED
  const accountStatusMap = {
    1: "active",
    2: "disabled",
    3: "unsettled",
    7: "pending_risk_review",
    8: "pending_settlement",
    9: "in_grace_period",
    100: "pending_closure",
    101: "closed",
  };
  
  return {
    id: account.id,
    name: account.name,
    accountStatus: accountStatusMap[account.account_status] || "unknown",
    accountStatusCode: account.account_status,
    currency: account.currency,
    spendCap: spendCap,
    amountSpent: amountSpent,
    balance: account.balance ? parseInt(account.balance, 10) : 0,
    isSpendLimitReached,
    disableReason: account.disable_reason || null,
    // Delivery status summary
    canDeliver: account.account_status === 1 && !isSpendLimitReached,
    deliveryIssue: isSpendLimitReached
      ? "Account spend limit reached"
      : account.account_status !== 1
        ? `Account ${accountStatusMap[account.account_status] || "issue"}`
        : null,
  };
}
