/**
 * Transform Meta insight data into DB-ready row objects.
 * insights.js already converts spend to cents, counts to int, percentages to float.
 */

import { extractActionValue, ACTION_TYPES } from "@/services/meta/insights";

// v5 (Phase D): sum a Meta `[{value: "N"}]` array into a single integer.
// Mirrors the existing extractVideoViews() pattern from campaigns/transform.js.
// Used for video_3_sec / thruplay / p95 / outbound / unique_outbound — all of which
// Meta returns as `[{action_type, value}]` arrays even at the top level.
// Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked schema).
function sumActionArray(arr) {
  if (!arr || !Array.isArray(arr)) return 0;
  return arr.reduce((sum, v) => sum + parseInt(v.value || 0, 10), 0);
}

// v5 (Phase D): pick the 8 v5 funnel columns off a transformInsightsData() row.
// Returns ZERO (not null) for missing fields so static creatives + missing video
// signals match Phase A's `INTEGER DEFAULT 0` migration contract.
//
// Two columns sourced defensively (master §24 Risk #8):
//   - video_3_sec_watched: from `actions` array (action_type=video_view), since
//     Meta does NOT expose `video_3_sec_watched_actions` as a top-level field.
//   - video_p95_watched: stays at 0; Meta only exposes p25/p50/p75/p100, no p95.
//     Phase F treats this as `unmeasured` until v1.1+.
//
// Source: BLOT-V5-ARCHITECTURE.md §18, §19, §24 | confidence: HIGH (Meta API verified).
function v5FunnelColumns(insight) {
  return {
    video_3_sec_watched: extractActionValue(insight.actions, ACTION_TYPES.VIDEO_VIEW),
    video_thruplay_watched: sumActionArray(insight.videoThruplayWatchedActions),
    video_p25_watched: sumActionArray(insight.videoP25WatchedActions),
    video_p50_watched: sumActionArray(insight.videoP50WatchedActions),
    video_p75_watched: sumActionArray(insight.videoP75WatchedActions),
    // v5: p95 not exposed by Meta API. Locked at 0 until v1.1+ deferral lands.
    video_p95_watched: 0,
    outbound_clicks: sumActionArray(insight.outboundClicks),
    unique_outbound_clicks: sumActionArray(insight.uniqueOutboundClicks),
  };
}

/**
 * Collapse duplicate keys and drop rows the table can't file — the two ways a
 * metrics batch silently kills itself.
 *
 * Both metrics tables have a UNIQUE key with NOT NULL parts. A single row missing
 * `date` or `entity_id` makes Postgres reject the ENTIRE upsert, and a repeated key
 * inside one upsert fails with "cannot affect row a second time". The upsert helpers
 * only log the error, so either case silently drops every row in the run — the good
 * ones included. Guard the batch here so one bad row costs one row.
 *
 * Last write wins on a repeated key. Returns the dropped rows so the caller can
 * report them instead of losing them quietly.
 *
 * @param {object[]} rows
 * @param {(row: object) => string|null} keyFn - null for a row that can't be filed
 * @returns {{ rows: object[], dropped: object[] }}
 */
export function dedupeRowsByKey(rows, keyFn) {
  const byKey = new Map();
  const dropped = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const key = row ? keyFn(row) : null;
    if (!key) {
      dropped.push(row);
      continue;
    }
    byKey.set(key, row);
  }
  return { rows: [...byKey.values()], dropped };
}

/** Unique key of campaign_metrics_daily (user_id is constant within a batch). */
export const ledgerRowKey = (r) =>
  r.date && r.entity_id ? `${r.date}|${r.entity_type}|${r.entity_id}` : null;

/** Unique key of campaign_metrics_breakdowns. */
export const breakdownRowKey = (r) =>
  r.date && r.entity_id && r.breakdown_type && r.breakdown_value
    ? `${r.date}|${r.entity_type}|${r.entity_id}|${r.breakdown_type}|${r.breakdown_value}`
    : null;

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
  // Result events for the non-ecom objectives, so App / Engagement campaigns record
  // a real cost-per-result instead of an empty learning. First non-zero wins (Meta
  // reports both an aggregate and a granular variant — don't double-count).
  const installs =
    extractActionValue(insight.actions, ACTION_TYPES.APP_INSTALL) ||
    extractActionValue(insight.actions, ACTION_TYPES.MOBILE_APP_INSTALL);
  const engagement =
    extractActionValue(insight.actions, ACTION_TYPES.POST_ENGAGEMENT) ||
    extractActionValue(insight.actions, ACTION_TYPES.PAGE_ENGAGEMENT);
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
    installs,
    engagement,
    ...v5FunnelColumns(insight),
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
    ...v5FunnelColumns(insight),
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
