/**
 * v5 Phase F — synthetic analyzer payloads for deterministic UI/probe tests.
 *
 * Returns { observed, pixelHealth, planOverrides } so callers can patch the
 * pure analyzer's inputs to force a specific branch to fire without waiting
 * for real underperformance. Used by:
 *   - src/services/analysis/v5/_probes/tracerBullet.test.js (CLI probe)
 *   - src/app/api/campaigns/[id]/analyzer/route.js (?inject=<branch_id>)
 *
 * planOverrides is shallow-merged into plan.plan_data — it forces in funnel
 * bands when the real plan has nulls, so the synthetic comparison against
 * `observed` is meaningful.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §11 | confidence: HIGH.
 */

const TODAY = () => new Date().toISOString().slice(0, 10);

// Path C: synthetic bands now in unified ExpectedBand shape (kind-tagged).
// Includes the 6 stage bands; non-stage bands (delivery, creative, intent,
// revenue) omitted from synthetic fixtures since the existing test branches
// only exercise stage diagnostics.
const SYNTHETIC_BANDS_SOURCE = {
  tier: "tier1_strategist_unified",
  tier_label: "Synthetic test bands",
  attribution_text: "Synthetic test bands",
  evidence_link: null,
};

const FULL_BAND_SET = [
  { kind: "stage", metric: "impression", display_name: "Impressions",          unit: "count",    low: null, high: null, source: SYNTHETIC_BANDS_SOURCE, confidence: "high",     data_volume: {}, requires: [] },
  { kind: "stage", metric: "hook",       display_name: "Hook rate",            unit: "rate_pct", low: 25,   high: 35,   source: SYNTHETIC_BANDS_SOURCE, confidence: "high",     data_volume: {}, requires: [] },
  { kind: "stage", metric: "click",      display_name: "Click-through rate",   unit: "rate_pct", low: 1.0,  high: 2.0,  source: SYNTHETIC_BANDS_SOURCE, confidence: "high",     data_volume: {}, requires: [] },
  { kind: "stage", metric: "lpv",        display_name: "Landing page view rate", unit: "rate_pct", low: 80, high: 92, source: SYNTHETIC_BANDS_SOURCE, confidence: "high",     data_volume: {}, requires: ["pixel_installed"] },
  { kind: "stage", metric: "atc",        display_name: "Add to cart rate",     unit: "rate_pct", low: 8,    high: 14,   source: SYNTHETIC_BANDS_SOURCE, confidence: "moderate", data_volume: {}, requires: ["pixel_installed"] },
  { kind: "stage", metric: "purchase",   display_name: "Purchase rate",        unit: "rate_pct", low: 25,   high: 40,   source: SYNTHETIC_BANDS_SOURCE, confidence: "moderate", data_volume: {}, requires: ["pixel_installed"] },
];

const HEALTHY_PIXEL = {
  snapshot_date: TODAY(),
  emq_scores: { PageView: 7, AddToCart: 7, Purchase: 7 },
  capi_coverage: {},
  last_fired_per_event: {},
};

function syntheticHookFailure() {
  return {
    observed: {
      window: { end_date: TODAY() },
      aggregates: { impressions: 2000, clicks: 30, conversions: 1 },
      rates: {
        hook_rate_pct: 10,
        ctr_pct: 1.5,
        lpv_per_click_pct: 85,
        atc_per_lpv_pct: 10,
        purchase_per_atc_pct: 30,
      },
      perAd: [
        { ad_id: "synthetic-ad-1", creative_type: "video", hook_rate_pct: 8 },
        { ad_id: "synthetic-ad-2", creative_type: "video", hook_rate_pct: 12 },
      ],
    },
    pixelHealth: HEALTHY_PIXEL,
    planOverrides: {
      hypothesis: { expected_bands: FULL_BAND_SET },
      test_structure: { creative_mix: "video_only" },
      _shopifyConnected: true,
    },
  };
}

// Forces all 3 per-ad signals to fire on different ads — verifies the
// per-ad rendering panel without needing real Meta insights.
function syntheticPerAdSignals() {
  const adRows = [
    // ad-fatigued takes 30%, ad-starved takes 1%, ad-quality takes 69%
    { ad_id: "ad-fatigued", date: TODAY(), spend_cents: 3000 },
    { ad_id: "ad-starved",  date: TODAY(), spend_cents: 100 },
    { ad_id: "ad-quality",  date: TODAY(), spend_cents: 6900 },
  ];
  return {
    observed: {
      window: { end_date: TODAY() },
      aggregates: { impressions: 5000, clicks: 100, conversions: 5 },
      rates: { hook_rate_pct: 28, ctr_pct: 1.5, lpv_per_click_pct: 85, atc_per_lpv_pct: 10, purchase_per_atc_pct: 30 },
      perAd: [
        { ad_id: "ad-fatigued", frequency: 4.0, impressions: 2000 },
        { ad_id: "ad-starved",  impressions: 800 },
        { ad_id: "ad-quality",  impressions: 2200, quality_ranking: "below_average_20", engagement_rate_ranking: "below_average_10" },
      ],
      adRows,
    },
    pixelHealth: HEALTHY_PIXEL,
    planOverrides: {
      hypothesis: { expected_bands: FULL_BAND_SET },
      test_structure: { creative_mix: "video_only", is_retargeting: false },
      _shopifyConnected: true,
    },
  };
}

// Forces both scale_signal AND a funnel-failure to fire so findConflicts
// produces a recommendation_conflict for the UI to render.
function syntheticConflictDemo() {
  return {
    observed: {
      window: { end_date: TODAY() },
      // ROAS strong + scale-ready, but ATC stage failing simultaneously
      aggregates: { impressions: 5000, clicks: 100, conversions: 5, roas: 3.0, atc: 50, consecutive_days_above: 5 },
      rates: { hook_rate_pct: 28, ctr_pct: 1.5, lpv_per_click_pct: 85, atc_per_lpv_pct: 4, purchase_per_atc_pct: 30 },
      delivery: { learning_exited: true, frequency: 2.0, hours_since_last_scale: 100, delivery_issues: false },
      perAd: [],
    },
    pixelHealth: HEALTHY_PIXEL,
    planOverrides: {
      hypothesis: { expected_bands: FULL_BAND_SET },
      test_structure: { creative_mix: "video_only" },
      _shopifyConnected: true,
      profileData: { breakEvenROAS: 1.5 },
    },
  };
}

const REGISTRY = {
  hook_failure: syntheticHookFailure,
  per_ad_signals: syntheticPerAdSignals,
  conflict_demo: syntheticConflictDemo,
};

export function isSyntheticBranch(branchId) {
  return Object.prototype.hasOwnProperty.call(REGISTRY, branchId);
}

export function buildSyntheticForBranch(branchId) {
  const fn = REGISTRY[branchId];
  if (!fn) throw new Error(`Unknown synthetic branch: ${branchId}`);
  return fn();
}

export function applyPlanOverrides(plan, overrides) {
  if (!overrides) return plan;
  return {
    ...plan,
    plan_data: {
      ...(plan.plan_data || {}),
      ...overrides,
      hypothesis: {
        ...(plan.plan_data?.hypothesis || {}),
        ...(overrides.hypothesis || {}),
      },
      test_structure: {
        ...(plan.plan_data?.test_structure || {}),
        ...(overrides.test_structure || {}),
      },
    },
  };
}
