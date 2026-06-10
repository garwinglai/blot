/**
 * On-demand analyzer — deterministic diagnosis layer (pure, no LLM, no I/O).
 *
 * Turns a live Meta fetch (fetchFreshCampaignData) + business context into a
 * structured `diagnosis` object: full acquisition funnel with rates, the leak
 * (bottleneck) localized against benchmarks, unit economics, trend/fatigue,
 * statistical-significance gates, and a set of categorical signals.
 *
 * Division of labor (see project_layered_llm_architecture): this layer owns ALL
 * the math. The LLM never computes a rate or invents a threshold — it only
 * synthesizes the narrative + recommendations from this object. Signals are
 * categorical flags, NOT a multiplied impact score (see feedback_no_invented_scores).
 */

// Significance floors — reused from the analyze_ad_performance tool so the
// whole product speaks one language about "enough data to decide".
export const MIN_IMPRESSIONS = 500;
export const MIN_CLICKS = 20;
// Below this many conversions a CVR / CPA read is directionally weak — we still
// report it but flag low confidence so the LLM hedges instead of acting hard.
export const MIN_CONVERSIONS_FOR_ECON = 10;

// Coarse ecom fallback benchmarks, used ONLY when the campaign has no usable
// own-history baseline. Intentionally rough — the synthesis is told these are
// fallbacks, not researched numbers (keep simple, don't overbuild the cascade).
const DEFAULT_BENCHMARKS = {
  ctr: 0.01, // clicks / impressions
  lpv_per_click: 0.8, // landing page views / clicks
  atc_per_lpv: 0.1, // add to cart / landing page view
  checkout_per_atc: 0.5, // initiate checkout / add to cart
  purchase_per_checkout: 0.4, // purchases / initiate checkout
};

const STAGE_LABELS = {
  impressions: "Impressions",
  clicks: "Clicks",
  landing_page_views: "Landing page views",
  add_to_carts: "Add to cart",
  initiate_checkouts: "Checkout started",
  purchases: "Purchases",
};

function safeRate(numerator, denominator) {
  if (!denominator || denominator <= 0) return null;
  return numerator / denominator;
}

/**
 * Build the ordered funnel: each stage carries its raw count and the
 * conversion rate FROM the prior meaningful stage. impressions has no inbound
 * rate (entry point); clicks→CTR uses impressions.
 */
export function funnelStages(campaign) {
  const f = campaign.funnel || {};
  const impressions = campaign.impressions || 0;
  const clicks = campaign.clicks || 0;
  const lpv = f.landing_page_views || 0;
  const atc = f.add_to_carts || 0;
  const ic = f.initiate_checkouts || 0;
  const purchases = f.purchases || campaign.conversions || 0;

  return [
    { key: "impressions", count: impressions, rate: null, rateKey: null },
    { key: "clicks", count: clicks, rate: safeRate(clicks, impressions), rateKey: "ctr" },
    { key: "landing_page_views", count: lpv, rate: safeRate(lpv, clicks), rateKey: "lpv_per_click" },
    { key: "add_to_carts", count: atc, rate: safeRate(atc, lpv), rateKey: "atc_per_lpv" },
    { key: "initiate_checkouts", count: ic, rate: safeRate(ic, atc), rateKey: "checkout_per_atc" },
    { key: "purchases", count: purchases, rate: safeRate(purchases, ic), rateKey: "purchase_per_checkout" },
  ].map((s) => ({ ...s, label: STAGE_LABELS[s.key] }));
}

/**
 * Localize the leak: the stage whose observed rate is furthest BELOW its
 * benchmark, measured as relative shortfall. Stages with no benchmark or no
 * inbound volume are skipped (can't judge a rate on zero denominator).
 */
export function detectBottleneck(stages, benchmarks) {
  let worst = null;
  for (const s of stages) {
    if (!s.rateKey || s.rate == null) continue;
    const baseline = benchmarks[s.rateKey];
    if (!baseline || baseline <= 0) continue;
    const shortfall = (baseline - s.rate) / baseline; // >0 means below benchmark
    if (shortfall <= 0) continue;
    if (!worst || shortfall > worst.shortfallPct) {
      worst = {
        stage: s.key,
        label: s.label,
        observed: s.rate,
        baseline,
        shortfallPct: shortfall,
      };
    }
  }
  return worst;
}

