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

import { runOperationalChecks } from "./operationalChecks";
import { OBJECTIVE_PROFILES, profileForObjective } from "./objectiveProfiles";

// Default profile when an objective is not given (most exported helpers take a
// profile; sales is the richest, revenue-aware funnel and Blot's core case).
const SALES = OBJECTIVE_PROFILES.sales;

// Significance floors — reused from the analyze_ad_performance tool so the
// whole product speaks one language about "enough data to decide".
export const MIN_IMPRESSIONS = 500;
export const MIN_CLICKS = 20;
// Below this many conversions a CVR / CPA read is directionally weak — we still
// report it but flag low confidence so the LLM hedges instead of acting hard.
export const MIN_CONVERSIONS_FOR_ECON = 10;

function safeRate(numerator, denominator) {
  if (!denominator || denominator <= 0) return null;
  return numerator / denominator;
}

/**
 * Resolve a funnel stage key to its raw count from a metrics window. Entry
 * metrics (impressions/clicks/reach) live at the top level; everything else is
 * a mid-funnel event inside `funnel`. purchases falls back to `conversions`.
 */
function stageCount(window, key) {
  const f = window.funnel || {};
  switch (key) {
    case "impressions": return window.impressions || 0;
    case "clicks": return window.clicks || 0;
    case "reach": return window.reach || 0;
    case "purchases": return f.purchases || window.conversions || 0;
    default: return f[key] || 0; // landing_page_views, add_to_carts, leads, engagement, installs, ...
  }
}

// Result rate for the snapshot's headline rate (e.g. buy rate = purchases /
// clicks). Null for objectives with no meaningful "conversion rate" (awareness).
function resultRate(window, profile) {
  if (!profile.resultRateLabel) return null;
  return safeRate(stageCount(window, profile.resultStage), window.clicks || 0);
}

/**
 * Build the ordered funnel for an objective. Each stage carries its raw count
 * and the conversion rate FROM its prior stage (the entry stage has no rate).
 * Driven by the objective profile so a leads/traffic/awareness campaign gets
 * its real funnel, not the ecom purchase funnel.
 */
export function funnelStages(window, profile = SALES, daily = []) {
  const defs = profile.stages;
  const counts = defs.map((st) => stageCount(window, st.key));
  const lastIdx = defs.length - 1;

  // Surface the stages that matter: always the entry + the result, plus any
  // intermediate that has volume. An intermediate with zero count is dropped ONLY
  // when a later stage has volume (the event just isn't tracked, e.g. instant-form
  // leads have no landing page view). If nothing downstream has volume we keep the
  // skeleton rather than collapse the whole funnel.
  const kept = defs.filter((st, i) => {
    if (!st.from || i === lastIdx || counts[i] > 0) return true;
    return !counts.slice(i + 1).some((c) => c > 0);
  });

  return kept.map((st, i) => {
    const prev = i > 0 ? kept[i - 1] : null;
    const count = stageCount(window, st.key);
    const rate = prev ? safeRate(count, stageCount(window, prev.key)) : null;
    // Benchmark only applies when the shown transition is the canonical one (no
    // upstream stage was dropped); otherwise we show the rate without a grade.
    const standard = prev && prev.key === st.from;
    const series =
      prev && daily.length
        ? daily.map((d) => safeRate(stageCount(d, st.key), stageCount(d, prev.key))).filter((v) => v != null)
        : [];
    return { key: st.key, label: st.label, count, rate, rateKey: standard ? st.rateKey || null : null, series };
  });
}

// Growth comparison granularity follows the window: all-time → month over month,
// two weeks or more → week over week, a week or less → day over day.
function trendComparison(window) {
  if (window === "last_7d") return { unit: "day", compareLabel: "vs yesterday" };
  if (window === "maximum") return { unit: "month", compareLabel: "vs last month" };
  return { unit: "week", compareLabel: "vs last week" };
}

