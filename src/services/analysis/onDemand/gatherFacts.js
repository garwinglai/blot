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
import { formatMoney } from "@/lib/utils/money";
import { roundCostCents } from "@/lib/ads/business/mathHelpers";
import { netOfTax } from "@/lib/ads/business/marketProfile";
import { OBJECTIVE_PROFILES, resolveObjectiveProfile, applyResultEvent, costPerResult } from "./objectiveProfiles";
import { actionForEventCode } from "@/services/analysis/metaResultEvents";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";
import { FATIGUE_THRESHOLDS } from "@/playbooks/creativeFatiguePlaybook";

// Default profile when an objective is not given (most exported helpers take a
// profile; sales is the richest, revenue-aware funnel and Blot's core case).
const SALES = OBJECTIVE_PROFILES.sales;

// Significance floors — reused from the analyze_ad_performance tool so the
// whole product speaks one language about "enough data to decide".
export const MIN_IMPRESSIONS = 500;
export const MIN_CLICKS = 20;
// Below this many conversions a CVR / CPA read is directionally weak — we still
// report it but flag low confidence so the LLM hedges instead of acting hard.
import { RESULTS_TO_PRICE_ONE as MIN_CONVERSIONS_FOR_ECON } from "@/lib/ads/business/resultFloors";
import { attachResultOdds } from "./resultOdds";
export { MIN_CONVERSIONS_FOR_ECON };
// A funnel step needs at least this many people reaching it before its drop-off
// rate is trustworthy enough to be called "the leak". A 0-out-of-3 step looks
// catastrophic but is noise — without this floor the bottleneck lands on it.
export const MIN_STAGE_VOLUME = 20;

