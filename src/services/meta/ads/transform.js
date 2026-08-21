import { resultForRow } from "@/lib/ads/metrics/adResults";

/**
 * Meta Marketing API - Ad transform helpers (internal)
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
    ADSET_PAUSED: "Ad Set Paused",
    PENDING_REVIEW: "In Review",
    DISAPPROVED: "Rejected",
    PREAPPROVED: "Preapproved",
    PENDING_BILLING_INFO: "Billing Required",
  };
  return statusMap[effectiveStatus] || "Unknown";
}

function mapCTA(cta) {
  const ctaMap = {
    LEARN_MORE: "Learn More",
    SHOP_NOW: "Shop Now",
    SIGN_UP: "Sign Up",
    SUBSCRIBE: "Subscribe",
    CONTACT_US: "Contact Us",
    GET_OFFER: "Get Offer",
    BOOK_NOW: "Book Now",
    APPLY_NOW: "Apply Now",
    DOWNLOAD: "Download",
    WATCH_MORE: "Watch More",
    GET_QUOTE: "Get Quote",
    BUY_NOW: "Buy Now",
    ORDER_NOW: "Order Now",
    ADD_TO_CART: "Add to Cart",
    SEND_MESSAGE: "Send Message",
    WHATSAPP_MESSAGE: "WhatsApp",
    CALL_NOW: "Call Now",
    GET_DIRECTIONS: "Get Directions",
    OPEN_LINK: "Open Link",
    NO_BUTTON: "No Button",
  };
  return ctaMap[cta] || cta;
}

export function extractCreativeDetails(creative) {
  if (!creative) return null;
  const details = {
    id: creative.id,
    name: creative.name || null,
    title: creative.title || null,
    body: creative.body || null,
    callToAction: creative.call_to_action_type || null,
    callToActionDisplay: mapCTA(creative.call_to_action_type),
    linkUrl: creative.link_url || null,
    imageUrl: creative.image_url || null,
    imageHash: creative.image_hash || null,
    thumbnailUrl: creative.thumbnail_url || null,
    videoId: creative.video_id || null,
    objectStorySpec: creative.object_story_spec || null,
    instagramActorId: creative.instagram_actor_id || null,
    instagramPermalinkUrl: creative.instagram_permalink_url || null,
    assetFeedSpec: creative.asset_feed_spec || null,
    status: creative.status || null,
  };
  if (creative.object_story_spec) {
    const spec = creative.object_story_spec;
    if (spec.link_data) {
      details.headline = spec.link_data.name || details.title;
      details.description = spec.link_data.description || null;
      details.body = spec.link_data.message || details.body;
      details.linkUrl = spec.link_data.link || details.linkUrl;
      details.imageUrl = spec.link_data.picture || details.imageUrl;
      details.callToAction = spec.link_data.call_to_action?.type || details.callToAction;
      details.callToActionDisplay = mapCTA(details.callToAction);
    }
    if (spec.video_data) {
      details.videoId = spec.video_data.video_id || details.videoId;
      details.body = spec.video_data.message || details.body;
      details.headline = spec.video_data.title || details.headline;
      details.description = spec.video_data.description || details.description;
      details.thumbnailUrl = spec.video_data.image_url || details.thumbnailUrl;
      details.callToAction = spec.video_data.call_to_action?.type || details.callToAction;
      // Video ads stash the destination on the CTA, not in link_data — read it so the
      // landing-page audit can resolve a video ad's page too.
      details.linkUrl = spec.video_data.call_to_action?.value?.link || details.linkUrl;
      details.callToActionDisplay = mapCTA(details.callToAction);
    }
    if (spec.photo_data) {
      details.imageUrl = spec.photo_data.image_url || details.imageUrl;
      details.body = spec.photo_data.caption || details.body;
    }
  }
  // Advantage+ / flexible creatives keep their copy and images in asset_feed_spec
  // (arrays of variants), not object_story_spec. Without this, these ads come back
  // with a 64x64 thumbnail and null headline/body — pull the first variant of each.
  if (creative.asset_feed_spec) {
    const afs = creative.asset_feed_spec;
    if (afs.titles?.length) details.headline = details.headline || afs.titles[0]?.text || null;
    if (afs.bodies?.length) details.body = details.body || afs.bodies[0]?.text || null;
    if (afs.descriptions?.length) details.description = details.description || afs.descriptions[0]?.text || null;
    if (afs.images?.length) details.imageUrl = afs.images[0]?.url || details.imageUrl;
    if (afs.link_urls?.length) details.linkUrl = afs.link_urls[0]?.website_url || afs.link_urls[0]?.display_url || details.linkUrl;
    if (afs.call_to_action_types?.length) {
      details.callToAction = afs.call_to_action_types[0] || details.callToAction;
      details.callToActionDisplay = mapCTA(details.callToAction);
    }
  }
  // Normalize: headline always falls back to the creative title.
  details.headline = details.headline || details.title || null;
  return details;
}

/**
 * ⚠️ THIS FELL BACK TO link_click. An ad that converted nobody reported its
 * clicks as "Results", which on a leads campaign reads as leads. The objective
 * decides the tier now, and 0 is allowed to be the answer.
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

function interpretRanking(ranking) {
  if (!ranking) return null;
  const interpretations = {
    BELOW_AVERAGE_10: "Bottom 10% - Needs significant improvement",
    BELOW_AVERAGE_20: "Bottom 20% - Below average",
    BELOW_AVERAGE_35: "Bottom 35% - Below average",
    AVERAGE: "Average performance",
    ABOVE_AVERAGE: "Above average - Good performance",
    UNKNOWN: "Not enough data",
  };
  return interpretations[ranking] || ranking;
}

function extractQualityRankings(insights) {
  if (!insights) return null;
  return {
    quality: insights.quality_ranking || null,
    engagementRate: insights.engagement_rate_ranking || null,
    conversionRate: insights.conversion_rate_ranking || null,
    interpretation: {
      quality: interpretRanking(insights.quality_ranking),
      engagementRate: interpretRanking(insights.engagement_rate_ranking),
      conversionRate: interpretRanking(insights.conversion_rate_ranking),
    },
  };
}

export function transformAd(ad, insights = null, creativeDetails = null) {
  return {
    id: ad.id,
    accountId: ad.account_id,
    campaignId: ad.campaign_id,
    adsetId: ad.adset_id || ad.adset?.id,
    adsetName: ad.adset?.name || null,
    name: ad.name,
    status: mapStatus(ad.effective_status),
    configuredStatus: ad.configured_status,
    effectiveStatus: ad.effective_status,
    creative: creativeDetails || extractCreativeDetails(ad.creative),
    creativeId: ad.creative?.id || null,
    previewUrl: ad.preview_shareable_link || null,
    trackingSpecs: ad.tracking_specs || null,
    conversionSpecs: ad.conversion_specs || null,
    createdTime: ad.created_time || null,
    updatedTime: ad.updated_time || null,
    sourceAdId: ad.source_ad_id || null,
    issuesInfo: ad.issues_info || [],
    hasIssues: ad.issues_info && ad.issues_info.length > 0,
    adReviewFeedback: ad.ad_review_feedback || null,
    recommendations: ad.recommendations || [],
    qualityRankings: extractQualityRankings(insights),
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
          actions: insights.actions || [],
          conversions: extractConversions(insights.actions, ad.campaign?.objective),
          purchaseRoas: insights.purchase_roas?.[0]?.value ? parseFloat(insights.purchase_roas[0].value) : 0,
          costPerResult: calculateCostPerResult(insights, ad.campaign?.objective),
          videoViews: insights.video_play_actions ? parseInt(insights.video_play_actions[0]?.value || 0, 10) : 0,
          // ThruPlays (watched to 15s or completion) — the video "hold"/retention signal,
          // read against impressions. 3-sec hook views ride in the `actions` array.
          thruPlays: insights.video_thruplay_watched_actions ? parseInt(insights.video_thruplay_watched_actions[0]?.value || 0, 10) : 0,
          qualityRanking: insights.quality_ranking || null,
          engagementRateRanking: insights.engagement_rate_ranking || null,
          conversionRateRanking: insights.conversion_rate_ranking || null,
        }
      : null,
  };
}
