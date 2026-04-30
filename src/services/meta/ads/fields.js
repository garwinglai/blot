/**
 * Meta Marketing API - Ad and creative field lists (internal)
 */

export const AD_FIELDS = [
  "id",
  "account_id",
  "campaign_id",
  "adset_id",
  "adset{id,name}",
  "name",
  "status",
  "configured_status",
  "effective_status",
  "creative{id,name,title,body,image_url,thumbnail_url,call_to_action_type,object_story_spec}",
  "preview_shareable_link",
  "tracking_specs",
  "conversion_specs",
  "created_time",
  "updated_time",
  "source_ad_id",
  "issues_info",
  "recommendations",
  "ad_review_feedback",
].join(",");

export const CREATIVE_FIELDS = [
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

export const AD_INSIGHTS_FIELDS = [
  "spend",
  "reach",
  "impressions",
  "frequency",
  "clicks",
  "unique_clicks",
  "ctr",
  "unique_ctr",
  "inline_link_clicks",
  "outbound_clicks",
  // v5 (Phase D): per master §18 — outbound + video funnel fields for v5 funnel taxonomy.
  // Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked schema).
  "unique_outbound_clicks",
  "cpc",
  "cpm",
  "cpp",
  "cost_per_unique_click",
  "actions",
  "action_values",
  "cost_per_action_type",
  "purchase_roas",
  "video_play_actions",
  "video_p25_watched_actions",
  "video_p50_watched_actions",
  "video_p75_watched_actions",
  "video_p100_watched_actions",
  "video_avg_time_watched_actions",
  // v5 (Phase D): per master §18 — hook + thruplay + p95 used by v5 funnel taxonomy.
  // Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked schema).
  "video_3_sec_watched_actions",
  "video_thruplay_watched_actions",
  "video_p95_watched_actions",
  "quality_ranking",
  "engagement_rate_ranking",
  "conversion_rate_ranking",
].join(",");
