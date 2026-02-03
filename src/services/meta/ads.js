/**
 * Meta Marketing API - Ad Operations
 * Handles fetching and transforming individual ad data from Meta
 *
 * Ads contain creatives, copy, CTAs, and ad-level performance.
 * API Reference: https://developers.facebook.com/docs/marketing-api/reference/adgroup/
 */

import { createMetaClient } from "@/services/integrations/meta";

// Comprehensive ad fields
const AD_FIELDS = [
  // Core identifiers
  "id",
  "account_id",
  "campaign_id",
  "adset_id",
  "adset{id,name}",
  "name",

  // Status
  "status",
  "configured_status",
  "effective_status",

  // Creative with inline expansion (gets thumbnail, copy, CTA in single request)
  "creative{id,name,title,body,image_url,thumbnail_url,call_to_action_type,object_story_spec}",

  // Preview
  "preview_shareable_link",

  // Tracking
  "tracking_specs",
  "conversion_specs",

  // Timestamps
  "created_time",
  "updated_time",

  // Source (for duplicated ads)
  "source_ad_id",

  // Issues
  "issues_info",

  // Recommendations
  "recommendations",

  // Ad review feedback
  "ad_review_feedback",
].join(",");

// Creative fields to fetch separately (more detailed)
const CREATIVE_FIELDS = [
  "id",
  "name",
  "title",
  "body",
  "call_to_action_type",
  "link_url",
  "image_url",
  "image_hash",
  "thumbnail_url",
  "video_id",
  "object_story_id",
  "object_story_spec",
  "asset_feed_spec",
  "effective_object_story_id",
  "instagram_actor_id",
  "instagram_permalink_url",
  "status",
].join(",");

// Ad insights fields
const AD_INSIGHTS_FIELDS = [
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
  "cost_per_action_type",

  // ROAS
  "purchase_roas",

  // Video metrics
  "video_play_actions",
  "video_p25_watched_actions",
  "video_p50_watched_actions",
  "video_p75_watched_actions",
  "video_p100_watched_actions",
  "video_avg_time_watched_actions",

  // Quality rankings (critical for optimization)
  "quality_ranking",
  "engagement_rate_ranking",
  "conversion_rate_ranking",
].join(",");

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
    ADSET_PAUSED: "Ad Set Paused",
    PENDING_REVIEW: "In Review",
    DISAPPROVED: "Rejected",
    PREAPPROVED: "Preapproved",
    PENDING_BILLING_INFO: "Billing Required",
  };
  return statusMap[effectiveStatus] || "Unknown";
}

/**
 * Map call_to_action_type to friendly display
 */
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

/**
 * Extract creative details from ad creative object
 */
function extractCreativeDetails(creative) {
  if (!creative) return null;

  const details = {
    id: creative.id,
    name: creative.name || null,

    // Primary text/copy
    title: creative.title || null,
    body: creative.body || null,

    // CTA
    callToAction: creative.call_to_action_type || null,
    callToActionDisplay: mapCTA(creative.call_to_action_type),

    // Link
    linkUrl: creative.link_url || null,

    // Images
    imageUrl: creative.image_url || null,
    imageHash: creative.image_hash || null,
    thumbnailUrl: creative.thumbnail_url || null,

    // Video
    videoId: creative.video_id || null,

    // Story spec (contains the actual creative content)
    objectStorySpec: creative.object_story_spec || null,

    // Instagram
    instagramActorId: creative.instagram_actor_id || null,
    instagramPermalinkUrl: creative.instagram_permalink_url || null,

    // Asset feed (for dynamic creative)
    assetFeedSpec: creative.asset_feed_spec || null,

    // Status
    status: creative.status || null,
  };

  // Extract from object_story_spec if available
  if (creative.object_story_spec) {
    const spec = creative.object_story_spec;

    // Link data
    if (spec.link_data) {
      details.headline = spec.link_data.name || details.title;
      details.description = spec.link_data.description || null;
      details.body = spec.link_data.message || details.body;
      details.linkUrl = spec.link_data.link || details.linkUrl;
      details.imageUrl = spec.link_data.picture || details.imageUrl;
      details.callToAction = spec.link_data.call_to_action?.type || details.callToAction;
      details.callToActionDisplay = mapCTA(details.callToAction);
    }

    // Video data
    if (spec.video_data) {
      details.videoId = spec.video_data.video_id || details.videoId;
      details.body = spec.video_data.message || details.body;
      details.headline = spec.video_data.title || details.headline;
      details.description = spec.video_data.description || details.description;
      details.thumbnailUrl = spec.video_data.image_url || details.thumbnailUrl;
      details.callToAction = spec.video_data.call_to_action?.type || details.callToAction;
      details.callToActionDisplay = mapCTA(details.callToAction);
    }

    // Photo data
    if (spec.photo_data) {
      details.imageUrl = spec.photo_data.image_url || details.imageUrl;
      details.body = spec.photo_data.caption || details.body;
    }
  }

  return details;
}

