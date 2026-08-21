/**
 * Meta Marketing API - Campaign transform helpers (internal)
 * Maps API responses to UI-safe shape. No tokens or secrets in output.
 */

import { resultForRow } from "@/lib/ads/metrics/adResults";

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

// Meta's own Ads Manager wording, so the label here reads identically to what
// the user sees in Meta. Legacy pre-ODAX enums fold into the same six names.
function mapObjective(objective) {
  const objectiveMap = {
    OUTCOME_AWARENESS: "Awareness",
    OUTCOME_ENGAGEMENT: "Engagement",
    OUTCOME_LEADS: "Leads",
    OUTCOME_SALES: "Sales",
    OUTCOME_TRAFFIC: "Traffic",
    OUTCOME_APP_PROMOTION: "App promotion",
    BRAND_AWARENESS: "Awareness",
    REACH: "Awareness",
    LINK_CLICKS: "Traffic",
    POST_ENGAGEMENT: "Engagement",
    PAGE_LIKES: "Engagement",
    LEAD_GENERATION: "Leads",
    CONVERSIONS: "Sales",
    PRODUCT_CATALOG_SALES: "Sales",
    STORE_VISITS: "Traffic",
  };
  return objectiveMap[objective] || objective;
}

/**
 * Cost per result, anchored to the SAME action type the result count came from.
 *
 * ⚠️ THIS USED TO FALL BACK TO costPerActionType[0]. That is whichever metric
 * Meta happened to list first — post_engagement, say — rendered under a
 * "Cost / lead" label. When the result count is 0 there is no cost per result;
 * say so with 0 rather than borrowing an unrelated number.
 */
function extractCostPerResult(costPerActionType, actionType, spendCents, count) {
  if (actionType && Array.isArray(costPerActionType)) {
    const hit = costPerActionType.find((a) => a.action_type === actionType);
    if (hit?.value != null) return Math.round(parseFloat(hit.value) * 100);
  }
  if (count > 0 && spendCents > 0) return Math.round(spendCents / count);
  return 0;
}

function extractRoas(purchaseRoas) {
  if (!purchaseRoas || !Array.isArray(purchaseRoas) || purchaseRoas.length === 0) return 0;
  const roasEntry = purchaseRoas.find(
    (r) => r.action_type === "omni_purchase" || r.action_type === "purchase"
  );
  if (roasEntry?.value) return parseFloat(roasEntry.value);
  if (purchaseRoas[0]?.value) return parseFloat(purchaseRoas[0].value);
  return 0;
}

function extractVideoViews(videoPlayActions) {
  if (!videoPlayActions || !Array.isArray(videoPlayActions)) return 0;
  return videoPlayActions.reduce((sum, v) => sum + parseInt(v.value || 0, 10), 0);
}