/**
 * Resolve benchmarks: account-history-first. If the campaign's own lifetime
 * has enough volume, its lifetime rates ARE the baseline (best possible — "good
 * for this business"). Otherwise fall back to coarse defaults.
 */
export function resolveBenchmarks(lifetime) {
  const ls = lifetime ? funnelStages(lifetime) : [];
  const lifetimeUsable = (lifetime?.impressions || 0) >= MIN_IMPRESSIONS * 4;
  if (!lifetimeUsable) return { source: "default", bands: { ...DEFAULT_BENCHMARKS } };

  const bands = { ...DEFAULT_BENCHMARKS };
  for (const s of ls) {
    if (s.rateKey && s.rate != null && s.rate > 0) bands[s.rateKey] = s.rate;
  }
  return { source: "account_history", bands };
}

/**
 * Unit economics. When margin/AOV are known we can judge true profitability
 * (ROAS vs break-even). Imported campaigns usually lack margin → we degrade to
 * Meta-reported ROAS vs 1.0 and flag margin_known=false so the synthesis hedges.
 */
export function computeEconomics(campaign, businessContext = {}) {
  const conversions = campaign.conversions || 0;
  const spendCents = Math.round((campaign.spend || 0) * 100);
  const cpaCents = conversions > 0 ? Math.round(spendCents / conversions) : null;
  const roas = campaign.roas ?? null;

  const marginPct = businessContext.margin_pct ?? null; // 0..1
  const marginKnown = marginPct != null && marginPct > 0;
  const breakevenRoas = marginKnown ? 1 / marginPct : null;
  const targetCpaCents = businessContext.target_cpa_cents ?? null;
  const targetRoas = businessContext.target_roas ?? null;

  let profitable = null;
  if (roas != null) {
    if (breakevenRoas != null) profitable = roas >= breakevenRoas;
    else profitable = roas >= 1; // no margin → at least returning ad spend
  }

  return {
    spend_cents: spendCents,
    cpa_cents: cpaCents,
    roas,
    breakeven_roas: breakevenRoas,
    target_cpa_cents: targetCpaCents,
    target_roas: targetRoas,
    margin_known: marginKnown,
    profitable,
    low_confidence: conversions < MIN_CONVERSIONS_FOR_ECON,
  };
}

export function computeSignificance(campaign) {
  const impressions = campaign.impressions || 0;
  const clicks = campaign.clicks || 0;
  const conversions = campaign.conversions || 0;
  const reasons = [];
  if (impressions < MIN_IMPRESSIONS) reasons.push(`only ${impressions} impressions (need ${MIN_IMPRESSIONS}+)`);
  if (clicks < MIN_CLICKS) reasons.push(`only ${clicks} clicks (need ${MIN_CLICKS}+)`);
  return {
    impressions,
    clicks,
    conversions,
    sufficient: impressions >= MIN_IMPRESSIONS && clicks >= MIN_CLICKS,
    conversions_sufficient: conversions >= MIN_CONVERSIONS_FOR_ECON,
    reasons,
  };
}

/**
 * Categorical signals — hints for the LLM, never a score. Each is a plain flag
 * derived from the math above.
 */
export function detectSignals({ stages, bottleneck, economics, trend, benchmarks, significance }) {
  const signals = [];
  const ctrStage = stages.find((s) => s.key === "clicks");
  const ctr = ctrStage?.rate ?? null;
  const ctrBench = benchmarks.bands.ctr;

  const ctrLow = ctr != null && ctrBench && ctr < ctrBench * 0.6;
  const ctrOk = ctr != null && ctrBench && ctr >= ctrBench * 0.9;

  if (ctrLow) signals.push("low_ctr"); // hook/audience problem
  // Hook is landing but downstream leaks → don't touch creative, fix page/offer.
  if (ctrOk && bottleneck && bottleneck.stage !== "clicks") signals.push("high_ctr_downstream_leak");
  if (bottleneck) signals.push(`leak_${bottleneck.stage}`);

  if (trend?.dormant) signals.push("dormant");
  if (trend?.fatigue) signals.push("fatigue"); // rising frequency + decaying performance

  if (economics.profitable === true && significance.sufficient && (trend?.roasTrend ?? 0) >= -10) {
    signals.push("profitable_stable");
    if ((trend?.roasTrend ?? 0) >= 0) signals.push("scale_candidate");
  }
  if (economics.profitable === false && significance.sufficient && significance.conversions_sufficient) {
    signals.push("unprofitable");
    if (!ctrLow && bottleneck) signals.push("kill_or_fix_candidate");
  }
  return signals;
}

