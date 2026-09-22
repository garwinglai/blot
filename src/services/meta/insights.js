/**
 * Meta Marketing API - Advanced Insights Operations
 * Handles fetching insights with breakdowns for detailed analytics
 *
 * Breakdowns allow analyzing performance by demographics, placements, devices, etc.
 * API Reference: https://developers.facebook.com/docs/marketing-api/insights/
 * Breakdowns Reference: https://developers.facebook.com/docs/marketing-api/insights/breakdowns/
 */

import { createMetaClient } from "@/services/integrations/meta";

// Core metrics that are always useful
const CORE_METRICS = [
  "spend",
  "reach",
  "impressions",
  "frequency",
  "clicks",
  "unique_clicks",
  "ctr",
  "unique_ctr",
  "cpc",
  "cpm",
  "cpp",
];

// Action/conversion metrics
const ACTION_METRICS = [
  "actions",
  "action_values",
  "conversions",
  "conversion_values",
  "cost_per_action_type",
  "cost_per_conversion",
  "purchase_roas",
];

// Video metrics
const VIDEO_METRICS = [
  "video_play_actions",
  "video_p25_watched_actions",
  "video_p50_watched_actions",
  "video_p75_watched_actions",
  "video_p100_watched_actions",
  "video_avg_time_watched_actions",
  "cost_per_thruplay",
  // v5 (Phase D): per master §18 — thruplay used by v5 funnel taxonomy.
  // 3-sec views are sourced from the `actions` array (action_type=video_view),
  // NOT a top-level field — Meta rejects `video_3_sec_watched_actions` as
  // invalid (Meta API v22+). p95 is not exposed by Meta at all (only
  // p25/p50/p75/p100); the v5 column stays at 0 until v1.1+. Defensive
  // handling per master §24 Risk #8.
  "video_thruplay_watched_actions",
];

// Link/landing page metrics
const LINK_METRICS = [
  "inline_link_clicks",
  "inline_link_click_ctr",
  "outbound_clicks",
  "outbound_clicks_ctr",
  "cost_per_inline_link_click",
  "cost_per_outbound_click",
  // v5 (Phase D): per master §18 — unique outbound clicks for v5 funnel.
  "unique_outbound_clicks",
];

// Quality/ranking metrics
const QUALITY_METRICS = [
  "quality_ranking",
  "engagement_rate_ranking",
  "conversion_rate_ranking",
];

// All available metrics combined
const ALL_METRICS = [
  ...CORE_METRICS,
  ...ACTION_METRICS,
  ...VIDEO_METRICS,
  ...LINK_METRICS,
  ...QUALITY_METRICS,
].join(",");

// Available breakdown types
export const BREAKDOWN_TYPES = {
  // Demographics
  AGE: "age",
  GENDER: "gender",
  AGE_GENDER: ["age", "gender"],

  // Geographic
  COUNTRY: "country",
  REGION: "region",
  DMA: "dma", // Designated Market Area (US only)

  // Delivery
  PUBLISHER_PLATFORM: "publisher_platform",
  PLATFORM_POSITION: "platform_position",
  DEVICE_PLATFORM: "device_platform",
  IMPRESSION_DEVICE: "impression_device",

  // Time
  HOURLY: "hourly_stats_aggregated_by_advertiser_time_zone",

  // Product (for catalog ads)
  PRODUCT_ID: "product_id",
};

// Valid breakdown combinations
const VALID_COMBINATIONS = [
  ["age"],
  ["gender"],
  ["age", "gender"],
  ["country"],
  ["region"],
  ["publisher_platform"],
  ["publisher_platform", "platform_position"],
  ["publisher_platform", "platform_position", "device_platform"],
  ["device_platform"],
  ["impression_device"],
  ["product_id"],
];

// Date presets available
export const DATE_PRESETS = {
  TODAY: "today",
  YESTERDAY: "yesterday",
  LAST_3_DAYS: "last_3d",
  LAST_7_DAYS: "last_7d",
  LAST_14_DAYS: "last_14d",
  LAST_28_DAYS: "last_28d",
  LAST_30_DAYS: "last_30d",
  LAST_90_DAYS: "last_90d",
  THIS_WEEK_MON_TODAY: "this_week_mon_today",
  LAST_WEEK_MON_SUN: "last_week_mon_sun",
  THIS_MONTH: "this_month",
  LAST_MONTH: "last_month",
  THIS_QUARTER: "this_quarter",
  LAST_QUARTER: "last_quarter",
  THIS_YEAR: "this_year",
  LAST_YEAR: "last_year",
  MAXIMUM: "maximum", // Up to 37 months
};

