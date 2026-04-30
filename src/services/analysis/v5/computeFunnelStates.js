/**
 * v5 Phase F — Per-stage funnel state at three granularities.
 *
 * Master §11 AnalyzerResult shape:
 *   campaign_funnel_states[]  — 5/6 stages aggregated across whole campaign
 *   ad_set_funnel_states[]    — per ad set when ad_set_count > 1
 *   ad_funnel_states[]        — per ad with creative_type tagging
 *
 * Pure function. Inputs:
 *   - bands              : Phase E expected_funnel_bands (stage → low/high/source)
 *   - observedRates      : { hook_rate_pct, ctr_pct, lpv_per_click_pct, ... }
 *                          from buildDiagnosisMetrics v5 surface
 *   - measuredMap        : dispatchUnmeasured() result per stage
 *
 * Severity is computed via Phase C severity.js (already shipped, unwired).
 * Phase F is the first caller that passes a real observed_pct.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §5, §11, §20 | confidence: HIGH.
 */

import { computeStageSeverity } from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/severity";

// Source: master §11 funnel-state shape | confidence: HIGH
// Maps stage → key on observed-rates payload (matches Phase D buildDiagnosisMetrics v5 keys)
const STAGE_TO_OBSERVED_KEY = Object.freeze({
  hook:     "hook_rate_pct",
  click:    "ctr_pct",
  lpv:      "lpv_per_click_pct",
  atc:      "atc_per_lpv_pct",
  purchase: "purchase_per_atc_pct",
});

function buildState({ stage, band, observedRates, measured }) {
  const observedKey = STAGE_TO_OBSERVED_KEY[stage];
  const observed_pct = observedKey ? observedRates?.[observedKey] ?? null : null;
  const requires_met = measured?.state === "measured";
  const severity = computeStageSeverity({
    observed_pct,
    low_pct: band?.low_pct ?? null,
    high_pct: band?.high_pct ?? null,
    requires_met,
  });
  return {
    stage,
    state: severity === "unmeasured" ? "insufficient_signal"
         : severity === "ok" || severity === "info_above" ? "pass" : "fail",
    severity,
    observed_pct,
    expected_band: band ? { low_pct: band.low_pct, high_pct: band.high_pct } : null,
    source: band?.source || null,
    confidence: band?.confidence || "low",
    likely_consequence_of: null, // applyLikelyConsequence.js fills this after walk
    unmeasured_reason: requires_met ? null : (measured?.reason || null),
  };
}

/**
 * @param {object} args
 * @param {Array<object>} args.bands - Phase E expected_funnel_bands array
 * @param {object} args.observedCampaign - rates aggregated for whole campaign
 * @param {Array<{adSetId, observedRates, measuredMap}>} [args.adSetSlices=[]]
 * @param {Array<{adId, creativeType, observedRates, measuredMap}>} [args.adSlices=[]]
 * @param {object} args.measuredMap - dispatchUnmeasured map for campaign granularity
 * @returns {{
 *   campaign_funnel_states: Array,
 *   ad_set_funnel_states: Array,
 *   ad_funnel_states: Array
 * }}
 */
export function computeFunnelStates({ bands = [], observedCampaign = {}, adSetSlices = [], adSlices = [], measuredMap = {} } = {}) {
  const campaign_funnel_states = bands.map((band) =>
    buildState({ stage: band.stage, band, observedRates: observedCampaign, measured: measuredMap[band.stage] }),
  );

  const ad_set_funnel_states = adSetSlices.flatMap((slice) =>
    bands.map((band) => ({
      ad_set_id: slice.adSetId,
      ...buildState({ stage: band.stage, band, observedRates: slice.observedRates || {}, measured: slice.measuredMap?.[band.stage] }),
    })),
  );

  const ad_funnel_states = adSlices.flatMap((slice) => {
    // Master §5: hook stage skipped for static creatives
    const stageBands = slice.creativeType === "static"
      ? bands.filter((b) => b.stage !== "hook")
      : bands;
    return stageBands.map((band) => ({
      ad_id: slice.adId,
      creative_type: slice.creativeType || "video",
      ...buildState({ stage: band.stage, band, observedRates: slice.observedRates || {}, measured: slice.measuredMap?.[band.stage] }),
    }));
  });

  return { campaign_funnel_states, ad_set_funnel_states, ad_funnel_states };
}