/**
 * The one metric that matters, over time. Revenue objectives trend ROAS
 * (value / spend); cost objectives trend cost per result (spend / results).
 * Returns the daily series (for the sparkline), the target line, and a calendar
 * period-over-period growth delta sized to the window.
 */
export function buildResultTrend(daily = [], profile = SALES, economics = {}, window = "maximum") {
  // Per-day series for the sparkline. Days with no spend/results are dropped.
  const series = daily
    .map((d) => {
      const spendDollars = (d.spend || 0) / 100;
      if (profile.revenue) return spendDollars > 0 ? (d.value || 0) / spendDollars : null;
      const results = stageCount(d, profile.resultStage);
      return results > 0 ? spendDollars / results : null;
    })
    .filter((v) => v != null);

  // Period-over-period growth: bucket the days into months / weeks / days, sum
  // spend + results per bucket, then compare the last two buckets that have data.
  // Aggregating per period (not averaging daily ratios) keeps it accurate when a
  // period is partial, and the labels match what is actually compared.
  const { unit, compareLabel } = trendComparison(window);
  const buckets = new Map();
  for (const d of daily) {
    const ts = d.date ? Date.parse(d.date) : NaN;
    if (Number.isNaN(ts)) continue;
    const key = unit === "day" ? d.date : unit === "month" ? d.date.slice(0, 7) : Math.floor(ts / (86400000 * 7));
    const b = buckets.get(key) || { spend: 0, results: 0, value: 0, ts };
    b.spend += d.spend || 0;
    b.results += stageCount(d, profile.resultStage);
    b.value += d.value || 0;
    if (ts < b.ts) b.ts = ts;
    buckets.set(key, b);
  }
  const periodMetric = (b) =>
    profile.revenue ? (b.spend > 0 ? b.value / (b.spend / 100) : null) : b.results > 0 ? b.spend / 100 / b.results : null;
  const periods = [...buckets.values()].sort((a, b) => a.ts - b.ts).map(periodMetric).filter((v) => v != null);
  const last = periods.length ? periods[periods.length - 1] : null;
  const prev = periods.length > 1 ? periods[periods.length - 2] : null;
  const trendPct = prev != null && prev > 0 && last != null ? Math.round(((last - prev) / prev) * 100) : null;

  // Revenue: up is good. Cost: down is good.
  const tone = trendPct == null ? "flat" : (profile.revenue ? trendPct >= 0 : trendPct <= 0) ? "good" : "bad";

  const target = profile.revenue
    ? economics.breakeven_roas ?? null
    : economics.target_cpa_cents != null ? economics.target_cpa_cents / 100 : null;

  return {
    label: profile.revenue ? "Return on ad spend" : profile.costLabel,
    revenue: profile.revenue,
    series,
    target,
    trend_pct: trendPct,
    compare_label: compareLabel,
    tone,
  };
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
export function resolveBenchmarks(lifetime, profile = SALES, industryBenchmark = null) {
  const defaults = { ...profile.benchmarks };

  // Account-history rates (this campaign's lifetime) — the "vs your average"
  // comparator. Only trusted when there's enough volume to be a real baseline.
  const accountBands = {};
  if ((lifetime?.impressions || 0) >= MIN_IMPRESSIONS * 4) {
    for (const s of funnelStages(lifetime, profile)) {
      if (s.rateKey && s.rate != null && s.rate > 0) accountBands[s.rateKey] = s.rate;
    }
  }

  // Detection bands (used to localize the leak): account history over coarse
  // defaults. The defaults are fine as an internal heuristic but are NOT shown.
  const bands = { ...defaults, ...accountBands };

  // Display meta — ONLY benchmarks we can stand behind get a visible badge:
  //   - account-history stages → "vs your average" (sound, relative)
  //   - the click rate → sourced industry CTR if available (cited, "vs industry")
  // Coarse hardcoded defaults are intentionally NOT given a meta entry.
  const meta = {};
  for (const [rateKey, value] of Object.entries(accountBands)) {
    meta[rateKey] = { value, basis: "account", source: "Your account average", confidence: "high" };
  }
  if (industryBenchmark?.ctr != null && industryBenchmark.ctr > 0) {
    bands.ctr = industryBenchmark.ctr;
    meta.ctr = {
      value: industryBenchmark.ctr,
      basis: "industry",
      source: industryBenchmark.source || "Industry average",
      confidence: industryBenchmark.confidence || "moderate",
    };
  }

  const source = Object.keys(accountBands).length ? "account_history" : "default";
  return { source, bands, meta };
}

/**
 * Unit economics, objective-aware. Revenue objectives (sales) judge ROAS vs a
 * margin break-even. Cost objectives (leads, traffic, app, engagement, awareness)
 * have no revenue, so they are judged on cost per result against a target when
 * one is known; otherwise profitability is left null and the synthesis reports
 * cost + volume without inventing a profit verdict.
 */
export function computeEconomics(window, businessContext = {}, profile = SALES) {
  const results = stageCount(window, profile.resultStage);
  // window.spend is ALREADY in cents (transformInsightsData converts dollars→cents).
  // Multiplying by 100 here was a 100x bug (see generateInferredPlan.js note).
  const spendCents = Math.round(window.spend || 0);
  const resultCostCents = results > 0 ? Math.round(spendCents / results) : null;

  const marginPct = businessContext.margin_pct ?? null; // 0..1
  const marginKnown = marginPct != null && marginPct > 0;
  const targetCpaCents = businessContext.target_cpa_cents ?? null;
  const targetRoas = businessContext.target_roas ?? null;

  let roas = null;
  let breakevenRoas = null;
  let profitable = null;
  if (profile.revenue) {
    roas = window.roas ?? null;
    breakevenRoas = marginKnown ? 1 / marginPct : null;
    if (roas != null) profitable = breakevenRoas != null ? roas >= breakevenRoas : roas >= 1;
  } else if (targetCpaCents != null && resultCostCents != null) {
    profitable = resultCostCents <= targetCpaCents; // hitting the target cost per result
  }

  return {
    spend_cents: spendCents,
    results,
    cpa_cents: resultCostCents, // cost per result (name kept for back-compat with health/UI)
    result_cost_cents: resultCostCents,
    roas,
    breakeven_roas: breakevenRoas,
    target_cpa_cents: targetCpaCents,
    target_roas: targetRoas,
    margin_known: marginKnown,
    revenue: profile.revenue,
    profitable,
    low_confidence: results < MIN_CONVERSIONS_FOR_ECON,
  };
}

/**
 * Significance gate. Click volume only matters when clicks are part of the
 * funnel — awareness/engagement (shallow) campaigns are judged on impression
 * volume alone, so they are not wrongly marked "not enough data" for low clicks.
 */
export function computeSignificance(window, profile = SALES) {
  const impressions = window.impressions || 0;
  const clicks = window.clicks || 0;
  const results = stageCount(window, profile.resultStage);
  const needClicks = !profile.shallow;
  const reasons = [];
  if (impressions < MIN_IMPRESSIONS) reasons.push(`only ${impressions} impressions (need ${MIN_IMPRESSIONS}+)`);
  if (needClicks && clicks < MIN_CLICKS) reasons.push(`only ${clicks} clicks (need ${MIN_CLICKS}+)`);
  return {
    impressions,
    clicks,
    conversions: results,
    sufficient: impressions >= MIN_IMPRESSIONS && (!needClicks || clicks >= MIN_CLICKS),
    conversions_sufficient: results >= MIN_CONVERSIONS_FOR_ECON,
    reasons,
  };
}

/**
 * Categorical signals — hints for the LLM, never a score. Each is a plain flag
 * derived from the math above.
 */
export function detectSignals({ stages, bottleneck, economics, trend, benchmarks, significance }) {
  // profile is implicit in `stages`/`benchmarks`; signals below are objective-safe
  // because revenue/cost verdicts ride on economics.profitable (null when a cost
  // objective has no target → scale/kill signals simply don't fire).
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
 * Per-entity facts. The campaign-level diagnosis says "the campaign leaks at
 * ATC"; to recommend scaling THIS ad set or killing THIS ad the synthesis needs
 * the same facts one level down: CPA, ROAS, profitability, and whether the
 * entity has enough data to judge. Facts, not decisions (feedback_surface_the_llm).
 */
export function attachEntityFacts(entities = [], breakevenRoas = null) {
  return entities.map((e) => {
    const impressions = e.impressions || 0;
    const clicks = e.clicks || 0;
    const conversions = e.conversions || 0;
    const roas = e.roas ?? null;
    let profitable = null;
    if (roas && roas > 0) profitable = breakevenRoas != null ? roas >= breakevenRoas : roas >= 1;
    return {
      ...e,
      cpa_cents: e.costPerResult || null,
      profitable,
      significance: {
        impressions,
        clicks,
        conversions,
        sufficient: impressions >= MIN_IMPRESSIONS && clicks >= MIN_CLICKS,
        conversions_sufficient: conversions >= MIN_CONVERSIONS_FOR_ECON,
      },
    };
  });
}

/**
 * Maturity / running-time context. A 2-day-old campaign in the learning phase
 * and a 30-day-old mature one need opposite advice (wait vs act), so the
 * synthesis gets age + learning state explicitly.
 */
export function summarizeMaturity(fresh) {
  const detail = fresh.campaignDetail || {};
  const adSets = fresh.adSetSummaries || [];
  const learning = adSets.filter((a) => a.isLearning).length;
  return {
    campaign_age_days: detail.activityRatio?.campaignAgeDays ?? null,
    days_with_spend: fresh.dailyTrend?.daysWithSpend ?? null,
    ad_sets_total: adSets.length,
    ad_sets_learning: learning,
    effective_status: detail.effectiveStatus || null,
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
  if (!fresh || (!fresh.lifetime && !fresh.last7Days && !fresh.current)) {
    return { status: "no_data", reason: "No metrics returned from Meta." };
  }

  // Objective profile drives the whole diagnosis: funnel, benchmarks, what counts
  // as a "result", and whether revenue/ROAS even applies.
  const profile = profileForObjective(fresh.campaignDetail?.objective);

  // The window the report reads. When the fetch ran for an explicit window,
  // `current` is set (the key is present even if the window had no delivery, in
  // which case it is null). We must NOT fall back to lifetime then, or a window
  // with no spend would silently show all-time numbers mislabeled as that window.
  const hasWindow = Object.prototype.hasOwnProperty.call(fresh, "current");
  const recent = hasWindow ? fresh.current : (fresh.last7Days?.impressions ? fresh.last7Days : fresh.lifetime);
  // A selected window with no delivery (null OR a zero-filled row from Meta) is
  // "no data in this window" — never fall back to lifetime, or a stopped campaign
  // would show all-time numbers under a recent window.
  const windowEmpty =
    hasWindow && (!recent || ((recent.impressions || 0) === 0 && (recent.clicks || 0) === 0 && (recent.spend || 0) === 0));
  if (windowEmpty || !recent) {
    return {
      status: "no_data",
      reason: hasWindow ? "No delivery in the selected window." : "No metrics returned from Meta.",
      window: { source: fresh.window || null },
    };
  }
  const lifetime = fresh.lifetime || recent;

  const daily = fresh.dailyTrend?.daily || [];
  const significance = computeSignificance(recent, profile);
  const benchmarks = resolveBenchmarks(lifetime, profile, businessContext.industry_benchmark);
  const stages = funnelStages(recent, profile, daily);
  const bottleneck = detectBottleneck(stages, benchmarks.bands);
  const economics = computeEconomics(recent, businessContext, profile);
  const trend = summarizeTrend(fresh.dailyTrend);
  const resultTrend = buildResultTrend(daily, profile, economics, fresh.window || "maximum");

  // A campaign that isn't actively delivering is a retrospective, not a live
  // optimization. Drives whether the report says "scale/kill" vs "here's how it
  // did and what to carry forward". effectiveStatus is the reliable signal —
  // daysDormant is unreliable under date_preset=maximum (date_stop is today).
  const effectiveStatus = fresh.campaignDetail?.effectiveStatus || null;
  const campaignState = effectiveStatus && effectiveStatus !== "ACTIVE" ? "ended" : "live";

  // Operational / critical checks run regardless of significance — a rejected
  // ad or a pixel that is not firing matters even on thin data.
  const operational = runOperationalChecks(fresh);
  const maturity = summarizeMaturity(fresh);
  // Sourced benchmark for the result rate (CVR) — badges the Lead/Buy rate KPI.
  const ib = businessContext.industry_benchmark;
  const resultRateBenchmark =
    ib?.cvr != null && ib.cvr > 0
      ? { value: ib.cvr, source: ib.source || "Benchmark estimate", confidence: ib.confidence || "moderate" }
      : null;
  const objectiveProfile = {
    key: profile.key,
    label: profile.label,
    revenue: profile.revenue,
    result_label: profile.resultLabel,
    result_rate_label: profile.resultRateLabel,
    cost_label: profile.costLabel,
  };

  if (!significance.sufficient) {
    return {
      status: "data_insufficient",
      campaign_state: campaignState,
      objective_profile: objectiveProfile,
      window: { source: fresh.window || (recent === fresh.last7Days ? "last_7d" : "maximum") },
      significance,
      campaign: compactCampaign(recent, economics),
      funnel: { stages, cvr: resultRate(recent, profile), bottleneck: null },
      benchmark: benchmarks,
      trend,
      result_trend: resultTrend,
      result_rate_benchmark: resultRateBenchmark,
      maturity,
      operational: operational.findings,
      signals: operational.signals,
    };
  }

  const signals = [
    ...detectSignals({ stages, bottleneck, economics, trend, benchmarks, significance }),
    ...operational.signals,
  ];

  return {
    status: "ok",
    campaign_state: campaignState,
    objective_profile: objectiveProfile,
    window: { source: fresh.window || (recent === fresh.last7Days ? "last_7d" : "maximum") },
    significance,
    campaign: compactCampaign(recent, economics),
    detail: fresh.campaignDetail || null,
    maturity,
    funnel: { stages, cvr: resultRate(recent, profile), bottleneck },
    benchmark: benchmarks,
    economics,
    trend,
    result_trend: resultTrend,
    result_rate_benchmark: resultRateBenchmark,
    operational: operational.findings,
    // Stable `ref` lets the LLM target an entity without emitting (and possibly
    // hallucinating) a raw Meta id — runOnDemandReport resolves ref → real id.
    // Each entity carries its own facts (CPA, ROAS, profitability, significance)
    // so scale/kill/promote calls are grounded, not eyeballed off raw numbers.
    ad_sets: attachEntityFacts(
      (fresh.adSetSummaries || []).slice(0, 8).map((as, i) => ({ ref: `adset:${i}`, ...as })),
      economics.breakeven_roas,
    ),
    ads: attachEntityFacts(
      (fresh.adSummaries || []).slice(0, 12).map((ad, i) => ({ ref: `ad:${i}`, ...ad })),
      economics.breakeven_roas,
    ),
    signals,
  };
}

function compactCampaign(c, economics) {
  return {
    spend_cents: economics.spend_cents,
    impressions: c.impressions || 0,
    clicks: c.clicks || 0,
    reach: c.reach || 0,
    results: economics.results,
    conversions: economics.results, // back-compat alias; "results" is objective-correct
    conversion_value: c.conversionValue || 0,
    roas: economics.roas ?? null,
    cpa_cents: economics.cpa_cents,
    frequency: c.frequency || 0,
  };
}