// Backstop on insights pagination so a pathological response can't hang a cron
// inside Vercel's 300s budget. At the limit:1000 the sync passes, 20 pages is
// 20k daily rows — far past any real ad account, so hitting this means something
// is wrong, and we log rather than fail silently.
const MAX_INSIGHT_PAGES = 20;

/**
 * Get insights with optional breakdowns
 * @param {string} accessToken - Meta access token
 * @param {string} objectId - Campaign, AdSet, Ad, or Ad Account ID
 * @param {Object} options - Query options
 * @returns {Promise<Object>} Insights data with breakdowns
 */
/**
 * Attribution windows a caller may request explicitly, as `options.attributionWindows`.
 *
 * ⚠️ CONFIRMED VALUES ONLY. `1d_click`, `7d_click`, `28d_click` and `1d_view` are documented;
 * `7d_view` and `28d_view` were removed from the Ads Insights API in January 2026. `"default"` is
 * NOT here because it could not be verified as a valid enum — the documented way to report on the ad
 * set's own setting is the separate `use_unified_attribution_setting` boolean.
 *
 * ⚠️ Requesting a window REDEFINES `value` in the response for that call. Never pass this on a call
 * whose counts are reconciled against the owner's Ads Manager.
 */
export const CLICK_ONLY_WINDOW = "7d_click";
export const CONFIRMED_ATTRIBUTION_WINDOWS = ["1d_click", "7d_click", "28d_click", "1d_view"];

export async function getInsightsWithBreakdowns(accessToken, objectId, options = {}) {
  const client = createMetaClient(accessToken);

  // Request the id + name fields for whatever grain we're aggregating at. Meta
  // omits them unless asked, which collapses every row to an unidentifiable
  // group (one line instead of one per ad / ad set). campaign_id is requested at
  // EVERY level so a persisted row can be joined back to its campaign.
  //
  // The campaign branch is load-bearing, not cosmetic: transformCoreRow derives
  // entity_id as `adId || adsetId || campaignId`, and campaign_metrics_daily.entity_id
  // is NOT NULL. Without campaign_id here, every campaign-grain row is unidentifiable
  // and rejects the whole batch it ships in — which is exactly how that ledger sat
  // empty while the cron reported success.
  let fields = options.fields || ALL_METRICS;
  if (!options.fields && options.level === "ad") {
    fields = `ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,${ALL_METRICS}`;
  } else if (!options.fields && options.level === "adset") {
    fields = `adset_id,adset_name,campaign_id,campaign_name,${ALL_METRICS}`;
  } else if (!options.fields && options.level === "campaign") {
    fields = `campaign_id,campaign_name,${ALL_METRICS}`;
  }

  const params = {
    fields,
    date_preset: options.datePreset || DATE_PRESETS.MAXIMUM,
    /**
     * ⚠️ DELIBERATELY NOT SETTING `action_attribution_windows` HERE. Every analysis in the product
     * runs through this call, so an unaccepted parameter value 400s the entire analyzer, and two
     * things could not be verified against Meta's own reference (checked 2026-09-21):
     *
     *   1. Whether `"default"` is a valid enum value at all. The documented way to report on the ad
     *      set's OWN setting is a separate boolean, `use_unified_attribution_setting`, which suggests
     *      it is not. Only `1d_click`, `7d_click`, `28d_click` and `1d_view` are confirmed, and
     *      `7d_view`/`28d_view` were REMOVED in January 2026.
     *   2. What basis Meta reports when the parameter is omitted. One source says a fixed `7d_click`
     *      rather than the ad set's setting — and if that is true these numbers are ALREADY click-only,
     *      there is no view-through in them, and a click-vs-default split would always be zero.
     *
     * Passing a window here would also silently redefine every `value` in the response, changing the
     * lead and purchase counts the owner reconciles against Ads Manager. That is the one number in
     * the product that must not move on an assumption.
     *
     * `options.attributionWindows` lets a CALLER opt in explicitly (see ATTRIBUTION_WINDOWS), so the
     * basis can be verified on one isolated call before anything depends on it.
     */
    ...(options.attributionWindows ? { action_attribution_windows: JSON.stringify(options.attributionWindows) } : {}),
  };

  // Add breakdowns if specified
  if (options.breakdowns) {
    const breakdownArray = Array.isArray(options.breakdowns)
      ? options.breakdowns
      : [options.breakdowns];
    params.breakdowns = breakdownArray.join(",");
  }

  // Add time range if specified (overrides date_preset)
  if (options.timeRange) {
    delete params.date_preset;
    params.time_range = JSON.stringify(options.timeRange);
  }

  // Add time increment for daily/weekly breakdowns
  if (options.timeIncrement) {
    params.time_increment = options.timeIncrement;
  }

  // Add level for aggregation
  if (options.level) {
    params.level = options.level;
  }

  // Add filtering
  if (options.filtering) {
    params.filtering = JSON.stringify(options.filtering);
  }

  // Add sorting
  if (options.sort) {
    params.sort = options.sort;
  }

  // Add limit
  if (options.limit) {
    params.limit = options.limit;
  }

  try {
    // Follow Meta's cursor pagination. A time_increment=1 pull returns one row per
    // entity PER DAY, so an account-wide 30-day sync blows past Meta's default page
    // size (25) immediately — and because insights come back date-ascending, a
    // truncated read silently drops the NEWEST days. That reads downstream as "the
    // campaign stopped delivering". Callers can still cap the page size via
    // options.limit; we page until Meta stops handing back a cursor.
    const rows = [];
    let paging = null;
    let summary = null;
    let after = null;

    for (let page = 0; page < MAX_INSIGHT_PAGES; page++) {
      const pageParams = after ? { ...params, after } : params;
      const response = await client.request(`/${objectId}/insights`, { params: pageParams });

      rows.push(...(response.data || []));
      paging = response.paging || null;
      if (page === 0) summary = response.summary || null;

      // Meta signals "more results" with paging.next. It keeps returning a cursor on
      // the last page, so `next` is the only reliable terminator.
      after = paging?.next ? paging?.cursors?.after : null;
      if (!after) break;

      if (page === MAX_INSIGHT_PAGES - 1) {
        console.warn(
          `[Meta] Insights pagination hit the ${MAX_INSIGHT_PAGES}-page cap for ${objectId} ` +
          `(${rows.length} rows); results are truncated.`
        );
      }
    }

    return {
      data: transformInsightsData(rows),
      paging,
      summary,
    };
  } catch (err) {
    console.error(`[Meta] Failed to fetch insights for ${objectId}:`, err.message);
    throw err;
  }
}