/**
 * Extract quality rankings for AI analysis
 */
function extractQualityRankings(insights) {
  if (!insights) return null;

  return {
    quality: insights.quality_ranking || null,
    engagementRate: insights.engagement_rate_ranking || null,
    conversionRate: insights.conversion_rate_ranking || null,

    // Interpretation helper
    interpretation: {
      quality: interpretRanking(insights.quality_ranking),
      engagementRate: interpretRanking(insights.engagement_rate_ranking),
      conversionRate: interpretRanking(insights.conversion_rate_ranking),
    },
  };
}

/**
 * Calculate cost per result from actions
 */
function calculateCostPerResult(insights) {
  if (!insights) return 0;
  const spend = parseFloat(insights.spend || 0);
  const conversions = extractConversions(insights.actions);
  if (conversions === 0) return 0;
  return Math.round((spend / conversions) * 100);
}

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
  // Fallback to link_click or landing_page_view
  const click = actions.find((a) => a.action_type === "link_click");
  return click ? parseInt(click.value, 10) : 0;
}

/**
 * Interpret Meta's ranking values
 */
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

/**
 * Transform Meta ad + insights to UI data shape
 */
function transformAd(ad, insights = null, creativeDetails = null) {
  return {
    // Core identifiers
    id: ad.id,
    accountId: ad.account_id,
    campaignId: ad.campaign_id,
    adsetId: ad.adset_id || ad.adset?.id,
    adsetName: ad.adset?.name || null,
    name: ad.name,

    // Status
    status: mapStatus(ad.effective_status),
    configuredStatus: ad.configured_status,
    effectiveStatus: ad.effective_status,

    // Creative (the actual ad content)
    creative: creativeDetails || extractCreativeDetails(ad.creative),
    creativeId: ad.creative?.id || null,

    // Preview
    previewUrl: ad.preview_shareable_link || null,

    // Tracking
    trackingSpecs: ad.tracking_specs || null,
    conversionSpecs: ad.conversion_specs || null,

    // Timestamps
    createdTime: ad.created_time || null,
    updatedTime: ad.updated_time || null,

    // Source (for duplicated)
    sourceAdId: ad.source_ad_id || null,

    // Issues
    issuesInfo: ad.issues_info || [],
    hasIssues: ad.issues_info && ad.issues_info.length > 0,

    // Review feedback (for rejected ads)
    adReviewFeedback: ad.ad_review_feedback || null,

    // Recommendations
    recommendations: ad.recommendations || [],

    // Quality rankings (critical for AI optimization)
    qualityRankings: extractQualityRankings(insights),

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
          actions: insights.actions || [],
          conversions: extractConversions(insights.actions),
          purchaseRoas: insights.purchase_roas?.[0]?.value
            ? parseFloat(insights.purchase_roas[0].value)
            : 0,
          costPerResult: calculateCostPerResult(insights),
          videoViews: insights.video_play_actions
            ? parseInt(insights.video_play_actions[0]?.value || 0, 10)
            : 0,
          // Quality rankings for UI badges
          qualityRanking: insights.quality_ranking || null,
          engagementRateRanking: insights.engagement_rate_ranking || null,
          conversionRateRanking: insights.conversion_rate_ranking || null,
        }
      : null,
  };
}

/**
 * Fetch all ads for an ad set
 */