// Meta's documented learning-phase exit bar: ~50 optimization events per ad set
// per ROLLING 7 days. This is a FACT ABOUT THE PLATFORM, not a Blot opinion or a
// threshold we invented — it is the denominator that turns a daily budget from a
// number into a constraint. Source: Meta Business Help Center, "About the learning
// phase". Reviewed 2026-08.
import { META_LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/resultFloors";
export { META_LEARNING_EVENTS_PER_WEEK };

function safeRate(numerator, denominator) {
  if (!denominator || denominator <= 0) return null;
  return numerator / denominator;
}

/**
 * Resolve a funnel stage key to its raw count from a metrics window. Entry
 * metrics (impressions/clicks/reach) live at the top level; everything else is
 * a mid-funnel event inside `funnel`.
 *
 * purchases falls back to `conversions` ONLY when the window predates `funnel`
 * — see the stage itself for why that distinction is load-bearing.
 */
function stageCount(window, key) {
  const f = window.funnel || {};
  switch (key) {
    case "impressions": return window.impressions || 0;
    // The funnel's "clicks" are LINK clicks (clicks to the site) — the meaningful
    // denominator for the landing-page step. Falls back to all clicks if Meta omits
    // link clicks (older data / some objectives), never to 0.
    case "clicks": return window.linkClicks || window.clicks || 0;
    case "reach": return window.reach || 0;
    /**
     * ⚠️ `??`, NOT `||`. `conversions` is purchases-then-LEADS-then-
     * registrations (first non-zero), so on a `||` a Sales campaign with no
     * purchases and five leads reported "Purchases: 5" — a lead count printed
     * under the word purchases, which is the exact mislabel that made a dead
     * campaign read as a winner elsewhere. The fallback exists for windows
     * built before `funnel` did, so it must fire when the key is ABSENT and
     * never when it is a real, measured 0.
     */
    case "purchases": return f.purchases ?? window.conversions ?? 0;
    default:
      // `event:<action>` — the campaign's ACTUAL optimization event, when it isn't the
      // objective family's default result (applyResultEvent builds this key). The counts
      // live in funnel.events, keyed by Meta action name, and an ABSENT key means Meta
      // reported no row for that event rather than a measured zero. Both read as 0 here
      // because a stage count has to be a number; the distinction is preserved on the
      // fact sheet itself (facts.result_identity.measured) so the prompt can tell the
      // owner "no rows yet" instead of "zero results".
      if (key.startsWith("event:")) return f.events?.[key.slice(6)] || 0;
      return f[key] || 0; // landing_page_views, add_to_carts, leads, engagement, installs, ...
  }
}

/**
 * The same stage, counted on CLICKS ONLY — null when Meta did not report that basis.
 *
 * ⚠️ THIS IS WHAT MAKES A CONVERSION RATE A RATE. `stageCount` returns the reported count, which
 * includes people who SAW the ad and converted without ever clicking (115 of 314 purchases on the
 * live campaign). Dividing that by link clicks puts 37% of the numerator outside the denominator.
 * The entry stages are unattributed counts, so they are the same on either basis.
 */
function stageCountClicked(window, key) {
  if (key === "impressions" || key === "clicks" || key === "reach") return stageCount(window, key);
  const clicked = window?.funnelClicked;
  if (!clicked) return null;
  if (key.startsWith("event:")) {
    const n = clicked.events?.[key.slice(6)];
    return n == null ? null : n;
  }
  const n = clicked[key];
  return n == null ? null : n;
}

// Result rate for the snapshot's headline rate (e.g. buy rate = purchases /
// clicks). Null for objectives with no meaningful "conversion rate" (awareness).
function resultRate(window, profile) {
  if (!profile.resultRateLabel) return null;
  // Divide by the funnel's click basis (link clicks when Meta provides them) so the
  // headline result rate matches the funnel and the benchmark comparison.
  return safeRate(stageCount(window, profile.resultStage), stageCount(window, "clicks"));
}

/**
 * The headline result rate with BOTH HALVES ON ONE BASIS — click-attributed results over clicks.
 *
 * ⚠️ THIS IS THE RATE THAT WAS NOT A RATE. `resultRate` above divides the REPORTED result count,
 * which includes people who saw the ad and never clicked, by a denominator of clicks. Verified live
 * on campaign 120241902917460310: 314 purchases (199 clicked, 115 view-only) over 8,854 link clicks
 * is 3.55%, where the click-consistent figure is 2.25% — and 3.55% is what got graded against the
 * conversion-rate benchmark band. Null when Meta reported no second basis.
 */
function resultRateClicksOnly(window, profile) {
  if (!profile.resultRateLabel) return null;
  const clicked = stageCountClicked(window, profile.resultStage);
  if (clicked == null) return null;
  return safeRate(clicked, stageCount(window, "clicks"));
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
    // Inbound volume (the rate's denominator) — used to gate the bottleneck so a
    // step too few people reached can't be flagged as the leak on noise.
    const inflow = prev ? stageCount(window, prev.key) : null;
    /**
     * ⚠️ A STAGE CAN OUTNUMBER THE STAGE ABOVE IT, AND THE RATE IS THEN OVER 100%. Live campaign
     * 120253211154870310 reports 9,000 link clicks and 9,087 landing page views over the same window
     * — a 101% arrival rate off two honest numbers.
     *
     * ⚠️ THE CAUSE IS NOT ESTABLISHED. Candidates: one click loading the page more than once; a
     * click attributed to a different action type; cross-device, where the click and the load land in
     * different rows. An earlier version of this comment asserted view-through attribution as the
     * cause; that is WRONG as stated, because Meta defines a landing page view as following a click.
     * The overshoot here is 1% (87 events), small enough that several causes fit and none is proven.
     * Do not repeat a mechanism as fact in the read.
     *
     * ⚠️ RELATED AND UNFIXED: insights are requested with NO `action_attribution_windows`, so every
     * action's attribution basis is inherited from each ad set's own `attribution_spec` (Blot's
     * default is 7-day click + 1-day view). A campaign whose ad sets carry different settings is
     * summed across bases, and buildOptimizationSummary reports the FIRST ad set's window as the
     * campaign's without checking they agree.
     *
     * The handling below is right whatever the cause: not capped, because that discards real data,
     * and not hidden, because the read then cannot explain what it is looking at.
     *
     * Capping it would hide real data; quoting "101% of people who clicked reached your page" to an
     * owner who knows what a percentage is costs more trust than the number is worth. So it is
     * flagged and the prompt is told to read it as "essentially everyone" plus the reason, rather
     * than printing a figure that looks like a broken report.
     */
    /**
     * ⚠️ THE SAME RATE WITH BOTH HALVES ON ONE BASIS. `rate` above is the REPORTED count over the
     * inflow, which keeps Ads Manager parity and is the number to show. `rate_clicks_only` divides
     * the click-attributed count by the same clicks — the only version that is arithmetically a
     * rate. On the live campaign the two are 3.55% and 2.25%, and the first is what was being graded
     * against a benchmark band and driving bottleneck detection.
     *
     * Absent (not null) when there is nothing to add: an entry stage, or no reported basis.
     */
    const clickedCount = stageCountClicked(window, st.key);
    const clickedInflow = prev ? stageCountClicked(window, prev.key) : null;
    const rateClicksOnly = clickedCount != null && clickedInflow ? safeRate(clickedCount, clickedInflow) : null;
    return {
      key: st.key, label: st.label, count, rate,
      ...(rate != null && rate > 1 ? { more_than_inflow: true } : {}),
      ...(clickedCount != null && clickedCount !== count ? { count_clicks_only: clickedCount } : {}),
      ...(rateClicksOnly != null && rateClicksOnly !== rate ? { rate_clicks_only: rateClicksOnly } : {}),
      rateKey: standard ? st.rateKey || null : null, series, inflow,
    };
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
      return costPerResult(spendDollars, results, profile);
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
    profile.revenue ? (b.spend > 0 ? b.value / (b.spend / 100) : null) : costPerResult(b.spend / 100, b.results, profile);
  const periods = [...buckets.values()].sort((a, b) => a.ts - b.ts).map(periodMetric).filter((v) => v != null);
  const last = periods.length ? periods[periods.length - 1] : null;
  const prev = periods.length > 1 ? periods[periods.length - 2] : null;
  const trendPct = prev != null && prev > 0 && last != null ? Math.round(((last - prev) / prev) * 100) : null;

  // Revenue: up is good. Cost: down is good.
  const tone = trendPct == null ? "flat" : (profile.revenue ? trendPct >= 0 : trendPct <= 0) ? "good" : "bad";

  // The line is the GOAL the owner was told (the plan's commitment), never a ceiling derived here.
  const target = profile.revenue
    ? economics.goal_roas ?? economics.breakeven_roas ?? null
    : economics.goal_cost_per_result_cents != null ? economics.goal_cost_per_result_cents / 100 : null;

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Format a "YYYY-MM-DD" calendar date as "Jun 23" WITHOUT going through a Date
// (the date is already in the advertiser's calendar — UTC-slicing it would shift
// the day, the timezone bug we've hit before).
function shortDate(d) {
  if (!d) return "";
  const [, m, day] = d.split("-").map(Number);
  return `${MONTHS[(m || 1) - 1]} ${day}`;
}

const WEEK_MS = 86400000 * 7;

// The funnel metrics worth watching over time, per objective: the delivery rates
// (click rate, landing-page rate) settle same-day; the outcome metrics (result
// rate, ROAS / cost per result) lag ~2 days, so the renderer dashes the tail.
function overTimeMetricDefs(profile) {
  const hasLpv = (profile.stages || []).some((s) => s.key === "landing_page_views");
  return [
    { key: "ctr", label: "Click rate", unit: "%", lower_is_better: false, settles: false, rate: (b) => safeRate(b.clicks, b.impressions) },
    hasLpv && { key: "lpv_rate", label: "Landing page rate", unit: "%", lower_is_better: false, settles: false, rate: (b) => safeRate(b.lpv, b.clicks) },
    profile.resultRateLabel && { key: "result_rate", label: profile.resultRateLabel, unit: "%", lower_is_better: false, settles: true, rate: (b) => safeRate(b.results, b.clicks) },
    profile.revenue
      ? { key: "roas", label: "Return on ad spend", unit: "x", lower_is_better: false, settles: true, rate: (b) => (b.spend > 0 ? b.value / (b.spend / 100) : null) }
      : { key: "cpa", label: profile.costLabel, unit: "$", lower_is_better: true, settles: true, rate: (b) => costPerResult(b.spend / 100, b.results, profile) },
  ].filter(Boolean);
}

function emptyBucket(ts, label) {
  return { ts, label, spend: 0, value: 0, impressions: 0, reach: 0, clicks: 0, lpv: 0, results: 0, days: 0 };
}
function addToBucket(b, d, profile) {
  b.spend += d.spend || 0;
  b.value += d.value || 0;
  b.impressions += d.impressions || 0;
  // Reach summed so a bucket's frequency = impressions / reach — the per-week
  // fatigue read for the creative trajectory. Unused by the funnel-over-time view.
  b.reach += d.reach || 0;
  b.clicks += stageCount(d, "clicks");
  b.lpv += stageCount(d, "landing_page_views");
  b.results += stageCount(d, profile.resultStage);
  b.days += 1;
}

/**
 * Bucket a sorted daily series into TRAILING 7-day windows anchored on the most
 * recent day (window 0 = last 7 days, 1 = the 7 before ...), keeping the last
 * `maxWindows`. Trailing (not calendar) weeks so a young entity isn't split on a
 * mid-week boundary. Buckets come back oldest-first; each carries `ts` = the
 * earliest day in the window (for labelling). Shared by the campaign funnel-over-
 * time and the per-creative trajectory so both bucket identically.
 */
function trailingWeekBuckets(rows, profile, maxWindows = 4) {
  const lastTs = Date.parse(rows[rows.length - 1].date);
  const weekMap = new Map();
  for (const d of rows) {
    const ts = Date.parse(d.date);
    const key = Math.floor((lastTs - ts) / WEEK_MS); // 0 = most recent window
    if (key > maxWindows - 1) continue;
    if (!weekMap.has(key)) weekMap.set(key, emptyBucket(ts, null));
    const b = weekMap.get(key);
    addToBucket(b, d, profile);
    if (ts < b.ts) b.ts = ts; // earliest day in the window, for the label
  }
  return [...weekMap.entries()].sort((a, b) => b[0] - a[0]).map(([, b]) => b);
}

/**
 * Funnel performance OVER TIME — the day-over-day (last 7 days) and week-over-week
 * (last 4 weeks) view the owner asked for. Buckets the daily series, sums counts
 * per bucket, then computes each funnel rate from the sums (aggregating counts, not
 * averaging daily ratios, so a partial bucket stays honest). Outcome metrics carry a
 * settling tail; the most recent week is flagged partial when it isn't a full 7 days.
 * Weekly is omitted until there are two weeks to compare (WoW on one week is noise).
 */
export function buildFunnelOverTime(daily = [], profile = SALES) {
  const rows = (daily || []).filter((d) => d?.date).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  if (rows.length < 2) return null;
  const defs = overTimeMetricDefs(profile);
  const SETTLING_DAYS = 2;

  // Daily: the last 7 calendar days present in the series.
  const dailyBuckets = rows.slice(-7).map((d) => {
    const b = emptyBucket(Date.parse(d.date), shortDate(d.date));
    addToBucket(b, d, profile);
    return b;
  });

  // Weekly: the last 4 trailing 7-day windows (oldest first). Trailing windows beat
  // calendar weeks — they never split a young campaign on a mid-week boundary.
  const weekBuckets = trailingWeekBuckets(rows, profile, 4);
  weekBuckets.forEach((b) => { b.label = `Wk ${shortDate(rows.find((r) => Date.parse(r.date) === b.ts)?.date)}`; });

  const series = (buckets, isDaily) =>
    defs.map((def) => {
      const lastIdx = buckets.length - 1;
      const points = buckets.map((b, i) => {
        const v = def.rate(b);
        const val = v == null ? null : def.unit === "%" ? Math.round(v * 1000) / 10 : Math.round(v * 100) / 100;
        // Outcome metrics lag: the last ~2 days daily, or the most recent trailing
        // week (it still contains those un-settled days). Delivery rates never lag.
        const settling = def.settles && (isDaily ? i > lastIdx - SETTLING_DAYS : i === lastIdx);
        return { label: b.label, value: val, settling };
      });
      return { key: def.key, label: def.label, unit: def.unit, lower_is_better: def.lower_is_better, points };
    });

  // Week over week is noise until there are two full weeks of data — gate on span,
  // not bucket count, so a 5-day campaign never shows a weekly delta.
  const showWeekly = rows.length >= 14 && weekBuckets.length >= 2;

  return {
    settling_days: SETTLING_DAYS,
    daily: series(dailyBuckets, true),
    weekly: showWeekly ? series(weekBuckets, false) : null,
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
    // Don't localize the leak on a step too few people reached: a 0/3 drop-off
    // reads as the worst in the funnel but is just thin data, not a real leak.
    if (s.inflow != null && s.inflow < MIN_STAGE_VOLUME) continue;
    const baseline = benchmarks[s.rateKey];
    if (!baseline || baseline <= 0) continue;
    /**
     * ⚠️ GRADED ON THE RATE WHOSE HALVES SHARE ONE BASIS. `s.rate` counts results that include
     * people who never clicked, over a denominator of clicks — so it runs HIGH and hides a real
     * conversion problem. Live campaign 120253211154870310's owner account reported 3.55% where the
     * click-consistent figure was 2.25%: a 58% overstatement on the number that decides whether the
     * leak gets found at all. `rate_clicks_only` is absent when Meta reported no second basis, and
     * then the reported rate is all there is.
     */
    const observed = s.rate_clicks_only ?? s.rate;
    const shortfall = (baseline - observed) / baseline; // >0 means below benchmark
    if (shortfall <= 0) continue;
    if (!worst || shortfall > worst.shortfallPct) {
      worst = {
        stage: s.key,
        label: s.label,
        observed,
        // Says which basis localized the leak, so the read never quotes one and reasons on the other.
        observed_basis: s.rate_clicks_only != null ? "clicks_only" : "as_reported",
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
  // Account-history rates (this campaign's lifetime) — the "vs your average"
  // comparator. Only trusted when there's enough volume to be a real baseline.
  const accountBands = {};
  if ((lifetime?.impressions || 0) >= MIN_IMPRESSIONS * 4) {
    for (const s of funnelStages(lifetime, profile)) {
      if (s.rateKey && s.rate != null && s.rate > 0) accountBands[s.rateKey] = s.rate;
    }
  }

  // Detection bands (used to localize the leak) are GROUNDED ONLY: the campaign's own
  // history plus a sourced industry CTR when available. We deliberately do NOT seed the
  // coarse `profile.benchmarks` defaults — a leak is only called against a benchmark we
  // can stand behind, never a hardcoded guess. A stage with no grounded benchmark isn't
  // flagged deterministically; the LLM still judges it from the raw rates.
  const bands = { ...accountBands };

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
  /**
   * ⚠️ HOW MANY OF THOSE RESULTS CAME FROM A CLICK. The rest SAW the ad and converted without ever
   * clicking it — 115 of 314 purchases on live campaign 120241902917460310, while every one of its
   * 121 leads was click-attributed. So the share is per EVENT and per business; it is never assumed.
   *
   * ⚠️ `results` STAYS THE REPORTED NUMBER. It is what the owner's Ads Manager shows, and a Blot
   * count that disagrees with Ads Manager costs trust in everything else on the page. This is a
   * second lens, not a replacement — and it is the honest answer to "why does Shopify say fewer".
   */
  const resultsClicked = stageCountClicked(window, profile.resultStage);
  // window.spend is ALREADY in cents (transformInsightsData converts dollars→cents).
  // Multiplying by 100 here was a 100x bug, so it must not come back.
  const spendCents = Math.round(window.spend || 0);
  const resultCostCents = results > 0 ? roundCostCents(costPerResult(spendCents, results, profile)) : null;

  const marginPct = businessContext.margin_pct ?? null; // 0..1
  const marginKnown = marginPct != null && marginPct > 0;
  // The plan's two numbers (planGoal.js, via the commitment). The goal is a bar to report
  // against, never a stand-in for profit: `beats_goal` and `profitable` are different questions.
  const goalCostCents = businessContext.goal_cost_per_result_cents ?? null;
  const goalRoas = businessContext.goal_roas ?? null;
  const expectedCostCents = businessContext.expected_cost_per_result_cents ?? null;

  // Per-order revenue for the dollars-based profit view + the break-even-CPA
  // fallback: basket AOV (preferred) → list price (conservative floor). Margin
  // alone is enough for the ROAS verdict (ROAS already carries revenue); AOV/price
  // only matter for the per-order story and for confirming profit when ROAS is
  // missing/untracked.
  // This campaign's OWN realized order value — actual Meta conversion value ÷ purchases.
  // Ground truth for THIS campaign, better than any stored or store-average AOV. Only
  // when there are real purchases; otherwise fall back to the product's AOV (then price).
  const actualAovCents =
    profile.revenue && results > 0 && (window.conversionValue || 0) > 0
      ? Math.round((window.conversionValue / results) * 100)
      : null;
  const revenue = actualAovCents
    ? { cents: actualAovCents, source: "campaign_actual_aov" }
    : resolveRevenuePerOrder({
        product: { aov_cents: businessContext.aov_cents ?? null, price_cents: businessContext.price_cents ?? null },
      });
  // ⚠️ NET OF TAX, when the owner confirmed their prices carry it. Note marginPct
  // here is a 0..1 FRACTION, not 0..100 like everywhere else in the codebase —
  // the netting is on the revenue side, so that difference does not matter here,
  // but it does if you ever move this arithmetic.
  const confirmedTax = businessContext.tax ?? null;
  const revenuePerOrderCents = netOfTax(revenue?.cents ?? null, confirmedTax);

  let roas = null;
  let breakevenRoas = null;
  let breakevenCpaCents = null;
  let profitable = null;
  // For a NON-revenue objective (leads), a confirmed lead-to-sale close rate turns cost
  // per lead into real cost per customer — set when that math is what produced the verdict.
  let closeRateUsed = null;
  let periodsUsed = null;
  let periodsSource = null;
  if (profile.revenue) {
    roas = window.roas ?? null;
    // True break-even is set by margin (1 / margin). Without margin there is no
    // real break-even — a ">= 1" default is wrong (ROAS 1.0 only recovers revenue,
    // not cost of goods, so it would green-light scaling a money-losing campaign).
    breakevenRoas = marginKnown ? 1 / marginPct : null;
    // Break-even cost per purchase = the gross profit each order earns
    // (revenue per order × margin). Spend more than this per purchase and you
    // lose money. Needs margin AND per-order revenue (AOV → price).
    breakevenCpaCents =
      marginKnown && revenuePerOrderCents != null ? Math.round(revenuePerOrderCents * marginPct) : null;

    if (roas != null && breakevenRoas != null) {
      profitable = roas >= breakevenRoas;
    } else if (resultCostCents != null && breakevenCpaCents != null) {
      // ROAS missing/untracked → judge profit on cost per purchase vs the gross
      // profit each purchase earns. This is where AOV/price do their work.
      profitable = resultCostCents <= breakevenCpaCents;
    }
  } else {
    // Non-revenue objective (leads / traffic / app). Judge profit two ways, best first:
    //  1. A confirmed lead-to-sale CLOSE RATE + per-sale gross profit (revenue × margin) gives a
    //     REAL break-even cost per result — e.g. $7 a lead is profitable if a lead is worth $23 of
    //     gross profit at a 30% close rate. This is what the owner's answered close-rate fact unlocks.
    //  2. Otherwise it is UNPRICED and stays null. Hitting the goal is `beats_goal`, not profit.
    const closeRate = businessContext.lead_close_rate ?? null; // 0..1
    const perSaleRevenueCents = netOfTax(businessContext.aov_cents ?? businessContext.price_cents ?? null, confirmedTax);
    /**
     * ⚠️ HOW MANY TIMES THAT SALE PAYS. `perSaleRevenueCents` is ONE purchase, or on a subscription
     * ONE billing period — so `gross x close_rate` alone is a customer's FIRST MONTH, and calling
     * that the break-even understates it by however long people stay. On Blot's own product
     * ($59/mo, 75% margin, a quarter of trials converting) it lands on $11.06 a lead, which is the
     * same wrong number the plan side used to guess, reached independently here. A campaign hitting
     * a $61.70 goal reads as losing money against it.
     *
     * Defaults to 1, so a one-off purchase is unchanged and a subscription with nothing stated
     * behaves exactly as before. `retained_periods_source` says which it is, because "one period"
     * is an ASSUMPTION on a recurring product and the read must be able to say so out loud.
     * The owner's answer arrives as the `retained_periods` durable fact — see confirmedFacts.js.
     */
    // ⚠️ WHAT A CUSTOMER IS WORTH, SAVED ON THE PRODUCT, WINS (2026-11-03). It already is the whole
    // stay, so it counts once: the same number setup priced the plan on.
    const savedValueCents = netOfTax(businessContext.customer_value_cents ?? null, confirmedTax);
    const rawPeriods = Number(businessContext.retained_periods);
    const statedPeriods = savedValueCents ? null : Number.isFinite(rawPeriods) && rawPeriods > 0 ? rawPeriods : null;
    const periods = statedPeriods ?? 1;
    const perCustomerCents = savedValueCents || perSaleRevenueCents;
    if (closeRate > 0 && marginKnown && perCustomerCents != null) {
      const grossProfitPerSaleCents = perCustomerCents * marginPct;
      breakevenCpaCents = Math.round(grossProfitPerSaleCents * closeRate * periods); // break-even cost per result
      closeRateUsed = closeRate;
      periodsUsed = periods;
      periodsSource = savedValueCents ? "saved_on_product" : statedPeriods ? "owner_provided" : "assumed_one_period";
      if (resultCostCents != null) profitable = resultCostCents <= breakevenCpaCents;
    }
  }

  // Against the goal: ROAS on a sales campaign that tracks it, cost per result otherwise.
  const beatsGoal = profile.revenue && roas != null && goalRoas != null ? roas >= goalRoas
    : resultCostCents != null && goalCostCents != null ? resultCostCents <= goalCostCents
      : null;

  /**
   * The cost of a result on each basis. ⚠️ A RANGE, NOT A CORRECTION — the truth sits between them
   * and which end you believe is a judgment about how much credit Meta has earned, not a fact.
   * Live: $39.53 as reported, $62.37 on clicks alone. No threshold is applied and none should be:
   * high view-through can mean real brand demand or Meta over-crediting sales that would have
   * happened anyway, and that call needs the business in front of it.
   */
  const viewedOnly = resultsClicked != null && results != null ? Math.max(0, results - resultsClicked) : null;
  const clickedCostCents = resultsClicked > 0 ? Math.round(spendCents / resultsClicked) : null;

  return {
    spend_cents: spendCents,
    results,
    // Absent, not null, when there is no second basis to report — so its presence IS the finding.
    ...(resultsClicked != null ? {
      results_clicked: resultsClicked,
      results_viewed_only: viewedOnly,
      results_viewed_only_pct: results > 0 ? Math.round((viewedOnly / results) * 100) : null,
      result_cost_clicks_only_cents: clickedCostCents,
      // Enough of both to be worth a sentence — the same floor everything else here uses.
      attribution_split_readable: results >= MIN_CONVERSIONS_FOR_ECON,
    } : {}),
    cpa_cents: resultCostCents, // cost per result (name kept for back-compat with health/UI)
    result_cost_cents: resultCostCents,
    roas,
    breakeven_roas: breakevenRoas,
    breakeven_cpa_cents: breakevenCpaCents,
    // Break-even cost per result for a non-revenue objective, when a close rate made it computable.
    break_even_result_cost_cents: !profile.revenue ? breakevenCpaCents : null,
    close_rate: closeRateUsed,
    close_rate_source: closeRateUsed != null ? (businessContext.close_rate_source || "owner_provided") : null,
    // ⚠️ `assumed_one_period` means the break-even above is a customer's FIRST period only, so it
    // is a FLOOR, not the real bar. The read says so and asks; the answer raises it.
    retained_periods: periodsUsed,
    retained_periods_source: periodsSource,
    revenue_per_order_cents: revenuePerOrderCents,
    revenue_per_order_source: revenue?.source ?? null,
    goal_cost_per_result_cents: goalCostCents,
    goal_roas: goalRoas,
    expected_cost_per_result_cents: expectedCostCents,
    beats_goal: beatsGoal,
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
 * How many people you PAID FOR never reached the page at all.
 *
 * ⚠️ THIS IS THE ONLY MEASUREMENT OF PAGE SPEED THAT IS NOT A SIMULATION. A
 * Lighthouse score is one robot's prediction on a throttled connection; this is
 * the owner's own audience, on their own phones, on their own network, counted by
 * Meta. Every one of these people cost money and none of them read a word.
 *
 * Paired with the speed reading on purpose. "Your page takes 5.1 seconds" invites
 * an argument about test conditions; "18 of your 62 clicks left before it drew,
 * about $99" does not, and it is the same finding with the receipt attached.
 *
 * ⚠️ DIVIDE BY LINK CLICKS, NEVER ALL CLICKS. `clicks` counts reactions, comments,
 * expands and profile taps, none of which ever open the page, so using it would
 * manufacture a leak on every campaign that got engagement.
 *
 * lpv ABOVE clicks is not an error and not a negative loss — Meta credits some
 * landing page views to view-through and other click types. It means nobody was
 * lost, which is worth saying rather than hiding.
 */
export const MIN_ARRIVAL_CLICKS = 25;

export function pageArrivalLoss(window, spendCents = 0, expectedRate = null) {
  const clicks = window?.linkClicks ?? window?.clicks ?? 0;
  const views = window?.funnel?.landing_page_views ?? null;
  // No landing-page-view event at all (an instant form, an app, an untagged page)
  // is unknown, not zero. Saying "everyone bounced" there would be a lie.
  if (views == null || clicks < MIN_ARRIVAL_CLICKS) return null;
  const lost = Math.max(0, clicks - views);
  const rate = views / clicks;
  /**
   * ⚠️ SOME OF THIS LOSS IS NORMAL AND SAYING OTHERWISE IS AN INVENTED FINDING.
   * People mis-tap, change their mind, or lose signal; every campaign ever run
   * loses a slice between the click and the page. The live campaign lost 28% and
   * its benchmark is 30%, so it was performing ABOVE par — and an unconditional
   * "17 clicks wasted, $93" would have opened its report with an alarm about a page
   * that was doing fine. That is exactly the invented finding this file's own
   * prompt warns costs the owner real work and costs Blot their trust.
   *
   * So the finding is the EXCESS over what the benchmark predicts, not the raw
   * loss, and `worse_than_expected` is what licenses anyone to raise it at all.
   * 10% relative keeps normal jitter from tripping it.
   */
  const excess = expectedRate > 0 ? Math.max(0, Math.round((expectedRate - rate) * clicks)) : null;
  return {
    link_clicks: clicks,
    page_views: views,
    lost,
    lost_pct: Math.round((lost / clicks) * 100),
    wasted_cents: Math.round((spendCents * lost) / clicks),
    // What a normal page on this account loses, for comparison. null when unknown.
    expected_pct: expectedRate > 0 ? Math.round((1 - expectedRate) * 100) : null,
    worse_than_expected: expectedRate > 0 ? rate < expectedRate * 0.9 : null,
    // People lost BEYOND normal, and what only they cost. The honest size of the
    // problem when there is one.
    excess_lost: excess,
    excess_wasted_cents: excess != null && clicks > 0 ? Math.round((spendCents * excess) / clicks) : null,
  };
}

// Minimum days of delivery before a campaign's numbers are a learning, not a
// single-day blip. Kept with the other significance floors so the record gate
// reads from one place.
export const MIN_LEARNING_DAYS = 3;

/**
 * Numbers that cannot both be true.
 *
 * ⚠️ THE FACT SHEET HAS NEVER ONCE CHECKED ITS OWN ARITHMETIC, AND A LIE IN THE
 * INPUT SURVIVES EVERY STAGE OF THE READ. A campaign reporting more results than
 * clicks to the site produces a beautiful cost per result, a healthy funnel and a
 * confident verdict, all of them downstream of a number that is impossible. The
 * model will not catch it: given a fact sheet, its job is to interpret it, and an
 * impossible ratio interprets as an excellent one.
 *
 * ⚠️ ONLY IMPOSSIBILITIES LIVE HERE, NEVER "UNUSUAL". A ceiling on what counts as
 * a believable click rate would be a number we made up, and a made-up threshold
 * that fires on a genuinely great campaign teaches the owner to ignore the ones
 * that are real. Judging whether a possible number is also a plausible one is the
 * model's job, and it already has the benchmarks to do it.
 *
 * Returns null when everything is consistent, so the field's PRESENCE is the
 * signal and a healthy campaign spends no prompt on it.
 */
export function checkPlausibility(window, profile = SALES, optimization = null) {
  const impressions = window.impressions || 0;
  const linkClicks = stageCount(window, "clicks");
  const lpv = stageCount(window, "landing_page_views");
  const results = stageCount(window, profile.resultStage);
  const flags = [];
  const impossible = (what, detail) => flags.push({ what, detail });

  if (linkClicks > impressions && impressions > 0) {
    impossible(
      "more clicks than impressions",
      `${linkClicks} clicks against ${impressions} impressions. Nobody can click an ad they were never shown.`,
    );
  }
  if (lpv > linkClicks && linkClicks > 0) {
    impossible(
      "more page loads than clicks",
      `${lpv} landing page views against ${linkClicks} link clicks. The page loaded more often than anyone tapped through to it, which usually means the pixel is firing on something other than a real arrival.`,
    );
  }
  // Not for a shallow objective: on awareness/engagement the "result" IS the
  // impression-side event, so it outnumbering clicks is normal, not broken.
  if (!profile.shallow && profile.resultStage !== "clicks" && results >= linkClicks && results > 0 && linkClicks > 0) {
    impossible(
      `at least as many ${(profile.resultLabel || "result").toLowerCase()}s as clicks`,
      `${results} results against ${linkClicks} link clicks — every single visitor converting, or more. View-through conversions can lift this above the click count honestly, but it is far more often an event firing on a click or a page view rather than on a completed conversion.`,
    );
  }
  // ⚠️ THE SHEET CONTRADICTING ITS OWN IDENTITY, not just its arithmetic. On 2026-08-26 a
  // fact sheet shipped `conversion_event: "Lead"` and `result_label: "Purchase"` in the
  // same object: the campaign node had failed to load, the objective silently defaulted to
  // ecom, and the analyzer counted purchases on a lead campaign and reported zero. The
  // arithmetic checks above all passed, because zero purchases genuinely is zero purchases.
  //
  // resolveObjectiveProfile + applyResultEvent now make this state very hard to reach, so
  // this exists as a tripwire rather than a workaround: if it ever fires, the result count
  // is measuring something the campaign did not buy, and that is worth more than any
  // verdict computed from it.
  const eventLabel = optimization?.conversion_event || null;
  const expected = actionForEventCode(optimization?.event_code || eventLabel);
  const stage = String(profile.resultStage || "");
  if (expected && eventLabel && !profile.shallow) {
    const countingExpected = stage === `event:${expected}` || stage === expected || stage === `${expected}s`;
    if (!countingExpected) {
      impossible(
        "the result being counted is not the result being bought",
        `This campaign optimizes for ${eventLabel}, but its results are being counted as `
        + `${(profile.resultLabel || stage || "something else").toLowerCase()}. Every cost-per-result, rate and `
        + `verdict below is measured against an event the campaign never optimized for, so none of them describe it.`,
      );
    }
  }
  if (!flags.length) return null;
  return {
    flags,
    verdict:
      "At least one number here contradicts another, so the conversion figures cannot be taken at face value "
      + "until it is explained. Read delivery normally and treat anything computed from results as suspect.",
  };
}


/**
 * When this campaign will have enough data to judge, at the pace it is running.
 *
 * ⚠️ "NOT ENOUGH DATA YET" IS A DEAD END AND A DATE IS NOT. A campaign one day in
 * with 500 impressions gets the same honest verdict either way, but one of them
 * leaves the owner with nothing to do except refresh the page and worry — which
 * is exactly when people kill a campaign that was never given a chance, or double
 * a budget off a single day's noise. The floors are already known and so is the
 * daily pace, so the wait is arithmetic, and saying it out loud is the difference
 * between "come back Thursday" and "I can't tell you anything".
 *
 * ⚠️ IT PROJECTS DELIVERY AND ECONOMICS SEPARATELY, because they become readable
 * days or weeks apart. Delivery (is the creative landing) settles on impressions
 * and clicks within a day or two; cost per result needs enough RESULTS, which on
 * a small budget can be a fortnight away. Collapsing them into one "ready" flag
 * either gags a creative read that was already valid, or blesses a cost-per-result
 * verdict computed on two conversions.
 *
 * ⚠️ AND IT PROJECTS `optimization` SEPARATELY AGAIN, BECAUSE THAT ONE MAY NEVER
 * ARRIVE. Everything above measures against OUR floors — enough data for BLOT to
 * read. That is a timing question and it always resolves. Whether META can optimize
 * the campaign is a different question with a different shape: an ad set under ~50
 * events a week never exits learning no matter how long it runs. Measured live on a
 * $25/day fixture, both halves above returned `readable: true` with `gaps: []` — so
 * the method's "can I trust it yet" step answered YES and the read sailed past the
 * single biggest structural fact about the account, that neither ad set can ever be
 * optimized at that budget. Blot was not ignoring the pace; nothing in the readiness
 * block it consults had ever heard of it. Hence a third member here rather than a
 * louder instruction elsewhere: "not yet" and "not ever" are different answers and
 * they belong side by side, in the block the method already reads.
 *
 * Rates are per day OF DELIVERY, not per calendar day, so a campaign that only
 * spends on weekdays is not projected as if it ran through the weekend. `null`
 * days_to_go means the metric is not accruing at all — no date can be honest then.
 */
export function projectReadiness(significance, daysWithSpend, profile = SALES) {
  if (!daysWithSpend || daysWithSpend < 1) return null;
  const gap = (measures, metric, have, need) => {
    if (have >= need) return null;
    const perDay = have / daysWithSpend;
    return {
      measures,
      metric,
      have,
      need,
      per_day: Math.round(perDay * 100) / 100,
      days_to_go: perDay > 0 ? Math.ceil((need - have) / perDay) : null,
    };
  };
  const gaps = [
    gap("delivery", "impressions", significance.impressions, MIN_IMPRESSIONS),
    profile.shallow ? null : gap("delivery", "clicks", significance.clicks, MIN_CLICKS),
    gap("cost per result", "results", significance.conversions, MIN_CONVERSIONS_FOR_ECON),
  ].filter(Boolean);
  const waitFor = (measures) => {
    const open = gaps.filter((g) => g.measures === measures);
    if (!open.length) return { readable: true, days_to_go: 0 };
    // One unknowable gap makes the whole projection unknowable — a date built by
    // ignoring the metric that is not moving is the confident wrong answer.
    if (open.some((g) => g.days_to_go == null)) return { readable: false, days_to_go: null };
    return { readable: false, days_to_go: Math.max(...open.map((g) => g.days_to_go)) };
  };
  return {
    days_of_delivery: daysWithSpend,
    delivery: waitFor("delivery"),
    economics: waitFor("cost per result"),
    // Can META optimize this at all, vs. can BLOT read it yet. `significance.conversions`
    // is already the window's result count, so this needs no extra input — the fact was
    // always derivable here and simply had no home. Deliberately carries NO days_to_go:
    // the bar is a rolling weekly rate, so a shortfall is a standing state, not a wait.
    optimization: learningPace(significance.conversions, daysWithSpend),
    gaps,
  };
}


/**
 * Delivery pace measured against Meta's learning-phase bar.
 *
 * ⚠️ THIS IS THE FACT THAT MAKES A BUDGET LEGIBLE, AND WITHOUT IT THE SAME ADVICE
 * IS RIGHT AT $600/DAY AND RUINOUS AT $25/DAY. The fact sheet already carries the
 * budget (`detail.dailyBudget`, `ad_sets[].dailyBudget`) — what it never carried is
 * what that budget BUYS in the only currency Meta's optimizer counts: optimization
 * events per rolling week. An ad set delivering 3.5 results a week is at 7% of the
 * bar and will not exit learning no matter how long it runs, so its per-ad cost
 * numbers are permanently noise and any split makes it worse. One delivering 86 a
 * week clears the bar in days and every per-entity comparison is fair game.
 *
 * ⚠️ IT IS A RATE AGAINST A ROLLING WINDOW, NOT A TOTAL TO SAVE UP TO. That is why
 * there is no "days to reach the bar": at a pace below 50/week you never reach it,
 * you only sustain a shortfall. `delivery_multiple_to_bar` is the honest form of the
 * gap — "this needs about 14x the delivery it is getting" — and it is deliberately
 * NOT expressed as a budget prescription, because whether to buy that delivery,
 * optimize for a cheaper event, consolidate ad sets, or accept a delivery-only read
 * is a judgment call with the tradeoffs sitting in the rest of the sheet.
 *
 * Facts, not decisions (feedback_surface_the_llm): no verdict, no flag, no
 * "judge this on delivery instead" instruction. The arithmetic is stated and the
 * model draws the conclusion.
 *
 * @param {number} results       result events in the window
 * @param {number} daysWithSpend days of ACTUAL delivery behind those results
 */
export function learningPace(results, daysWithSpend) {
  if (!daysWithSpend || daysWithSpend < 1) return null;
  const perWeek = ((results || 0) / daysWithSpend) * 7;
  return {
    // The denominator, stated, so a pace read off 2 days is visibly a pace read off
    // 2 days — and an ad set that launched late is not mistaken for one that stalled.
    days_of_delivery: daysWithSpend,
    results_per_week_at_pace: Math.round(perWeek * 10) / 10,
    bar_per_week: META_LEARNING_EVENTS_PER_WEEK,
    pct_of_bar: Math.round((perWeek / META_LEARNING_EVENTS_PER_WEEK) * 100),
    // null when nothing is accruing — a multiple built by dividing by zero is the
    // confident wrong answer, same rule projectReadiness follows for days_to_go.
    delivery_multiple_to_bar:
      perWeek > 0 ? Math.round((META_LEARNING_EVENTS_PER_WEEK / perWeek) * 10) / 10 : null,
  };
}

// Objectives whose result is a discrete, off-platform conversion (pixel/SDK) —
// their learning is a cost-per-result, so it needs enough RESULT events to not be
// noise. Upper-funnel objectives (traffic/awareness/engagement) ride the delivery
// floor: their learning is CPM/CPC/CTR/reach/frequency, which stabilize with
// impressions and clicks, not with a small result count.
const CONVERSION_OBJECTIVES = new Set(["sales", "leads", "app"]);

/**
 * Is a campaign's LIVE read strong enough to attempt a provisional learning?
 * Reads the significance booleans (window-based) — delivery must be real for
 * every objective; conversion objectives also need enough results. The cheap
 * pre-filter so we don't do genome work on a thin live campaign.
 */
export function isRecordableLearning(significance, profile = SALES) {
  if (!significance?.sufficient) return false;
  return CONVERSION_OBJECTIVES.has(profile?.key) ? !!significance.conversions_sufficient : true;
}

/**
 * The AUTHORITATIVE record floor, applied to the aggregated actuals right before a
 * learning is written (works for any objective). Delivery real for all + enough
 * days; conversion objectives also need enough of their result event.
 * @param {{impressions?:number, clicks?:number, result_count?:number, days_with_data?:number}} m
 */
export function meetsLearningFloor(m = {}, profile = SALES) {
  const { impressions = 0, clicks = 0, result_count = 0, days_with_data = 0 } = m;
  if (days_with_data < MIN_LEARNING_DAYS) return false;
  if (impressions < MIN_IMPRESSIONS) return false;
  if (!profile.shallow && clicks < MIN_CLICKS) return false;
  if (CONVERSION_OBJECTIVES.has(profile?.key) && result_count < MIN_CONVERSIONS_FOR_ECON) return false;
  return true;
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
  // Revenue campaign we cannot judge for profit — no margin and no ROAS target.
  // Tells the synthesis to report ROAS but withhold a profit verdict and to lead
  // toward linking the product, never toward scaling on ROAS alone.
  if (economics.revenue && economics.profitable == null && economics.margin_known === false) {
    signals.push("profit_unconfirmed_no_margin");
  }
  return signals;
}

export function summarizeTrend(dailyTrend = {}) {
  const frequencyRecent = dailyTrend.frequencyRecent ?? null;
  const frequencyPrior = dailyTrend.frequencyPrior ?? null;
  const roasTrend = dailyTrend.roasTrend ?? null;
  const daysDormant = dailyTrend.daysDormant ?? null;
  // Frequency floor for the fatigue signal comes from the ONE cited source
  // (creativeFatiguePlaybook), not a second inline magic number — so the analyzer's
  // fatigue read and the rest of the app agree on what "fatigued" means.
  const fatigue =
    frequencyRecent != null && frequencyPrior != null &&
    frequencyRecent > FATIGUE_THRESHOLDS.FREQ_PROSPECTING && frequencyRecent > frequencyPrior * 1.1 &&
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

// Resolve a funnel stage key to its count on an ENTITY's own raw funnel (the
// entityFunnel shape: counts + link_clicks). Mirrors stageCount but reads the
// entity object, using LINK clicks for the click stage (only link clicks load
// the page), so a per-ad lpv rate isn't deflated by reactions/comments.
function entityStageCount(rf, key) {
  switch (key) {
    case "impressions": return rf.impressions || 0;
    case "clicks": return rf.link_clicks || rf.clicks || 0;
    case "purchases": return rf.purchases || 0;
    default: return rf[key] || 0;
  }
}

/**
 * Grade a single entity's (ad or ad set) OWN funnel — the data behind the per-ad
 * worklist. Stages the entity's raw counts against the objective's stage template,
 * computes the rate from the prior stage, grades each step against the SAME campaign
 * benchmark band (above / below), and flags whether the step had enough inflow to
 * judge (so a rate off 3 clicks reads as 'too thin', never a leak). `weak_stage` is
 * the worst benchmarked step with real volume — the localized leak for THIS entity.
 * Facts, not decisions: the model decides the move (feedback_surface_the_llm).
 */
export function gradeEntityFunnel(rawFunnel, profile = SALES, benchmarks = {}) {
  if (!rawFunnel) return null;
  const meta = benchmarks.meta || {};
  const defs = profile.stages;
  const stages = [];
  let weak = null;
  defs.forEach((st, i) => {
    const count = entityStageCount(rawFunnel, st.key);
    const prev = i > 0 ? defs[i - 1] : null;
    const prevCount = prev ? entityStageCount(rawFunnel, prev.key) : null;
    const rate = prevCount && prevCount > 0 ? count / prevCount : null;
    // Benchmark applies only to the canonical transition (prior stage is the one the
    // rate is defined against); otherwise show the rate without a grade.
    const rateKey = prev && prev.key === st.from ? st.rateKey || null : null;
    const band = rateKey ? meta[rateKey] : null;
    const enoughVolume = prevCount != null && prevCount >= MIN_STAGE_VOLUME;
    const position = band && rate != null && enoughVolume ? (rate >= band.value ? "above" : "below") : null;
    stages.push({
      key: st.key,
      label: st.label,
      count,
      rate,
      rateKey,
      benchmark: band ? { value: band.value, basis: band.basis || null, position } : null,
      enough_volume: enoughVolume,
    });
    if (position === "below") {
      const shortfall = (band.value - rate) / band.value;
      if (!weak || shortfall > weak.shortfall) weak = { stage: st.key, shortfall };
    }
  });
  // weak_shortfall = how far below benchmark the weak step is (0-1). Lets callers rank a SEVERE
  // leak above a marginal one — e.g. the landing-page audit targets the biggest money-leak, not
  // just the highest spender (a winner's worst relative step shouldn't win that race).
  return { stages, weak_stage: weak ? weak.stage : null, weak_shortfall: weak ? weak.shortfall : null };
}

/**
 * Maturity / running-time context. A 2-day-old campaign in the learning phase
 * and a 30-day-old mature one need opposite advice (wait vs act), so the
 * synthesis gets age + learning state explicitly.
 */
// Meta's learning_stage_info.status: LEARNING (in learning) / SUCCESS (exited) /
// FAIL (Learning Limited — never hit ~50 conv/week, stuck under-optimized).
export function isLearningLimited(status) {
  return !!status && (status === "FAIL" || /LIMIT/i.test(status));
}

// Ad-account health for the prompt — money as formatted strings so the model can't read
// raw cents (spendCap 20000) as whole units (20,000). is_spend_limit_reached / can_deliver
// stay booleans so the model never infers the cap was "raised" from a number alone.
//
// ⚠️ FORMATTED IN THE ACCOUNT'S OWN CURRENCY. This block already reported
// `currency: "EUR"` one line below a `spend_cap: "$3,400.00"` — a direct
// contradiction inside a single object, and the model followed the symbol.
function formatAccountForPrompt(acct) {
  if (!acct) return null;
  const d = (c) => (c == null ? null : formatMoney(c, acct.currency || "USD", { precision: "exact" }));
  // Room left under the cap, computed here so the model never has to subtract (and never
  // mistakes a cap that still has headroom for one that's been hit). null when no cap is set.
  const capRemaining =
    acct.spendCap != null && acct.amountSpent != null
      ? Math.max(0, acct.spendCap - acct.amountSpent)
      : null;
  return {
    id: acct.id ?? null,
    name: acct.name ?? null,
    account_status: acct.accountStatus ?? null,
    currency: acct.currency ?? null,
    spend_cap: d(acct.spendCap),
    amount_spent: d(acct.amountSpent),
    cap_remaining: d(capRemaining),
    balance: d(acct.balance),
    is_spend_limit_reached: acct.isSpendLimitReached ?? null,
    can_deliver: acct.canDeliver ?? null,
    delivery_issue: acct.deliveryIssue ?? null,
    disable_reason: acct.disableReason ?? null,
  };
}

export function summarizeMaturity(fresh) {
  const detail = fresh.campaignDetail || {};
  const adSets = fresh.adSetSummaries || [];
  const learning = adSets.filter((a) => a.isLearning).length;
  const limited = adSets.filter((a) => isLearningLimited(a.learningStatus)).length;
  // Budget structure: CBO (Advantage+ Campaign Budget) = budget lives at the campaign
  // and no ad set carries its own. Drives whether scaling is a campaign- or ad-set-level
  // move (Meta best practice). null when we can't tell.
  const campaignBudget = (detail.dailyBudget || 0) > 0 || (detail.lifetimeBudget || 0) > 0;
  const adSetBudget = adSets.some((a) => (a.dailyBudget || 0) > 0 || (a.lifetimeBudget || 0) > 0);
  return {
    campaign_age_days: detail.activityRatio?.campaignAgeDays ?? null,
    days_with_spend: fresh.dailyTrend?.daysWithSpend ?? null,
    ad_sets_total: adSets.length,
    ad_sets_learning: learning,
    ad_sets_limited: limited,
    effective_status: detail.effectiveStatus || null,
    is_cbo: campaignBudget ? !adSetBudget : null,
    bid_strategy: detail.bidStrategy || null,
  };
}

/**
 * Per-entity hierarchy with budget share. Ad sets carry their share of campaign
 * spend (exposes misallocation) + learning state; ads carry their share of their
 * ad set's spend and a ref to the parent ad set (matched by name — the only
 * linkage Meta's per-ad insights give us). reason() groups ads under their ad set
 * from adset_ref to present the tree; guard() resolves refs off the flat arrays.
 */
function buildEntityHierarchy(fresh, economics) {
  const campaignSpend = economics.spend_cents || 0;
  // Days of delivery behind the window. Campaign-level because Meta's per-ad-set
  // insights don't carry a delivery-day count — so an ad set that launched LATER
  // than the campaign reads slow here. `days_of_delivery` travels inside the pace
  // block for exactly that reason: the denominator is visible and can be discounted.
  const daysWithSpend = fresh.dailyTrend?.daysWithSpend ?? 0;
  const adSets = attachEntityFacts(
    (fresh.adSetSummaries || []).slice(0, 8).map((as, i) => ({ ref: `adset:${i}`, ...as })),
    economics.breakeven_roas,
  ).map((as) => ({
    ...as,
    pct_of_campaign_spend: campaignSpend > 0 ? Math.round(((as.spend || 0) / campaignSpend) * 100) : null,
    learning_state: as.learningStatus || (as.isLearning ? "learning" : null),
    // What THIS ad set's budget is actually buying, against the bar it has to clear.
    // Attached per ad set because the learning phase is an ad-set-level mechanic —
    // a campaign clearing the bar in aggregate can be three ad sets that each never will.
    learning_pace: learningPace(as.conversions, daysWithSpend),
    // Who this ad set's money reached (age, gender, country, region), the evidence an audience
    // or location move on it stands on. null when Meta returned no split.
    segments: summarizeSegments((fresh.breakdowns || []).filter((r) => r.entity_type === "adset" && r.entity_id === as.id)),
  }));
  const ads = attachEntityFacts(
    (fresh.adSummaries || []).slice(0, 12).map((ad, i) => ({ ref: `ad:${i}`, ...ad })),
    economics.breakeven_roas,
  ).map((ad) => {
    // Match on the ad-set id (stable), falling back to name only when an id is
    // missing — name matching mis-parents ads when two ad sets share a name.
    const parent =
      adSets.find((as) => as.id && ad.adsetId && as.id === ad.adsetId) ||
      adSets.find((as) => as.name && ad.adsetName && as.name === ad.adsetName) ||
      null;
    const parentSpend = parent?.spend || 0;
    return {
      ...ad,
      adset_ref: parent?.ref || null,
      // The event this ad's results count, inherited from its ad set — so the model
      // reads "$2 per Purchase" directly, no ad → ad set lookup, and never mixes up
      // events when sibling ad sets optimize for different ones.
      conversion_event: parent?.optimization?.conversion_event || null,
      pct_of_adset_spend: parentSpend > 0 ? Math.round(((ad.spend || 0) / parentSpend) * 100) : null,
    };
  });
  return { adSets, ads };
}

/**
 * Campaign-level optimization rollup. The conversion event lives per ad set (or on
 * the campaign for Advantage+ Shopping). Surfaces the dominant event + whether every
 * ad set agrees — when they don't, the result counts mix different events (some
 * purchases, some add-to-carts) and aren't comparable across ad sets.
 */
function buildOptimizationSummary(campaignDetail, adSets = []) {
  const perAdSet = (adSets || []).map((as) => as.optimization).filter(Boolean);
  const events = perAdSet.map((o) => o.conversion_event).filter(Boolean);
  const goals = perAdSet.map((o) => o.goal).filter(Boolean);
  const campaignOpt = campaignDetail?.optimization || null;
  const uniqEvents = [...new Set(events)];
  const dominantEvent = uniqEvents[0] || campaignOpt?.conversion_event || null;
  const dominantGoal = [...new Set(goals)][0] || campaignOpt?.goal || null;
  /**
   * ⚠️ ATTRIBUTION IS PER AD SET, SO A CAMPAIGN DOES NOT ALWAYS HAVE ONE. This took the FIRST ad set
   * that had a window and presented it as the campaign's, with no check that the others agreed —
   * while the conversion-event handling three lines up does exactly that check and reports
   * `per_adset_events` when they differ. Two ad sets on different windows are summed into one
   * campaign total across two bases, and the read would then name a single window as if it described
   * every number on the page.
   *
   * When they disagree the campaign window is null and `attribution_windows_differ` lists them, so
   * the read says the campaign spans two bases rather than quietly picking one.
   */
  const attributionWindows = [...new Set(perAdSet.map((o) => o.attribution_window).filter(Boolean))];
  const attributionWindow = attributionWindows.length === 1 ? attributionWindows[0] : null;
  /**
   * ⚠️ WHETHER THIS CAMPAIGN IS SET UP TO CREDIT CONVERSIONS TO PEOPLE WHO NEVER CLICKED. Blot writes
   * this setting itself at push time and reads it back from Meta, so it needs no extra call and none
   * of the `action_attribution_windows` uncertainty — it was simply being flattened into a label and
   * discarded.
   *
   * ANY ad set crediting views means the campaign's totals do, so `.some`. Null only when no ad set
   * reported a spec, which is "we cannot tell", not "click-only".
   *
   * ⚠️ A FACT ABOUT THE SETTING, NOT A COUNT. It does not say how many conversions were view-through;
   * that needs a basis Meta's reference does not settle. Verified and actionable on its own: an owner
   * measuring strictly can switch the ad set to click-only, and one comparing Blot's numbers to a
   * pixel or a CRM deserves to know this rule is in play.
   */
  const creditsViews = perAdSet.map((o) => o.attribution_credits_views).filter((v) => v != null);
  const attributionCreditsViews = creditsViews.length ? creditsViews.some(Boolean) : null;
  /**
   * ⚠️ WHERE THE AD ACTUALLY SENDS PEOPLE, and this summary used to drop it on the floor. Meta
   * reports `destination_type` per ad set (`WEBSITE`, `ON_AD` for an Instant Form, `MESSENGER`,
   * `WHATSAPP`, ...) and it is the only authoritative answer to a question the click read cannot
   * settle from counts alone: zero outbound clicks against healthy link clicks is a NORMAL Instant
   * Form and a BROKEN WEBSITE, and those need opposite responses. Inferring it from the counts alone
   * would have quietly filed a dead landing page as "nothing to see here".
   *
   * Raw enum, not the pretty label. Mixed destinations across ad sets resolve to null rather than
   * guessing at one, because "some ads go to a form and some to the site" is not a campaign the
   * outbound band describes either.
   */
  const destCodes = [...new Set(perAdSet.map((o) => o.destination_code).filter(Boolean))];
  if (!dominantEvent && !dominantGoal) return null;
  return {
    objective: campaignDetail?.objective || null,
    goal: dominantGoal,
    conversion_event: dominantEvent, // the identity of the campaign's "result"
    destination: perAdSet.find((o) => o.destination)?.destination || null,
    destination_code: destCodes.length === 1 ? destCodes[0] : null,
    destinations_differ: destCodes.length > 1 ? destCodes : undefined,
    attribution_window: attributionWindow,
    attribution_credits_views: attributionCreditsViews,
    ...(attributionWindows.length > 1 ? { attribution_windows_differ: attributionWindows } : {}),
    consistent: uniqEvents.length <= 1,
    per_adset_events:
      uniqEvents.length > 1
        ? adSets.map((as) => ({ ref: as.ref, event: as.optimization?.conversion_event || null }))
        : undefined,
  };
}

/**
 * Per-segment facts from the daily breakdown sync (placement, age, gender, device).
 * Each segment carries its spend share, cost per result, and significance, so the
 * LLM can localize WHERE to optimize (shift to the cheaper placement, flag the
 * audience burning budget). Facts only — the LLM judges. null when no breakdowns.
 */
/** The campaign-wide split, without the per-ad-set rows that ride in the same list. */
const campaignRows = (rows) => (rows || []).filter((r) => r.entity_type !== "adset");

export function summarizeSegments(rows = []) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const byType = {};
  for (const r of rows) {
    if (!r.breakdown_type || !r.breakdown_value) continue;
    const t = (byType[r.breakdown_type] ||= {});
    const seg = (t[r.breakdown_value] ||= { value: r.breakdown_value, spend_cents: 0, impressions: 0, conversions: 0 });
    seg.spend_cents += r.spend_cents || 0;
    seg.impressions += r.impressions || 0;
    seg.conversions += r.conversions || 0;
  }
  const out = {};
  for (const [type, segs] of Object.entries(byType)) {
    const list = Object.values(segs);
    const total = list.reduce((s, x) => s + x.spend_cents, 0);
    if (total <= 0) continue;
    out[type] = list
      .map((x) => ({
        value: x.value,
        spend_pct: Math.round((x.spend_cents / total) * 100),
        cpa_cents: x.conversions > 0 ? Math.round(x.spend_cents / x.conversions) : null,
        conversions: x.conversions,
        significant: x.impressions >= MIN_IMPRESSIONS && x.conversions >= MIN_CONVERSIONS_FOR_ECON,
      }))
      .sort((a, b) => b.spend_pct - a.spend_pct)
      .slice(0, 6);
  }
  return Object.keys(out).length ? out : null;
}

const round2 = (n) => (n == null ? null : Math.round(n * 100) / 100);

/**
 * A compact metric snapshot for one window (lifetime / last 7 days / diagnosed
 * window). Pure numbers, objective-aware results — so the LLM always sees the
 * overall picture AND the recent picture side by side and judges the relationship
 * itself. ctr is a percent; cpm/cpc/spend/cost are cents; frequency is a ratio.
 */
export function metricSnapshot(window, profile = SALES) {
  if (!window) return null;
  const results = stageCount(window, profile.resultStage);
  const spendCents = Math.round(window.spend || 0);
  // Use LINK clicks (clicks to the site) as the click basis when Meta provides them,
  // so CTR / clicks / CPC match the funnel (which counts link clicks). Falls back to
  // all clicks / Meta's reported CTR + CPC when link clicks are absent (older data, tests).
  const hasLink = window.linkClicks != null;
  const clicks = hasLink ? window.linkClicks : window.clicks || 0;
  const ctr_pct = hasLink ? (window.impressions ? round2((clicks / window.impressions) * 100) : 0) : round2(window.ctr || 0);
  const cpc_cents = hasLink ? (clicks > 0 ? Math.round(spendCents / clicks) : 0) : Math.round(window.cpc || 0);
  /**
   * ⚠️ OUTBOUND CLICKS ARE A DIFFERENT NUMBER FROM LINK CLICKS, AND THE PLAN'S BAND IS STATED IN
   * OUTBOUND. `clicks` above stays LINK clicks on purpose — the funnel's landing-page step divides
   * by them and every other reader expects that basis. This is carried ALONGSIDE so funnelVsPlan can
   * compare like with like, and so a gap between the two becomes visible rather than silent: an
   * on-Meta destination (an Instant Form) takes link clicks while nobody ever leaves Meta, so
   * outbound sits at 0 with a perfectly healthy click rate. Null when Meta reported none (older
   * rows, tests) — distinct from a measured 0, which means nobody left.
   */
  const outbound = window.outboundClicks == null ? null : window.outboundClicks;
  return {
    spend_cents: spendCents,
    impressions: window.impressions || 0,
    reach: window.reach || 0,
    clicks,
    outbound_clicks: outbound,
    outbound_ctr_pct: outbound != null && window.impressions > 0 ? round2((outbound / window.impressions) * 100) : null,
    // Click-attributed results, so buildBenchmarkComparison can grade a rate whose halves share one
    // basis. Absent when Meta reported no second basis — see stageCountClicked.
    ...(stageCountClicked(window, profile.resultStage) != null
      ? { results_clicked: stageCountClicked(window, profile.resultStage) } : {}),
    frequency: round2(window.frequency || 0),
    ctr_pct,
    cpm_cents: Math.round(window.cpm || 0),
    cpc_cents,
    results,
    result_cost_cents: results > 0 ? roundCostCents(costPerResult(spendCents, results, profile)) : null,
    roas: profile.revenue ? window.roas ?? null : null,
    date_start: window.dateStart || null,
    date_stop: window.dateStop || null,
  };
}

/**
 * How this campaign's delivery metrics compare to typical ranges for its business.
 * The ranges come from the same estimator the strategist uses (account history /
 * product learnings first, then an LLM that generates sourced, season-aware ranges
 * for THIS business). We surface your value, the range, and where you land — and
 * carry `ai_generated` so the read can be honest that an estimate is an estimate.
 * Facts only: position is "below/in_range/above" + lower_is_better; the LLM judges.
 */
export function buildBenchmarkComparison(snapshot, profile = SALES, ib = null) {
  if (!snapshot || !ib?.ranges) return null;
  const r = ib.ranges;
  const position = (val, low, high) =>
    val == null || low == null || high == null ? null : val < low ? "below" : val > high ? "above" : "in_range";
  const metrics = [];
  if (r.cpm_cents && snapshot.cpm_cents != null) {
    metrics.push({
      key: "cpm", label: "Cost per 1,000 views (CPM)", unit: "cents",
      your_value: snapshot.cpm_cents, low: Math.round(r.cpm_cents.low), high: Math.round(r.cpm_cents.high),
      lower_is_better: true, position: position(snapshot.cpm_cents, r.cpm_cents.low, r.cpm_cents.high),
      confidence: r.cpm_cents.confidence || null,
    });
  }
  if (r.ctr_pct && snapshot.ctr_pct != null) {
    metrics.push({
      key: "ctr", label: "Click rate (CTR)", unit: "pct",
      your_value: snapshot.ctr_pct, low: r.ctr_pct.low, high: r.ctr_pct.high,
      lower_is_better: false, position: position(snapshot.ctr_pct, r.ctr_pct.low, r.ctr_pct.high),
      confidence: r.ctr_pct.confidence || null,
    });
  }
  /**
   * ⚠️ GRADED ON THE CLICK-CONSISTENT RATE WHEN THERE IS ONE. `snapshot.results` includes people who
   * saw the ad and never clicked, so `results / clicks` put 37% of the numerator outside the
   * denominator on the live campaign and graded 3.55% where the honest figure was 2.25%. Both are
   * reported — `your_value` is what the band is compared against and `as_reported_value` keeps the
   * Ads-Manager-matching number visible beside it, so the read can quote either and name which.
   */
  const reportedRatePct = snapshot.clicks > 0 ? round2((snapshot.results / snapshot.clicks) * 100) : null;
  const clickedRatePct = snapshot.clicks > 0 && snapshot.results_clicked != null
    ? round2((snapshot.results_clicked / snapshot.clicks) * 100)
    : null;
  const resultRatePct = clickedRatePct ?? reportedRatePct;
  if (r.cvr_pct && resultRatePct != null) {
    metrics.push({
      key: "result_rate", label: `${profile.resultRateLabel || "Conversion rate"} (CVR)`, unit: "pct",
      your_value: resultRatePct, low: r.cvr_pct.low, high: r.cvr_pct.high,
      ...(clickedRatePct != null && clickedRatePct !== reportedRatePct
        ? { basis: "clicks_only", as_reported_value: reportedRatePct }
        : {}),
      lower_is_better: false, position: position(resultRatePct, r.cvr_pct.low, r.cvr_pct.high),
      confidence: r.cvr_pct.confidence || null,
    });
  }
  if (!metrics.length) return null;
  return {
    ai_generated: !!ib.ai_generated,
    basis_label: ib.ai_generated ? "AI estimate for your industry and season" : "Your account history",
    disclaimer: ib.ai_generated
      ? "These typical ranges are an AI estimate from published industry benchmarks for your business and season, not your own past results."
      : null,
    sources: ib.all_sources || [],
    metrics,
  };
}

/**
 * Per-metric recent-vs-prior trend — the "snapshot in relation to recent growth"
 * read. For each metric it compares the last 7 days to the prior 7 days and gives
 * the numeric direction. Aggregates are sum-based (sum clicks / sum impressions),
 * not an average of daily ratios, so a partial day can't skew them.
 *
 * Delivery metrics (ctr / cpm / cpc / frequency) settle same-day and trend clean.
 * Outcome metrics (cost per result / roas / result rate) lag — Meta back-fills
 * conversions for a few days — so the LAST ~2 days are still settling. We hand the
 * model the settling note + the raw daily series and let it discount the tail
 * itself rather than masking data (the fact sheet organizes, it never gates).
 */
export function buildMetricTrends(daily = [], profile = SALES) {
  if (!Array.isArray(daily) || daily.length < 4) return null;
  const recent = daily.slice(-7);
  const prior = daily.slice(-14, -7);
  const results = (r) => stageCount(r, profile.resultStage);
  const sum = (rows, fn) => rows.reduce((s, r) => s + (fn(r) || 0), 0);

  const agg = (rows) => {
    const impr = sum(rows, (r) => r.impressions);
    // Link clicks when present (per-row fallback to all clicks) — keeps the CTR /
    // CPC / result-rate trends on the same basis as the snapshot and the funnel.
    const clicks = sum(rows, (r) => r.linkClicks || r.clicks);
    const spend = sum(rows, (r) => r.spend); // cents
    const value = sum(rows, (r) => r.value); // dollars
    const res = sum(rows, results);
    const freqRows = rows.filter((r) => r.frequency > 0);
    return {
      ctr_pct: impr > 0 ? (clicks / impr) * 100 : null,
      cpm_cents: impr > 0 ? (spend / impr) * 1000 : null,
      cpc_cents: clicks > 0 ? spend / clicks : null,
      frequency: freqRows.length ? freqRows.reduce((s, r) => s + r.frequency, 0) / freqRows.length : null,
      cost_per_result_cents: res > 0 ? spend / res : null,
      roas: profile.revenue ? (spend > 0 ? value / (spend / 100) : null) : null,
      result_rate_pct: clicks > 0 ? (res / clicks) * 100 : null,
    };
  };

  const r = agg(recent);
  const p = prior.length ? agg(prior) : {};
  const trend = (recentVal, priorVal) => {
    const rv = recentVal ?? null;
    const pv = priorVal ?? null;
    const delta = pv != null && pv !== 0 && rv != null ? Math.round(((rv - pv) / Math.abs(pv)) * 100) : null;
    const direction = delta == null ? "flat" : delta > 5 ? "rising" : delta < -5 ? "falling" : "flat";
    return { recent_7d: round2(rv), prior_7d: round2(pv), delta_pct: delta, direction };
  };

  const rangeOf = (rows) => (rows.length ? { from: rows[0].date, to: rows[rows.length - 1].date } : null);
  return {
    days_available: daily.length,
    // The actual calendar span of each bucket. "recent"/"prior" are the last and
    // prior 7 days WITH DELIVERY — when a campaign is dormant or runs in bursts these
    // can be weeks or months old, so always read the trend against these dates.
    recent_range: rangeOf(recent),
    prior_range: rangeOf(prior),
    settling_note:
      "Outcome metrics (cost_per_result, roas, result_rate) for the last ~2 days are still settling because Meta back-fills conversions for several days. Discount a decline confined to the final 1-2 days; trust the delivery metrics (ctr, cpm, cpc, frequency) which settle same-day.",
    delivery: {
      ctr_pct: trend(r.ctr_pct, p.ctr_pct),
      cpm_cents: trend(r.cpm_cents, p.cpm_cents),
      cpc_cents: trend(r.cpc_cents, p.cpc_cents),
      frequency: trend(r.frequency, p.frequency),
    },
    outcome: {
      cost_per_result_cents: trend(r.cost_per_result_cents, p.cost_per_result_cents),
      roas: profile.revenue ? trend(r.roas, p.roas) : null,
      result_rate_pct: trend(r.result_rate_pct, p.result_rate_pct),
    },
  };
}

// Compact day-by-day series — the raw shape behind the trends, so the analyst can
// see the actual daily movement (not just the 7v7 delta). Numbers only, rounded.
export function buildDailySeries(daily = [], profile = SALES) {
  if (!Array.isArray(daily) || !daily.length) return null;
  return daily.map((d) => {
    const impr = d.impressions || 0;
    const clicks = d.clicks || 0;
    const spend = d.spend || 0; // cents
    const res = stageCount(d, profile.resultStage);
    return {
      date: d.date || null,
      spend_cents: spend,
      impressions: impr,
      clicks,
      ctr_pct: impr > 0 ? round2((clicks / impr) * 100) : null,
      frequency: round2(d.frequency || 0),
      results: res,
      roas: profile.revenue && spend > 0 ? round2((d.value || 0) / (spend / 100)) : null,
    };
  });
}

/**
 * Explicit learning-phase read (Meta's ~50-conversions / ~7-day bar). A fact, not
 * a gate: the guard uses it to block hard kills/scales, and the LLM is told to set
 * expectations instead of judging when the campaign is still stabilizing.
 */
export function summarizeLearningState(maturity = {}, recent = {}, profile = SALES) {
  const ageDays = maturity.campaign_age_days ?? null;
  const adSetsLearning = maturity.ad_sets_learning ?? 0;
  const adSetsLimited = maturity.ad_sets_limited ?? 0;
  const recentResults = stageCount(recent, profile.resultStage);
  const youngByAge = ageDays != null && ageDays < 7;
  const thinByVolume = recentResults < 50; // ~50 conversions/week to exit learning
  const isLearning = !!adSetsLearning || youngByAge || (thinByVolume && ageDays != null && ageDays < 14);
  return {
    is_learning: isLearning,
    // Learning Limited (Meta FAIL): the ad set never reached ~50 conv/week and is
    // stuck delivering under-optimized — a real problem, NOT the same as "in learning".
    learning_limited: adSetsLimited > 0,
    ad_sets_learning: adSetsLearning,
    ad_sets_limited: adSetsLimited,
    campaign_age_days: ageDays,
    recent_results: recentResults,
    reason: adSetsLimited > 0
      ? `${adSetsLimited} ad set(s) are LEARNING LIMITED — they never reached ~50 conversions/week, so Meta cannot optimize them well`
      : isLearning
        ? adSetsLearning
          ? `${adSetsLearning} ad set(s) still in Meta's learning phase`
          : youngByAge
            ? `campaign is ${ageDays} days old (under the ~7-day learning window)`
            : `under ~50 conversions in the recent window (${recentResults})`
        : null,
  };
}

/**
 * Today so far — an in-progress, PARTIAL day. It is an alert layer (pacing + acute
 * breakage), never a verdict driver: a partial day's spend/results sit below a full
 * day by definition, and today's ROAS is noise (attribution hasn't landed). We hand
 * the raw numbers + the trailing daily-spend baseline + a pace ratio and let the LLM
 * judge — flagging only extremes (no delivery today, overspending pace, CPM/frequency
 * spike). `pace_vs_avg` < 1 is normal mid-day; we do NOT time-normalize (avoids an
 * ad-account-timezone bug), so the model is told a low pace early in the day is fine.
 */
export function buildTodaySnapshot(today, trailingAvgDailySpendCents, profile = SALES) {
  if (!today || (!(today.impressions > 0) && !(today.spend > 0))) return null;
  const snap = metricSnapshot(today, profile);
  const avg = trailingAvgDailySpendCents > 0 ? trailingAvgDailySpendCents : null;
  return {
    partial: true,
    note:
      "Today is an in-progress, partial day. Spend, impressions, and results so far will be BELOW a full day — that is expected, not a decline, and pace_vs_avg below 1 is normal mid-day. Read today ONLY for pacing and acute breakage (no delivery today, an overspending pace, a sharp CPM or frequency jump vs the recent baseline). Do NOT judge ROAS, cost per result, or profit on today.",
    ...snap,
    trailing_avg_daily_spend_cents: avg != null ? Math.round(avg) : null,
    pace_vs_avg: avg != null ? round2(snap.spend_cents / avg) : null,
  };
}

/**
 * Main entry (step 1 of the analyzer) — assemble the
 * deterministic fact sheet from a fetchFreshCampaignData result. Pure: no LLM, no
 * I/O. The LLM judges over exactly these facts; it never recomputes them.
 *
 * @param {object} fresh   - fetchFreshCampaignData() output (lifetime, last7Days, adSetSummaries, adSummaries, dailyTrend, campaignDetail)
 * @param {object} businessContext - { margin_pct, goal_cost_per_result_cents, goal_roas, expected_cost_per_result_cents, aov_cents, price_cents } (any may be null)
 * @returns {object} factSheet
 */
export function gatherFacts(fresh, businessContext = {}) {
  if (!fresh || (!fresh.lifetime && !fresh.last7Days && !fresh.current)) {
    return { status: "no_data", reason: "No metrics returned from Meta." };
  }

  // Objective profile drives the whole diagnosis: funnel, benchmarks, what counts
  // as a "result", and whether revenue/ROAS even applies. Getting it wrong does not
  // degrade the analysis, it inverts it — so it is resolved from every source we hold
  // rather than the one field that can lose a throttle race, and the campaign's real
  // optimization event re-points the result when it isn't the family default.
  //
  // Computed here rather than at the fact-sheet assembly below because the profile
  // depends on it. Refs are index-assigned exactly as buildEntityHierarchy assigns
  // them over the same array, so `per_adset_events` still names the right ad set.
  const optimization = buildOptimizationSummary(
    fresh.campaignDetail,
    (fresh.adSetSummaries || []).map((as, i) => ({ ref: `adset:${i}`, ...as })),
  );
  const resolvedObjective = resolveObjectiveProfile({
    objective: fresh.campaignDetail?.objective,
    optimization,
    planObjective: businessContext.plan_objective,
  });
  // No profile at all means every source failed. Refusing here is the point: the old
  // code guessed Sales, and a guessed profile produces a confident verdict on a metric
  // the campaign never optimized for. `status` is a label the prompt reads, so the
  // owner is told the campaign could not be identified instead of being shown a
  // purchase funnel for a lead-gen campaign.
  if (!resolvedObjective.profile) {
    return {
      status: "objective_unknown",
      reason:
        "Could not determine what this campaign optimizes for (the campaign, its ad sets, and the plan all came back without an objective), so its results cannot be counted or judged.",
      campaign_state: null,
    };
  }
  const profile = applyResultEvent(resolvedObjective.profile, optimization);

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
  // How long until each half of the read is trustworthy, at the current pace.
  significance.projection = projectReadiness(significance, fresh.dailyTrend?.daysWithSpend ?? 0, profile);
  // Numbers that contradict each other. Null (and absent from the sheet) when they don't.
  const plausibility = checkPlausibility(recent, profile, optimization);
  const benchmarks = resolveBenchmarks(lifetime, profile, businessContext.industry_benchmark);
  const stages = funnelStages(recent, profile, daily);
  const bottleneck = detectBottleneck(stages, benchmarks.bands);
  const economics = computeEconomics(recent, businessContext, profile);
  const trend = summarizeTrend(fresh.dailyTrend);
  const resultTrend = buildResultTrend(daily, profile, economics, fresh.window || "maximum");

  // State drives the read. PAUSED/finished → retrospective. A campaign Meta still
  // lists ACTIVE but that has had NO spend in the last 7 days (and none today) is
  // DORMANT, not live: when the recent window is empty the analyzer widens to
  // lifetime, so its "recent" trends are really its last ACTIVE days — often months
  // old. We must label that state so the read does not present stale numbers as
  // current momentum. `last7Days`/`today` are the reliable "is it delivering now"
  // signals (Meta returns no row when there was no spend).
  const effectiveStatus = fresh.campaignDetail?.effectiveStatus || null;
  const deliveringNow = (fresh.last7Days?.impressions || 0) > 0 || (fresh.today?.impressions || 0) > 0;
  const daysSinceDelivery = fresh.dailyTrend?.daysDormant ?? null;
  const campaignState =
    effectiveStatus && effectiveStatus !== "ACTIVE" ? "ended" : !deliveringNow ? "dormant" : "live";
  const recency = {
    delivering_now: deliveringNow,
    days_since_last_delivery: daysSinceDelivery,
    last_delivery_date: fresh.dailyTrend?.lastSpendDate || lifetime?.dateStop || null,
  };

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
    // Where the objective came from. `meta_campaign` is the normal case; anything else
    // means the campaign node was unreadable and this was recovered from the ad sets or
    // Blot's own plan. The prompt says so rather than presenting a recovered objective
    // with the same confidence as a read one.
    objective: resolvedObjective.objective,
    objective_source: resolvedObjective.source,
    // Present only when the campaign optimizes for something other than its family's
    // default result (a leads campaign buying Schedule, say) — so its existence tells
    // the reader the result was re-pointed, and to what.
    ...(profile.resultEvent ? { result_event: profile.resultEvent } : {}),
    result_label: profile.resultLabel,
    result_rate_label: profile.resultRateLabel,
    cost_label: profile.costLabel,
  };

  // The fact sheet ORGANIZES, it never gates. We always assemble the full picture
  // (lifetime + recent snapshots, per-metric trends, the day-by-day series, the
  // whole entity tree, segments, economics) and hand it over whole. `status` is a
  // LABEL the prompt uses to set the right tone (and the guard uses to block hard
  // moves on thin data) — it no longer strips data out from under the model.
  const { adSets, ads } = buildEntityHierarchy(fresh, economics);
  // How likely each thin ad's result count is at a fair price (resultOdds): loser or small sample.
  attachResultOdds([...adSets, ...ads], economics);
  // Per-entity GRADED funnel — stage each ad/ad set's own funnel, grade each step
  // against the campaign benchmark, flag thin steps. This is the spine of the per-ad
  // worklist: it localizes the leak to the specific ad/ad set instead of the campaign.
  for (const e of adSets) e.funnel_graded = gradeEntityFunnel(e.funnel, profile, benchmarks);
  for (const e of ads) e.funnel_graded = gradeEntityFunnel(e.funnel, profile, benchmarks);
  const metricTrends = buildMetricTrends(daily, profile);
  const dailySeries = buildDailySeries(daily, profile);
  const learningState = summarizeLearningState(maturity, recent, profile);
  const snapshots = {
    lifetime: metricSnapshot(lifetime, profile),
    last_7d: metricSnapshot(fresh.last7Days, profile),
    window: metricSnapshot(recent, profile),
  };
  const benchmarkComparison = buildBenchmarkComparison(snapshots.window, profile, businessContext.industry_benchmark);
  // Trailing daily-spend baseline for today's pacing read (last 7 complete days).
  const trailingAvgDailySpend = fresh.last7Days?.spend > 0 ? fresh.last7Days.spend / 7 : null;
  const today = buildTodaySnapshot(fresh.today, trailingAvgDailySpend, profile);

  const status = significance.sufficient ? "ok" : "data_insufficient";

  // Creative portfolio state + each live creative's week-over-week arc. The arc is
  // attached onto the portfolio block so it travels with the freshness read.
  const creativePortfolio = summarizeCreativePortfolio(ads);
  if (creativePortfolio) {
    const trajectory = buildCreativeTrajectory(ads, fresh.adDailySeries, profile);
    if (trajectory) creativePortfolio.trajectory = trajectory;
  }

  return {
    status,
    campaign_state: campaignState,
    // Present ONLY when the reported numbers contradict each other, so its very
    // existence is the finding. See checkPlausibility.
    ...(plausibility ? { plausibility } : {}),
    objective_profile: objectiveProfile,
    window: { source: fresh.window || (recent === fresh.last7Days ? "last_7d" : "maximum") },
    significance,
    campaign: compactCampaign(recent, economics),
    detail: fresh.campaignDetail || null,
    // Ad-account health (spend cap, funds, status). A blocked account stops delivery
    // across every campaign, so it can be the real reason a campaign looks dormant.
    // Money formatted to dollar strings — the raw cents (spendCap 20000 = $200) was
    // misread as $20,000 and the model invented a "limit raised, blocker cleared" story.
    account: formatAccountForPrompt(fresh.accountStatus),
    maturity,
    // What Meta is OPTIMIZING this campaign for. The conversion event is the identity
    // of the "result" counted in economics/funnel — so the model can judge whether the
    // setup fits the objective (a Sales campaign optimizing for Add to Cart, not
    // Purchase, buys cheap shallow events that look efficient but don't drive revenue).
    optimization,
    // ⚠️ The campaign's pace against Meta's learning bar is NOT here. It lives at
    // `significance.projection.optimization`, beside the two readiness reads it belongs
    // with — that placement is the fix for a live miss, see projectReadiness. Per-ad-set
    // paces ride on `ad_sets[].learning_pace`, because learning is an ad-set mechanic and
    // a campaign clearing the bar can be several ad sets that each never will.
    learning_state: learningState,
    // Is it delivering NOW, and when did it last spend. When delivering_now is false
    // the campaign is dormant — its "recent" trends below are its last active days.
    recency,
    // Overall vs recent, side by side — so the model reads the current snapshot in
    // relation to the campaign's whole history without doing any math.
    snapshots,
    // Today so far (partial day) — pacing + acute-breakage alert layer, not a verdict
    // driver. null when there's no delivery today.
    today,
    funnel: {
      stages,
      cvr: resultRate(recent, profile),
      // The same rate, click-attributed results over clicks. Absent when there is no second basis.
      ...(resultRateClicksOnly(recent, profile) != null ? { cvr_clicks_only: resultRateClicksOnly(recent, profile) } : {}),
      bottleneck,
      // People who paid to arrive and never did — the counted half of the page-speed
      // read. null when Meta reports no landing-page-view event, or delivery is too
      // thin for the ratio to mean anything.
      page_arrival: pageArrivalLoss(recent, economics.spend_cents || 0, benchmarks?.bands?.lpv_per_click ?? null),
    },
    benchmark: benchmarks,
    // How delivery metrics (CPM / CTR / result rate) compare to typical ranges for
    // this business — your value vs the range, with the source/AI-estimate provenance.
    benchmarks: benchmarkComparison,
    economics,
    trend,
    // Per-metric recent-vs-prior 7-day trends + the raw daily series (every metric,
    // not a pre-judged "fatigue" flag — the model decides what the movement means).
    metric_trends: metricTrends,
    daily_series: dailySeries,
    // Funnel performance over time — day-over-day (7d) and week-over-week (4wk)
    // rates the Report renders as small trend charts. Bounded (≤7 + ≤4 points per
    // metric), so it's cheap to persist alongside the other trajectory signals.
    funnel_over_time: buildFunnelOverTime(daily, profile),
    result_trend: resultTrend,
    result_rate_benchmark: resultRateBenchmark,
    operational: operational.findings,
    // Stable `ref` lets the LLM target an entity without emitting (and possibly
    // hallucinating) a raw Meta id — analyzeCampaign resolves ref → real id.
    // Each entity carries its own facts (CPA, ROAS, profitability, significance,
    // budget share) so scale/kill/promote calls are grounded, not eyeballed.
    ad_sets: adSets,
    ads,
    // One level BELOW the ads: the same picture and the same audience, different
    // words. An ad ships up to five primary texts and five headlines and Meta
    // picks per impression, so this is the only place the winning LINE shows up.
    // Absent for every ad built before 2026-08-19 — they carried one wording.
    ad_wordings: compactWordings(fresh.wordingResults),
    // Creative portfolio state — bench freshness for the ongoing test program (how
    // many creatives are live, newest/oldest dates, which are fatiguing) PLUS each
    // live creative's week-over-week arc under `trajectory` (launch → peak → fatigue).
    creative_portfolio: creativePortfolio,
    // Spend broken down by placement / age / gender / device (from the daily sync),
    // so the LLM can localize WHERE the budget is winning or wasting. null if unsynced.
    segments: summarizeSegments(campaignRows(fresh.breakdowns)),
    // Validity flags only (rejected, budget out, tracking suspect). The performance
    // JUDGMENT — fatigue, weak CTR, scale/kill — is the LLM's call from the facts
    // above, no longer pre-decided here (see feedback_surface_the_llm).
    signals: operational.signals,
  };
}

/**
 * The per-wording read, trimmed for the fact sheet.
 *
 * ⚠️ `readable` TRAVELS WITH THE NUMBERS AND IS NOT OPTIONAL. A wording with 200
 * impressions and one click has a 0.5% CTR, and a model handed that figure with
 * no caveat will explain it confidently and recommend killing a line on nothing.
 * The floor lives in wordingResults.js; carrying the flag is what makes it bind.
 */
function compactWordings(results) {
  const groups = (Array.isArray(results) ? results : []).filter((g) => g.wordings?.length > 1);
  if (!groups.length) return null;
  return groups.map((g) => ({
    ad_name: g.adName || g.adId,
    field: g.field,
    readable: g.readable,
    wordings: g.wordings.map((w) => ({
      text: w.text,
      impressions: w.impressions,
      clicks: w.clicks,
      ctr_pct: Number(w.ctr.toFixed(2)),
      spend_cents: w.spendCents,
      conversions: w.conversions,
      cost_per_conversion_cents: w.costPerConversionCents,
      readable: w.readable,
    })),
  }));
}

/**
 * Creative portfolio state — the bench-freshness read the ongoing test program
 * needs (see reason.js THE NEXT PLAY). How many creatives are live, when the newest
 * and oldest entered, and which are fatiguing (frequency past the cold-audience
 * threshold). Facts only: the LLM judges whether the pipeline is fresh and what to
 * test next. Dates are raw (advertiser calendar) — the model measures recency
 * against the TODAY line, never its own clock. null when nothing is delivering.
 */
export function summarizeCreativePortfolio(ads = []) {
  const live = (ads || []).filter((a) => (a.impressions || 0) > 0);
  if (!live.length) return null;
  const dates = live.map((a) => a.createdTime || null).filter(Boolean).sort();
  const fatiguing = live
    .filter((a) => (a.frequency || 0) > FATIGUE_THRESHOLDS.FREQ_PROSPECTING)
    .map((a) => ({ ref: a.ref, name: a.name || null, frequency: round2(a.frequency) }));
  return {
    active_ad_count: live.length,
    newest_creative_date: dates.length ? dates[dates.length - 1] : null,
    oldest_creative_date: dates.length ? dates[0] : null,
    fatiguing_ads: fatiguing,
    freq_fatigue_threshold: FATIGUE_THRESHOLDS.FREQ_PROSPECTING,
  };
}

// An ad needs at least a week of delivery before its arc means anything, and at
// least two weekly points before there's an arc to read at all (one point is the
// snapshot the model already has).
const MIN_TRAJECTORY_SPEND_DAYS = 7;
const MIN_TRAJECTORY_WEEKS = 2;

/**
 * Per-creative TRAJECTORY — each ad's week-over-week arc (last 4 trailing weeks)
 * so the analyzer reads a creative's life (launch → peak → fatigue) instead of a
 * flat snapshot. Buckets each ad's daily series with the same trailing-week
 * machinery as the campaign funnel-over-time, then reports the two metrics that
 * decide a creative's fate — hook (CTR) and cost (CPA / ROAS) — plus frequency,
 * the fatigue tell. Raw arc only; the model judges rotate / scale / refresh from
 * it (per feedback_surface_the_llm). Thin arcs are dropped, not flagged early.
 */
export function buildCreativeTrajectory(ads = [], adDailySeries = {}, profile = SALES) {
  if (!adDailySeries || !Object.keys(adDailySeries).length || !ads?.length) return null;
  const defs = overTimeMetricDefs(profile);
  const ctrDef = defs.find((d) => d.key === "ctr");
  const outcomeDef = defs[defs.length - 1]; // cpa (cost) or roas — the metric that decides kill/scale

  const out = [];
  for (const ad of ads) {
    const series = adDailySeries[ad.id];
    if (!series?.length) continue;
    const rows = series
      .filter((d) => d?.date && (d.spend || 0) > 0)
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    if (rows.length < MIN_TRAJECTORY_SPEND_DAYS) continue; // too new to read an arc

    const buckets = trailingWeekBuckets(rows, profile, 4);
    if (buckets.length < MIN_TRAJECTORY_WEEKS) continue; // one point isn't an arc

    const lastIdx = buckets.length - 1;
    const weeks = buckets.map((b, i) => {
      const ctr = ctrDef.rate(b);
      const outcome = outcomeDef.rate(b);
      return {
        week_of: shortDate(rows.find((r) => Date.parse(r.date) === b.ts)?.date),
        spend: Math.round(b.spend / 100), // dollars behind the week — the point's weight
        ctr_pct: ctr == null ? null : Math.round(ctr * 1000) / 10,
        [outcomeDef.key]: outcome == null ? null : Math.round(outcome * 100) / 100,
        frequency: b.reach > 0 ? round2(b.impressions / b.reach) : null,
        // The freshest trailing week still holds un-settled conversion days — its
        // outcome metric drifts as attribution lands; read it as provisional.
        settling: outcomeDef.settles && i === lastIdx,
      };
    });

    out.push({
      ref: ad.ref,
      name: ad.name || null,
      format: ad.format || null,
      metric: outcomeDef.key, // "cpa" or "roas" — which metric the weekly points carry
      metric_unit: outcomeDef.unit,
      weeks, // oldest → newest
    });
  }
  return out.length ? out : null;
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