/**
 * Per-wording insights for ads that rotate their copy.
 *
 * ⚠️ ONE ASSET BREAKDOWN PER CALL. Meta does not combine `body_asset` with
 * `title_asset` in a single request, so the bodies and the titles are two
 * fetches. Always at ad level — the wording belongs to an ad, and rolling it to
 * the campaign would average lines that ran against different pictures.
 *
 * @param {string} assetField "body_asset" | "title_asset" | "description_asset"
 */
export async function getInsightsByAsset(accessToken, objectId, assetField, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    level: "ad",
    breakdowns: [assetField],
  });
}

/**
 * Get insights broken down by age AND gender together — the full demographic grid,
 * one row per (age, gender) pair.
 *
 * ⚠️ For DISPLAY, not for persistence. campaign_metrics_breakdowns stores one value
 * per breakdown_type, so filing this grid under `age` collapses every gender within
 * an age bucket onto one key (and vice versa), silently dropping their spend. Persist
 * from getInsightsByAge / getInsightsByGender instead, which let Meta do the
 * aggregation.
 */
export async function getInsightsByDemographics(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    breakdowns: ["age", "gender"],
  });
}

/**
 * Age only — already summed across genders by Meta, so each date+entity yields one
 * row per age bucket. Safe to persist.
 */
export async function getInsightsByAge(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, { ...options, breakdowns: ["age"] });
}

/**
 * Gender only — already summed across age buckets by Meta. Safe to persist.
 */
export async function getInsightsByGender(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, { ...options, breakdowns: ["gender"] });
}

/**
 * Get insights broken down by country
 */
export async function getInsightsByCountry(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    breakdowns: ["country"],
  });
}

/**
 * Get insights broken down by region (state/province)
 */
export async function getInsightsByRegion(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    breakdowns: ["region"],
  });
}

/**
 * Get insights broken down by placement (platform + position)
 */
export async function getInsightsByPlacement(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    breakdowns: ["publisher_platform", "platform_position"],
  });
}

/**
 * Get insights broken down by device
 */
export async function getInsightsByDevice(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    breakdowns: ["device_platform"],
  });
}

/**
 * Get daily insights over time
 */
export async function getDailyInsights(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    timeIncrement: 1, // Daily
  });
}

/**
 * Get weekly insights over time
 */
export async function getWeeklyInsights(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    timeIncrement: 7, // Weekly
  });
}