export async function getAds(accessToken, adsetId, options = {}) {
  const client = createMetaClient(accessToken);

  const params = { fields: AD_FIELDS };

  if (options.status) {
    params.effective_status = JSON.stringify(options.status);
  }

  const response = await client.request(`/${adsetId}/ads`, { params });
  const ads = response.data || [];

  // Optionally fetch insights
  if (options.includeInsights !== false) {
    const adsWithInsights = await Promise.all(
      ads.map(async (ad) => {
        try {
          const insights = await getAdInsights(accessToken, ad.id, options.datePreset);
          return transformAd(ad, insights);
        } catch (err) {
          console.warn(`[Meta] Failed to fetch insights for ad ${ad.id}:`, err.message);
          return transformAd(ad, null);
        }
      })
    );
    return adsWithInsights;
  }

  return ads.map((ad) => transformAd(ad, null));
}

/**
 * Fetch ads for a campaign
 */
export async function getAdsByCampaign(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);

  const params = { fields: AD_FIELDS };

  if (options.status) {
    params.effective_status = JSON.stringify(options.status);
  }

  const response = await client.request(`/${campaignId}/ads`, { params });
  const ads = response.data || [];

  // Optionally fetch insights
  if (options.includeInsights !== false) {
    const adsWithInsights = await Promise.all(
      ads.map(async (ad) => {
        try {
          const insights = await getAdInsights(accessToken, ad.id, options.datePreset);
          return transformAd(ad, insights);
        } catch (err) {
          console.warn(`[Meta] Failed to fetch insights for ad ${ad.id}:`, err.message);
          return transformAd(ad, null);
        }
      })
    );
    return adsWithInsights;
  }

  return ads.map((ad) => transformAd(ad, null));
}

/**
 * Fetch ads for an ad account
 */
export async function getAdsByAccount(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);

  const params = { fields: AD_FIELDS };

  if (options.status) {
    params.effective_status = JSON.stringify(options.status);
  }

  const response = await client.request(`/${adAccountId}/ads`, { params });
  return (response.data || []).map((ad) => transformAd(ad, null));
}

/**
 * Fetch a single ad by ID
 */
export async function getAd(accessToken, adId) {
  const client = createMetaClient(accessToken);

  const ad = await client.request(`/${adId}`, {
    params: { fields: AD_FIELDS },
  });

  const insights = await getAdInsights(accessToken, adId);

  // Fetch detailed creative if available
  let creativeDetails = null;
  if (ad.creative?.id) {
    creativeDetails = await getCreative(accessToken, ad.creative.id);
  }

  return transformAd(ad, insights, creativeDetails);
}

/**
 * Fetch insights for an ad
 */
export async function getAdInsights(accessToken, adId, datePreset = "maximum") {
  const client = createMetaClient(accessToken);

  try {
    const response = await client.request(`/${adId}/insights`, {
      params: {
        fields: AD_INSIGHTS_FIELDS,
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
 * Fetch creative details
 */
export async function getCreative(accessToken, creativeId) {
  const client = createMetaClient(accessToken);

  try {
    const creative = await client.request(`/${creativeId}`, {
      params: { fields: CREATIVE_FIELDS },
    });

    return extractCreativeDetails(creative);
  } catch (err) {
    console.warn(`[Meta] Failed to fetch creative ${creativeId}:`, err.message);
    return null;
  }
}

/**
 * Get ad previews for multiple formats
 * Returns preview URLs for different placements
 */
export async function getAdPreviews(accessToken, creativeId, formats = ["DESKTOP_FEED_STANDARD", "MOBILE_FEED_STANDARD", "INSTAGRAM_STANDARD"]) {
  const client = createMetaClient(accessToken);

  try {
    const previews = await Promise.all(
      formats.map(async (format) => {
        try {
          const response = await client.request(`/${creativeId}/previews`, {
            params: { ad_format: format },
          });
          return {
            format,
            body: response.data?.[0]?.body || null,
          };
        } catch {
          return { format, body: null };
        }
      })
    );

    return previews.filter((p) => p.body !== null);
  } catch (err) {
    console.warn(`[Meta] Failed to fetch previews for creative ${creativeId}:`, err.message);
    return [];
  }
}
