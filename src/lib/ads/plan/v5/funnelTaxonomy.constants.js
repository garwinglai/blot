/**
 * Funnel taxonomy definitions for v5 SALES + ecom_dtc plans.
 *
 * Master doc Section 5: video creatives have 6 stages, static creatives 5
 * (hook stage skipped — no research-backed static-equivalent attention metric).
 * Each stage carries observability prerequisites consumed by Phase F analyzer.
 */

// Source: master doc Section 5 funnel taxonomy | confidence: HIGH
export const FUNNEL_TAXONOMY_ID = "ecom_dtc_v1";

// Source: master doc Section 5 video stages | confidence: HIGH
export const VIDEO_STAGES = Object.freeze([
  "impression",
  "hook",
  "click",
  "lpv",
  "atc",
  "purchase",
]);

// Source: master doc Section 5 static stages | confidence: HIGH
export const STATIC_STAGES = Object.freeze([
  "impression",
  "click",
  "lpv",
  "atc",
  "purchase",
]);

// Source: master doc Section 5 per-stage prereq table | confidence: HIGH
export const STAGE_REQUIRES = Object.freeze({
  impression: [],
  hook: [], // Meta-native delivery metric, no prereqs
  click: [], // outbound_click is Meta-native
  lpv: ["pixel_installed", "pixel_emq_pageview_>=4"],
  atc: ["pixel_installed", "shopify_or_woo_connected", "pixel_emq_atc_>=5"],
  purchase: ["pixel_installed", "capi_recommended", "pixel_emq_purchase_>=6"],
});

export const ECOM_DTC_V1 = Object.freeze({
  id: FUNNEL_TAXONOMY_ID,
  video_stages: VIDEO_STAGES,
  static_stages: STATIC_STAGES,
  stage_requires: STAGE_REQUIRES,
});

export function stagesForCreativeMix(creativeMix = "mixed") {
  // Master doc Section 5: mixed defaults to video shape; per-ad filtering is
  // the analyzer's job. static_only collapses to 5 stages.
  return creativeMix === "static_only" ? STATIC_STAGES : VIDEO_STAGES;
}