/**
 * Get monthly insights over time
 */
export async function getMonthlyInsights(accessToken, objectId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, objectId, {
    ...options,
    timeIncrement: "monthly",
  });
}

/**
 * Get insights at ad level for a campaign (with deduplication)
 */
export async function getCampaignInsightsByAd(accessToken, campaignId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, campaignId, {
    ...options,
    level: "ad",
    fields: [
      "ad_id",
      "ad_name",
      "adset_id",
      "adset_name",
      ...CORE_METRICS,
      ...ACTION_METRICS.slice(0, 3), // Limit for performance
    ].join(","),
  });
}

/**
 * Get insights at ad set level for a campaign
 */
export async function getCampaignInsightsByAdSet(accessToken, campaignId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, campaignId, {
    ...options,
    level: "adset",
    fields: [
      "adset_id",
      "adset_name",
      ...CORE_METRICS,
      ...ACTION_METRICS.slice(0, 3),
    ].join(","),
  });
}

/**
 * Get account-level insights summary
 */
export async function getAccountInsights(accessToken, adAccountId, options = {}) {
  return getInsightsWithBreakdowns(accessToken, adAccountId, {
    ...options,
    fields: [
      "account_id",
      "account_name",
      "account_currency",
      ...CORE_METRICS,
      ...ACTION_METRICS,
    ].join(","),
  });
}

/**
 * Transform insights data for consistency
 */
function transformInsightsData(data) {
  return data.map((row) => ({
    // Date range
    dateStart: row.date_start,
    dateStop: row.date_stop,

    // IDs (when using level breakdown)
    accountId: row.account_id || null,
    campaignId: row.campaign_id || null,
    adsetId: row.adset_id || null,
    adId: row.ad_id || null,

    // Names
    accountName: row.account_name || null,
    campaignName: row.campaign_name || null,
    adsetName: row.adset_name || null,
    adName: row.ad_name || null,

    // Currency
    currency: row.account_currency || null,

    // Breakdown dimensions
    age: row.age || null,
    gender: row.gender || null,
    country: row.country || null,
    region: row.region || null,
    publisherPlatform: row.publisher_platform || null,
    platformPosition: row.platform_position || null,
    devicePlatform: row.device_platform || null,
    impressionDevice: row.impression_device || null,
    // Asset breakdowns — which WORDING of a rotating ad this row is about. Meta
    // returns them as { id, text }. Added 2026-08-19 with multi-wording ads: the
    // dimension list here is a whitelist, so a breakdown that is fetched but not
    // named is silently dropped and the read comes back with one anonymous row.
    bodyAsset: row.body_asset || null,
    titleAsset: row.title_asset || null,
    descriptionAsset: row.description_asset || null,

    // Core metrics (convert to cents where applicable)
    spend: row.spend ? Math.round(parseFloat(row.spend) * 100) : 0,
    reach: row.reach ? parseInt(row.reach, 10) : 0,
    impressions: row.impressions ? parseInt(row.impressions, 10) : 0,
    frequency: row.frequency ? parseFloat(row.frequency) : 0,
    clicks: row.clicks ? parseInt(row.clicks, 10) : 0,
    uniqueClicks: row.unique_clicks ? parseInt(row.unique_clicks, 10) : 0,
    ctr: row.ctr ? parseFloat(row.ctr) : 0,
    uniqueCtr: row.unique_ctr ? parseFloat(row.unique_ctr) : 0,
    cpc: row.cpc ? Math.round(parseFloat(row.cpc) * 100) : 0,
    cpm: row.cpm ? Math.round(parseFloat(row.cpm) * 100) : 0,
    cpp: row.cpp ? Math.round(parseFloat(row.cpp) * 100) : 0,

    // Link metrics
    inlineLinkClicks: row.inline_link_clicks ? parseInt(row.inline_link_clicks, 10) : 0,

    // Actions (keep raw for flexibility)
    actions: row.actions || [],
    actionValues: row.action_values || [],
    costPerActionType: row.cost_per_action_type || [],

    // Conversions
    conversions: row.conversions || [],
    conversionValues: row.conversion_values || [],

    // ROAS
    purchaseRoas: row.purchase_roas || [],

    // Video (keep raw arrays)
    videoPlayActions: row.video_play_actions || [],
    videoP25WatchedActions: row.video_p25_watched_actions || [],
    videoP50WatchedActions: row.video_p50_watched_actions || [],
    videoP75WatchedActions: row.video_p75_watched_actions || [],
    videoP100WatchedActions: row.video_p100_watched_actions || [],
    // v5 (Phase D): per master §18 — thruplay + unique outbound + outbound,
    // kept as raw arrays so transformMetrics can sum them into per-row columns.
    // 3-sec views come from `actions` array (action_type=video_view), not a
    // top-level field. p95 is not exposed by Meta (only p25/p50/p75/p100).
    // Defensive handling per master §24 Risk #8.
    videoThruplayWatchedActions: row.video_thruplay_watched_actions || [],
    outboundClicks: row.outbound_clicks || [],
    uniqueOutboundClicks: row.unique_outbound_clicks || [],

    // Quality rankings
    qualityRanking: row.quality_ranking || null,
    engagementRateRanking: row.engagement_rate_ranking || null,
    conversionRateRanking: row.conversion_rate_ranking || null,

    // Raw data for advanced use
    raw: row,
  }));
}

