/**
 * Meta Marketing API - Campaign field lists (internal)
 * Used by read/write to request the right fields from the API.
 */

export const CAMPAIGN_FIELDS = [
  "id",
  "account_id",
  "name",
  "objective",
  "buying_type",
  "bid_strategy",
  "special_ad_categories",
  "status",
  "configured_status",
  "effective_status",
  "daily_budget",
  "lifetime_budget",
  "budget_remaining",
  "spend_cap",
  "start_time",
  "stop_time",
  "created_time",
  "updated_time",
  "promoted_object",
  "issues_info",
  "is_skadnetwork_attribution",
  "pacing_type",
  "can_use_spend_cap",
  "source_campaign_id",
].join(",");

export const INSIGHTS_FIELDS = [
  "spend",
  "reach",
  "impressions",
  "frequency",
  "clicks",
  "unique_clicks",
  "ctr",
  "unique_ctr",
  "inline_link_clicks",
  "inline_link_click_ctr",
  "outbound_clicks",
  // v5 (Phase D): per master §18 — outbound + video funnel fields for v5 funnel taxonomy.
  // Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked schema).
  "unique_outbound_clicks",
  "cpc",
  "cpm",
  "cpp",
  "cost_per_inline_link_click",
  "cost_per_unique_click",
  "cost_per_outbound_click",
  "actions",
  "action_values",
  "conversions",
  "conversion_values",
  "cost_per_action_type",
  "cost_per_conversion",
  "purchase_roas",
  "website_purchase_roas",
  "mobile_app_purchase_roas",
  "video_play_actions",
  "video_30_sec_watched_actions",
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
  // Source: BLOT-V5-ARCHITECTURE.md §18, §24 | confidence: HIGH (Meta API verified).
  "video_thruplay_watched_actions",
  "social_spend",
  "quality_ranking",
  "engagement_rate_ranking",
  "conversion_rate_ranking",
].join(",");