export function transformCampaign(campaign, insights = null, extras = {}) {
  // Resolved once so the count and its cost anchor to the same action type.
  // campaign.objective is Meta's raw value (OUTCOME_LEADS…), which is what
  // objectiveFamily classifies.
  const result = resultForRow(insights?.actions, campaign.objective);
  return {
    id: campaign.id,
    accountId: campaign.account_id,
    name: campaign.name,
    objective: mapObjective(campaign.objective),
    objectiveRaw: campaign.objective,
    buyingType: campaign.buying_type || "AUCTION",
    bidStrategy: campaign.bid_strategy || null,
    specialAdCategories: campaign.special_ad_categories || [],
    status: mapStatus(campaign.effective_status),
    configuredStatus: campaign.configured_status,
    effectiveStatus: campaign.effective_status,
    dailyBudget: campaign.daily_budget ? parseInt(campaign.daily_budget, 10) : null,
    lifetimeBudget: campaign.lifetime_budget ? parseInt(campaign.lifetime_budget, 10) : null,
    budgetRemaining: campaign.budget_remaining ? parseInt(campaign.budget_remaining, 10) : null,
    spendCap: campaign.spend_cap ? parseInt(campaign.spend_cap, 10) : null,
    canUseSpendCap: campaign.can_use_spend_cap || false,
    startTime: campaign.start_time || null,
    endTime: campaign.stop_time || null,
    createdTime: campaign.created_time || null,
    updatedTime: campaign.updated_time || null,
    isSpending: extras.isSpending || false,
    spendStatusUnknown: extras.spendStatusUnknown || false,
    promotedObject: campaign.promoted_object || null,
    issuesInfo: campaign.issues_info || [],
    hasIssues: campaign.issues_info && campaign.issues_info.length > 0,
    isSkadnetworkAttribution: campaign.is_skadnetwork_attribution || false,
    pacingType: campaign.pacing_type || ["standard"],
    sourceCampaignId: campaign.source_campaign_id || null,
    images: [],
    insights: {
      spend: insights ? Math.round(parseFloat(insights.spend || 0) * 100) : 0,
      reach: insights ? parseInt(insights.reach || 0, 10) : 0,
      impressions: insights ? parseInt(insights.impressions || 0, 10) : 0,
      frequency: insights ? parseFloat(insights.frequency || 0) : 0,
      clicks: insights ? parseInt(insights.clicks || 0, 10) : 0,
      uniqueClicks: insights ? parseInt(insights.unique_clicks || 0, 10) : 0,
      ctr: insights ? parseFloat(insights.ctr || 0) : 0,
      // Meta's OWN link CTR, not ours. `ctr` above counts every click including
      // reactions and expands; this is the one Ads Manager shows.
      linkCtr: insights?.inline_link_click_ctr != null ? parseFloat(insights.inline_link_click_ctr) : null,
      costPerLinkClick: insights?.cost_per_inline_link_click != null
        ? Math.round(parseFloat(insights.cost_per_inline_link_click) * 100)
        : null,
      uniqueCtr: insights ? parseFloat(insights.unique_ctr || 0) : 0,
      inlineLinkClicks: insights ? parseInt(insights.inline_link_clicks || 0, 10) : 0,
      // Alias so every surface reads the same key regardless of level.
      linkClicks: insights ? parseInt(insights.inline_link_clicks || 0, 10) : 0,
      outboundClicks: insights?.outbound_clicks?.[0]?.value
        ? parseInt(insights.outbound_clicks[0].value, 10)
        : 0,
      // v5 (Phase D): per master §18 — unique outbound clicks for v5 click stage.
      // Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked schema).
      uniqueOutboundClicks: insights?.unique_outbound_clicks?.[0]?.value
        ? parseInt(insights.unique_outbound_clicks[0].value, 10)
        : 0,
      cpc: insights ? Math.round(parseFloat(insights.cpc || 0) * 100) : 0,
      cpm: insights ? Math.round(parseFloat(insights.cpm || 0) * 100) : 0,
      cpp: insights ? Math.round(parseFloat(insights.cpp || 0) * 100) : 0,
      costPerUniqueClick: insights
        ? Math.round(parseFloat(insights.cost_per_unique_click || 0) * 100)
        : 0,
      // The objective decides what a result IS here, so the number and the
      // label on it can never disagree. See lib/ads/metrics/adResults.js.
      conversions: result.count,
      conversionValue: insights?.conversion_values
        ? Math.round(
            insights.conversion_values.reduce((sum, v) => sum + parseFloat(v.value || 0), 0) * 100
          )
        : 0,
      costPerResult: insights
        ? extractCostPerResult(
            insights.cost_per_action_type,
            result.actionType,
            Math.round(parseFloat(insights.spend || 0) * 100),
            result.count,
          )
        : 0,
      purchaseRoas: insights ? extractRoas(insights.purchase_roas) : 0,
      websitePurchaseRoas: insights ? extractRoas(insights.website_purchase_roas) : 0,
      mobileAppPurchaseRoas: insights ? extractRoas(insights.mobile_app_purchase_roas) : 0,
      videoViews: insights ? extractVideoViews(insights.video_play_actions) : 0,
      video25Watched: insights ? extractVideoViews(insights.video_p25_watched_actions) : 0,
      video50Watched: insights ? extractVideoViews(insights.video_p50_watched_actions) : 0,
      video75Watched: insights ? extractVideoViews(insights.video_p75_watched_actions) : 0,
      video100Watched: insights ? extractVideoViews(insights.video_p100_watched_actions) : 0,
      // v5 (Phase D): per master §18 — hook (3sec) + thruplay + p95 for v5 funnel taxonomy.
      // Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked schema).
      video3SecWatched: insights ? extractVideoViews(insights.video_3_sec_watched_actions) : 0,
      videoThruplayWatched: insights
        ? extractVideoViews(insights.video_thruplay_watched_actions)
        : 0,
      videoP95Watched: insights ? extractVideoViews(insights.video_p95_watched_actions) : 0,
      qualityRanking: insights?.quality_ranking || null,
      engagementRateRanking: insights?.engagement_rate_ranking || null,
      conversionRateRanking: insights?.conversion_rate_ranking || null,
      actions: insights?.actions || [],
      actionValues: insights?.action_values || [],
    },
  };
}