/**
 * Helper to extract action value by type.
 *
 * ⚠️ `window` READS ONE ATTRIBUTION BASIS OFF THE SAME ACTION. When a request names
 * `action_attribution_windows`, Meta adds a key per window to every action object — so one `lead`
 * entry carries `value` (the ad set's own setting, which is what Ads Manager shows) AND `7d_click`
 * (the same conversions counted on clicks only). The difference is view-through: people who SAW the
 * ad, never clicked, and converted anyway.
 *
 * Returns null — NOT 0 — when the requested window is absent, because "Meta did not report this
 * basis" and "this basis counted zero" are different facts and a 0 here would invent a 100%
 * view-through share out of a missing field.
 */
export function extractActionValue(actions, actionType, window = null) {
  if (!actions || !Array.isArray(actions)) return window ? null : 0;
  const action = actions.find((a) => a.action_type === actionType);
  if (!action) return window ? null : 0;
  if (window) {
    const raw = action[window];
    if (raw === undefined || raw === null) return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  }
  return parseInt(action.value, 10);
}

/**
 * Helper to extract cost per action by type
 */
export function extractCostPerAction(costPerActionType, actionType) {
  if (!costPerActionType || !Array.isArray(costPerActionType)) return 0;
  const cost = costPerActionType.find((c) => c.action_type === actionType);
  return cost ? Math.round(parseFloat(cost.value) * 100) : 0;
}

/**
 * Common action types for reference
 */
export const ACTION_TYPES = {
  // Engagement
  LINK_CLICK: "link_click",
  PAGE_ENGAGEMENT: "page_engagement",
  POST_ENGAGEMENT: "post_engagement",
  POST_REACTION: "post_reaction",
  COMMENT: "comment",
  POST: "post",
  VIDEO_VIEW: "video_view",
  PHOTO_VIEW: "photo_view",

  // Conversions
  PURCHASE: "purchase",
  OMNI_PURCHASE: "omni_purchase",
  LEAD: "lead",
  // Instant-form (on-Meta) leads and website pixel leads — a campaign may report under
  // either instead of the bare `lead` aggregate, so the funnel/result count checks all three.
  ONSITE_LEAD_GROUPED: "onsite_conversion.lead_grouped",
  OFFSITE_PIXEL_LEAD: "offsite_conversion.fb_pixel_lead",
  COMPLETE_REGISTRATION: "complete_registration",
  ADD_TO_CART: "add_to_cart",
  INITIATE_CHECKOUT: "initiate_checkout",
  ADD_PAYMENT_INFO: "add_payment_info",
  ADD_TO_WISHLIST: "add_to_wishlist",
  VIEW_CONTENT: "view_content",
  SEARCH: "search",

  // App
  APP_INSTALL: "app_install",
  MOBILE_APP_INSTALL: "mobile_app_install",
  APP_CUSTOM_EVENT: "app_custom_event",

  // Page/Profile
  PAGE_LIKE: "like",
  PAGE_FOLLOW: "follow",

  // Messaging
  ONSITE_CONVERSION_MESSAGING_CONVERSATION_STARTED_7D:
    "onsite_conversion.messaging_conversation_started_7d",
  MESSAGING_FIRST_REPLY: "onsite_conversion.messaging_first_reply",

  // Other
  LANDING_PAGE_VIEW: "landing_page_view",
  OUTBOUND_CLICK: "outbound_click",
};
// v5 note (Phase D): video_3_sec/thruplay/p95 are top-level Meta insight fields
// (e.g. `video_3_sec_watched_actions`), not entries inside the `actions` array,
// so they don't add ACTION_TYPES constants — they're summed via the existing
// extractVideoViews() pattern on the top-level array.
