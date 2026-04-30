/**
 * Transform Meta insight data into DB-ready row objects.
 * insights.js already converts spend to cents, counts to int, percentages to float.
 */

import { extractActionValue, ACTION_TYPES } from "@/services/meta/insights";

/**
 * Transform a single insight row into a campaign_metrics_daily row.
 */
export function transformCoreRow(insight, userId, entityType) {
  // Granular action counts — kept separate so the benchmark aggregator can
  // compute CPL (LEADS objective) vs CPP (SALES objective) without re-parsing
  // the actions array. `conversions` stays as the unified result count for
  // backwards compat with existing CVR/CPA math.
  const purchases =
    extractActionValue(insight.actions, ACTION_TYPES.PURCHASE) +
    extractActionValue(insight.actions, ACTION_TYPES.OMNI_PURCHASE);
  const leads = extractActionValue(insight.actions, ACTION_TYPES.LEAD);
  const linkClicks = extractActionValue(insight.actions, ACTION_TYPES.LINK_CLICK);
  const lpv = extractActionValue(insight.actions, ACTION_TYPES.LANDING_PAGE_VIEW);
  const atc = extractActionValue(insight.actions, ACTION_TYPES.ADD_TO_CART);
  const ic = extractActionValue(insight.actions, ACTION_TYPES.INITIATE_CHECKOUT);

  return {
    user_id: userId,
    date: insight.dateStart,
    entity_type: entityType,
    entity_id: insight.adId || insight.adsetId || insight.campaignId,
    campaign_id: insight.campaignId || null,
    adset_id: insight.adsetId || null,
    spend_cents: insight.spend || 0,
    impressions: insight.impressions || 0,
    reach: insight.reach || 0,
    clicks: insight.clicks || 0,
    conversions: purchases + leads,
    conversion_value_cents: extractConversionValueCents(insight.actionValues),
    roas: extractRoas(insight.purchaseRoas),
    ctr: insight.ctr || 0,
    cpc_cents: insight.cpc || 0,
    cpm_cents: insight.cpm || 0,
    frequency: insight.frequency || 0,
    effective_status: null, // Filled from campaign/ad status, not insights
    quality_ranking: insight.qualityRanking,
    engagement_ranking: insight.engagementRateRanking,
    conversion_ranking: insight.conversionRateRanking,
    link_clicks: linkClicks,
    landing_page_views: lpv,
    add_to_carts: atc,
    initiate_checkouts: ic,
    purchases,
    leads,
  };
}

/**
 * Transform a breakdown insight row into a campaign_metrics_breakdowns row.
 */
export function transformBreakdownRow(insight, userId, entityType, breakdownType) {
  const breakdownValue = getBreakdownValue(insight, breakdownType);
  if (!breakdownValue) return null;
  return {
    user_id: userId,
    date: insight.dateStart,
    entity_type: entityType,
    entity_id: insight.adId || insight.adsetId || insight.campaignId,
    breakdown_type: breakdownType,
    breakdown_value: breakdownValue,
    placement_category: breakdownType === "placement" ? mapPlacementCategory(breakdownValue) : null,
    spend_cents: insight.spend || 0,
    impressions: insight.impressions || 0,
    clicks: insight.clicks || 0,
    conversions: extractActionValue(insight.actions, ACTION_TYPES.PURCHASE) +
      extractActionValue(insight.actions, ACTION_TYPES.LEAD),
    conversion_value_cents: extractConversionValueCents(insight.actionValues),
  };
}

/**
 * Transform an ad-level insight into a campaign_funnel_daily row.
 */
export function transformFunnelRow(insight, userId) {
  const impressions = insight.impressions || 0;
  const linkClicks = extractActionValue(insight.actions, ACTION_TYPES.LINK_CLICK);
  const lpv = extractActionValue(insight.actions, ACTION_TYPES.LANDING_PAGE_VIEW);
  const atc = extractActionValue(insight.actions, ACTION_TYPES.ADD_TO_CART);
  const ic = extractActionValue(insight.actions, ACTION_TYPES.INITIATE_CHECKOUT);
  const purchases = extractActionValue(insight.actions, ACTION_TYPES.PURCHASE);

  return {
    user_id: userId,
    date: insight.dateStart,
    ad_id: insight.adId,
    campaign_id: insight.campaignId || null,
    impressions,
    link_clicks: linkClicks,
    landing_page_views: lpv,
    add_to_carts: atc,
    initiate_checkouts: ic,
    purchases,
    conversion_rates: {
      click_rate: impressions > 0 ? linkClicks / impressions : 0,
      lpv_rate: linkClicks > 0 ? lpv / linkClicks : 0,
      atc_rate: lpv > 0 ? atc / lpv : 0,
      checkout_rate: atc > 0 ? ic / atc : 0,
      purchase_rate: ic > 0 ? purchases / ic : 0,
    },
  };
}

function extractConversionValueCents(actionValues) {
  if (!actionValues || !Array.isArray(actionValues)) return 0;
  const pv = actionValues.find((a) => a.action_type === "purchase" || a.action_type === "omni_purchase");
  return pv ? Math.round(parseFloat(pv.value) * 100) : 0;
}

function extractRoas(purchaseRoas) {
  if (!purchaseRoas || !Array.isArray(purchaseRoas) || purchaseRoas.length === 0) return 0;
  return parseFloat(purchaseRoas[0].value) || 0;
}

const PLACEMENT_CATEGORY_MAP = {
  facebook_feed: "feed",
  instagram_feed: "feed",
  facebook_marketplace: "feed",
  instagram_explore: "feed",
  instagram_explore_home: "feed",
  facebook_stories: "stories",
  instagram_stories: "stories",
  facebook_reels: "reels",
  instagram_reels: "reels",
  facebook_reels_overlay: "reels",
  facebook_video_feeds: "video",
  facebook_instream_video: "video",
  facebook_search_results: "search",
  instagram_search_results: "search",
  messenger_inbox: "messaging",
  messenger_stories: "messaging",
  audience_network_classic: "display",
  audience_network_rewarded_video: "display",
  instagram_shops: "shopping",
  facebook_shops: "shopping",
};

function mapPlacementCategory(breakdownValue) {
  if (!breakdownValue) return null;
  return PLACEMENT_CATEGORY_MAP[breakdownValue] || "other";
}

function getBreakdownValue(insight, breakdownType) {
  switch (breakdownType) {
    case "age": return insight.age;
    case "gender": return insight.gender;
    case "placement": return [insight.publisherPlatform, insight.platformPosition].filter(Boolean).join("_") || null;
    case "device": return insight.devicePlatform;
    case "geo": return insight.country || insight.region;
    default: return null;
  }
}