export function summarizeTrend(dailyTrend = {}) {
  const frequencyRecent = dailyTrend.frequencyRecent ?? null;
  const frequencyPrior = dailyTrend.frequencyPrior ?? null;
  const roasTrend = dailyTrend.roasTrend ?? null;
  const daysDormant = dailyTrend.daysDormant ?? null;
  const fatigue =
    frequencyRecent != null && frequencyPrior != null &&
    frequencyRecent > 2.5 && frequencyRecent > frequencyPrior * 1.1 &&
    (roasTrend == null || roasTrend < -10);
  return {
    spendTrendPct: dailyTrend.spendTrendPct ?? null,
    roasTrend,
    frequencyRecent,
    frequencyPrior,
    daysDormant,
    dormant: daysDormant != null && daysDormant > 3,
    fatigue,
  };
}

/**
 * Main entry — assemble the diagnosis from a fetchFreshCampaignData result.
 *
 * @param {object} fresh   - fetchFreshCampaignData() output (lifetime, last7Days, adSetSummaries, adSummaries, dailyTrend, campaignDetail)
 * @param {object} businessContext - { margin_pct, target_cpa_cents, target_roas } (any may be null)
 * @returns {object} diagnosis
 */
export function buildDiagnosis(fresh, businessContext = {}) {
  if (!fresh || (!fresh.lifetime && !fresh.last7Days)) {
    return { status: "no_data", reason: "No metrics returned from Meta." };
  }

  // Prefer the recent window for "what's happening now"; fall back to lifetime.
  const recent = fresh.last7Days?.impressions ? fresh.last7Days : fresh.lifetime;
  const lifetime = fresh.lifetime || recent;

  const significance = computeSignificance(recent);
  const benchmarks = resolveBenchmarks(lifetime);
  const stages = funnelStages(recent);
  const bottleneck = detectBottleneck(stages, benchmarks.bands);
  const economics = computeEconomics(recent, businessContext);
  const trend = summarizeTrend(fresh.dailyTrend);

  // A campaign that isn't actively delivering is a retrospective, not a live
  // optimization. Drives whether the report says "scale/kill" vs "here's how it
  // did and what to carry forward". effectiveStatus is the reliable signal —
  // daysDormant is unreliable under date_preset=maximum (date_stop is today).
  const effectiveStatus = fresh.campaignDetail?.effectiveStatus || null;
  const campaignState = effectiveStatus && effectiveStatus !== "ACTIVE" ? "ended" : "live";

  if (!significance.sufficient) {
    return {
      status: "data_insufficient",
      campaign_state: campaignState,
      window: { source: recent === fresh.last7Days ? "last_7d" : "maximum" },
      significance,
      campaign: compactCampaign(recent, economics),
      funnel: { stages, cvr: safeRate(recent.conversions || 0, recent.clicks || 0), bottleneck: null },
      benchmark: benchmarks,
      trend,
    };
  }

  const signals = detectSignals({ stages, bottleneck, economics, trend, benchmarks, significance });

  return {
    status: "ok",
    campaign_state: campaignState,
    window: { source: recent === fresh.last7Days ? "last_7d" : "maximum" },
    significance,
    campaign: compactCampaign(recent, economics),
    detail: fresh.campaignDetail || null,
    funnel: { stages, cvr: safeRate(recent.conversions || 0, recent.clicks || 0), bottleneck },
    benchmark: benchmarks,
    economics,
    trend,
    // Stable `ref` lets the LLM target an entity without emitting (and possibly
    // hallucinating) a raw Meta id — runOnDemandReport resolves ref → real id.
    ad_sets: (fresh.adSetSummaries || []).slice(0, 8).map((as, i) => ({ ref: `adset:${i}`, ...as })),
    ads: (fresh.adSummaries || []).slice(0, 12).map((ad, i) => ({ ref: `ad:${i}`, ...ad })),
    signals,
  };
}

function compactCampaign(c, economics) {
  return {
    spend_cents: economics.spend_cents,
    impressions: c.impressions || 0,
    clicks: c.clicks || 0,
    conversions: c.conversions || 0,
    conversion_value: c.conversionValue || 0,
    roas: c.roas ?? null,
    cpa_cents: economics.cpa_cents,
    frequency: c.frequency || 0,
  };
}
